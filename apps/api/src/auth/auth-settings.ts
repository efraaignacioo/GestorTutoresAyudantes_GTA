export interface AuthSettings {
  secret: string;
  expiresIn: number;
  issuer: string;
  audience: string;
  refreshSecret: string;
  refreshExpiresIn: number;
  refreshAudience: string;
}

export const AUTH_SETTINGS = Symbol("AUTH_SETTINGS");

function readSecret(raw: string | undefined, key: string): string {
  if (
    !raw ||
    raw !== raw.trim() ||
    new TextEncoder().encode(raw).length < 32 ||
    /^PEGAR_AQUI/i.test(raw)
  ) {
    throw new Error(
      `${key} requiere un secreto aleatorio de al menos 32 bytes.`,
    );
  }
  return raw;
}

function readSeconds(
  raw: string,
  key: string,
  min: number,
  max: number,
): number {
  const value = Number(raw);
  if (
    !/^\d+$/.test(raw) ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(
      `${key} debe ser un entero entre ${min} y ${max} segundos.`,
    );
  }
  return value;
}

export function readAuthSettings(
  env: Record<string, string | undefined>,
): AuthSettings {
  const secret = readSecret(env.JWT_SECRET, "JWT_SECRET");
  const refreshSecret = readSecret(
    env.JWT_REFRESH_SECRET,
    "JWT_REFRESH_SECRET",
  );
  if (secret === refreshSecret) {
    throw new Error("JWT_SECRET y JWT_REFRESH_SECRET deben ser distintos.");
  }

  return {
    secret,
    expiresIn: readSeconds(
      env.JWT_EXPIRES_IN ?? "900",
      "JWT_EXPIRES_IN",
      30,
      3600,
    ),
    issuer: "gestor-tutores-api",
    audience: "gestor-tutores-web",
    refreshSecret,
    refreshExpiresIn: readSeconds(
      env.JWT_REFRESH_EXPIRES_IN ?? "1209600",
      "JWT_REFRESH_EXPIRES_IN",
      60,
      2592000,
    ),
    refreshAudience: "gestor-tutores-session",
  };
}
