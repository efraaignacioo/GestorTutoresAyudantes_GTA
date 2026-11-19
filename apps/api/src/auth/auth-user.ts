import type { Role } from "../generated/prisma/client.js";

export interface AuthUser {
  sub: string;
  email: string;
  name: string | null;
  role: Role;
}

const uuidV4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuidV4(value: unknown): value is string {
  return typeof value === "string" && uuidV4.test(value);
}

export function subjectFromClaims(payload: unknown): string | undefined {
  if (typeof payload !== "object" || payload === null) return undefined;
  if (!("sub" in payload) || !isUuidV4(payload.sub)) return undefined;
  if (!("exp" in payload) || typeof payload.exp !== "number") return undefined;
  if (!Number.isSafeInteger(payload.exp) || payload.exp <= 0) return undefined;
  return payload.sub;
}

export function accessSubject(payload: unknown): string | undefined {
  if (typeof payload !== "object" || payload === null) return undefined;
  if (!("kind" in payload) || payload.kind !== "access") return undefined;
  if (!("jti" in payload) || !isUuidV4(payload.jti)) return undefined;
  if (
    !("role" in payload) ||
    (payload.role !== "ADMIN" &&
      payload.role !== "PROFESSOR" &&
      payload.role !== "ASSISTANT")
  ) {
    return undefined;
  }
  return subjectFromClaims(payload);
}

export function refreshClaims(payload: unknown) {
  if (typeof payload !== "object" || payload === null) return undefined;
  if (!("kind" in payload) || payload.kind !== "refresh") return undefined;
  if (!("jti" in payload) || !isUuidV4(payload.jti)) return undefined;
  if (!("fid" in payload) || !isUuidV4(payload.fid)) return undefined;
  if (!("exp" in payload) || typeof payload.exp !== "number") return undefined;
  if (!Number.isSafeInteger(payload.exp) || payload.exp <= 0) return undefined;
  const sub = subjectFromClaims(payload);
  if (!sub) return undefined;
  return { sub, jti: payload.jti, fid: payload.fid, exp: payload.exp };
}
