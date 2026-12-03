// Vencimiento real de access y refresh (Parte 5, §8.2 · rúbrica, criterio 2.5).
// Requiere una API iniciada con JWT_EXPIRES_IN=60 y JWT_REFRESH_EXPIRES_IN=60.
// test-all.ps1 la levanta en el puerto 3001 sin tocar apps/api/.env.
// Ejecutar a mano: $env:GESTOR_API_URL="http://localhost:3001"; node checks/expiry.check.mjs
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";

const base = new URL(process.env.GESTOR_API_URL ?? "http://localhost:3001");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname));
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const email = `vence.${randomUUID().replaceAll("-", "")}@example.test`;
const password = `Prueba-${randomUUID()}!`;

async function request(method, path, { token, body } = {}) {
  const response = await fetch(new URL(path, base), {
    method,
    headers: {
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  return { status: response.status, data: await response.json() };
}

function expect(label, result, status) {
  assert.equal(result.status, status, `${label}: HTTP ${result.status}`);
  console.log(`OK ${status} · ${label}`);
  return result.data;
}

await db.connect();
try {
  const pair = expect(
    "Registro con vigencias cortas",
    await request("POST", "/auth/signup", { body: { email, password } }),
    201,
  );
  assert.equal(pair.expires_in, 60, "La API debe correr con JWT_EXPIRES_IN=60");
  assert.equal(
    pair.refresh_expires_in,
    60,
    "La API debe correr con JWT_REFRESH_EXPIRES_IN=60",
  );
  console.log("OK · La API emite access y refresh de 60 segundos");
  expect(
    "Access vigente antes de vencer",
    await request("GET", "/auth/me", { token: pair.access_token }),
    200,
  );
  console.log("   Esperando 62 segundos a que venzan ambas credenciales...");
  await new Promise((resolve) => setTimeout(resolve, 62_000));
  expect(
    "Access vencido se rechaza",
    await request("GET", "/auth/me", { token: pair.access_token }),
    401,
  );
  expect(
    "Refresh vencido se rechaza",
    await request("POST", "/auth/refresh", {
      body: { refresh_token: pair.refresh_token },
    }),
    401,
  );
  console.log("Prueba de vencimiento aprobada.");
} finally {
  try {
    await db.query("DELETE FROM users WHERE email = $1", [email]);
  } finally {
    await db.end();
  }
}
