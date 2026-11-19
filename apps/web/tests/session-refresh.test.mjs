import test from "node:test";
import assert from "node:assert/strict";
import { parseTokenPair } from "../src/auth/auth-contract.ts";
import {
  beginSession,
  dropSession,
  expireAccess,
  getSession,
  renewSession,
} from "../src/auth/session-store.ts";

const user = {
  sub: "3e8dbe3d-f82c-44ca-bf5c-e8c918a101c1",
  email: "a@example.test",
  name: null,
  role: "PROFESSOR",
};
const renewedUser = { ...user, role: "ADMIN" };
const pair = {
  access_token: "nuevo-access",
  refresh_token: "aaa.bbb.ccc",
  token_type: "Bearer",
  expires_in: 900,
  refresh_expires_in: 120,
};

test("valida el refresh y su vigencia junto al contrato de acceso", () => {
  assert.deepEqual(parseTokenPair(pair), pair);
  for (const bad of [
    { ...pair, refresh_token: undefined },
    { ...pair, refresh_expires_in: "120" },
    { ...pair, refresh_expires_in: 0 },
    { ...pair, refresh_token: "malformado" },
  ]) {
    assert.throws(() => parseTokenPair(bad));
  }
});

test("renueva tokens, identidad y rol sin aceptar un access antiguo", () => {
  const session = beginSession("access-viejo", user, 900, {
    token: "viejo",
    expiresIn: 120,
  });
  assert.equal(expireAccess(session.id, session.accessToken), true);
  assert.equal(getSession()?.expiresAt, 0);
  assert.equal(renewSession(session.id, "viejo", pair, renewedUser), true);
  assert.equal(getSession()?.id, session.id);
  assert.equal(getSession()?.accessToken, pair.access_token);
  assert.equal(getSession()?.refreshToken, pair.refresh_token);
  assert.equal(getSession()?.user.role, "ADMIN");
  assert.ok(getSession().refreshExpiresAt <= session.refreshExpiresAt);
  assert.equal(expireAccess(session.id, session.accessToken), false);
  assert.equal(renewSession(session.id, "viejo", pair, user), false);
  dropSession(session.id, "");
});

test("una respuesta tardía no reactiva una sesión cerrada ni altera otra", () => {
  const before = beginSession("access", user, 900, {
    token: "viejo",
    expiresIn: 120,
  });
  dropSession(before.id, "");
  assert.equal(renewSession(before.id, "viejo", pair, user), false);
  const after = beginSession("otro-access", user, 900, {
    token: "otro",
    expiresIn: 120,
  });
  assert.equal(renewSession(before.id, "viejo", pair, user), false);
  assert.equal(getSession()?.accessToken, "otro-access");
  dropSession(after.id, "");
});
