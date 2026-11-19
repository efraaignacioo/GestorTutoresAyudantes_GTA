# Gestor de Tutores y Ayudantes (GTA)

Sistema de gestión docente, asignación de ramos y seguimiento de horas con autenticación JWT y PostgreSQL.

---

## 🚀 Requisitos previos

- **Node.js**: versión 24 LTS
- **pnpm**: versión 12 (`pnpm -v`)
- **Docker Desktop**: para ejecutar la base de datos PostgreSQL

---

## 🛠️ Puesta en marcha rápida (Guía paso a paso)

Si acabas de clonar el repositorio o hiciste `git pull`, sigue estos pasos para dejar todo funcionando a la primera:

### 1. Variables de entorno (`.env`)

Copia los archivos de ejemplo para el backend y para el frontend:

```powershell
# En la raíz del proyecto:
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env
```

> `JWT_SECRET` del archivo de ejemplo es solo para desarrollo local. La renovación de sesión también necesita un `JWT_REFRESH_SECRET` aleatorio y distinto. Después de copiar `.env.example`, genera y guarda uno sin mostrarlo:

```powershell
$path = 'apps/api/.env'
$secret = node -p "require('node:crypto').randomBytes(32).toString('hex')"
$content = Get-Content $path -Raw
$content = $content -replace '(?m)^JWT_REFRESH_SECRET=.*$', "JWT_REFRESH_SECRET=$secret"
Set-Content -Path $path -Value $content -NoNewline -Encoding utf8
$secret = $null
```

Para comprobar rápidamente la renovación desde el navegador, cambia temporalmente `JWT_EXPIRES_IN=30` en `apps/api/.env`, reinicia la API, inicia sesión y espera 30 segundos antes de pulsar **Renovar sesión**. Mantén `JWT_REFRESH_EXPIRES_IN` en su valor normal. Al terminar la prueba, restaura `JWT_EXPIRES_IN=900` y reinicia la API.

---

### 2. Levantar la Base de Datos con Docker

Enciende el contenedor de PostgreSQL:

```powershell
docker compose --env-file infra/.env -f infra/compose.yaml up -d db
```

Para verificar que el contenedor esté corriendo (_healthy_):

```powershell
docker compose --env-file infra/.env -f infra/compose.yaml ps
```

---

### 3. Instalar dependencias y preparar Prisma

Instala las librerías del proyecto y genera el cliente de Prisma:

```powershell
pnpm install
pnpm --filter @gestor/api exec prisma generate
```

_(Opcional: si es tu primera vez levantando la base de datos o necesitas el docente de prueba):_

```powershell
pnpm --filter @gestor/api exec prisma migrate deploy
pnpm --filter @gestor/api exec prisma db seed
```

---

### 4. Iniciar la aplicación

Abre dos terminales desde la raíz del proyecto:

- **Terminal 1 (Backend - NestJS):**

  ```powershell
  pnpm dev:api
  ```

  _Espera el mensaje: `Nest application successfully started` (corre en `http://localhost:3000`)._

- **Terminal 2 (Frontend - React + Vite):**
  ```powershell
  pnpm dev:web
  ```
  _Abre en tu navegador exactamente: [http://localhost:5173](http://localhost:5173)._

---

## 🔐 Sesión y permisos

Registro e inicio de sesión entregan un token de acceso y uno de renovación. El acceso vence a los 15 minutos; el refresh tiene una vigencia absoluta de 14 días, se rota al renovar y se revoca al cerrar sesión. El frontend conserva ambos solo en memoria de la pestaña; recargar requiere iniciar sesión otra vez.

- **ADMIN:** acceso a cursos, ayudantes, asignaciones y revisión de horas.
- **PROFESSOR:** administra sus cursos y ayudantes asociados; puede aprobar o rechazar sus registros de horas.
- **ASSISTANT:** consulta sus asignaciones y registra horas solo en asignaciones activas propias.

La revisión de horas se realiza con `PATCH /assistants/:id/assignments/:assignmentId/time-logs/:timeLogId/review`. Los cambios de roles se resuelven desde una operación administrativa confiable; no hay una ruta pública para elevar privilegios.

---

## 🧪 Pruebas y verificación de calidad

- **Script de pruebas E2E / API en PowerShell (Positivas y Negativas):**
  _(Con la API y Docker corriendo en otra terminal):_

  ```powershell
  .\run-tests.ps1
  ```

- **Pruebas de contrato y sesión del frontend:**

  ```powershell
  pnpm --filter @gestor/web test
  ```

- **Pruebas de configuración del backend (8 pruebas):**

  ```powershell
  pnpm --filter @gestor/api exec node --test checks/auth-settings.check.mjs
  ```

- **Smoke test de integración con roles y sesión (57 comprobaciones HTTP):**
  _(Con la API y Docker corriendo):_

  ```powershell
  pnpm --filter @gestor/api exec node checks/auth-smoke.mjs
  ```

- **Chequeo de formato y linter:**
  ```powershell
  pnpm format:check
  pnpm lint
  ```
