import { api } from "../api.ts";
import { parseCourse, parseCourses } from "./course-contract.ts";
import type { Course, CourseWrite } from "./course-contract.ts";

export type CourseView = "mine" | "admin";

export async function listCourses(
  view: CourseView,
  skip: number,
  take: number,
  signal?: AbortSignal,
): Promise<Course[]> {
  const path = view === "mine" ? "/courses" : "/courses/admin/all";
  const { data } = await api.get<unknown>(path, {
    params: { skip, take },
    signal,
  });
  return parseCourses(data);
}

function writtenCourse(data: unknown): Course {
  try {
    return parseCourse(data);
  } catch {
    throw new Error(
      "La API respondió con un formato inesperado. Consulta el listado antes de repetir la escritura.",
    );
  }
}

export async function createCourse(input: CourseWrite): Promise<Course> {
  const { data } = await api.post<unknown>("/courses", input);
  return writtenCourse(data);
}

export async function updateCourse(
  id: string,
  input: Partial<CourseWrite>,
): Promise<Course> {
  const { data } = await api.patch<unknown>(
    `/courses/${encodeURIComponent(id)}`,
    input,
  );
  return writtenCourse(data);
}

export async function deleteCourse(id: string): Promise<void> {
  const { data } = await api.delete<unknown>(
    `/courses/${encodeURIComponent(id)}`,
  );
  if (
    typeof data !== "object" ||
    data === null ||
    !("ok" in data) ||
    data.ok !== true
  ) {
    throw new Error(
      "La API no confirmó la eliminación. Consulta el listado antes de repetir.",
    );
  }
}
