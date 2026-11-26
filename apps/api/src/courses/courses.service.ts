import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { CreateCourseDto } from "./dto/create-course.dto.js";
import type { ListCoursesQueryDto } from "./dto/list-courses-query.dto.js";
import type { UpdateCourseDto } from "./dto/update-course.dto.js";

// Course tiene @@unique([code, term]): una combinación repetida es un 409.
function isDuplicateCourse(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

const duplicateMessage = "Ya existe una asignatura con ese código y periodo.";

@Injectable()
export class CoursesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(professorId: string, dto: CreateCourseDto) {
    try {
      return await this.prisma.course.create({
        data: {
          code: dto.code,
          name: dto.name,
          term: dto.term,
          professorId,
        },
      });
    } catch (error) {
      if (isDuplicateCourse(error)) {
        throw new ConflictException(duplicateMessage);
      }
      throw error;
    }
  }

  findAll(professorId: string, query: ListCoursesQueryDto) {
    return this.prisma.course.findMany({
      where: { professorId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: query.skip,
      take: query.take,
    });
  }

  findAllAdmin(query: ListCoursesQueryDto) {
    return this.prisma.course.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: query.skip,
      take: query.take,
      select: {
        id: true,
        code: true,
        name: true,
        term: true,
        professorId: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async findOne(professorId: string, id: string) {
    const course = await this.prisma.course.findFirst({
      where: {
        id,
        professorId,
      },
    });
    if (!course) {
      throw new NotFoundException("Asignatura no encontrada.");
    }
    return course;
  }

  async update(professorId: string, id: string, dto: UpdateCourseDto) {
    try {
      return await this.prisma.course.update({
        where: {
          id,
          professorId,
        },
        data: dto,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2025"
      ) {
        throw new NotFoundException("Asignatura no encontrada.");
      }
      if (isDuplicateCourse(error)) {
        throw new ConflictException(duplicateMessage);
      }
      throw error;
    }
  }

  async remove(professorId: string, id: string) {
    try {
      await this.prisma.course.delete({
        where: {
          id,
          professorId,
        },
      });
      return { ok: true, id };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2025"
      ) {
        throw new NotFoundException("Asignatura no encontrada.");
      }
      throw error;
    }
  }
}
