import type { FormEvent } from "react";
import type { CourseFormFields } from "./course-contract.ts";

export default function CourseForm({
  fields,
  editing,
  busy,
  onChange,
  onSubmit,
  onCancel,
}: {
  fields: CourseFormFields;
  editing: boolean;
  busy: boolean;
  onChange: (fields: CourseFormFields) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  return (
    <section className="panel" aria-labelledby="course-form-heading">
      <h2 id="course-form-heading">
        {editing ? "Editar asignatura" : "Nueva asignatura"}
      </h2>
      <form onSubmit={onSubmit}>
        <fieldset disabled={busy}>
          <div className="form-grid">
            <div>
              <label htmlFor="course-code">Código</label>
              <input
                id="course-code"
                name="code"
                required
                maxLength={20}
                placeholder="ej. INF-210"
                aria-describedby="course-code-help"
                value={fields.code}
                onChange={(event) =>
                  onChange({ ...fields, code: event.target.value })
                }
              />
              <p id="course-code-help" className="muted">
                Hasta 20 caracteres; se guarda en mayúsculas.
              </p>
            </div>
            <div>
              <label htmlFor="course-term">Periodo</label>
              <input
                id="course-term"
                name="term"
                required
                maxLength={20}
                placeholder="ej. 2026-1"
                aria-describedby="course-term-help"
                value={fields.term}
                onChange={(event) =>
                  onChange({ ...fields, term: event.target.value })
                }
              />
              <p id="course-term-help" className="muted">
                Hasta 20 caracteres.
              </p>
            </div>
          </div>

          <label htmlFor="course-name">Nombre</label>
          <input
            id="course-name"
            name="name"
            required
            maxLength={200}
            placeholder="ej. Bases de Datos"
            value={fields.name}
            onChange={(event) =>
              onChange({ ...fields, name: event.target.value })
            }
          />

          <div className="actions">
            <button className="primary" type="submit">
              {busy
                ? "Procesando…"
                : editing
                  ? "Guardar cambios"
                  : "Crear asignatura"}
            </button>
            {editing && (
              <button type="button" onClick={onCancel}>
                Cancelar edición
              </button>
            )}
          </div>
        </fieldset>
      </form>
    </section>
  );
}
