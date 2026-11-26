import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import App from "../App.tsx";
import { renewAccess, signOut } from "../api.ts";
import { apiErrorMessage } from "../api-error.ts";
import Auth from "./Auth.tsx";
import { closeSession } from "./session-lifecycle.ts";
import { getSnapshot, subscribe } from "./session-store.ts";
import type { Session } from "./session-store.ts";

function SessionView({
  session,
  message,
}: {
  session: Session;
  message: string;
}) {
  const [action, setAction] = useState<"refresh" | "logout" | null>(null);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const { id, refreshExpiresAt } = session;

  // El access vencido se renueva al recibir un 401. Aquí solo se vigila el
  // límite absoluto de la familia de refresh.
  useEffect(() => {
    if (refreshExpiresAt === null || action === "logout") return;
    let timer: number;
    function checkExpiry(deadline: number) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        closeSession(id, "La sesión venció. Inicia sesión nuevamente.");
        return;
      }
      // Un setTimeout del navegador admite como máximo 2^31 - 1 ms.
      timer = window.setTimeout(
        () => checkExpiry(deadline),
        Math.min(remaining, 2_147_483_647),
      );
    }
    checkExpiry(refreshExpiresAt);
    return () => window.clearTimeout(timer);
  }, [id, refreshExpiresAt, action]);

  async function changeSession(next: "refresh" | "logout") {
    if (busy.current) return;
    busy.current = true;
    setAction(next);
    setError("");
    try {
      if (next === "refresh") await renewAccess(id);
      else await signOut(id);
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      busy.current = false;
      setAction(null);
    }
  }

  return (
    <main className="board">
      <header className="panel toolbar">
        <div>
          <p className="eyebrow">Gestor de Tutores y Ayudantes</p>
          <h1>Asignaturas y Ramos</h1>
        </div>
        <div className="actions">
          <button
            type="button"
            disabled={action !== null}
            onClick={() => void changeSession("refresh")}
          >
            Renovar sesión
          </button>
          <button
            type="button"
            disabled={action !== null}
            onClick={() => void changeSession("logout")}
          >
            Cerrar sesión
          </button>
        </div>
      </header>
      {message && action !== "logout" && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      {action === "refresh" && <p role="status">Renovando sesión…</p>}
      {action === "logout" && <p role="status">Cerrando sesión…</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {action !== "logout" && <App session={session} />}
    </main>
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
