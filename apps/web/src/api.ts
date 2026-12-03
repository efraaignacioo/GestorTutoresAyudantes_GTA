import axios, { CanceledError } from "axios";
import type { InternalAxiosRequestConfig } from "axios";
import { parseTokenPair } from "./auth/auth-contract.ts";
import { closeSession } from "./auth/session-lifecycle.ts";
import { getSession, renewSession } from "./auth/session-store.ts";
import type { Session } from "./auth/session-store.ts";

// Vite inyecta import.meta.env en el navegador. Las pruebas de Node, que
// importan este módulo sin Vite, entregan VITE_API_URL por process.env.
const nodeEnv = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env;
const rawUrl = (import.meta.env?.VITE_API_URL ?? nodeEnv?.VITE_API_URL)?.trim();
if (!rawUrl) {
  throw new Error(
    "Falta VITE_API_URL. Configura apps/web/.env y reinicia Vite.",
  );
}

const url = new URL(rawUrl);
if (
  !["http:", "https:"].includes(url.protocol) ||
  url.username ||
  url.password ||
  url.pathname !== "/" ||
  url.search ||
  url.hash
) {
  throw new Error(
    "VITE_API_URL debe ser un origen HTTP(S), sin ruta ni credenciales.",
  );
}

const options = {
  baseURL: url.origin,
  timeout: 10_000,
  withCredentials: false,
  headers: { Accept: "application/json" },
};

// Registro, acceso, identidad inicial, renovación y cierre.
export const authApi = axios.create(options);
// Operaciones que requieren una sesión local.
export const api = axios.create(options);

type PrivateRequest = InternalAxiosRequestConfig & {
  gestorSessionId?: number;
  gestorRetried?: boolean;
};

const requestSessions = new WeakMap<object, Session>();
let renewal: { id: number; result: Promise<void> } | undefined;
let closingId: number | undefined;

function activeSession(expectedId?: number): Session {
  const session = getSession();
  if (
    !session ||
    session.id === closingId ||
    (expectedId !== undefined && session.id !== expectedId)
  ) {
    throw new CanceledError("La sesión de esta solicitud ya no está activa.");
  }
  return session;
}

export async function renewAccess(id: number): Promise<void> {
  const session = activeSession(id);
  if (renewal?.id === id) return renewal.result;
  const token = session.refreshToken;
  if (
    !token ||
    session.refreshExpiresAt === null ||
    session.refreshExpiresAt <= Date.now()
  ) {
    closeSession(id, "La sesión venció. Inicia sesión nuevamente.");
    throw new Error("La credencial de renovación venció.");
  }

  const result = (async () => {
    try {
      const { data } = await authApi.post<unknown>("/auth/refresh", {
        refresh_token: token,
      });
      activeSession(id);
      if (!renewSession(id, token, parseTokenPair(data))) {
        throw new Error("La renovación ya no corresponde a la sesión activa.");
      }
    } catch (error) {
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      // Un 429 es un límite temporal, no una revocación: conserva la sesión para reintentar.
      if (getSession()?.id === id && closingId !== id && status !== 429) {
        const message =
          status === 401
            ? "La sesión ya no se puede renovar. Inicia sesión nuevamente."
            : "No se pudo confirmar la renovación. Inicia sesión nuevamente.";
        closeSession(id, message);
      }
      throw error;
    }
  })();

  renewal = { id, result };
  try {
    await result;
  } finally {
    if (renewal?.result === result) renewal = undefined;
  }
}

export async function signOut(id: number): Promise<void> {
  const session = activeSession(id);
  closingId = id;
  let message =
    "Sesión cerrada en este navegador. No se pudo confirmar el cierre en el servidor.";
  try {
    if (session.refreshToken) {
      const { data } = await authApi.post<unknown>("/auth/logout", {
        refresh_token: session.refreshToken,
      });
      if (
        typeof data === "object" &&
        data !== null &&
        "ok" in data &&
        data.ok === true
      ) {
        message = "Sesión cerrada en el servidor.";
      }
    }
  } catch {
    // El cierre local se completa incluso si falla la solicitud al servidor.
  } finally {
    closeSession(id, message);
    if (closingId === id) closingId = undefined;
  }
}

api.interceptors.request.use((config: PrivateRequest) => {
  const session = activeSession(config.gestorSessionId);
  config.gestorSessionId = session.id;
  config.headers.set("Authorization", `Bearer ${session.accessToken}`);
  requestSessions.set(config, session);
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (
      !axios.isAxiosError(error) ||
      error.response?.status !== 401 ||
      !error.config
    ) {
      throw error;
    }

    const config: PrivateRequest = error.config;
    const sent = requestSessions.get(config);
    if (!sent || config.signal?.aborted) throw error;

    const current = activeSession(sent.id);
    const samePair =
      sent.accessToken === current.accessToken &&
      sent.refreshToken === current.refreshToken;

    if (config.gestorRetried) {
      if (samePair)
        closeSession(
          sent.id,
          "La API rechazó el acceso renovado. Inicia sesión nuevamente.",
        );
      throw error;
    }

    // Otro 401 puede haber renovado el par mientras viajaba esta respuesta.
    if (samePair) await renewAccess(sent.id);
    if (config.signal?.aborted) throw new CanceledError();
    activeSession(sent.id);
    const retry: PrivateRequest = { ...config, gestorRetried: true };
    return api.request(retry);
  },
);
