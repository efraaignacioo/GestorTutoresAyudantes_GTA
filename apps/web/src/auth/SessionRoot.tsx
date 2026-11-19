import axios from "axios";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import App from "../App.tsx";
import { authApi } from "../api.ts";
import Auth from "./Auth.tsx";
import { parseTokenPair } from "./auth-contract.ts";
import { closeSession } from "./session-lifecycle.ts";
import {
  expireAccess,
  getSession,
  getSnapshot,
  renewSession,
  subscribe,
} from "./session-store.ts";
import type { Session } from "./session-store.ts";

function SessionView({
  session,
  message,
}: {
  session: Session;
  message: string;
}) {
  const active = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const { id, accessToken, expiresAt, refreshToken, refreshExpiresAt } =
    session;

  // Al vencer el access se ocultan las asignaturas, pero se conservan los
  // controles mientras el refresh siga vigente.
  useEffect(() => {
    if (expiresAt === 0) return;
    const timer = window.setTimeout(
      () => expireAccess(id, accessToken),
      Math.max(0, expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [id, accessToken, expiresAt]);

  useEffect(() => {
    if (refreshExpiresAt === null) return;
    const timer = window.setTimeout(
      () => closeSession(id, "La sesión venció. Inicia sesión nuevamente."),
      Math.max(0, refreshExpiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [id, refreshExpiresAt]);

  async function changeSession(action: "refresh" | "logout") {
    if (active.current || !refreshToken || getSession()?.id !== id) return;
    active.current = true;
    setPending(true);
    setError("");
    try {
      const response = await authApi.post<unknown>(`/auth/${action}`, {
        refresh_token: refreshToken,
      });
      if (action === "logout") {
        const data = response.data;
        if (
          typeof data !== "object" ||
          data === null ||
          !("ok" in data) ||
          data.ok !== true
        ) {
          setError(
            "La API no confirmó el cierre. Intenta cerrarla nuevamente.",
          );
          return;
        }
        closeSession(id, "Sesión cerrada en el servidor.");
      } else {
        renewSession(id, refreshToken, parseTokenPair(response.data));
      }
    } catch (cause) {
      if (getSession()?.id !== id) return;
      const status = axios.isAxiosError(cause)
        ? cause.response?.status
        : undefined;
      if (status === 429) {
        setError(
          "Límite de solicitudes. Espera un minuto antes de volver a intentar.",
        );
      } else if (status === 401) {
        closeSession(
          id,
          "La credencial de renovación dejó de ser válida. Inicia sesión.",
        );
      } else if (action === "refresh") {
        closeSession(
          id,
          "No se pudo confirmar la renovación. Inicia sesión nuevamente.",
        );
      } else {
        setError(
          "No se pudo confirmar el cierre en el servidor. Vuelve a intentarlo.",
        );
      }
    } finally {
      active.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <section aria-label="Controles de sesión">
        <button
          type="button"
          disabled={pending}
          onClick={() => void changeSession("refresh")}
        >
          Renovar sesión
        </button>{" "}
        <button
          type="button"
          disabled={pending}
          onClick={() => void changeSession("logout")}
        >
          Cerrar sesión
        </button>
        {pending && <p role="status">Procesando sesión...</p>}
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </section>
      {expiresAt > Date.now() && <App session={session} />}
    </>
  );
}

export default function SessionRoot() {
  const { session, message } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getSnapshot,
  );
  return session ? (
    <SessionView key={session.id} session={session} message={message} />
  ) : (
    <Auth notice={message} />
  );
}
