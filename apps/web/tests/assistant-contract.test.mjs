import assert from "node:assert/strict";
import test from "node:test";
import {
  assignCourseByEmailInput,
  assignCourseInput,
  createAssistantInput,
  createTimeLogInput,
  parseAssignments,
  parseAssistant,
  summarizeHours,
} from "../src/assistants/assistant-contract.ts";

const assistant = {
  id: "00000000-0000-4000-8000-000000000010",
  email: "ayudante@example.test",
  name: "Camila Rojas",
  role: "ASSISTANT",
  createdAt: "2026-11-25T10:00:00.000Z",
};

const assignment = {
  id: "00000000-0000-4000-8000-000000000020",
  courseId: "00000000-0000-4000-8000-000000000030",
  assistantId: assistant.id,
  maxHours: 20,
  status: "ACTIVE",
  course: {
    id: "00000000-0000-4000-8000-000000000030",
    code: "INF-210",
    name: "Bases de Datos",
    term: "2026-1",
  },
  timeLogs: [
    {
      id: "00000000-0000-4000-8000-000000000040",
      courseAssistantId: "00000000-0000-4000-8000-000000000020",
      date: "2026-11-20T00:00:00.000Z",
      hours: "2.50",
      description: "Ayudantía de laboratorio",
      status: "APPROVED",
      reviewedById: "00000000-0000-4000-8000-000000000001",
      rejectionReason: null,
      createdAt: "2026-11-20T12:00:00.000Z",
      updatedAt: "2026-11-21T12:00:00.000Z",
    },
    {
      id: "00000000-0000-4000-8000-000000000041",
      courseAssistantId: "00000000-0000-4000-8000-000000000020",
      date: "2026-11-22T00:00:00.000Z",
      hours: 1.5,
      description: "Revisión de guías",
      status: "PENDING",
      reviewedById: null,
      rejectionReason: null,
      createdAt: "2026-11-22T12:00:00.000Z",
      updatedAt: "2026-11-22T12:00:00.000Z",
    },
    {
      id: "00000000-0000-4000-8000-000000000042",
      courseAssistantId: "00000000-0000-4000-8000-000000000020",
      date: "2026-11-23T00:00:00.000Z",
      hours: 30,
      description: "Registro rechazado",
      status: "REJECTED",
      reviewedById: "00000000-0000-4000-8000-000000000001",
      rejectionReason: "No corresponde",
      createdAt: "2026-11-23T12:00:00.000Z",
      updatedAt: "2026-11-24T12:00:00.000Z",
    },
  ],
};

test("valida contratos de ayudante y asignaciones con Decimal en horas", () => {
  assert.deepEqual(parseAssistant(assistant), assistant);
  const parsed = parseAssignments([assignment]);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].timeLogs[0].hours, 2.5);
  assert.deepEqual(summarizeHours(parsed[0].timeLogs, assignment.maxHours), {
    approved: 2.5,
    pending: 1.5,
    remaining: 16,
  });
});

test("valida creación de ayudante, asignación y registro de horas", () => {
  assert.deepEqual(
    createAssistantInput({
      email: "  Camila@Example.Test ",
      name: " Camila ",
      password: "temporal123",
    }),
    {
      email: "camila@example.test",
      name: "Camila",
      password: "temporal123",
    },
  );
  assert.throws(() =>
    createAssistantInput({
      email: "camila@example.test",
      name: "Camila",
      password: "123",
    }),
  );
  assert.throws(() =>
    createAssistantInput({
      email: "camila@example.test",
      name: "Camila",
      password: "temporal123",
      requireCourse: true,
    }),
  );
  assert.deepEqual(
    createAssistantInput({
      email: "  Camila@Example.Test ",
      name: " Camila ",
      password: "temporal123",
      courseId: assignment.courseId,
      maxHours: "18",
      requireCourse: true,
    }),
    {
      email: "camila@example.test",
      name: "Camila",
      password: "temporal123",
      courseId: assignment.courseId,
      maxHours: 18,
      status: "ACTIVE",
    },
  );
  assert.deepEqual(
    assignCourseByEmailInput({
      email: "  Camila@Example.Test ",
      courseId: assignment.courseId,
      maxHours: "15",
      status: "INACTIVE",
    }),
    {
      email: "camila@example.test",
      courseId: assignment.courseId,
      maxHours: 15,
      status: "INACTIVE",
    },
  );

  assert.deepEqual(
    assignCourseInput({
      courseId: assignment.courseId,
      maxHours: "25",
      status: "ACTIVE",
    }),
    {
      courseId: assignment.courseId,
      maxHours: 25,
      status: "ACTIVE",
    },
  );
  assert.throws(() =>
    assignCourseInput({
      courseId: assignment.courseId,
      maxHours: "81",
      status: "ACTIVE",
    }),
  );

  assert.deepEqual(
    createTimeLogInput({
      date: "2026-11-20",
      hours: "2.25",
      description: "  Laboratorio  ",
      maxHoursAvailable: 4,
    }),
    {
      date: "2026-11-20",
      hours: 2.25,
      description: "Laboratorio",
    },
  );
  assert.throws(() =>
    createTimeLogInput({
      date: "2026-02-30",
      hours: "2",
      description: "Laboratorio",
      maxHoursAvailable: 4,
    }),
  );
  assert.throws(() =>
    createTimeLogInput({
      date: "2026-11-20",
      hours: "2.123",
      description: "Laboratorio",
      maxHoursAvailable: 4,
    }),
  );
  assert.throws(
    () =>
      createTimeLogInput({
        date: "2026-11-20",
        hours: "5",
        description: "Laboratorio",
        maxHoursAvailable: 4,
      }),
    /Solo puedes registrar 4 horas más/,
  );
});
