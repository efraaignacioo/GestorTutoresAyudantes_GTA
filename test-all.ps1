<#
  Ejecuta todas las pruebas del proyecto, ordenadas según la rúbrica de la
  Evaluación 3, y muestra en tiempo real qué paso corre y qué casos aprueba.

  Uso (desde la raíz del repositorio):
    .\test-all.ps1                    # Todo (unos 2 minutos)
    .\test-all.ps1 -SkipExpiry        # Sin la espera real de 62 s del vencimiento
    .\test-all.ps1 -SkipIntegration   # Solo lo que no necesita la API

  Categorías: [BD] base de datos · [API] pruebas de la API · [WEB] pruebas del
  frontend · [CALIDAD] formato, lint y build · [HTTP] integración contra la API.

  El script usa dos instancias de la API:
    - Puerto 3000: la tuya si ya está corriendo; si no, la inicia y la detiene.
    - Puerto 3001: una instancia temporal con access y refresh de 60 segundos,
      para el vencimiento real y las credenciales falsificadas. No modifica
      apps/api/.env.
  Las pruebas HTTP crean cuentas @example.test y las eliminan al terminar.
  Las rutas de autenticación aceptan 10 solicitudes por minuto: si repites el
  script de inmediato, espera un minuto o puedes recibir 429.
#>
param(
  [switch]$SkipIntegration,
  [switch]$SkipExpiry
)

$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$Root = $PSScriptRoot
$Api = Join-Path $Root 'apps\api'
$Web = Join-Path $Root 'apps\web'
$Prisma = @('--config', 'prisma7.config.ts')

$OkMark = [char]0x2714
$FailMark = [char]0x2716
$RunMark = [char]0x25B6
$SkipMark = [char]0x25CB
$AnsiPattern = "$([char]27)\[[0-9;]*[A-Za-z]"

$Results = New-Object System.Collections.Generic.List[object]
$Started = New-Object System.Collections.Generic.List[object]

# ---------------------------------------------------------------- Utilidades

function Write-Header([string]$Text) {
  Write-Host ''
  Write-Host ('=' * 70) -ForegroundColor DarkCyan
  Write-Host "  $Text" -ForegroundColor Cyan
  Write-Host ('=' * 70) -ForegroundColor DarkCyan
}

# Los casos aprobados se muestran en verde y los fallos en rojo. El resto de la
# salida se omite en pantalla y solo aparece si el paso falla.
function Show-Line([string]$Line) {
  $text = ($Line -replace $AnsiPattern, '').Trim()
  if ($text -eq '') { return }

  if ($text -match '^(✖|×|not ok\b|FAIL\b)' -or
      $text -match 'AssertionError|Error:|error TS\d+|\[warn\]|Code style issues|FALLO') {
    Write-Host "      $FailMark $text" -ForegroundColor Red
    return
  }
  if ($text -match '^(✔|✓|√)\s*(.+)$') {
    $name = $Matches[2] -replace '\s*\(\d+(\.\d+)?\s*m?s\)$', '' -replace '\s+\d+ms$', ''
    Write-Host "      $OkMark $name" -ForegroundColor Green
    return
  }
  if ($text -match '^OK\s') {
    Write-Host "      $OkMark $($text -replace '^OK\s+(·\s*)?', '')" -ForegroundColor Green
    return
  }
  if ($text -match 'is valid|up to date|All matched files use Prettier|aprobada\.$|^Correcto:|Esperando') {
    Write-Host "      $OkMark $text" -ForegroundColor Green
    return
  }
  if ($text -match '^(ℹ\s*)?(tests|pass|fail)\s+\d+$' -or $text -match '^Tests\s+\d+') {
    Write-Host "        $text" -ForegroundColor DarkGray
  }
}

