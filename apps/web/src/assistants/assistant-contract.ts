export type AssistantStatus = "ACTIVE" | "INACTIVE";
export type LogStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface Assistant {
  id: string;
  email: string;
  name: string;
  role: "ASSISTANT";
  createdAt: string;
}

export interface CourseSummary {
  id: string;
  code: string;
  name: string;
  term: string;
  professorId?: string;
}

export interface TimeLog {
  id: string;
  courseAssistantId: string;
  date: string;
  hours: number;
  description: string;
  status: LogStatus;
  reviewedById: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CourseAssignment {
  id: string;
  courseId: string;
  assistantId: string;
  maxHours: number;
  status: AssistantStatus;
  course: CourseSummary;
  timeLogs: TimeLog[];
}

export interface CreateAssistantInput {
  email: string;
  name: string;
  password: string;
  courseId?: string;
  maxHours?: number;
  status?: AssistantStatus;
}

export interface AssignCourseInput {
  courseId: string;
  maxHours: number;
  status: AssistantStatus;
}

export interface AssignCourseByEmailInput extends AssignCourseInput {
  email: string;
}

export interface CreateTimeLogInput {
  date: string;
  hours: number;
  description: string;
}

export interface ReviewTimeLogInput {
  status: "APPROVED" | "REJECTED";
  rejectionReason: string | null;
}

export const assistantStatusLabels: Record<AssistantStatus, string> = {
  ACTIVE: "Activo",
  INACTIVE: "Inactivo",
};

export const logStatusLabels: Record<LogStatus, string> = {
  PENDING: "Pendiente",
  APPROVED: "Aprobada",
  REJECTED: "Rechazada",
};

const utcDateLabel = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export function formatWorkDate(value: string): string {
  return utcDateLabel.format(new Date(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDateString(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function parseHoursValue(value: unknown): number | null {
  const num =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim().length > 0
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

export function parseAssistant(value: unknown): Assistant {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    value.id.length === 0 ||
    typeof value.email !== "string" ||
    value.email.length === 0 ||
    typeof value.name !== "string" ||
    value.name.length === 0 ||
    value.role !== "ASSISTANT" ||
    !isDateString(value.createdAt)
  ) {
    throw new Error("La API devolvió un ayudante con formato incompatible.");
  }
  return {
    id: value.id,
    email: value.email,
    name: value.name,
    role: "ASSISTANT",
    createdAt: value.createdAt,
  };
}

export function parseAssistants(value: unknown): Assistant[] {
  if (!Array.isArray(value)) {
    throw new Error("GET /assistants debe devolver un arreglo JSON.");
  }
  return value.map((item: unknown) => parseAssistant(item));
}

export function parseTimeLog(value: unknown): TimeLog {
  const hours = isRecord(value) ? parseHoursValue(value.hours) : null;
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.courseAssistantId !== "string" ||
    !isDateString(value.date) ||
    hours === null ||
    typeof value.description !== "string" ||
    (value.status !== "PENDING" &&
      value.status !== "APPROVED" &&
      value.status !== "REJECTED") ||
    !(value.reviewedById === null || typeof value.reviewedById === "string") ||
    !(
      value.rejectionReason === null ||
      typeof value.rejectionReason === "string"
    ) ||
    !isDateString(value.createdAt) ||
    !isDateString(value.updatedAt)
  ) {
    throw new Error(
      "La API devolvió un registro de horas con formato incompatible.",
    );
  }
  return {
    id: value.id,
    courseAssistantId: value.courseAssistantId,
    date: value.date,
    hours,
    description: value.description,
    status: value.status,
    reviewedById: value.reviewedById,
    rejectionReason: value.rejectionReason,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

export function parseAssignment(value: unknown): CourseAssignment {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.courseId !== "string" ||
    typeof value.assistantId !== "string" ||
    typeof value.maxHours !== "number" ||
    !Number.isInteger(value.maxHours) ||
    (value.status !== "ACTIVE" && value.status !== "INACTIVE") ||
    !isRecord(value.course) ||
    typeof value.course.id !== "string" ||
    typeof value.course.code !== "string" ||
    typeof value.course.name !== "string" ||
    typeof value.course.term !== "string"
  ) {
    throw new Error("La API devolvió una asignación con formato incompatible.");
  }

  const rawLogs = "timeLogs" in value ? value.timeLogs : [];
  if (!Array.isArray(rawLogs)) {
    throw new Error("La bitácora de horas debe ser un arreglo.");
  }

  return {
    id: value.id,
    courseId: value.courseId,
    assistantId: value.assistantId,
    maxHours: value.maxHours,
    status: value.status,
    course: {
      id: value.course.id,
      code: value.course.code,
      name: value.course.name,
      term: value.course.term,
      ...(typeof value.course.professorId === "string"
        ? { professorId: value.course.professorId }
        : {}),
    },
    timeLogs: rawLogs.map((log: unknown) => parseTimeLog(log)),
  };
}

export function parseAssignments(value: unknown): CourseAssignment[] {
  if (!Array.isArray(value)) {
    throw new Error("El listado de asignaciones debe ser un arreglo JSON.");
  }
  return value.map((item: unknown) => parseAssignment(item));
}

function normalizeAssistantEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (!email || !email.includes("@") || email.length > 254) {
    throw new Error("Ingresa un correo electrónico válido.");
  }
  return email;
}

export function createAssistantInput(data: {
  email: string;
  name: string;
  password: string;
  courseId?: string;
  maxHours?: string;
  status?: AssistantStatus;
  requireCourse?: boolean;
}): CreateAssistantInput {
  const email = normalizeAssistantEmail(data.email);
  const name = data.name.trim();
  const password = data.password;
  if (name.length === 0 || name.length > 120) {
    throw new Error("El nombre debe tener entre 1 y 120 caracteres.");
  }
  const bytes = new TextEncoder().encode(password).length;
  if (Array.from(password).length < 6 || bytes > 72) {
    throw new Error(
      "La contraseña inicial debe tener al menos 6 caracteres y máximo 72 bytes UTF-8.",
    );
  }
  if (data.requireCourse && !data.courseId) {
    throw new Error("Selecciona una asignatura para registrar al ayudante.");
  }
  if (data.courseId) {
    const initial = assignCourseInput({
      courseId: data.courseId,
      maxHours: data.maxHours ?? "20",
      status: data.status ?? "ACTIVE",
    });
    return { email, name, password, ...initial };
  }
  return { email, name, password };
}

export function assignCourseInput(data: {
  courseId: string;
  maxHours: string;
  status: AssistantStatus;
}): AssignCourseInput {
  if (!data.courseId) {
    throw new Error("Selecciona una asignatura.");
  }
  const maxHours = Number(data.maxHours);
  if (!Number.isInteger(maxHours) || maxHours < 1 || maxHours > 80) {
    throw new Error("El tope de horas debe ser un entero entre 1 y 80.");
  }
  return {
    courseId: data.courseId,
    maxHours,
    status: data.status,
  };
}

export function assignCourseByEmailInput(data: {
  email: string;
  courseId: string;
  maxHours: string;
  status: AssistantStatus;
}): AssignCourseByEmailInput {
  return {
    email: normalizeAssistantEmail(data.email),
    ...assignCourseInput(data),
  };
}

export function createTimeLogInput(data: {
  date: string;
  hours: string;
  description: string;
  maxHoursAvailable: number;
}): CreateTimeLogInput {
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(data.date)) {
    throw new Error("Selecciona una fecha válida.");
  }
  const check = new Date(`${data.date}T00:00:00.000Z`);
  if (
    Number.isNaN(check.getTime()) ||
    check.toISOString().slice(0, 10) !== data.date
  ) {
    throw new Error("Selecciona una fecha válida.");
  }
  const normalizedHours = Number(data.hours);
  if (
    !Number.isFinite(normalizedHours) ||
    normalizedHours < 0.01 ||
    normalizedHours > 99.99 ||
    Math.round(normalizedHours * 100) !== normalizedHours * 100
  ) {
    throw new Error(
      "Las horas deben estar entre 0.01 y 99.99 con hasta 2 decimales.",
    );
  }
  if (
    !Number.isFinite(data.maxHoursAvailable) ||
    data.maxHoursAvailable < 0 ||
    normalizedHours > data.maxHoursAvailable
  ) {
    throw new Error(
      `Solo puedes registrar ${Math.max(data.maxHoursAvailable, 0)} horas más para esta asignación.`,
    );
  }
  const description = data.description.trim();
  if (description.length === 0) {
    throw new Error("Describe las labores realizadas.");
  }
  return {
    date: data.date,
    hours: normalizedHours,
    description,
  };
}

export function summarizeHours(logs: readonly TimeLog[], maxHours: number) {
  let approvedCents = 0;
  let pendingCents = 0;
  for (const log of logs) {
    const hoursCents = Math.round(log.hours * 100);
    if (log.status === "APPROVED") approvedCents += hoursCents;
    else if (log.status === "PENDING") pendingCents += hoursCents;
  }
  return {
    approved: approvedCents / 100,
    pending: pendingCents / 100,
    remaining:
      Math.max(Math.round(maxHours * 100) - approvedCents - pendingCents, 0) /
      100,
  };
}
