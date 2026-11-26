export interface Course {
  id: string;
  code: string;
  name: string;
  term: string;
  professorId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCourseInput {
  code: string;
  name: string;
  term: string;
}

export const PAGE_SIZE = 20;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDateString(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isCourse(value: unknown): value is Course {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.code === "string" &&
    value.code.length > 0 &&
    typeof value.name === "string" &&
    value.name.length > 0 &&
    typeof value.term === "string" &&
    value.term.length > 0 &&
    typeof value.professorId === "string" &&
    value.professorId.length > 0 &&
    isDateString(value.createdAt) &&
    isDateString(value.updatedAt)
  );
}

export function parseCourse(value: unknown): Course {
  if (!isCourse(value)) {
    throw new Error(
      "Respuesta incompatible: se esperaba una asignatura con el contrato del backend.",
    );
  }
  return value;
}

export function parseCourses(value: unknown): Course[] {
  if (!Array.isArray(value)) {
    throw new Error(
      "Respuesta incompatible: GET /courses debe devolver un arreglo JSON.",
    );
  }
  return value.map((item: unknown) => parseCourse(item));
}

function normalizeCode(raw: string): string {
  const code = raw.trim().toUpperCase();
  if (code.length === 0 || code.length > 20) {
    throw new Error(
      "El código debe tener entre 1 y 20 caracteres, sin espacios exteriores.",
    );
  }
  return code;
}

function normalizeName(raw: string): string {
  const name = raw.trim();
  if (name.length === 0 || name.length > 200) {
    throw new Error(
      "El nombre debe tener entre 1 y 200 caracteres, sin espacios exteriores.",
    );
  }
  return name;
}

function normalizeTerm(raw: string): string {
  const term = raw.trim();
  if (term.length === 0 || term.length > 20) {
    throw new Error(
      "El periodo debe tener entre 1 y 20 caracteres, sin espacios exteriores.",
    );
  }
  return term;
}

export function createCourseInput(data: {
  code: string;
  name: string;
  term: string;
}): CreateCourseInput {
  return {
    code: normalizeCode(data.code),
    name: normalizeName(data.name),
    term: normalizeTerm(data.term),
  };
}

export interface CourseFormFields {
  code: string;
  name: string;
  term: string;
}

export type CourseWrite = CreateCourseInput;

const dateTimeLabel = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatCourseDate(value: string): string {
  return dateTimeLabel.format(new Date(value));
}

export function courseFormFields(course?: Course): CourseFormFields {
  if (course) {
    return {
      code: course.code,
      name: course.name,
      term: course.term,
    };
  }
  return {
    code: "",
    name: "",
    term: "",
  };
}

export function buildCourseWrite(fields: CourseFormFields): CourseWrite {
  return createCourseInput(fields);
}

export function buildCoursePatch(
  fields: CourseFormFields,
  course: Course,
): Partial<CourseWrite> {
  const patch: Partial<CourseWrite> = {};
  if (fields.code !== course.code) {
    const code = normalizeCode(fields.code);
    if (code !== course.code) patch.code = code;
  }
  if (fields.name !== course.name) {
    const name = normalizeName(fields.name);
    if (name !== course.name) patch.name = name;
  }
  if (fields.term !== course.term) {
    const term = normalizeTerm(fields.term);
    if (term !== course.term) patch.term = term;
  }
  return patch;
}