function Invoke-Step {
  param(
    [string]$Category,
    [string]$Name,
    [string]$Rubric,
    [string]$Where,
    [string]$Command,
    [string[]]$Arguments,
    [hashtable]$Environment = @{}
  )
  $index = $Results.Count + 1
  Write-Host ''
  Write-Host "  $RunMark [$index] [$Category] $Name" -ForegroundColor Yellow -NoNewline
  Write-Host "   · rúbrica: $Rubric" -ForegroundColor DarkGray
  Write-Host "      $Command $($Arguments -join ' ')" -ForegroundColor DarkGray

  $previous = @{}
  foreach ($key in $Environment.Keys) {
    $previous[$key] = [Environment]::GetEnvironmentVariable($key)
    [Environment]::SetEnvironmentVariable($key, $Environment[$key])
  }
  $log = New-Object System.Collections.Generic.List[string]
  $timer = [System.Diagnostics.Stopwatch]::StartNew()
  Push-Location $Where
  try {
    $global:LASTEXITCODE = 0
    & $Command @Arguments 2>&1 | ForEach-Object {
      $line = "$_"
      $log.Add($line)
      Show-Line $line
    }
    $code = $LASTEXITCODE
  } catch {
    $log.Add("$_")
    $code = 1
  } finally {
    Pop-Location
    foreach ($key in $Environment.Keys) {
      [Environment]::SetEnvironmentVariable($key, $previous[$key])
    }
  }
  $timer.Stop()
  $seconds = [math]::Round($timer.Elapsed.TotalSeconds, 1)

  if ($code -eq 0) {
    Write-Host "    $OkMark OK ($seconds s)" -ForegroundColor Green
  } else {
    Write-Host "    $FailMark FALLÓ (código $code, $seconds s). Últimas líneas:" -ForegroundColor Red
    $log | Select-Object -Last 25 | ForEach-Object {
      Write-Host "        $(($_ -replace $AnsiPattern, ''))" -ForegroundColor DarkRed
    }
  }
  $Results.Add([pscustomobject]@{
      Categoria = $Category; Paso = $Name; Rubrica = $Rubric
      Resultado = $(if ($code -eq 0) { 'OK' } else { 'FALLÓ' }); Segundos = $seconds
    })
  return ($code -eq 0)
}

function Add-Skipped([string]$Category, [string]$Name, [string]$Rubric, [string]$Reason) {
  Write-Host ''
  Write-Host "  $SkipMark [$Category] $Name · omitido: $Reason" -ForegroundColor DarkGray
  $Results.Add([pscustomobject]@{
      Categoria = $Category; Paso = $Name; Rubrica = $Rubric; Resultado = 'OMITIDO'; Segundos = 0
    })
}

function Test-Api([int]$Port) {
  try {
    Invoke-WebRequest -UseBasicParsing -Uri "http://localhost:$Port/auth/me" -TimeoutSec 2 -ErrorAction Stop | Out-Null
    return $true
  } catch {
    return [bool]$_.Exception.Response   # Un 401 indica que la API respondió.
  }
}

