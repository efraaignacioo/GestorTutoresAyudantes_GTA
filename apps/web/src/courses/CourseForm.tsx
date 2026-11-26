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
          <label htmlFor="course-code">Código de la asignatura</label>
          <input
            id="course-code"
            name="code"
            required
            maxLength={20}
            value={fields.code}
            onChange={(event) =>
              onChange({ ...fields, code: event.target.value })
            }
            aria-describedby="code-help"
            placeholder="ej. INF-210"
          />
          <p id="code-help" className="muted">
            Entre 1 y 20 caracteres; se normaliza a mayúsculas.
          </p>

          <label htmlFor="course-name">Nombre de la asignatura</label>
          <input
            id="course-name"
            name="name"
            required
            maxLength={200}
            value={fields.name}
            onChange={(event) =>
              onChange({ ...fields, name: event.target.value })
            }
            aria-describedby="name-help"
            placeholder="ej. Bases de Datos"
          />
          <p id="name-help" className="muted">
            Entre 1 y 200 caracteres.
          </p>

          <label htmlFor="course-term">Periodo académico / Semestre</label>
          <input
            id="course-term"
            name="term"
            required
            maxLength={20}
            value={fields.term}
            onChange={(event) =>
              onChange({ ...fields, term: event.target.value })
            }
            aria-describedby="term-help"
            placeholder="ej. 2026-1"
          />
          <p id="term-help" className="muted">
            Entre 1 y 20 caracteres (ej. 2026-1).
          </p>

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
