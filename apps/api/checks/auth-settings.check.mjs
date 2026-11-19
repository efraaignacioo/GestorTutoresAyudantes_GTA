import test from "node:test";
import assert from "node:assert/strict";
import { readAuthSettings } from "../src/auth/auth-settings.ts";
import {
  accessSubject,
  refreshClaims,
  subjectFromClaims,
} from "../src/auth/auth-user.ts";

// Valores fijos solo para estas comprobaciones, nunca secretos del servidor.
const env = { JWT_SECRET: "a".repeat(64), JWT_REFRESH_SECRET: "b".repeat(64) };
const sub = "3e8dbe3d-f82c-44ca-bf5c-e8c918a101c1";
const jti = "0c32544f-bcdf-468d-a4fe-381fb619bf7f";
const fid = "0073bdd9-9cd1-4687-91f5-aacdda539c36";
const exp = 2_000_000_000;

test("valida los valores predeterminados", () => {
  const config = readAuthSettings(env);
  assert.equal(config.expiresIn, 900);
  assert.equal(config.refreshExpiresIn, 1_209_600);
  assert.notEqual(config.audience, config.refreshAudience);
});

test("exige dos secretos distintos y largos", () => {
  for (const bad of [
    undefined,
    "corto",
    "PEGAR_AQUI_EL_RESULTADO_ALEATORIO",
    env.JWT_SECRET,
  ]) {
    assert.throws(() => readAuthSettings({ ...env, JWT_REFRESH_SECRET: bad }));
  }
  assert.throws(() => readAuthSettings({ ...env, JWT_SECRET: undefined }));
});

test("acota vigencias enteras por separado", () => {
  const config = readAuthSettings({
    ...env,
    JWT_EXPIRES_IN: "60",
    JWT_REFRESH_EXPIRES_IN: "61",
  });
  assert.equal(config.expiresIn, 60);
  assert.equal(config.refreshExpiresIn, 61);
  for (const bad of ["", "30", "2.5", "NaN", "2592001"]) {
    assert.throws(() =>
      readAuthSettings({ ...env, JWT_REFRESH_EXPIRES_IN: bad }),
    );
  }
  for (const bad of ["59", "3601", " 900", "15m"]) {
    assert.throws(() => readAuthSettings({ ...env, JWT_EXPIRES_IN: bad }));
  }
});

test("rechaza una identidad con UUID o exp inválidos", () => {
  assert.equal(subjectFromClaims({ sub, exp }), sub);
  assert.equal(subjectFromClaims({ sub: "otro", exp }), undefined);
  assert.equal(subjectFromClaims({ sub, exp: "2000000000" }), undefined);
  assert.equal(subjectFromClaims({ sub }), undefined);
});

test("distingue access y refresh por su forma", () => {
  const access = { sub, jti, exp, kind: "access", role: "PROFESSOR" };
  const refresh = { sub, jti, fid, exp, kind: "refresh" };
  assert.equal(accessSubject(access), sub);
  assert.equal(accessSubject({ ...access, role: "ADMIN" }), sub);
  assert.equal(accessSubject({ ...access, role: "ASSISTANT" }), sub);
  assert.equal(accessSubject(refresh), undefined);
  assert.equal(accessSubject({ ...access, role: "OTRO" }), undefined);
  assert.deepEqual(refreshClaims(refresh), { sub, jti, fid, exp });
  assert.equal(refreshClaims(access), undefined);
  assert.equal(refreshClaims({ ...refresh, fid: "invalido" }), undefined);
});