function Start-Api([int]$Port, [hashtable]$Environment) {
  $saved = @{}
  $vars = @{ PORT = "$Port" } + $Environment
  foreach ($key in $vars.Keys) {
    $saved[$key] = [Environment]::GetEnvironmentVariable($key)
    [Environment]::SetEnvironmentVariable($key, $vars[$key])
  }
  try {
    $log = Join-Path $env:TEMP "gestor-test-api-$Port.log"
    $process = Start-Process -FilePath 'node' -ArgumentList 'dist/main.js' -WorkingDirectory $Api `
      -WindowStyle Hidden -PassThru -RedirectStandardOutput $log -RedirectStandardError "$log.err"
  } finally {
    foreach ($key in $vars.Keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key]) }
  }
  $Started.Add($process)
  for ($i = 0; $i -lt 30 -and -not (Test-Api $Port); $i++) { Start-Sleep -Seconds 1 }
  return (Test-Api $Port)
}

# ---------------------------------------------------------------- Inicio

Write-Header 'Gestor de Tutores y Ayudantes · Pruebas según la rúbrica'
$commit = (git -C $Root rev-parse --short HEAD) 2>$null
$branch = (git -C $Root branch --show-current) 2>$null
$dirty = (git -C $Root status --porcelain) 2>$null
Write-Host "  Rama:   $branch"
Write-Host "  Commit: $commit$(if ($dirty) { '  (con cambios sin commit)' } else { '' })"
Write-Host "  Fecha:  $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
Write-Host ''
Write-Host '  Asegurando que PostgreSQL esté arriba...' -ForegroundColor DarkGray
docker compose --env-file (Join-Path $Root 'infra\.env') -f (Join-Path $Root 'infra\compose.yaml') up -d db 2>&1 | Out-Null

try {
  # -------------------------------------------------- 1. [BD] Prisma
  Write-Header '1. [BD] Base de datos y migraciones'
  Invoke-Step 'BD' 'Validar el esquema Prisma' 'C8.1' $Api 'pnpm' (@('exec', 'prisma', 'validate') + $Prisma) | Out-Null
  Invoke-Step 'BD' 'Generar el cliente Prisma' 'C8.1' $Api 'pnpm' (@('exec', 'prisma', 'generate') + $Prisma) | Out-Null
  Invoke-Step 'BD' 'Estado de las migraciones' 'C1.1 · C8.1' $Api 'pnpm' (@('exec', 'prisma', 'migrate', 'status') + $Prisma) | Out-Null

  # -------------------------------------------------- 2. [API] Pruebas de la API
  Write-Header '2. [API] Pruebas de la API (sin servidor)'
  Invoke-Step 'API' 'Pruebas unitarias (Vitest)' 'C8.2' $Api 'pnpm' @('exec', 'vitest', 'run', '--reporter=verbose') | Out-Null
  Invoke-Step 'API' 'Configuración de las dos credenciales' 'C1.3 · C8.2' $Api 'node' @('--test', '--test-reporter=spec', 'checks/auth-settings.check.mjs') | Out-Null

  # -------------------------------------------------- 3. [WEB] Pruebas del frontend
  Write-Header '3. [WEB] Pruebas del frontend'
  Invoke-Step 'WEB' 'Contratos, identidad, renovación compartida y edición parcial' 'C4 · C5 · C6.2 · C7.3 · C8.3' $Web 'node' @('--test', '--test-reporter=spec', 'tests/*.test.mjs') | Out-Null

  # -------------------------------------------------- 4. [CALIDAD]
  Write-Header '4. [CALIDAD] Formato, lint y build'
  Invoke-Step 'CALIDAD' 'Formato (Prettier)' 'C8.5' $Root 'pnpm' @('format:check') | Out-Null
  Invoke-Step 'CALIDAD' 'Lint de la API' 'C8.5' $Api 'pnpm' @('lint') | Out-Null
  Invoke-Step 'CALIDAD' 'Lint de la web' 'C8.5' $Web 'pnpm' @('lint') | Out-Null
  $apiBuilt = Invoke-Step 'CALIDAD' 'Build de la API' 'C8.5' $Api 'pnpm' @('build')
  Invoke-Step 'CALIDAD' 'Build de la web' 'C8.5' $Web 'pnpm' @('build') | Out-Null
  Invoke-Step 'CALIDAD' 'Espacios sobrantes (git diff --check)' 'C8.5' $Root 'git' @('diff', '--check') | Out-Null

  # -------------------------------------------------- 5. [HTTP] Integración
  $httpSteps = @(
    @('Flujo de sesión, rotación, carrera y roles (session-flow)', 'C1 · C2 · C3 · C8.4'),
    @('Autenticación y propiedad de la Parte 4 (auth-smoke)', 'C1.3 · C1.4 · C3.4'),
    @('Esquema, credenciales falsas y ajenos como ADMIN (rubric)', 'C1.1 · C1.2 · C1.3 · C2.5 · C3.4'),
    @('Vencimiento real de access y refresh (expiry, 62 s)', 'C2.5')
  )
  if ($SkipIntegration) {
    Write-Header '5. [HTTP] Integración contra la API (omitida)'
    foreach ($s in $httpSteps) { Add-Skipped 'HTTP' $s[0] $s[1] 'se usó -SkipIntegration' }
  } elseif (-not $apiBuilt) {
    Write-Header '5. [HTTP] Integración contra la API'
    foreach ($s in $httpSteps) { Add-Skipped 'HTTP' $s[0] $s[1] 'el build de la API falló' }
  } else {
    Write-Header '5. [HTTP] Integración contra la API y PostgreSQL'
    if (Test-Api 3000) {
      Write-Host '  Usando la API que ya corre en el puerto 3000.' -ForegroundColor DarkGray
      $main = $true
    } else {
      Write-Host '  Iniciando la API en el puerto 3000...' -ForegroundColor DarkGray
      $main = Start-Api 3000 @{}
    }
    if ($main) {
      Invoke-Step 'HTTP' $httpSteps[0][0] $httpSteps[0][1] $Api 'node' @('checks/session-flow.check.mjs') | Out-Null
      Invoke-Step 'HTTP' $httpSteps[1][0] $httpSteps[1][1] $Api 'node' @('checks/auth-smoke.mjs') | Out-Null
    } else {
      Add-Skipped 'HTTP' $httpSteps[0][0] $httpSteps[0][1] 'la API no respondió en el puerto 3000'
      Add-Skipped 'HTTP' $httpSteps[1][0] $httpSteps[1][1] 'la API no respondió en el puerto 3000'
    }

    Write-Host ''
    Write-Host '  Iniciando una API temporal en el puerto 3001 (access y refresh de 60 s)...' -ForegroundColor DarkGray
    if (Test-Api 3001) {
      Write-Host "    $FailMark El puerto 3001 ya está en uso: detén ese proceso y repite." -ForegroundColor Red
      $short = $false
    } else {
      $short = Start-Api 3001 @{ JWT_EXPIRES_IN = '60'; JWT_REFRESH_EXPIRES_IN = '60' }
    }
    $shortEnv = @{ GESTOR_API_URL = 'http://localhost:3001' }
    if ($short) {
      Invoke-Step 'HTTP' $httpSteps[2][0] $httpSteps[2][1] $Api 'node' @('checks/rubric.check.mjs') $shortEnv | Out-Null
      if ($SkipExpiry) {
        Add-Skipped 'HTTP' $httpSteps[3][0] $httpSteps[3][1] 'se usó -SkipExpiry'
      } else {
        Invoke-Step 'HTTP' $httpSteps[3][0] $httpSteps[3][1] $Api 'node' @('checks/expiry.check.mjs') $shortEnv | Out-Null
      }
    } else {
      Add-Skipped 'HTTP' $httpSteps[2][0] $httpSteps[2][1] 'no se pudo iniciar la API temporal'
      Add-Skipped 'HTTP' $httpSteps[3][0] $httpSteps[3][1] 'no se pudo iniciar la API temporal'
    }
  }
} finally {
  foreach ($process in $Started) {
    Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
  }
  if ($Started.Count -gt 0) { Write-Host ''; Write-Host '  APIs temporales detenidas.' -ForegroundColor DarkGray }
}

# ---------------------------------------------------------------- Resumen

Write-Header 'Resumen por categoría'
foreach ($r in $Results) {
  $label = "{0,-10} {1,-60} {2,6} s" -f "[$($r.Categoria)]", $r.Paso, $r.Segundos
  switch ($r.Resultado) {
    'OK' { Write-Host "  $OkMark $label" -ForegroundColor Green }
    'OMITIDO' { Write-Host "  $SkipMark $label" -ForegroundColor DarkGray }
    default { Write-Host "  $FailMark $label" -ForegroundColor Red }
  }
}

$failed = @($Results | Where-Object { $_.Resultado -eq 'FALLÓ' }).Count
$skipped = @($Results | Where-Object { $_.Resultado -eq 'OMITIDO' }).Count
$passed = @($Results | Where-Object { $_.Resultado -eq 'OK' }).Count
Write-Host ''
if ($failed -eq 0) {
  Write-Host "  TODO OK: $passed aprobados, $skipped omitidos · commit $commit" -ForegroundColor Green
} else {
  Write-Host "  $failed fallaron, $passed aprobados, $skipped omitidos · commit $commit" -ForegroundColor Red
}
exit $(if ($failed -eq 0) { 0 } else { 1 })
