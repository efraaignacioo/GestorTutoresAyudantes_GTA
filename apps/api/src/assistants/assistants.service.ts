import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "../generated/prisma/client.js";
import { PasswordService } from "../users/password.service.js";
import type { AuthUser } from "../auth/auth-user.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { AssignCourseDto } from "./dto/assign-course.dto.js";
import { CreateAssistantDto } from "./dto/create-assistant.dto.js";
import { CreateTimeLogDto } from "./dto/create-time-log.dto.js";
import { ListAssistantsQueryDto } from "./dto/list-assistants-query.dto.js";
import { ReviewTimeLogDto } from "./dto/review-time-log.dto.js";
import { UpdateAssignmentDto } from "./dto/update-assignment.dto.js";
import { UpdateAssistantDto } from "./dto/update-assistant.dto.js";

@Injectable()
export class AssistantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
  ) {}

  async create(dto: CreateAssistantDto) {
    const passwordHash = await this.passwords.hash(dto.password);
    try {
      return await this.prisma.user.create({
        data: {
          email: dto.email,
          name: dto.name,
          passwordHash,
          role: "ASSISTANT",
        },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          createdAt: true,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException(
          "Ya existe un usuario con este correo electrónico.",
        );
      }
      throw error;
    }
  }

  findAll(query: ListAssistantsQueryDto, user: AuthUser) {
    const scope =
      user.role === "ADMIN"
        ? {}
        : user.role === "PROFESSOR"
          ? {
              assignments: {
                some: { course: { professorId: user.sub } },
              },
            }
          : { id: user.sub };
    return this.prisma.user.findMany({
      where: { role: "ASSISTANT", ...scope },
      orderBy: { createdAt: "desc" },
      skip: query.skip,
      take: query.take,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
    });
  }

  async findOne(id: string, user: AuthUser) {
    const scope =
      user.role === "ADMIN"
        ? {}
        : user.role === "PROFESSOR"
          ? {
              assignments: {
                some: { course: { professorId: user.sub } },
              },
            }
          : { id: user.sub };
    const assignmentsScope =
      user.role === "PROFESSOR" ? { course: { professorId: user.sub } } : {};
    const assistant = await this.prisma.user.findFirst({
      where: { id, role: "ASSISTANT", ...scope },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        assignments: {
          where: assignmentsScope,
          include: {
            course: {
              select: { id: true, code: true, name: true, term: true },
            },
          },
        },
        createdAt: true,
      },
    });

    if (!assistant) {
      throw new NotFoundException("Ayudante no encontrado.");
    }
    return assistant;
  }

  async update(id: string, dto: UpdateAssistantDto, user: AuthUser) {
    await this.findOne(id, user);

    if (dto.email) {
      const existing = await this.prisma.user.findFirst({
        where: { email: dto.email, NOT: { id } },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException(
          "El correo ya está en uso por otro usuario.",
        );
      }
    }

    try {
      return await this.prisma.user.update({
        where: { id },
        data: {
          email: dto.email,
          name: dto.name,
          ...(dto.password
            ? { passwordHash: await this.passwords.hash(dto.password) }
            : {}),
        },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          updatedAt: true,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException(
          "El correo ya está en uso por otro usuario.",
        );
      }
      throw error;
    }
  }

  async remove(id: string, user: AuthUser) {
    await this.findOne(id, user);
    if (user.role === "PROFESSOR") {
      await this.prisma.courseAssistant.updateMany({
        where: {
          assistantId: id,
          course: { professorId: user.sub },
        },
        data: { status: "INACTIVE" },
      });
      return { ok: true, id };
    }
    await this.prisma.user.delete({ where: { id } });
    return { ok: true, id };
  }

  async assignCourse(
    assistantId: string,
    dto: AssignCourseDto,
    user: AuthUser,
  ) {
    const assistant = await this.prisma.user.findFirst({
      where: { id: assistantId, role: "ASSISTANT" },
      select: { id: true },
    });
    if (!assistant) {
      throw new NotFoundException("Ayudante no encontrado.");
    }

    const course = await this.prisma.course.findFirst({
      where: {
        id: dto.courseId,
        ...(user.role === "ADMIN" ? {} : { professorId: user.sub }),
      },
      select: { id: true },
    });
    if (!course) {
      throw new NotFoundException(
        "La asignatura indicada no existe o no está disponible para esta cuenta.",
      );
    }

    const existingAssignment = await this.prisma.courseAssistant.findUnique({
      where: {
        courseId_assistantId: {
          courseId: dto.courseId,
          assistantId,
        },
      },
    });
    if (existingAssignment) {
      throw new ConflictException(
        "El ayudante ya está asignado a esta asignatura.",
      );
    }

    return this.prisma.courseAssistant.create({
      data: {
        assistantId,
        courseId: dto.courseId,
        maxHours: dto.maxHours ?? 20,
        status: dto.status ?? "ACTIVE",
      },
      include: {
        course: { select: { id: true, code: true, name: true, term: true } },
      },
    });
  }

  async updateAssignment(
    assistantId: string,
    assignmentId: string,
    dto: UpdateAssignmentDto,
    user: AuthUser,
  ) {
    if (dto.maxHours === undefined && dto.status === undefined) {
      throw new BadRequestException(
        "Indica un nuevo tope de horas o estado de asignación.",
      );
    }
    const assignment = await this.prisma.courseAssistant.findFirst({
      where: {
        id: assignmentId,
        assistantId,
        ...(user.role === "ADMIN" ? {} : { course: { professorId: user.sub } }),
      },
      select: { id: true },
    });
    if (!assignment) {
      throw new NotFoundException("La asignación no está disponible.");
    }

    return this.prisma.courseAssistant.update({
      where: { id: assignment.id },
      data: { maxHours: dto.maxHours, status: dto.status },
      include: {
        course: { select: { id: true, code: true, name: true, term: true } },
      },
    });
  }

  async getAssignments(assistantId: string, user: AuthUser) {
    await this.findOne(assistantId, user);
    return this.prisma.courseAssistant.findMany({
      where: {
        assistantId,
        ...(user.role === "PROFESSOR"
          ? { course: { professorId: user.sub } }
          : {}),
      },
      include: {
        course: { select: { id: true, code: true, name: true, term: true } },
        timeLogs: true,
      },
    });
  }

  async createTimeLog(
    assistantId: string,
    assignmentId: string,
    dto: CreateTimeLogDto,
    user: AuthUser,
  ) {
    await this.findOne(assistantId, user);

    const assignment = await this.prisma.courseAssistant.findFirst({
      where: {
        id: assignmentId,
        assistantId,
        ...(user.role === "ADMIN" ? {} : { status: "ACTIVE" }),
      },
      select: { id: true },
    });
    if (!assignment) {
      throw new NotFoundException(
        "La asignación indicada no existe para este ayudante.",
      );
    }

    return this.prisma.timeLog.create({
      data: {
        courseAssistantId: assignment.id,
        date: new Date(`${dto.date}T00:00:00.000Z`),
        hours: dto.hours,
        description: dto.description,
      },
    });
  }

  async reviewTimeLog(
    assistantId: string,
    assignmentId: string,
    timeLogId: string,
    dto: ReviewTimeLogDto,
    user: AuthUser,
  ) {
    if (dto.status === "REJECTED" && !dto.rejectionReason) {
      throw new BadRequestException(
        "Debes indicar un motivo para rechazar el registro.",
      );
    }
    if (dto.status === "APPROVED" && dto.rejectionReason !== undefined) {
      throw new BadRequestException(
        "No se puede incluir un motivo de rechazo al aprobar.",
      );
    }

    const assignment = await this.prisma.courseAssistant.findFirst({
      where: {
        id: assignmentId,
        assistantId,
        ...(user.role === "ADMIN" ? {} : { course: { professorId: user.sub } }),
      },
      select: { id: true },
    });
    if (!assignment) {
      throw new NotFoundException("La asignación no está disponible.");
    }

    const timeLog = await this.prisma.timeLog.findFirst({
      where: { id: timeLogId, courseAssistantId: assignment.id },
      select: { id: true, status: true },
    });
    if (!timeLog) {
      throw new NotFoundException("Registro de horas no encontrado.");
    }
    if (timeLog.status !== "PENDING") {
      throw new ConflictException("El registro de horas ya fue revisado.");
    }

    const updated = await this.prisma.timeLog.updateMany({
      where: { id: timeLog.id, status: "PENDING" },
      data: {
        status: dto.status,
        reviewedById: user.sub,
        rejectionReason:
          dto.status === "REJECTED" ? dto.rejectionReason! : null,
      },
    });
    if (updated.count !== 1) {
      throw new ConflictException("El registro de horas ya fue revisado.");
    }
    return this.prisma.timeLog.findUniqueOrThrow({
      where: { id: timeLog.id },
    });
  }
}
