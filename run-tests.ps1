[CmdletBinding()]
param(
    [ValidateSet("all", "prisma", "unit", "config", "quality", "integration")]
    [string]$Section = "all",
    [switch]$AllowLocalIntegration
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$script:results = New-Object "System.Collections.Generic.List[object]"

function Add-Result {
    param(
        [string]$Name,
        [string]$Status,
        [string]$Details = ""
    )
    $script:results.Add([pscustomobject]@{
        Name = $Name
        Status = $Status
        Details = $Details
    })
}

function Invoke-PnpmCheck {
    param(
        [string]$Name,
        [string[]]$Arguments
    )

    Write-Host "`n--- $Name ---" -ForegroundColor Cyan
    try {
        & pnpm @Arguments
        $exitCode = $LASTEXITCODE
        if ($null -ne $exitCode -and $exitCode -ne 0) {
            throw "pnpm termino con codigo $exitCode."
        }
        Add-Result $Name "PASS"
        Write-Host "[PASS] $Name" -ForegroundColor Green
    } catch {
        Add-Result $Name "FAIL" $_.Exception.Message
        Write-Host "[FAIL] $Name - $($_.Exception.Message)" -ForegroundColor Red
    }
}

function Invoke-DiffCheck {
    Write-Host "`n--- Git: revisar whitespace del diff ---" -ForegroundColor Cyan
    try {
        & git diff --check
        $exitCode = $LASTEXITCODE
        if ($exitCode -ne 0) {
            throw "git diff --check termino con codigo $exitCode."
        }
        Add-Result "Git diff --check" "PASS"
        Write-Host "[PASS] Git diff --check" -ForegroundColor Green
    } catch {
        Add-Result "Git diff --check" "FAIL" $_.Exception.Message
        Write-Host "[FAIL] Git diff --check - $($_.Exception.Message)" -ForegroundColor Red
    }
}

function Invoke-IntegrationChecks {
    if (-not $AllowLocalIntegration) {
        Add-Result "Integracion HTTP + PostgreSQL" "SKIP" "Usa -AllowLocalIntegration con una base local de pruebas."
        return
    }

    # Estas pruebas usan la API y PostgreSQL reales; crean cuentas y asignaturas temporales.
    Write-Warning "La integracion crea cuentas/cursos temporales y cambia roles. Usa solo API y PostgreSQL locales de prueba."
    # Recorre registro, permisos por rol/propiedad, rotacion y reutilizacion de refresh, logout y concurrencia.
    Invoke-PnpmCheck "HTTP + PostgreSQL: sesion, permisos y rotacion" @(
        "--filter", "@gestor/api", "exec", "node", "checks/session-flow.check.mjs"
    )
    # Comprueba validacion de registro/login y que JWT invalidos o con claims incorrectos sean rechazados.
    Invoke-PnpmCheck "HTTP: autenticacion y validacion JWT" @(
        "--filter", "@gestor/api", "exec", "node", "checks/auth-smoke.mjs"
    )
    # Compara las migraciones locales con las aplicadas en la base configurada.
    Invoke-PnpmCheck "Prisma: estado de migraciones locales" @(
        "--filter", "@gestor/api", "exec", "prisma", "migrate", "status"
    )
}

Push-Location $repoRoot
try {
    $commit = (& git rev-parse --short HEAD).Trim()
    $worktreeChanges = @(& git status --porcelain)
    $worktreeStatus = "con cambios sin commit"
    if ($worktreeChanges.Count -eq 0) {
        $worktreeStatus = "limpio"
    }
    Write-Host "Gestor GTA - commit $commit - worktree $worktreeStatus" -ForegroundColor White

    switch ($Section) {
        "all" {
            # Verifica que el schema Prisma sea valido antes de generar codigo.
            Invoke-PnpmCheck "Prisma: validar esquema" @(
                "--filter", "@gestor/api", "exec", "prisma", "validate"
            )
            # Genera el cliente tipado que consume la API a partir del schema Prisma.
            Invoke-PnpmCheck "Prisma: generar cliente" @(
                "--filter", "@gestor/api", "exec", "prisma", "generate"
            )
            # Ejecuta pruebas unitarias de servicios y reglas de negocio de la API.
            Invoke-PnpmCheck "API: pruebas unitarias" @(
                "--filter", "@gestor/api", "test"
            )
            # Valida configuracion JWT, secretos, tiempos y contratos de autenticacion.
            Invoke-PnpmCheck "API: configuracion y contratos de autenticacion" @(
                "--filter", "@gestor/api", "exec", "node", "--test", "checks/auth-settings.check.mjs"
            )
            # Busca problemas de estilo y patrones sospechosos en codigo y pruebas de la API.
            Invoke-PnpmCheck "API: lint" @(
                "--filter", "@gestor/api", "lint"
            )
            # Compila la API para detectar errores de tipos y compilacion.
            Invoke-PnpmCheck "API: build" @(
                "--filter", "@gestor/api", "build"
            )
            # Comprueba que los cambios no introduzcan errores de whitespace en Git.
            Invoke-DiffCheck
            # Ejecuta HTTP/DB solo si se autorizo explicitamente con -AllowLocalIntegration.
            Invoke-IntegrationChecks
        }
        "prisma" {
            # Revisa la validez del schema y genera el cliente Prisma, sin ejecutar migraciones.
            Invoke-PnpmCheck "Prisma: validar esquema" @(
                "--filter", "@gestor/api", "exec", "prisma", "validate"
            )
            Invoke-PnpmCheck "Prisma: generar cliente" @(
                "--filter", "@gestor/api", "exec", "prisma", "generate"
            )
        }
        "unit" {
            # Ejecuta unicamente las pruebas unitarias de la API.
            Invoke-PnpmCheck "API: pruebas unitarias" @(
                "--filter", "@gestor/api", "test"
            )
        }
        "config" {
            # Ejecuta las pruebas aisladas de configuracion y contratos de autenticacion.
            Invoke-PnpmCheck "API: configuracion y contratos de autenticacion" @(
                "--filter", "@gestor/api", "exec", "node", "--test", "checks/auth-settings.check.mjs"
            )
        }
        "quality" {
            # Ejecuta analisis estatico de estilo y patrones en la API.
            Invoke-PnpmCheck "API: lint" @(
                "--filter", "@gestor/api", "lint"
            )
            # Compila la API para detectar errores de tipos y compilacion.
            Invoke-PnpmCheck "API: build" @(
                "--filter", "@gestor/api", "build"
            )
            # Comprueba whitespace del diff actual.
            Invoke-DiffCheck
        }
        "integration" {
            if (-not $AllowLocalIntegration) {
                throw "La integracion modifica datos temporales. Repite con -AllowLocalIntegration y una base local de pruebas."
            }
            # Ejecuta los flujos HTTP y el estado de migraciones en servicios locales.
            Invoke-IntegrationChecks
        }
    }
} finally {
    Pop-Location
}

Write-Host "`n=== RESUMEN: $Section ===" -ForegroundColor Cyan
foreach ($result in $script:results) {
    $color = switch ($result.Status) {
        "PASS" { "Green" }
        "FAIL" { "Red" }
        default { "Yellow" }
    }
    $line = "[$($result.Status)] $($result.Name)"
    if ($result.Details) {
        $line += " - $($result.Details)"
    }
    Write-Host $line -ForegroundColor $color
}

$failed = @($script:results | Where-Object { $_.Status -eq "FAIL" }).Count
$passed = @($script:results | Where-Object { $_.Status -eq "PASS" }).Count
$skipped = @($script:results | Where-Object { $_.Status -eq "SKIP" }).Count
Write-Host "PASS: $passed | FAIL: $failed | SKIP: $skipped"

if ($failed -gt 0) {
    exit 1
}
