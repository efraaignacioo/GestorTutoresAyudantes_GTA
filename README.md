# Gestor de Tutores y Ayudantes (GTA)

Sistema de gestión docente, asignación de ramos y seguimiento de horas con autenticación JWT y PostgreSQL.

---

## 🚀 Requisitos previos

- **Node.js**: versión 24 LTS
- **pnpm**: versión 12 (`pnpm -v`)
- **Docker Desktop**: para ejecutar la base de datos PostgreSQL

---

## 🛠️ Puesta en marcha rápida (Guía paso a paso)

Si acabas de clonar el repositorio o hiciste `git pull`, sigue estos pasos desde la raíz del proyecto.

### 1. Variables de entorno (`.env`)

Copia los archivos de ejemplo de la base de datos, el backend y el frontend:

```powershell
Copy-Item infra/.env.example infra/.env
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env
```

La API necesita **dos secretos distintos** de al menos 32 bytes: `JWT_SECRET` para el access token y `JWT_REFRESH_SECRET` para el refresh token. Genera ambos y guárdalos en `apps/api/.env`:

```powershell
$s1 = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
$s2 = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
$envPath = (Resolve-Path apps/api/.env).Path
$lines = (Get-Content $envPath) -replace '^JWT_SECRET=.*', "JWT_SECRET=$s1" -replace '^JWT_REFRESH_SECRET=.*', "JWT_REFRESH_SECRET=$s2"
[IO.File]::WriteAllLines($envPath, $lines)
```

> **Nota:** los archivos `.env` reales no se suben al repositorio. Las vigencias se configuran en segundos con `JWT_EXPIRES_IN` (access, 900 por defecto) y `JWT_REFRESH_EXPIRES_IN` (refresh, 1209600 por defecto).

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

Instala las librerías con el lockfile, aplica las migraciones y genera el cliente de Prisma:

```powershell
pnpm install --frozen-lockfile
pnpm --filter @gestor/api exec prisma migrate deploy --config prisma7.config.ts
pnpm --filter @gestor/api exec prisma generate --config prisma7.config.ts
```

_(Opcional: si necesitas el docente de prueba):_

```powershell
pnpm --filter @gestor/api exec prisma db seed --config prisma7.config.ts
```

> **Si ya tenías la base creada:** la migración de refresh tokens se llama `20261119173219_refresh_tokens_table`. Si tu base la aplicó antes con el nombre `20261119181802_refresh_tokens` (mismo SQL), `prisma migrate status` mostrará una diferencia. Corrígelo una vez renombrando el registro:
>
> ```powershell
> "UPDATE _prisma_migrations SET migration_name = '20261119173219_refresh_tokens_table' WHERE migration_name = '20261119181802_refresh_tokens';" | docker compose --env-file infra/.env -f infra/compose.yaml exec -T db psql -U app -d gestor_tutores_ayudantes
> ```

---

### 4. Iniciar la aplicación

Abre dos terminales desde la raíz del proyecto:

