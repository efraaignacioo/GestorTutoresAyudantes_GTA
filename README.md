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

> **Nota:** `apps/api/.env.example` ya incluye un `JWT_SECRET` válido por defecto y configurado para entorno local. No necesitas modificar nada más.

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

## 🧪 Pruebas automatizables de API y calidad

El script PowerShell muestra cada verificación por separado, imprime un resumen
`PASS/FAIL/SKIP` e identifica el commit y si el árbol de trabajo tiene cambios.
No ejecuta pruebas de navegador ni del frontend.

```powershell
# Prisma, pruebas API, autenticación, lint y build de API
.\run-tests.ps1

# Ejecutar una sección específica: prisma, unit, config o quality
.\run-tests.ps1 -Section unit
.\run-tests.ps1 -Section config
```

La integración HTTP requiere la API y PostgreSQL locales. Crea cuentas y cursos
temporales y cambia roles; ejecútala solo con una base de datos local de pruebas:

```powershell
.\run-tests.ps1 -Section integration -AllowLocalIntegration
```

La integración incluye `checks/session-flow.check.mjs`,
`checks/auth-smoke.mjs` y el estado de las migraciones Prisma. Las pruebas web
automatizadas son independientes de este script:

```powershell
pnpm --filter @gestor/web test
```

Para validar el workspace completo, incluido el frontend:

```powershell
pnpm check
```
