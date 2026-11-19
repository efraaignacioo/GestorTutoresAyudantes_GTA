import type { AuthUser, TokenPair } from "./auth-contract.ts";

export interface RefreshCredential {
  readonly token: string;
  readonly expiresIn: number;
}

export interface Session {
  readonly id: number;
  readonly accessToken: string;
  readonly user: Readonly<AuthUser>;
  readonly expiresAt: number;
  readonly refreshToken: string | null;
  readonly refreshExpiresAt: number | null;
}

interface Snapshot {
  readonly session: Session | null;
  readonly message: string;
}

let serial = 0;
let snapshot: Snapshot = { session: null, message: "" };
const listeners = new Set<() => void>();

function publish(session: Session | null, message: string) {
  snapshot = { session, message };
  for (const listener of listeners) listener();
}

export function getSnapshot(): Snapshot {
  return snapshot;
}

export function getSession(): Session | null {
  return snapshot.session;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function beginSession(
  token: string,
  user: AuthUser,
  expiresIn: number,
  refresh?: RefreshCredential,
): Session {
  const now = Date.now();
  const session: Session = Object.freeze({
    id: ++serial,
    accessToken: token,
    user: Object.freeze({ ...user }),
    expiresAt: now + expiresIn * 1000,
    refreshToken: refresh?.token ?? null,
    refreshExpiresAt: refresh ? now + refresh.expiresIn * 1000 : null,
  });
  publish(session, "");
  return session;
}

export function expireAccess(
  expectedId: number,
  expectedToken: string,
): boolean {
  const current = snapshot.session;
  if (
    !current ||
    current.id !== expectedId ||
    current.accessToken !== expectedToken ||
    current.expiresAt === 0
  ) {
    return false;
  }
  publish(
    Object.freeze({ ...current, expiresAt: 0 }),
    "El acceso venció. Renueva la sesión.",
  );
  return true;
}

export function renewSession(
  expectedId: number,
  expectedRefresh: string,
  pair: TokenPair,
  user: AuthUser,
): boolean {
  const current = snapshot.session;
  if (
    !current ||
    current.id !== expectedId ||
    current.refreshToken !== expectedRefresh ||
    current.user.sub !== user.sub ||
    current.refreshExpiresAt === null ||
    current.refreshExpiresAt <= Date.now()
  ) {
    return false;
  }
  const now = Date.now();
  publish(
    Object.freeze({
      ...current,
      accessToken: pair.access_token,
      user: Object.freeze({ ...user }),
      expiresAt: now + pair.expires_in * 1000,
      refreshToken: pair.refresh_token,
      refreshExpiresAt: Math.min(
        current.refreshExpiresAt,
        now + pair.refresh_expires_in * 1000,
      ),
    }),
    "Sesión renovada.",
  );
  return true;
}

export function dropSession(expectedId: number, message: string): boolean {
  if (snapshot.session?.id !== expectedId) return false;
  publish(null, message);
  return true;
}
