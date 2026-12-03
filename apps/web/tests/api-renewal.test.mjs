// Renovación automática compartida y reintentos del cliente HTTP (Parte 6, §4.2).
// Rúbrica: criterio 5 (renovación y reintentos), 4.5 (aislamiento) y 7.3 (paginación).
// Las peticiones no salen a la red: cada instancia de Axios usa un adaptador
// de prueba que simula las respuestas de la API.
import test from "node:test";
import assert from "node:assert/strict";
import { AxiosError, CanceledError } from "axios";

process.env.VITE_API_URL = "http://api.test";
const { api, authApi } = await import("../src/api.ts");
const { beginSession, dropSession, getSession, getSnapshot } =
  await import("../src/auth/session-store.ts");
const { closeSession, openSession } =
  await import("../src/auth/session-lifecycle.ts");
const { queryClient } = await import("../src/query-client.ts");
const { listCourses } = await import("../src/courses/courses.api.ts");

const user = {
  sub: "3e8dbe3d-f82c-44ca-bf5c-e8c918a101c1",
  email: "a@example.test",
  name: null,
  role: "PROFESSOR",
};
const newPair = {
  access_token: "access-nuevo",
  refresh_token: "nuevo.refresh.token",
  token_type: "Bearer",
  expires_in: 900,
  refresh_expires_in: 600,
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function reply(config, status, data) {
  const response = {
    data,
    status,
    statusText: String(status),
    headers: {},
    config,
    request: {},
  };
  if (status >= 400) {
    throw new AxiosError(
      `HTTP ${status}`,
      "ERR_BAD_RESPONSE",
      config,
      {},
      response,
    );
  }
  return response;
}

// Registra cada llamada y responde según el access que lleva la petición.
function fakeApi({
  refreshStatus = 200,
  validAccess = "access-nuevo",
  refreshDelay = 20,
} = {}) {
  const calls = { api: [], refresh: 0, logout: 0 };
  api.defaults.adapter = async (config) => {
    const auth = config.headers.get("Authorization");
    calls.api.push(`${config.method.toUpperCase()} ${config.url} ${auth}`);
    if (auth === `Bearer ${validAccess}`) return reply(config, 200, []);
    return reply(config, 401, { message: "Unauthorized" });
  };
  authApi.defaults.adapter = async (config) => {
    if (config.url === "/auth/refresh") {
      calls.refresh += 1;
      await wait(refreshDelay);
      return reply(config, refreshStatus, refreshStatus === 200 ? newPair : {});
    }
    if (config.url === "/auth/logout") {
      calls.logout += 1;
      return reply(config, 200, { ok: true });
    }
    return reply(config, 401, { message: "Credenciales inválidas." });
  };
  return calls;
}

function start(access = "access-viejo") {
  return beginSession(access, user, 900, {
    token: "viejo.refresh.token",
    expiresIn: 600,
  });
}

test("dos lecturas con access vencido comparten un solo refresh y se repiten una vez", async () => {
  const calls = fakeApi();
  const session = start();
  const results = await Promise.all([api.get("/auth/me"), api.get("/courses")]);
  assert.equal(calls.refresh, 1, "debe existir una sola renovación");
  assert.deepEqual(
    results.map((r) => r.status),
    [200, 200],
  );
  assert.equal(calls.api.length, 4, "dos 401 y dos repeticiones");
  assert.equal(calls.api.filter((c) => c.endsWith("access-viejo")).length, 2);
  assert.equal(calls.api.filter((c) => c.endsWith("access-nuevo")).length, 2);
  assert.equal(
    getSession()?.id,
    session.id,
    "la renovación conserva la sesión",
  );
  assert.equal(getSession()?.accessToken, "access-nuevo");
  dropSession(session.id, "");
});

test("un 401 de login queda fuera de la renovación", async () => {
  const calls = fakeApi();
  await assert.rejects(
    authApi.post("/auth/login", { email: "a@example.test", password: "x" }),
    (error) => error.response?.status === 401,
  );
  assert.equal(calls.refresh, 0);
});

test("un 403 de permisos no dispara la renovación ni cierra la sesión", async () => {
  const calls = fakeApi();
  api.defaults.adapter = async (config) =>
    reply(config, 403, { message: "Forbidden" });
  const session = start();
  await assert.rejects(
    api.get("/courses/admin/all"),
    (e) => e.response?.status === 403,
  );
  assert.equal(calls.refresh, 0);
  assert.equal(getSession()?.id, session.id);
  dropSession(session.id, "");
});

test("un 429 al renovar conserva la sesión local", async () => {
  const calls = fakeApi({ refreshStatus: 429 });
  const session = start();
  await assert.rejects(api.get("/courses"));
  assert.equal(calls.refresh, 1);
  assert.equal(getSession()?.id, session.id, "la sesión sigue abierta");
  assert.equal(getSession()?.accessToken, "access-viejo");
  dropSession(session.id, "");
});

test("un refresh rechazado con 401 cierra la sesión y avisa", async () => {
  fakeApi({ refreshStatus: 401 });
  start();
  await assert.rejects(api.get("/courses"));
  assert.equal(getSession(), null);
  assert.match(getSnapshot().message, /ya no se puede renovar/);
});

test("un resultado incierto de la rotación pide volver a entrar", async () => {
  fakeApi({ refreshStatus: 500 });
  start();
  await assert.rejects(api.get("/courses"));
  assert.equal(getSession(), null);
  assert.match(getSnapshot().message, /No se pudo confirmar la renovación/);
});

test("si el access renovado también recibe 401, no se reintenta en bucle", async () => {
  const calls = fakeApi({ validAccess: "ninguno" });
  start();
  await assert.rejects(api.get("/courses"), (e) => e.response?.status === 401);
  assert.equal(calls.refresh, 1, "una sola renovación");
  assert.equal(
    calls.api.length,
    2,
    "la petición original y un único reintento",
  );
  assert.equal(getSession(), null);
  assert.match(getSnapshot().message, /rechazó el acceso renovado/);
});

test("una respuesta 401 de una sesión anterior se descarta sin renovar", async () => {
  const calls = fakeApi();
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  api.defaults.adapter = async (config) => {
    calls.api.push(config.url);
    await gate;
    return reply(config, 401, { message: "Unauthorized" });
  };
  const sessionA = start();
  const pending = api.get("/courses");
  await wait(5);
  dropSession(sessionA.id, "");
  const sessionB = start("access-de-b");
  release();
  await assert.rejects(pending, (error) => error instanceof CanceledError);
  assert.equal(calls.refresh, 0);
  assert.equal(getSession()?.id, sessionB.id, "la sesión de B no se altera");
  dropSession(sessionB.id, "");
});

test("abrir y cerrar sesión eliminan la caché privada de la cuenta anterior", () => {
  fakeApi();
  const a = openSession("access-a", user, 900, {
    token: "a.a.a",
    expiresIn: 600,
  });
  queryClient.setQueryData(
    ["courses", user.sub, a.id, "mine"],
    [{ id: "de-a" }],
  );
  assert.equal(queryClient.getQueryCache().getAll().length, 1);
  closeSession(a.id);
  assert.equal(
    queryClient.getQueryCache().getAll().length,
    0,
    "cerrar limpia la caché",
  );
  queryClient.setQueryData(["residuo"], [1]);
  const b = openSession(
    "access-b",
    { ...user, sub: "0c32544f-bcdf-468d-a4fe-381fb619bf7f" },
    900,
    {
      token: "b.b.b",
      expiresIn: 600,
    },
  );
  assert.equal(
    queryClient.getQueryCache().getAll().length,
    0,
    "abrir otra cuenta parte sin caché",
  );
  closeSession(b.id);
});

test("los listados paginan con skip y take en la vista propia y en la ADMIN", async () => {
  const seen = [];
  api.defaults.adapter = async (config) => {
    seen.push(
      `${config.url}?skip=${config.params.skip}&take=${config.params.take}`,
    );
    return reply(config, 200, []);
  };
  const session = start("access-nuevo");
  assert.deepEqual(await listCourses("mine", 20, 20), []);
  assert.deepEqual(await listCourses("admin", 0, 20), []);
  assert.deepEqual(seen, [
    "/courses?skip=20&take=20",
    "/courses/admin/all?skip=0&take=20",
  ]);
  dropSession(session.id, "");
});