- **Terminal 1 (Backend - NestJS):**

  ```powershell
  pnpm dev:api
  ```

  _Espera el mensaje: `Nest application successfully started` (corre en `http://localhost:3000`). La documentación Swagger queda en [http://localhost:3000/api/docs](http://localhost:3000/api/docs)._

- **Terminal 2 (Frontend - React + Vite):**
  ```powershell
  pnpm dev:web
  ```
  _Abre en tu navegador exactamente: [http://localhost:5173](http://localhost:5173)._

---

## ✅ Ejecutar todas las pruebas de una vez

`test-all.ps1` corre todas las pruebas del proyecto en orden. Muestra en tiempo real qué paso se está ejecutando y cada caso que va aprobando, y al final imprime un resumen por categoría con el commit evaluado.

```powershell
.\test-all.ps1                    # Todo (unos 2 minutos)
.\test-all.ps1 -SkipExpiry        # Sin la espera real de 62 s del vencimiento
.\test-all.ps1 -SkipIntegration   # Solo lo que no necesita la API
```

Si PowerShell bloquea la ejecución de scripts, úsalo así:

```powershell
powershell -ExecutionPolicy Bypass -File .\test-all.ps1
```

| Categoría   | Qué se ejecuta                                                                        |
| ----------- | ------------------------------------------------------------------------------------- |
| `[BD]`      | Prisma: validar el esquema, generar el cliente y revisar el estado de las migraciones |
| `[API]`     | Pruebas unitarias de la API y configuración de las credenciales                       |
| `[WEB]`     | Todas las pruebas del frontend                                                        |
| `[CALIDAD]` | Prettier, lint y build de la API y de la web, y `git diff --check`                    |
| `[HTTP]`    | Pruebas de integración contra la API y PostgreSQL                                     |

Antes de ejecutarlo:

- **Docker Desktop debe estar abierto.** El script levanta PostgreSQL si hace falta.
- **El puerto 3001 debe estar libre.** Ahí el script levanta una API temporal con access y refresh de 60 segundos, sin modificar `apps/api/.env`. La API del puerto 3000 puede estar corriendo o no: si no lo está, el script la inicia y la detiene al terminar.
- **Espera un minuto entre ejecuciones.** Las rutas de autenticación aceptan 10 solicitudes por minuto y repetirlo de inmediato puede devolver 429.

Las pruebas de integración crean cuentas temporales `@example.test` y las eliminan al terminar. El script termina con código 1 si algún paso falla.

---

## 🧪 Archivos de prueba

También puedes ejecutar cada grupo por separado desde la raíz del proyecto.

### Pruebas de la API (no necesitan la API corriendo)

| Archivo                                     | Qué comprueba                                                                                       |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `apps/api/test/assistants.service.spec.ts`  | Módulo de ayudantes: tope de horas, hash de contraseñas, permisos entre docentes y ayudantes        |
| `apps/api/test/create-time-log.dto.spec.ts` | Validación del registro de horas: fecha, horas, descripción y UUID                                  |
| `apps/api/checks/auth-settings.check.mjs`   | Configuración de las dos credenciales: secretos distintos y largos, vigencias y forma de los claims |

```powershell
pnpm --filter @gestor/api test
pnpm --filter @gestor/api exec node --test checks/auth-settings.check.mjs
```

### Pruebas del frontend

| Archivo                                      | Qué comprueba                                                                                                               |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/tests/api-renewal.test.mjs`        | Renovación automática: dos 401 comparten un solo refresh, 429, 403, reintento único, respuestas tardías, caché y paginación |
| `apps/web/tests/auth-contract.test.mjs`      | Identidad, roles, par de tokens y política de contraseñas                                                                   |
| `apps/web/tests/session-refresh.test.mjs`    | Renovación de la sesión local y descarte de respuestas tardías                                                              |
| `apps/web/tests/course-contract.test.mjs`    | Contrato de asignaturas y normalización del formulario                                                                      |
| `apps/web/tests/course-form.test.mjs`        | Edición parcial: el PATCH envía solo los campos modificados                                                                 |
| `apps/web/tests/assistant-contract.test.mjs` | Contrato del módulo de ayudantes, asignaciones y horas                                                                      |

```powershell
pnpm --filter @gestor/web test
```

### Pruebas de integración (necesitan la API y PostgreSQL)

Con la API corriendo en el puerto 3000 (`pnpm dev:api`):

| Archivo                                  | Qué comprueba                                                                                                               |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/checks/session-flow.check.mjs` | Registro, login, rotación y reutilización de refresh, renovaciones simultáneas, logout, roles y propiedad                   |
| `apps/api/checks/auth-smoke.mjs`         | Tokens alterados, vencidos o de otra audiencia, y aislamiento de asignaturas por docente                                    |
| `apps/api/checks/rubric.check.mjs`       | Esquema de `refresh_tokens`, credenciales manipuladas o firmadas con el secreto equivocado, y operaciones ajenas como ADMIN |

```powershell
pnpm --filter @gestor/api exec node checks/session-flow.check.mjs
pnpm --filter @gestor/api exec node checks/auth-smoke.mjs
pnpm --filter @gestor/api exec node checks/rubric.check.mjs
```

`apps/api/checks/expiry.check.mjs` comprueba el vencimiento real: espera 62 segundos y verifica que access y refresh se rechacen. Necesita una API con vigencias de 60 segundos. En una terminal:

```powershell
cd apps/api
$env:PORT = "3001"; $env:JWT_EXPIRES_IN = "60"; $env:JWT_REFRESH_EXPIRES_IN = "60"; node dist/main.js
```

Y en otra terminal, desde la raíz:

```powershell
$env:GESTOR_API_URL = "http://localhost:3001"; pnpm --filter @gestor/api exec node checks/expiry.check.mjs
```

> La API de `node dist/main.js` requiere haber compilado antes con `pnpm --filter @gestor/api build`.

### Calidad de código

```powershell
pnpm format:check
pnpm lint
pnpm build
git diff --check
```

También está disponible `run-tests.ps1`, que agrupa Prisma, las pruebas de la API, el lint y el build de la API:

```powershell
.\run-tests.ps1
.\run-tests.ps1 -Section integration -AllowLocalIntegration
```
