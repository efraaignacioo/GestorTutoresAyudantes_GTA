// Comprobaciones de la rúbrica de la Evaluación 3 que no cubren session-flow ni
// auth-smoke: esquema persistido (criterio 1), credenciales falsificadas o
// vencidas (criterios 1.3 y 2.5) y operaciones ajenas de ADMIN (criterio 3.4).
// Requiere la API local y PostgreSQL. Crea cuentas @example.test y las elimina.
// Ejecutar: pnpm --filter @gestor/api exec node checks/rubric.check.mjs
import "dotenv/config";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import pg from "pg";
import { readAuthSettings } from "../src/auth/auth-settings.ts";

const local = new Set(["localhost", "127.0.0.1", "[::1]"]);
const base = new URL(process.env.GESTOR_API_URL ?? "http://localhost:3000");
assert.ok(local.has(base.hostname) && base.protocol === "http:");
const dbUrl = new URL(process.env.DATABASE_URL ?? "");
assert.ok(local.has(dbUrl.hostname));
const settings = readAuthSettings(process.env);
const db = new pg.Client({
  connectionString: dbUrl.href,
  connectionTimeoutMillis: 5000,
});

const suffix = randomUUID();
const emailA = `rubrica.a.${suffix}@example.test`;
const emailB = `rubrica.b.${suffix}@example.test`;
const password = `Prueba-${randomUUID()}!`;

async function request(method, path, { token, body } = {}) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(new URL(path, base), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  return { status: response.status, data: await response.json() };
}

async function check(label, status, method, path, options) {
  const result = await request(method, path, options);
  assert.equal(result.status, status, `${label}: HTTP ${result.status}`);
  console.log(`OK ${status} · ${label}`);
  return result.data;
}

function ok(label, condition) {
  assert.ok(condition, label);
  console.log(`OK · ${label}`);
}

function claims(token) {
  return JSON.parse(
    Buffer.from(token.split(".")[1], "base64url").toString("utf8"),
  );
}

// Firma un JWT HS256 con el secreto indicado, para construir credenciales
// falsificadas a partir de claims reales.
function sign(payload, secret) {
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  ).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret)
    .update(`${header}.${body}`)
    .digest("base64url");
  return `${header}.${body}.${signature}`;
}

