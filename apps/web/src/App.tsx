import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api.ts";
import { apiErrorMessage } from "./api-error.ts";
import { parseMe, roleLabels } from "./auth/auth-contract.ts";
import { getSession } from "./auth/session-store.ts";
import type { Session } from "./auth/session-store.ts";
import CourseForm from "./courses/CourseForm.tsx";
import {
  createCourse,
  deleteCourse,
  listCourses,
  updateCourse,
} from "./courses/courses.api.ts";
import {
  buildCoursePatch,
  buildCourseWrite,
  courseFormFields,
  formatCourseDate,
  PAGE_SIZE,
} from "./courses/course-contract.ts";
import type {
  Course,
  CourseFormFields,
  CourseWrite,
} from "./courses/course-contract.ts";

type Operation =
  | { kind: "create"; input: CourseWrite }
  | { kind: "update"; id: string; input: Partial<CourseWrite> }
  | { kind: "delete"; id: string };

async function applyOperation(operation: Operation) {
  switch (operation.kind) {
    case "create":
      await createCourse(operation.input);
      break;
    case "update":
      await updateCourse(operation.id, operation.input);
      break;
    case "delete":
      await deleteCourse(operation.id);
      break;
  }
}

const writeMessages = {
  create: "Asignatura creada.",
  update: "Asignatura actualizada.",
  delete: "Asignatura eliminada.",
};

