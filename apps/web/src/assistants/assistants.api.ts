import { api } from "../api.ts";
import {
  parseAssignment,
  parseAssignments,
  parseAssistant,
  parseAssistants,
  parseTimeLog,
} from "./assistant-contract.ts";
import type {
  AssignCourseByEmailInput,
  AssignCourseInput,
  Assistant,
  CourseAssignment,
  CreateAssistantInput,
  CreateTimeLogInput,
  ReviewTimeLogInput,
  TimeLog,
} from "./assistant-contract.ts";

export async function listAssistants(
  skip: number,
  take: number,
  signal?: AbortSignal,
): Promise<Assistant[]> {
  const { data } = await api.get<unknown>("/assistants", {
    params: { skip, take },
    signal,
  });
  return parseAssistants(data);
}

export async function createAssistant(
  input: CreateAssistantInput,
): Promise<Assistant> {
  const { data } = await api.post<unknown>("/assistants", input);
  return parseAssistant(data);
}

export async function deleteAssistant(id: string): Promise<void> {
  const { data } = await api.delete<unknown>(
    `/assistants/${encodeURIComponent(id)}`,
  );
  if (
    typeof data !== "object" ||
    data === null ||
    !("ok" in data) ||
    data.ok !== true
  ) {
    throw new Error("La API no confirmó la eliminación del ayudante.");
  }
}

export async function listAssistantAssignments(
  assistantId: string,
  signal?: AbortSignal,
): Promise<CourseAssignment[]> {
  const { data } = await api.get<unknown>(
    `/assistants/${encodeURIComponent(assistantId)}/assignments`,
    { signal },
  );
  return parseAssignments(data);
}

export async function listMyAssignments(
  signal?: AbortSignal,
): Promise<CourseAssignment[]> {
  const { data } = await api.get<unknown>("/assistants/me/assignments", {
    signal,
  });
  return parseAssignments(data);
}

export async function assignCourseToAssistant(
  assistantId: string,
  input: AssignCourseInput,
): Promise<CourseAssignment> {
  const { data } = await api.post<unknown>(
    `/assistants/${encodeURIComponent(assistantId)}/assignments`,
    input,
  );
  return parseAssignment(data);
}

export async function assignCourseByEmail(
  input: AssignCourseByEmailInput,
): Promise<CourseAssignment> {
  const { data } = await api.post<unknown>(
    "/assistants/assignments/by-email",
    input,
  );
  return parseAssignment(data);
}

export async function removeCourseAssignment(
  assistantId: string,
  assignmentId: string,
): Promise<void> {
  const { data } = await api.delete<unknown>(
    `/assistants/${encodeURIComponent(assistantId)}/assignments/${encodeURIComponent(assignmentId)}`,
  );
  if (
    typeof data !== "object" ||
    data === null ||
    !("ok" in data) ||
    data.ok !== true
  ) {
    throw new Error("La API no confirmó la eliminación de la asignación.");
  }
}

export async function createTimeLog(
  assistantId: string,
  assignmentId: string,
  input: CreateTimeLogInput,
): Promise<TimeLog> {
  const { data } = await api.post<unknown>(
    `/assistants/${encodeURIComponent(assistantId)}/assignments/${encodeURIComponent(assignmentId)}/time-logs`,
    input,
  );
  return parseTimeLog(data);
}

export async function reviewTimeLog(
  assistantId: string,
  assignmentId: string,
  logId: string,
  input: ReviewTimeLogInput,
): Promise<TimeLog> {
  const { data } = await api.patch<unknown>(
    `/assistants/${encodeURIComponent(assistantId)}/assignments/${encodeURIComponent(assignmentId)}/time-logs/${encodeURIComponent(logId)}/review`,
    input,
  );
  return parseTimeLog(data);
}
