import { useState } from "react";
import type { FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiErrorMessage } from "../api-error.ts";
import { getSession } from "../auth/session-store.ts";
import type { Session } from "../auth/session-store.ts";
import {
  assistantStatusLabels,
  createTimeLogInput,
  formatWorkDate,
  logStatusLabels,
  summarizeHours,
} from "./assistant-contract.ts";
import { createTimeLog, listMyAssignments } from "./assistants.api.ts";

export default function AssistantWorkspace({ session }: { session: Session }) {
  const client = useQueryClient();
  const owner = session.user.sub;
  const queryKey = ["my-assignments", owner, session.id] as const;

  const [assignmentId, setAssignmentId] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [hours, setHours] = useState("2");
  const [description, setDescription] = useState("");
  const [inputError, setInputError] = useState("");
  const [notice, setNotice] = useState("");

  const assignmentsQuery = useQuery({
    queryKey,
    queryFn: ({ signal }) => listMyAssignments(signal),
  });

  const assignments = assignmentsQuery.data ?? [];
  const selectedAssignmentId = assignments.some((a) => a.id === assignmentId)
    ? assignmentId
    : (assignments[0]?.id ?? "");
  const selectedAssignment = assignments.find(
    (assignment) => assignment.id === selectedAssignmentId,
  );
  const selectedHours = selectedAssignment
    ? summarizeHours(selectedAssignment.timeLogs, selectedAssignment.maxHours)
    : null;

  const logMutation = useMutation({
    mutationFn: (vars: {
      assignmentId: string;
      input: ReturnType<typeof createTimeLogInput>;
    }) => createTimeLog(owner, vars.assignmentId, vars.input),
    onSuccess: async () => {
      if (getSession()?.id !== session.id) return;
      setDescription("");
      setHours("2");
      setInputError("");
      setNotice("Horas registradas en estado pendiente de revisión.");
      await client.invalidateQueries({ queryKey });
    },
  });

  const busy = logMutation.isPending;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !selectedAssignmentId) return;
    setInputError("");
    setNotice("");
    logMutation.reset();
    try {
      const input = createTimeLogInput({
        date,
        hours,
        description,
        maxHoursAvailable: selectedHours?.remaining ?? 0,
      });
      logMutation.mutate({ assignmentId: selectedAssignmentId, input });
    } catch (cause) {
      setInputError(apiErrorMessage(cause));
    }
  }

  return (
    <div className="stack">
      {inputError && (
        <p role="alert" className="error">
          {inputError}
        </p>
      )}
      {logMutation.isError && (
        <p role="alert" className="error">
          {apiErrorMessage(logMutation.error, true)}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}

      <div className="board-grid">
        <section className="panel" aria-labelledby="log-hours-heading">
          <h2 id="log-hours-heading">Registrar horas trabajadas</h2>
          {assignments.length === 0 ? (
            <p className="muted">
              Aún no tienes asignaturas asignadas para registrar horas.
            </p>
          ) : (
            <form onSubmit={handleSubmit}>
              <fieldset disabled={busy}>
                <label htmlFor="log-assignment">Asignatura</label>
                <select
                  id="log-assignment"
                  name="assignmentId"
                  value={selectedAssignmentId}
                  onChange={(e) => setAssignmentId(e.target.value)}
                  required
                >
                  {assignments.map((assignment) => (
                    <option key={assignment.id} value={assignment.id}>
                      {assignment.course.code} — {assignment.course.name} (
                      {assignment.course.term})
                    </option>
                  ))}
                </select>

                <div className="form-grid">
                  <div>
                    <label htmlFor="log-date">Fecha</label>
                    <input
                      id="log-date"
                      name="date"
                      type="date"
                      min="0001-01-01"
                      max="9999-12-31"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="log-hours">Horas</label>
                    <input
                      id="log-hours"
                      name="hours"
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={Math.min(99.99, selectedHours?.remaining ?? 0)}
                      required
                      value={hours}
                      disabled={selectedHours?.remaining === 0}
                      onChange={(e) => setHours(e.target.value)}
                    />
                  </div>
                </div>
                <p className="muted">
                  Horas disponibles para registrar:{" "}
                  {selectedHours?.remaining ?? 0} h
                </p>

                <label htmlFor="log-description">Descripción</label>
                <textarea
                  id="log-description"
                  name="description"
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ej. Apoyo en laboratorio y corrección de guías"
                />

                <button
                  className="primary"
                  type="submit"
                  disabled={busy || selectedHours?.remaining === 0}
                >
                  {busy
                    ? "Registrando…"
                    : selectedHours?.remaining === 0
                      ? "Tope de horas alcanzado"
                      : "Registrar horas"}
                </button>
              </fieldset>
            </form>
          )}
        </section>

        <section className="panel" aria-labelledby="my-assignments-heading">
          <div className="toolbar">
            <h2 id="my-assignments-heading">Mis asignaciones y horas</h2>
            <button
              type="button"
              disabled={assignmentsQuery.isFetching || busy}
              onClick={() => void assignmentsQuery.refetch()}
            >
              Recargar
            </button>
          </div>
          {assignmentsQuery.isFetching && (
            <p role="status">Cargando tus asignaciones…</p>
          )}
          {assignmentsQuery.isError && (
            <p role="alert" className="error">
              {apiErrorMessage(assignmentsQuery.error)}
            </p>
          )}
          {!assignmentsQuery.isError &&
            !assignmentsQuery.isFetching &&
            assignments.length === 0 && (
              <p className="muted">No tienes asignaturas asignadas.</p>
            )}

          {assignments.length > 0 && (
            <ul className="course-list">
              {assignments.map((assignment) => {
                const summary = summarizeHours(
                  assignment.timeLogs,
                  assignment.maxHours,
                );
                return (
                  <li className="course-item" key={assignment.id}>
                    <h3>
                      {assignment.course.code} — {assignment.course.name} (
                      {assignment.course.term})
                    </h3>
                    <p className="muted">
                      Estado: {assistantStatusLabels[assignment.status]} ·
                      Aprobadas: {summary.approved} / {assignment.maxHours} h ·
                      Por registrar: {summary.remaining} h · En revisión:{" "}
                      {summary.pending} h
                    </p>
                    {assignment.timeLogs.length === 0 ? (
                      <p className="muted">Sin registros de horas aún.</p>
                    ) : (
                      <ul className="course-list">
                        {assignment.timeLogs.map((log) => (
                          <li className="course-item" key={log.id}>
                            <p>
                              <strong>{formatWorkDate(log.date)}</strong> ·{" "}
                              {log.hours} h{" "}
                              <span
                                className={`status-badge status-${log.status.toLowerCase()}`}
                              >
                                {logStatusLabels[log.status]}
                              </span>
                            </p>
                            <p className="description">{log.description}</p>
                            {log.rejectionReason && (
                              <p className="error">
                                Motivo: {log.rejectionReason}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
