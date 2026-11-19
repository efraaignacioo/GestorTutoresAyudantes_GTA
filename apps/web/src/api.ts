import axios from "axios";
import { expireAccess, getSession } from "./auth/session-store.ts";
import type { Session } from "./auth/session-store.ts";

const rawUrl = import.meta.env.VITE_API_URL?.trim();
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

// Registro, acceso y comprobación inicial de identidad.
export const authApi = axios.create(options);

// Operaciones que requieren una sesión local.
export const api = axios.create(options);

const requestSessions = new WeakMap<object, Session>();

api.interceptors.request.use((config) => {
  const session = getSession();
  if (!session || session.expiresAt <= Date.now()) {
    throw new Error("Renueva la sesión antes de consultar asignaturas.");
  }
  config.headers.set("Authorization", `Bearer ${session.accessToken}`);
  requestSessions.set(config, session);
  return config;
});

// Un 401 solo expira el access que efectivamente se envió; uno tardío no
// afecta a un access renovado después.
api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      error.config
    ) {
      const sent = requestSessions.get(error.config);
      if (sent) expireAccess(sent.id, sent.accessToken);
    }
    return Promise.reject(error);
  },
);
