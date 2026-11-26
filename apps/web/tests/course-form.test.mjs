import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCoursePatch,
  buildCourseWrite,
  courseFormFields,
  formatCourseDate,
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

test("la creación normaliza código y recorta espacios de los campos editables", () => {
  const input = buildCourseWrite({
    ...courseFormFields(),
    code: "  inf-210 ",
    name: "  Bases de Datos  ",
    term: "  2026-1 ",
  });
  assert.deepEqual(input, {
    code: "INF-210",
    name: "Bases de Datos",
    term: "2026-1",
  });
});

test("la edición omite campos sin cambios y normaliza solo los modificados", () => {
  const fields = courseFormFields(fixture);
  assert.deepEqual(fields, {
    code: "INF-210",
    name: "Bases de Datos",
    term: "2026-1",
  });
  assert.deepEqual(buildCoursePatch(fields, fixture), {});
  assert.deepEqual(
    buildCoursePatch({ ...fields, code: " inf-210 " }, fixture),
    {},
  );
  assert.deepEqual(
    buildCoursePatch({ ...fields, name: "Bases de Datos II" }, fixture),
    { name: "Bases de Datos II" },
  );
  assert.deepEqual(
    buildCoursePatch({ ...fields, code: "inf-220", term: " 2026-2 " }, fixture),
    { code: "INF-220", term: "2026-2" },
  );
});

test("rechaza valores vacíos o fuera de rango en creación y edición", () => {
  const fields = courseFormFields(fixture);
  assert.throws(() => buildCourseWrite({ ...fields, code: "   " }));
  assert.throws(() => buildCourseWrite({ ...fields, name: "x".repeat(201) }));
  assert.throws(() => buildCourseWrite({ ...fields, term: "x".repeat(21) }));
  assert.throws(() => buildCoursePatch({ ...fields, name: "   " }, fixture));
});

test("formatea la fecha de creación de la asignatura", () => {
  const formatted = formatCourseDate(fixture.createdAt);
  assert.equal(typeof formatted, "string");
  assert.ok(formatted.length > 0);
});