export default function App({ session }: { session: Session }) {
  const client = useQueryClient();
  const owner = session.user.sub;
  // La caché se separa por cuenta y por sesión local: cambiar de cuenta en la
  // misma pestaña nunca reutiliza datos de la anterior.
  const scope = ["courses", owner, session.id] as const;
  const [selectedView, setSelectedView] = useState<"mine" | "admin">("mine");
  const [offsets, setOffsets] = useState({ mine: 0, admin: 0 });
  const [editing, setEditing] = useState<Course | null>(null);
  const [fields, setFields] = useState<CourseFormFields>(() =>
    courseFormFields(),
  );
  const [inputError, setInputError] = useState("");
  const [notice, setNotice] = useState("");
  const writing = useRef(false);
  const focusCode = () => document.getElementById("course-code")?.focus();

  // El rol visible se confirma con /auth/me: NestJS decide los permisos con el
  // estado actual de la cuenta en PostgreSQL.
  const identity = useQuery({
    queryKey: ["me", owner, session.id],
    async queryFn({ signal }) {
      const { data } = await api.get<unknown>("/auth/me", { signal });
      const user = parseMe(data);
      if (user.sub !== owner)
        throw new Error("La API devolvió una identidad de otra cuenta.");
      return user;
    },
    initialData: session.user,
    initialDataUpdatedAt: 0,
    staleTime: 0,
  });
  const admin = identity.isSuccess && identity.data.role === "ADMIN";
  const view = admin && selectedView === "admin" ? "admin" : "mine";
  const skip = offsets[view];

  const courses = useQuery({
    queryKey: [...scope, view, { skip, take: PAGE_SIZE }],
    queryFn: ({ signal }) => listCourses(view, skip, PAGE_SIZE, signal),
    staleTime: view === "admin" ? 0 : 30_000,
  });

  function resetForm() {
    setEditing(null);
    setFields(courseFormFields());
    setInputError("");
  }

  const mutation = useMutation({
    mutationFn: applyOperation,
    onSuccess: async (_, operation) => {
      if (getSession()?.id !== session.id) return;
      if (operation.kind !== "delete" || operation.id === editing?.id)
        resetForm();
      if (operation.kind === "create")
        setOffsets((pages) => ({ ...pages, mine: 0 }));
      setNotice(writeMessages[operation.kind]);
      await client.invalidateQueries({ queryKey: scope });
    },
  });

  function clearFeedback() {
    setInputError("");
    setNotice("");
    mutation.reset();
  }

  async function write(operation: Operation) {
    if (writing.current) return;
    writing.current = true;
    clearFeedback();
    try {
      await mutation.mutateAsync(operation);
    } catch {
      // El estado isError de la mutación informa el error en la pantalla.
    } finally {
      writing.current = false;
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (view !== "mine" || writing.current) return;
    try {
      if (!editing) {
        void write({ kind: "create", input: buildCourseWrite(fields) });
        return;
      }
      const input = buildCoursePatch(fields, editing);
      if (Object.keys(input).length === 0) {
        clearFeedback();
        setInputError("Cambia al menos un campo para guardar la edición.");
        return;
      }
      void write({ kind: "update", id: editing.id, input });
    } catch (cause) {
      clearFeedback();
      setInputError(apiErrorMessage(cause));
    }
  }

  function edit(course: Course) {
    clearFeedback();
    setEditing(course);
    setFields(courseFormFields(course));
    focusCode();
  }

  async function refreshView() {
    if (view === "mine") {
      await Promise.all([identity.refetch(), courses.refetch()]);
      return;
    }
    // En la vista ADMIN se confirma primero el rol antes de pedir el listado.
    const updated = await identity.refetch();
    if (updated.isSuccess && updated.data.role === "ADMIN") {
      await courses.refetch();
    }
  }

  const busy = mutation.isPending;
  const visibleCourses =
    view === "admin" &&
    (courses.isError || courses.isFetching || identity.isFetching)
      ? undefined
      : courses.data;

  return (
    <>
      <section className="panel toolbar" aria-label="Cuenta">
        <div className="account">
          <p>
            {identity.data.name && <span>{identity.data.name} · </span>}
            {identity.data.email}{" "}
            <strong className="role">
              {identity.isSuccess
                ? roleLabels[identity.data.role]
                : "Rol pendiente de verificación"}
            </strong>
          </p>
          {identity.isError && (
            <p role="alert" className="error">
              {apiErrorMessage(identity.error)}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void refreshView()}
          disabled={busy || identity.isFetching || courses.isFetching}
        >
          Actualizar
        </button>
      </section>

      {admin && (
        <nav className="actions" aria-label="Vistas de asignaturas">
          <button
            type="button"
            aria-pressed={view === "mine"}
            disabled={busy}
            onClick={() => setSelectedView("mine")}
          >
            Mis asignaturas
          </button>
          <button
            type="button"
            aria-pressed={view === "admin"}
            disabled={busy}
            onClick={() => setSelectedView("admin")}
          >
            Todas las asignaturas
          </button>
        </nav>
      )}

      {inputError && (
        <p role="alert" className="error">
          {inputError}
        </p>
      )}
      {mutation.isError && (
        <p role="alert" className="error">
          {apiErrorMessage(mutation.error, true)}
        </p>
      )}
      {notice && (
        <p role="status" className="success">
          {notice}
        </p>
      )}

      <div className={view === "mine" ? "board-grid" : "admin-grid"}>
        {view === "mine" && (
          <CourseForm
            fields={fields}
            editing={editing !== null}
            busy={busy}
            onChange={setFields}
            onSubmit={submit}
            onCancel={() => {
              resetForm();
              clearFeedback();
              focusCode();
            }}
          />
        )}

        <section className="panel" aria-labelledby="course-list-heading">
          <h2 id="course-list-heading">
            {view === "mine" ? "Mis asignaturas" : "Todas las asignaturas"}
          </h2>
          {view === "admin" && (
            <p className="muted">Vista administrativa de solo lectura.</p>
          )}
          {courses.isFetching && (
            <p role="status">
              {courses.isPending
                ? "Cargando asignaturas…"
                : "Actualizando asignaturas…"}
            </p>
          )}
          {courses.isError && (
            <p role="alert" className="error">
              {apiErrorMessage(courses.error)} Usa Actualizar para volver a
              consultar.
              {visibleCourses && " Se muestra la última lectura correcta."}
            </p>
          )}
          {!courses.isError && visibleCourses?.length === 0 && (
            <p>
              {skip > 0
                ? "Esta página está vacía. Vuelve a la anterior."
                : "Todavía no hay asignaturas."}
            </p>
          )}

          {visibleCourses && visibleCourses.length > 0 && (
            <ul className="course-list">
              {visibleCourses.map((course) => (
                <li className="course-item" key={course.id}>
                  <h3>
                    {course.code} · {course.name}
                  </h3>
                  <p className="muted">
                    Periodo {course.term} · Registrada{" "}
                    {formatCourseDate(course.createdAt)}
                  </p>
                  {view === "admin" && (
                    <p className="muted">Docente: {course.professorId}</p>
                  )}
                  {view === "mine" && course.professorId === owner && (
                    <div className="actions">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => edit(course)}
                        aria-label={`Editar ${course.code} ${course.name}`}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="danger"
                        disabled={busy}
                        aria-label={`Eliminar ${course.code} ${course.name}`}
                        onClick={() => {
                          if (
                            window.confirm(
                              `¿Eliminar «${course.code} · ${course.name}»? También se eliminan sus asignaciones de ayudantes.`,
                            )
                          ) {
                            void write({ kind: "delete", id: course.id });
                          }
                        }}
                      >
                        Eliminar
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          <nav
            className="actions pagination"
            aria-label="Páginas de asignaturas"
          >
            <button
              type="button"
              disabled={skip === 0 || courses.isFetching || busy}
              onClick={() =>
                setOffsets({
                  ...offsets,
                  [view]: Math.max(0, skip - PAGE_SIZE),
                })
              }
            >
              Anterior
            </button>
            <span>Página {skip / PAGE_SIZE + 1}</span>
            <button
              type="button"
              disabled={
                courses.isFetching ||
                courses.isError ||
                visibleCourses?.length !== PAGE_SIZE ||
                busy
              }
              onClick={() =>
                setOffsets({ ...offsets, [view]: skip + PAGE_SIZE })
              }
            >
              Siguiente
            </button>
          </nav>
        </section>
      </div>
    </>
  );
}
