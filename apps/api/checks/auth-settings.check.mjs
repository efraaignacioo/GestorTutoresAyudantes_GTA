import test from "node:test";
import assert from "node:assert/strict";
import { readAuthSettings } from "../src/auth/auth-settings.ts";
import {
  accessSubject,
  refreshClaims,
  subjectFromClaims,
} from "../src/auth/auth-user.ts";

const secret = "a".repeat(64); // Solo dato de prueba, nunca secreto del servidor.
const refreshSecret = "b".repeat(64);
const id = "3e8dbe3d-f82c-44ca-bf5c-e8c918a101c1";
const jti = "0c32544f-bcdf-468d-a4fe-381fb619bf7f";
const fid = "0073bdd9-9cd1-4687-91f5-aacdda539c36";
const exp = 2_000_000_000;
const env = { JWT_SECRET: secret, JWT_REFRESH_SECRET: refreshSecret };

test("exige un secreto y rechaza un secreto corto", () => {
  assert.throws(() => readAuthSettings({}));
  assert.throws(() => readAuthSettings({ JWT_SECRET: "corto" }));
});

test("aplica 900 segundos y fija emisor y audiencia", () => {
  const settings = readAuthSettings(env);
  assert.equal(settings.expiresIn, 900);
  assert.equal(settings.refreshExpiresIn, 1_209_600);
  assert.equal(settings.issuer, "gestor-tutores-api");
  assert.equal(settings.audience, "gestor-tutores-web");
  assert.notEqual(settings.audience, settings.refreshAudience);
});

test("requiere dos secretos aleatorios distintos de al menos 32 bytes", () => {
  for (const value of [undefined, "corto", "PEGAR_AQUI_SECRETO"]) {
    assert.throws(() =>
      readAuthSettings({ ...env, JWT_REFRESH_SECRET: value }),
    );
  }
  assert.throws(() => readAuthSettings({ ...env, JWT_REFRESH_SECRET: secret }));
  assert.throws(() => readAuthSettings({ ...env, JWT_SECRET: undefined }));
});

test("rechaza vigencias inválidas sin confundir NaN con un valor ausente", () => {
  for (const value of ["", "abc", "0", "29", "3601", "900s", "1.5", " 900 "]) {
    assert.throws(() => readAuthSettings({ ...env, JWT_EXPIRES_IN: value }));
  }
});

test("admite los límites de vigencia", () => {
  for (const value of ["30", "900", "3600"]) {
    assert.equal(
      readAuthSettings({ ...env, JWT_EXPIRES_IN: value }).expiresIn,
      Number(value),
    );
  }
});

test("valida por separado la vigencia del refresh", () => {
  for (const value of ["", "abc", "59", "2592001", " 1209600 "]) {
    assert.throws(() =>
      readAuthSettings({ ...env, JWT_REFRESH_EXPIRES_IN: value }),
    );
  }
  assert.equal(
    readAuthSettings({ ...env, JWT_REFRESH_EXPIRES_IN: "60" }).refreshExpiresIn,
    60,
  );
});

test("requiere sub UUID v4 y exp entero", () => {
  assert.equal(subjectFromClaims({ sub: id, exp }), id);
  for (const claims of [
    null,
    {},
    { sub: "otro", exp: 1 },
    { sub: id },
    { sub: id, exp: "2000000000" },
    { sub: id, exp: 1.5 },
  ]) {
    assert.equal(subjectFromClaims(claims), undefined);
  }
});

test("distingue access y refresh con los roles de GTA", () => {
  const access = { sub: id, jti, exp, kind: "access", role: "PROFESSOR" };
  const refresh = { sub: id, jti, fid, exp, kind: "refresh" };
  assert.equal(accessSubject(access), id);
  assert.equal(accessSubject(refresh), undefined);
  assert.equal(accessSubject({ ...access, role: "UNKNOWN" }), undefined);
  assert.deepEqual(refreshClaims(refresh), { sub: id, jti, fid, exp });
  assert.equal(refreshClaims(access), undefined);
  assert.equal(refreshClaims({ ...refresh, fid: "invalido" }), undefined);
});
