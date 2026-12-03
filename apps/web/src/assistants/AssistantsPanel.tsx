import { useState } from "react";
import type { FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiErrorMessage } from "../api-error.ts";
import { PAGE_SIZE } from "../courses/course-contract.ts";
import { listCourses } from "../courses/courses.api.ts";
import type { Session } from "../auth/session-store.ts";
import { getSession } from "../auth/session-store.ts";
import {
  assignCourseByEmailInput,
  assignCourseInput,
  assistantStatusLabels,
  createAssistantInput,
  formatWorkDate,
  logStatusLabels,
  summarizeHours,
} from "./assistant-contract.ts";
import type {
  AssistantStatus,
  CourseAssignment,
} from "./assistant-contract.ts";
import {
  assignCourseByEmail,
  assignCourseToAssistant,
  createAssistant,
  deleteAssistant,
  listAssistantAssignments,
  listAssistants,
  removeCourseAssignment,
  reviewTimeLog,
} from "./assistants.api.ts";

export default function AssistantsPanel({
  session,
  admin,
}: {
  session: Session;
  admin: boolean;
}) {
  const client = useQueryClient();
  const owner = session.user.sub;
  const scope = ["assistants", owner, session.id] as const;

  const [skip, setSkip] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [initialCourseId, setInitialCourseId] = useState("");
  const [initialMaxHours, setInitialMaxHours] = useState("20");

  const [existingEmail, setExistingEmail] = useState("");
  const [existingCourseId, setExistingCourseId] = useState("");
  const [existingMaxHours, setExistingMaxHours] = useState("20");
  const [existingStatus, setExistingStatus] =
    useState<AssistantStatus>("ACTIVE");

  const [courseId, setCourseId] = useState("");
  const [maxHours, setMaxHours] = useState("20");
  const [status, setStatus] = useState<AssistantStatus>("ACTIVE");

  const [rejectingLogId, setRejectingLogId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");

  const [inputError, setInputError] = useState("");
  const [notice, setNotice] = useState("");

  const assistantsQuery = useQuery({
    queryKey: [...scope, "list", { skip, take: PAGE_SIZE }],
    queryFn: ({ signal }) => listAssistants(skip, PAGE_SIZE, signal),
  });

  const coursesQuery = useQuery({
    queryKey: [
      "courses",
      owner,
      session.id,
      admin ? "admin" : "mine",
      "assign-options",
    ],
    queryFn: ({ signal }) =>
      listCourses(admin ? "admin" : "mine", 0, 100, signal),
  });

  const assistants = assistantsQuery.data ?? [];
  const activeAssistant =
    assistants.find((item) => item.id === selectedId) ?? assistants[0] ?? null;

  const assignmentsQuery = useQuery({
    queryKey: [...scope, "assignments", activeAssistant?.id ?? "none"],
    queryFn: ({ signal }) =>
      listAssistantAssignments(activeAssistant!.id, signal),
    enabled: activeAssistant !== null,
  });

  const createMutation = useMutation({
    mutationFn: createAssistant,
    onSuccess: async (created) => {
      if (getSession()?.id !== session.id) return;
      setEmail("");
      setName("");
      setPassword("");
      setInitialCourseId("");
      setInitialMaxHours("20");
      setInputError("");
      setNotice("Ayudante registrado.");
      setSkip(0);
      setSelectedId(created.id);
      await client.invalidateQueries({ queryKey: scope });
    },
  });

  const assignByEmailMutation = useMutation({
    mutationFn: assignCourseByEmail,
    onSuccess: async (assignment) => {
      if (getSession()?.id !== session.id) return;
      setExistingEmail("");
      setExistingCourseId("");
      setExistingMaxHours("20");
      setExistingStatus("ACTIVE");
      setInputError("");
      setNotice("Ayudante existente vinculado a la asignatura.");
      setSkip(0);
      setSelectedId(assignment.assistantId);
      await client.invalidateQueries({ queryKey: scope });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteAssistant,
    onSuccess: async (_, deletedId) => {
      if (getSession()?.id !== session.id) return;
      setSelectedId(null);
      setNotice("Ayudante eliminado.");
      client.removeQueries({
        queryKey: [...scope, "assignments", deletedId],
      });
      await client.invalidateQueries({ queryKey: [...scope, "list"] });
    },
  });

  const assignMutation = useMutation({
    mutationFn: (vars: {
      assistantId: string;
      input: ReturnType<typeof assignCourseInput>;
    }) => assignCourseToAssistant(vars.assistantId, vars.input),
    onSuccess: async () => {
      if (getSession()?.id !== session.id) return;
      setCourseId("");
      setMaxHours("20");
      setStatus("ACTIVE");
      setInputError("");
      setNotice("Asignatura asignada al ayudante.");
      await client.invalidateQueries({
        queryKey: [...scope, "assignments", activeAssistant?.id ?? "none"],
      });
    },
  });

  const reviewMutation = useMutation({
    mutationFn: (vars: {
      assistantId: string;
      assignmentId: string;
      logId: string;
      decision: "APPROVED" | "REJECTED";
      reason: string | null;
    }) =>
      reviewTimeLog(vars.assistantId, vars.assignmentId, vars.logId, {
        status: vars.decision,
        rejectionReason: vars.reason,
      }),
    onSuccess: async (_, vars) => {
      if (getSession()?.id !== session.id) return;
      setRejectingLogId(null);
      setRejectionReason("");
      setNotice(
        vars.decision === "APPROVED"
          ? "Registro de horas aprobado."
          : "Registro de horas rechazado.",
      );
      await client.invalidateQueries({
        queryKey: [...scope, "assignments", vars.assistantId],
      });
    },
  });

  const removeAssignmentMutation = useMutation({
    mutationFn: (vars: { assistantId: string; assignmentId: string }) =>
      removeCourseAssignment(vars.assistantId, vars.assignmentId),
    onSuccess: async (_, vars) => {
      if (getSession()?.id !== session.id) return;
      setRejectingLogId(null);
      setRejectionReason("");
      setNotice("Asignatura quitada del ayudante.");
      const updatedList = await client.fetchQuery({
        queryKey: [...scope, "list", { skip, take: PAGE_SIZE }],
        queryFn: ({ signal }) => listAssistants(skip, PAGE_SIZE, signal),
      });
      if (updatedList.some((item) => item.id === vars.assistantId)) {
        await client.invalidateQueries({
          queryKey: [...scope, "assignments", vars.assistantId],
        });
      } else {
        client.removeQueries({
          queryKey: [...scope, "assignments", vars.assistantId],
        });
      }
    },
  });

  const busy =
    createMutation.isPending ||
    assignByEmailMutation.isPending ||
    deleteMutation.isPending ||
    assignMutation.isPending ||
    reviewMutation.isPending ||
    removeAssignmentMutation.isPending;

  function clearFeedback() {
    setInputError("");
    setNotice("");
    createMutation.reset();
    assignByEmailMutation.reset();
    deleteMutation.reset();
    assignMutation.reset();
    reviewMutation.reset();
    removeAssignmentMutation.reset();
  }

  function handleCreateAssistant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    clearFeedback();
    try {
      const input = createAssistantInput({
        email,
        name,
        password,
        courseId: initialCourseId || undefined,
        maxHours: initialMaxHours,
        requireCourse: !admin,
      });
      createMutation.mutate(input);
    } catch (cause) {
      setInputError(apiErrorMessage(cause));
    }
  }

  function handleAssignByEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    clearFeedback();
    try {
      const input = assignCourseByEmailInput({
        email: existingEmail,
        courseId: existingCourseId,
        maxHours: existingMaxHours,
        status: existingStatus,
      });
      assignByEmailMutation.mutate(input);
    } catch (cause) {
      setInputError(apiErrorMessage(cause));
    }
  }

  function handleAssignCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !activeAssistant) return;
    clearFeedback();
    try {
      const input = assignCourseInput({ courseId, maxHours, status });
      assignMutation.mutate({ assistantId: activeAssistant.id, input });
    } catch (cause) {
      setInputError(apiErrorMessage(cause));
    }
  }

  const activeError =
    inputError ||
    (createMutation.isError
      ? apiErrorMessage(createMutation.error, true)
      : "") ||
    (assignByEmailMutation.isError
      ? apiErrorMessage(assignByEmailMutation.error, true)
      : "") ||
    (deleteMutation.isError
      ? apiErrorMessage(deleteMutation.error, true)
      : "") ||
    (assignMutation.isError
      ? apiErrorMessage(assignMutation.error, true)
      : "") ||
    (reviewMutation.isError
      ? apiErrorMessage(reviewMutation.error, true)
      : "") ||
    (removeAssignmentMutation.isError
      ? apiErrorMessage(removeAssignmentMutation.error, true)
      : "");

  const availableCourses = coursesQuery.data ?? [];

  return (
    <div className="stack">
      {activeError && (
        <p role="alert" className="error">
          {activeError}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}

      <div className="board-grid">
        <div className="stack">
          <section className="panel" aria-labelledby="new-assistant-heading">
            <h2 id="new-assistant-heading">Registrar ayudante</h2>
            <form onSubmit={handleCreateAssistant}>
              <fieldset disabled={busy}>
                <label htmlFor="assistant-email">Correo</label>
                <input
                  id="assistant-email"
                  name="email"
                  type="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ej. ayudante@utalca.cl"
                />

                <label htmlFor="assistant-name">Nombre completo</label>
                <input
                  id="assistant-name"
                  name="name"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="ej. Camila Rojas"
                />

                <label htmlFor="assistant-password">Contraseña inicial</label>
                <input
                  id="assistant-password"
                  name="password"
                  type="password"
                  required
                  minLength={6}
                  maxLength={72}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-describedby="assistant-pass-help"
                />
                <p id="assistant-pass-help" className="muted">
                  Mínimo 6 caracteres y máximo 72 bytes UTF-8.
                </p>

                <label htmlFor="assistant-course">
                  {admin
                    ? "Asignatura inicial (opcional)"
                    : "Asignatura inicial"}
                </label>
                <select
                  id="assistant-course"
                  name="courseId"
                  required={!admin}
                  value={initialCourseId}
                  onChange={(e) => setInitialCourseId(e.target.value)}
                >
                  <option value="">
                    {admin
                      ? "Sin asignar por ahora"
                      : "Selecciona una asignatura…"}
                  </option>
                  {availableCourses.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.code} — {course.name} ({course.term})
                    </option>
                  ))}
                </select>

                {initialCourseId && (
                  <>
                    <label htmlFor="assistant-max-hours">
                      Tope de horas (1–80)
                    </label>
                    <input
                      id="assistant-max-hours"
                      name="maxHours"
                      type="number"
                      min={1}
                      max={80}
                      required
                      value={initialMaxHours}
                      onChange={(e) => setInitialMaxHours(e.target.value)}
                    />
                  </>
                )}

                <button
                  className="primary"
                  type="submit"
                  disabled={!admin && availableCourses.length === 0}
                >
                  {createMutation.isPending ? "Registrando…" : "Crear ayudante"}
                </button>
                {!admin && availableCourses.length === 0 && (
                  <p className="muted">
                    Crea primero una asignatura en «Mis asignaturas» para poder
                    registrar ayudantes.
                  </p>
                )}
              </fieldset>
            </form>
          </section>

          <section className="panel" aria-labelledby="link-assistant-heading">
            <h2 id="link-assistant-heading">
              Vincular ayudante existente por correo
            </h2>
            <form onSubmit={handleAssignByEmail}>
              <fieldset disabled={busy}>
                <label htmlFor="existing-assistant-email">
                  Correo del ayudante
                </label>
                <input
                  id="existing-assistant-email"
                  name="email"
                  type="email"
                  required
                  maxLength={254}
                  value={existingEmail}
                  onChange={(e) => setExistingEmail(e.target.value)}
                  placeholder="ej. ayudante@utalca.cl"
                />

                <label htmlFor="existing-assistant-course">Asignatura</label>
                <select
                  id="existing-assistant-course"
                  name="courseId"
                  required
                  value={existingCourseId}
                  onChange={(e) => setExistingCourseId(e.target.value)}
                >
                  <option value="">Selecciona una asignatura…</option>
                  {availableCourses.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.code} — {course.name} ({course.term})
                    </option>
                  ))}
                </select>

                <div className="form-grid">
                  <div>
                    <label htmlFor="existing-max-hours">
                      Tope de horas (1–80)
                    </label>
                    <input
                      id="existing-max-hours"
                      name="maxHours"
                      type="number"
                      min={1}
                      max={80}
                      required
                      value={existingMaxHours}
                      onChange={(e) => setExistingMaxHours(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="existing-status">Estado</label>
                    <select
                      id="existing-status"
                      name="status"
                      value={existingStatus}
                      onChange={(e) =>
                        setExistingStatus(e.target.value as AssistantStatus)
                      }
                    >
                      {Object.entries(assistantStatusLabels).map(
                        ([val, label]) => (
                          <option key={val} value={val}>
                            {label}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                </div>

                <button type="submit" disabled={availableCourses.length === 0}>
                  {assignByEmailMutation.isPending
                    ? "Vinculando…"
                    : "Vincular a asignatura"}
                </button>
              </fieldset>
            </form>
          </section>

          <section className="panel" aria-labelledby="assistants-list-heading">
            <div className="toolbar">
              <h2 id="assistants-list-heading">
                {admin ? "Todos los ayudantes" : "Mis ayudantes"}
              </h2>
              <button
                type="button"
                disabled={assistantsQuery.isFetching || busy}
                onClick={() => void assistantsQuery.refetch()}
              >
                Recargar
              </button>
            </div>
            {assistantsQuery.isFetching && (
              <p role="status">Cargando ayudantes…</p>
            )}
            {assistantsQuery.isError && (
              <p role="alert" className="error">
                {apiErrorMessage(assistantsQuery.error)}
              </p>
            )}
            {!assistantsQuery.isError &&
              !assistantsQuery.isFetching &&
              assistants.length === 0 && (
                <p>
                  {admin
                    ? "No hay ayudantes registrados."
                    : "No tienes ayudantes asignados en tus asignaturas."}
                </p>
              )}

            {assistants.length > 0 && (
              <ul className="course-list">
                {assistants.map((assistant) => {
                  const selected = activeAssistant?.id === assistant.id;
                  return (
                    <li className="course-item" key={assistant.id}>
                      <h3>{assistant.name}</h3>
                      <p className="muted">{assistant.email}</p>
                      <div className="actions">
                        <button
                          type="button"
                          aria-pressed={selected}
                          disabled={busy}
                          onClick={() => {
                            clearFeedback();
                            setRejectingLogId(null);
                            setSelectedId(assistant.id);
                          }}
                        >
                          {selected ? "Seleccionado" : "Ver horas y ramos"}
                        </button>
                        <button
                          type="button"
                          className="danger"
                          disabled={busy}
                          onClick={() => {
                            if (
                              window.confirm(
                                `¿Eliminar al ayudante «${assistant.name}»?`,
                              )
                            ) {
                              clearFeedback();
                              deleteMutation.mutate(assistant.id);
                            }
                          }}
                        >
                          Eliminar
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <nav
              className="actions pagination"
              aria-label="Páginas de ayudantes"
            >
              <button
                type="button"
                disabled={skip === 0 || assistantsQuery.isFetching || busy}
                onClick={() =>
                  setSkip((current) => Math.max(0, current - PAGE_SIZE))
                }
              >
                Anterior
              </button>
              <span>Página {skip / PAGE_SIZE + 1}</span>
              <button
                type="button"
                disabled={
                  assistantsQuery.isFetching ||
                  assistantsQuery.isError ||
                  assistants.length !== PAGE_SIZE ||
                  busy
                }
                onClick={() => setSkip((current) => current + PAGE_SIZE)}
              >
                Siguiente
              </button>
            </nav>
          </section>
        </div>

        <section className="panel" aria-labelledby="assistant-detail-heading">
          <h2 id="assistant-detail-heading">
            {activeAssistant
              ? `Asignaciones y horas · ${activeAssistant.name}`
              : "Asignaciones y horas"}
          </h2>

          {!activeAssistant && (
            <p className="muted">
              Registra o selecciona un ayudante para asignarle asignaturas y
              revisar sus horas.
            </p>
          )}

          {activeAssistant && (
            <div className="stack">
              <form onSubmit={handleAssignCourse}>
                <fieldset disabled={busy}>
                  <h3>Asignar a asignatura</h3>
                  <label htmlFor="assign-course">Asignatura</label>
                  <select
                    id="assign-course"
                    name="courseId"
                    value={courseId}
                    onChange={(e) => setCourseId(e.target.value)}
                    required
                  >
                    <option value="">Selecciona una asignatura…</option>
                    {availableCourses.map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.code} — {course.name} ({course.term})
                      </option>
                    ))}
                  </select>

                  <div className="form-grid">
                    <div>
                      <label htmlFor="assign-max-hours">
                        Tope de horas (1–80)
                      </label>
                      <input
                        id="assign-max-hours"
                        name="maxHours"
                        type="number"
                        min={1}
                        max={80}
                        required
                        value={maxHours}
                        onChange={(e) => setMaxHours(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="assign-status">Estado</label>
                      <select
                        id="assign-status"
                        name="status"
                        value={status}
                        onChange={(e) =>
                          setStatus(e.target.value as AssistantStatus)
                        }
                      >
                        {Object.entries(assistantStatusLabels).map(
                          ([val, label]) => (
                            <option key={val} value={val}>
                              {label}
                            </option>
                          ),
                        )}
                      </select>
                    </div>
                  </div>

                  <button
                    className="primary"
                    type="submit"
                    disabled={availableCourses.length === 0}
                  >
                    {assignMutation.isPending
                      ? "Asignando…"
                      : "Asignar asignatura"}
                  </button>
                </fieldset>
              </form>

              {assignmentsQuery.isFetching && (
                <p role="status">Cargando asignaciones y bitácora…</p>
              )}
              {assignmentsQuery.isError && (
                <p role="alert" className="error">
                  {apiErrorMessage(assignmentsQuery.error)}
                </p>
              )}

              {assignmentsQuery.data && assignmentsQuery.data.length === 0 && (
                <p className="muted">
                  Este ayudante no tiene asignaturas asignadas en tus ramos.
                </p>
              )}

              {assignmentsQuery.data && assignmentsQuery.data.length > 0 && (
                <ul className="course-list">
                  {assignmentsQuery.data.map((assignment: CourseAssignment) => {
                    const summary = summarizeHours(
                      assignment.timeLogs,
                      assignment.maxHours,
                    );
                    return (
                      <li className="course-item" key={assignment.id}>
                        <div className="toolbar">
                          <h3>
                            {assignment.course.code} — {assignment.course.name}{" "}
                            ({assignment.course.term})
                          </h3>
                          <button
                            type="button"
                            className="danger"
                            disabled={busy}
                            onClick={() => {
                              if (
                                window.confirm(
                                  `¿Quitar «${assignment.course.code} — ${assignment.course.name}» de ${activeAssistant.name}? Se eliminará también su bitácora de horas en este ramo.`,
                                )
                              ) {
                                clearFeedback();
                                removeAssignmentMutation.mutate({
                                  assistantId: activeAssistant.id,
                                  assignmentId: assignment.id,
                                });
                              }
                            }}
                          >
                            Quitar asignatura
                          </button>
                        </div>
                        <p className="muted">
                          Estado: {assistantStatusLabels[assignment.status]} ·
                          Aprobadas: {summary.approved} / {assignment.maxHours}{" "}
                          h · Por registrar: {summary.remaining} h · En
                          revisión: {summary.pending} h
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

                                {rejectingLogId === log.id ? (
                                  <div className="stack">
                                    <label htmlFor={`reason-${log.id}`}>
                                      Motivo de rechazo (opcional)
                                    </label>
                                    <input
                                      id={`reason-${log.id}`}
                                      maxLength={500}
                                      value={rejectionReason}
                                      onChange={(e) =>
                                        setRejectionReason(e.target.value)
                                      }
                                      placeholder="Ej. Falta detalle de la actividad"
                                    />
                                    <div className="actions">
                                      <button
                                        type="button"
                                        className="danger"
                                        disabled={busy}
                                        onClick={() => {
                                          clearFeedback();
                                          reviewMutation.mutate({
                                            assistantId: activeAssistant.id,
                                            assignmentId: assignment.id,
                                            logId: log.id,
                                            decision: "REJECTED",
                                            reason:
                                              rejectionReason.trim() || null,
                                          });
                                        }}
                                      >
                                        Confirmar rechazo
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => {
                                          setRejectingLogId(null);
                                          setRejectionReason("");
                                        }}
                                      >
                                        Cancelar
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="actions">
                                    {log.status !== "APPROVED" && (
                                      <button
                                        type="button"
                                        className="primary"
                                        disabled={busy}
                                        onClick={() => {
                                          clearFeedback();
                                          reviewMutation.mutate({
                                            assistantId: activeAssistant.id,
                                            assignmentId: assignment.id,
                                            logId: log.id,
                                            decision: "APPROVED",
                                            reason: null,
                                          });
                                        }}
                                      >
                                        Aprobar
                                      </button>
                                    )}
                                    {log.status !== "REJECTED" && (
                                      <button
                                        type="button"
                                        className="danger"
                                        disabled={busy}
                                        onClick={() => {
                                          clearFeedback();
                                          setRejectingLogId(log.id);
                                          setRejectionReason("");
                                        }}
                                      >
                                        Rechazar
                                      </button>
                                    )}
                                  </div>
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
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
