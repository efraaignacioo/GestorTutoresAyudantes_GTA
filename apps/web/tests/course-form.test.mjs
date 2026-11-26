import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCoursePatch,
  buildCourseWrite,
  courseFormFields,
} from "../src/courses/course-contract.ts";

const fixture = {
  id: "00000000-0000-4000-8000-000000000002",
  code: "INF-210",
  name: "Bases de Datos",
  term: "2026-1",
  professorId: "00000000-0000-4000-8000-000000000001",
  createdAt: "2026-11-25T10:00:00.000Z",
  updatedAt: "2026-11-25T10:00:00.000Z",
};

test("el formulario comienza vacío y se rellena con la asignatura a editar", () => {
  assert.deepEqual(courseFormFields(), { code: "", name: "", term: "" });
  assert.deepEqual(courseFormFields(fixture), {
    code: "INF-210",
    name: "Bases de Datos",
    term: "2026-1",
  });
});

test("la creación envía solo campos editables normalizados", () => {
  assert.deepEqual(
    buildCourseWrite({ code: " inf-301 ", name: " Redes ", term: " 2026-2 " }),
    { code: "INF-301", name: "Redes", term: "2026-2" },
  );
});

test("una edición sin cambios produce un PATCH vacío", () => {
  assert.deepEqual(buildCoursePatch(courseFormFields(fixture), fixture), {});
  // Cambios que la normalización deshace tampoco cuentan como edición.
  assert.deepEqual(
    buildCoursePatch(
      { code: " inf-210 ", name: "Bases de Datos ", term: "2026-1" },
      fixture,
    ),
    {},
  );
});

test("la edición envía solo los campos modificados y omite el resto", () => {
  const fields = courseFormFields(fixture);
  assert.deepEqual(
    buildCoursePatch({ ...fields, name: "Bases de Datos II" }, fixture),
    { name: "Bases de Datos II" },
  );
  assert.deepEqual(
    buildCoursePatch({ ...fields, code: "inf-211", term: "2026-2" }, fixture),
    { code: "INF-211", term: "2026-2" },
  );
});

test("la edición rechaza campos vacíos o demasiado largos", () => {
  const fields = courseFormFields(fixture);
  assert.throws(() => buildCoursePatch({ ...fields, name: "   " }, fixture));
  assert.throws(() =>
    buildCoursePatch({ ...fields, code: "A".repeat(21) }, fixture),
  );
});
