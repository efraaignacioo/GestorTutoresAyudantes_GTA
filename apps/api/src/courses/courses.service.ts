import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { AuthUser } from "../auth/auth-user.js";
import type { CreateCourseDto } from "./dto/create-course.dto.js";
import type { ListCoursesQueryDto } from "./dto/list-courses-query.dto.js";
import type { UpdateCourseDto } from "./dto/update-course.dto.js";

@Injectable()
export class CoursesService {
  constructor(private readonly prisma: PrismaService) {}

  create(user: AuthUser, dto: CreateCourseDto) {
    return this.prisma.course.create({
      data: {
        code: dto.code,
        name: dto.name,
        term: dto.term,
        professorId: user.sub,
      },
    });
  }

  findAll(user: AuthUser, query: ListCoursesQueryDto) {
    return this.prisma.course.findMany({
      where: user.role === "ADMIN" ? {} : { professorId: user.sub },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: query.skip,
      take: query.take,
    });
  }

  async findOne(user: AuthUser, id: string) {
    const course = await this.prisma.course.findFirst({
      where: {
        id,
        ...(user.role === "ADMIN" ? {} : { professorId: user.sub }),
      },
    });
    if (!course) {
      throw new NotFoundException("Asignatura no encontrada.");
    }
    return course;
  }

  async update(user: AuthUser, id: string, dto: UpdateCourseDto) {
    try {
      return await this.prisma.course.update({
        where: {
          id,
          ...(user.role === "ADMIN" ? {} : { professorId: user.sub }),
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
      throw error;
    }
  }

  async remove(user: AuthUser, id: string) {
    try {
      await this.prisma.course.delete({
        where: {
          id,
          ...(user.role === "ADMIN" ? {} : { professorId: user.sub }),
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