await db.connect();
try {
  // ----------------------------------------------------- Criterio 1: esquema
  const columns = await db.query(
    `SELECT column_name, data_type, character_maximum_length, is_nullable
       FROM information_schema.columns WHERE table_name = 'refresh_tokens'`,
  );
  const col = Object.fromEntries(columns.rows.map((r) => [r.column_name, r]));
  ok("La tabla refresh_tokens existe", columns.rowCount > 0);
  for (const name of ["id", "familyId", "userId", "replacedByTokenId"]) {
    ok(`refresh_tokens.${name} es UUID`, col[name]?.data_type === "uuid");
  }
  ok(
    "Se guarda el hash del refresh (tokenHash varchar(64)), no el token",
    col.tokenHash?.character_maximum_length === 64 && !col.token,
  );
  ok(
    "Registra vigencia (expiresAt)",
    col.expiresAt?.data_type.startsWith("timestamp"),
  );
  ok("Registra revocación (revoked)", col.revoked?.data_type === "boolean");
  ok(
    "El enlace al reemplazo es opcional",
    col.replacedByTokenId?.is_nullable === "YES",
  );
  const fk = await db.query(
    `SELECT confdeltype FROM pg_constraint
      WHERE conrelid = 'refresh_tokens'::regclass AND contype = 'f'`,
  );
  ok(
    "refresh_tokens.userId tiene FK a users con borrado en cascada",
    fk.rows.some((r) => r.confdeltype === "c"),
  );
  const roles = await db.query(
    `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'Role'`,
  );
  ok(
    "El enum Role tiene ADMIN, PROFESSOR y ASSISTANT",
    ["ADMIN", "PROFESSOR", "ASSISTANT"].every((r) =>
      roles.rows.some((x) => x.enumlabel === r),
    ),
  );
  const ids = await db.query(
    `SELECT table_name, column_name FROM information_schema.columns
      WHERE (table_name, column_name) IN (('users','id'),('courses','id'),('courses','professorId'))
        AND data_type = 'uuid'`,
  );
  ok(
    "users.id, courses.id y courses.professorId se conservan como UUID",
    ids.rowCount === 3,
  );
  const invalid = await db.query(
    `SELECT count(*)::int AS n FROM refresh_tokens WHERE "tokenHash" !~ '^[a-f0-9]{64}$'`,
  );
  ok(
    "Todas las filas guardan un hash SHA-256 en hexadecimal",
    invalid.rows[0].n === 0,
  );
  ok(
    "Access y refresh usan secretos distintos",
    settings.secret !== settings.refreshSecret,
  );
  ok(
    "Access y refresh usan audiencias distintas",
    settings.audience !== settings.refreshAudience,
  );

  // ------------------------------------- Criterios 1.3 y 2.5: credenciales
  const a = await check(
    "Registro de la cuenta A",
    201,
    "POST",
    "/auth/signup",
    {
      body: { email: emailA, password },
    },
  );
  const real = claims(a.refresh_token);
  const now = Math.floor(Date.now() / 1000);
  const refreshClaims = {
    sub: real.sub,
    kind: "refresh",
    fid: real.fid,
    jti: real.jti,
    exp: real.exp,
    iat: now,
    iss: settings.issuer,
    aud: settings.refreshAudience,
  };
  const parts = a.refresh_token.split(".");
  const tampered = `${parts[0]}.${parts[1]}.${parts[2][0] === "a" ? "b" : "a"}${parts[2].slice(1)}`;
  await check("Refresh con firma alterada", 401, "POST", "/auth/refresh", {
    body: { refresh_token: tampered },
  });
  await check(
    "Refresh con la audiencia del access",
    401,
    "POST",
    "/auth/refresh",
    {
      body: {
        refresh_token: sign(
          { ...refreshClaims, aud: settings.audience },
          settings.refreshSecret,
        ),
      },
    },
  );
  await check(
    "Refresh firmado con el secreto del access",
    401,
    "POST",
    "/auth/refresh",
    {
      body: { refresh_token: sign(refreshClaims, settings.secret) },
    },
  );
  await check(
    "Refresh vencido (firma válida, exp en el pasado)",
    401,
    "POST",
    "/auth/refresh",
    {
      body: {
        refresh_token: sign(
          { ...refreshClaims, exp: now - 60 },
          settings.refreshSecret,
        ),
      },
    },
  );
  await check("Logout con un refresh vencido", 401, "POST", "/auth/logout", {
    body: {
      refresh_token: sign(
        { ...refreshClaims, exp: now - 60 },
        settings.refreshSecret,
      ),
    },
  });
  await check(
    "Refresh bien firmado pero no emitido por la API (su hash no coincide)",
    401,
    "POST",
    "/auth/refresh",
    {
      body: {
        refresh_token: sign(
          { ...refreshClaims, iat: now - 1 },
          settings.refreshSecret,
        ),
      },
    },
  );
  const accessClaims = claims(a.access_token);
  await check(
    "Access firmado con el secreto del refresh",
    401,
    "GET",
    "/auth/me",
    {
      token: sign(accessClaims, settings.refreshSecret),
    },
  );
  await check(
    "Access vencido (firma válida, exp en el pasado)",
    401,
    "GET",
    "/auth/me",
    {
      token: sign({ ...accessClaims, exp: now - 60 }, settings.secret),
    },
  );
  await check(
    "El refresh auténtico sigue funcionando",
    200,
    "POST",
    "/auth/refresh",
    {
      body: { refresh_token: a.refresh_token },
    },
  );

  // ---------------------------------------- Criterio 3.4: ajenos como ADMIN
  const course = await check("A crea una asignatura", 201, "POST", "/courses", {
    token: a.access_token,
    body: {
      code: `RB-${suffix.slice(0, 6)}`.toUpperCase(),
      name: "Asignatura de A",
      term: "2026-2",
    },
  });
  const b = await check(
    "Registro de la cuenta B",
    201,
    "POST",
    "/auth/signup",
    {
      body: { email: emailB, password },
    },
  );
  const promote = await db.query(
    "UPDATE users SET role = 'ADMIN' WHERE email = $1",
    [emailB],
  );
  assert.equal(promote.rowCount, 1);
  await check(
    "B como ADMIN ve el listado global",
    200,
    "GET",
    "/courses/admin/all?skip=0&take=20",
    {
      token: b.access_token,
    },
  );
  await check(
    "ADMIN no consulta por UUID una asignatura ajena",
    404,
    "GET",
    `/courses/${course.id}`,
    {
      token: b.access_token,
    },
  );
  await check(
    "ADMIN no edita una asignatura ajena",
    404,
    "PATCH",
    `/courses/${course.id}`,
    {
      token: b.access_token,
      body: { name: "Intento de ADMIN" },
    },
  );
  await check(
    "ADMIN no elimina una asignatura ajena",
    404,
    "DELETE",
    `/courses/${course.id}`,
    {
      token: b.access_token,
    },
  );
  const intact = await check(
    "A sigue viendo su asignatura",
    200,
    "GET",
    `/courses/${course.id}`,
    {
      token: a.access_token,
    },
  );
  ok("La asignatura de A quedó intacta", intact.name === "Asignatura de A");
  await check(
    "Una cuenta nueva no puede autopromoverse por el registro",
    400,
    "POST",
    "/auth/signup",
    {
      body: {
        email: `rubrica.c.${suffix}@example.test`,
        password,
        role: "ADMIN",
      },
    },
  );

  console.log("Comprobaciones de la rúbrica aprobadas.");
} finally {
  try {
    await db.query(
      `DELETE FROM courses WHERE "professorId" IN (SELECT id FROM users WHERE email = ANY($1::text[]))`,
      [[emailA, emailB]],
    );
    await db.query("DELETE FROM users WHERE email = ANY($1::text[])", [
      [emailA, emailB],
    ]);
  } finally {
    await db.end();
  }
}
