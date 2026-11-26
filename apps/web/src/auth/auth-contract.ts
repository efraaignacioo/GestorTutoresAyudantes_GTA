export type Role = "ADMIN" | "PROFESSOR" | "ASSISTANT";

export const ROLES: readonly Role[] = ["ADMIN", "PROFESSOR", "ASSISTANT"];

export const roleLabels: Record<Role, string> = {
  ADMIN: "Administración",
  PROFESSOR: "Docente",
  ASSISTANT: "Ayudante",
};

export interface AuthUser {
  sub: string;
  email: string;
  name: string | null;
  role: Role;
}

export interface TokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as string[]).includes(value);
}

export function parseToken(value: unknown): TokenResponse {
  if (
    !isRecord(value) ||
    typeof value.access_token !== "string" ||
    value.access_token.length === 0 ||
    value.token_type !== "Bearer" ||
    typeof value.expires_in !== "number" ||
    !Number.isSafeInteger(value.expires_in) ||
    value.expires_in < 60 ||
    value.expires_in > 3600
  ) {
    throw new Error("La API devolvió una respuesta de acceso incompatible.");
  }
  return {
    access_token: value.access_token,
    token_type: "Bearer",
    expires_in: value.expires_in,
  };
}

// Exige el rol exacto que devuelve NestJS: un rol ausente o desconocido es un
// problema de integración y no se interpreta como un rol por defecto.
export function parseMe(value: unknown): AuthUser {
  const uuidV4 =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (
    !isRecord(value) ||
    typeof value.sub !== "string" ||
    !uuidV4.test(value.sub) ||
    typeof value.email !== "string" ||
    value.email.length === 0 ||
    !(value.name === null || typeof value.name === "string") ||
    !isRole(value.role)
  ) {
    throw new Error("La API devolvió una identidad incompatible.");
  }
  return {
    sub: value.sub,
    email: value.email,
    name: value.name,
    role: value.role,
  };
}

export function validatePassword(password: string, signup: boolean): void {
  const characters = Array.from(password).length;
  const bytes = new TextEncoder().encode(password).length;
  if (characters < (signup ? 15 : 1) || characters > 72 || bytes > 72) {
    throw new Error(
      signup
        ? "La contraseña necesita al menos 15 caracteres y como máximo 72 bytes UTF-8."
        : "La contraseña debe contener entre 1 y 72 bytes UTF-8.",
    );
  }
}

export interface TokenPair extends TokenResponse {
  refresh_token: string;
  refresh_expires_in: number;
}

export function parseTokenPair(value: unknown): TokenPair {
  const access = parseToken(value);
  if (
    !isRecord(value) ||
    typeof value.refresh_token !== "string" ||
    value.refresh_token.length > 2048 ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(
      value.refresh_token,
    ) ||
    typeof value.refresh_expires_in !== "number" ||
    !Number.isSafeInteger(value.refresh_expires_in) ||
    value.refresh_expires_in < 1 ||
    value.refresh_expires_in > 2592000
  ) {
    throw new Error("La API devolvió un par de tokens incompatible.");
  }
  return {
    ...access,
    refresh_token: value.refresh_token,
    refresh_expires_in: value.refresh_expires_in,
  };
}
