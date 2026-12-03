import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { AuthUser } from "../auth/auth-user.js";
import { Prisma, Role } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { PasswordService } from "../users/password.service.js";
import { AssignCourseByEmailDto } from "./dto/assign-course-by-email.dto.js";
import { AssignCourseDto } from "./dto/assign-course.dto.js";
import { CreateAssistantDto } from "./dto/create-assistant.dto.js";
import { CreateTimeLogDto } from "./dto/create-time-log.dto.js";
import { ListAssistantsQueryDto } from "./dto/list-assistants-query.dto.js";
import { ReviewTimeLogDto } from "./dto/review-time-log.dto.js";
import { UpdateAssistantDto } from "./dto/update-assistant.dto.js";

const assistantPublicSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  createdAt: true,
} as const;

const courseSummarySelect = {
  id: true,
  code: true,
  name: true,
  term: true,
  professorId: true,
} as const;

@Injectable()
export class AssistantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
  ) {}

  private assertAssistantSelfAccess(assistantId: string, actor: AuthUser) {
    if (actor.role === Role.ASSISTANT && assistantId !== actor.sub) {
      throw new NotFoundException("Ayudante no encontrado");
    }
  }

  private assignmentOwnerFilter(actor: AuthUser) {
    return actor.role === Role.PROFESSOR
      ? { course: { professorId: actor.sub } }
      : {};
  }

  private assistantVisibilityFilter(actor: AuthUser): Prisma.UserWhereInput {
    if (actor.role === Role.ADMIN) {
      return { role: Role.ASSISTANT };
    }
    if (actor.role === Role.PROFESSOR) {
      return {
        role: Role.ASSISTANT,
        assignments: { some: { course: { professorId: actor.sub } } },
      };
    }
    return { id: actor.sub, role: Role.ASSISTANT };
  }

  private async assertProfessorCourse(
    tx: Pick<Prisma.TransactionClient, "course">,
    courseId: string,
    actor: AuthUser,
  ) {
    const course = await tx.course.findFirst({
      where: {
        id: courseId,
        ...(actor.role === Role.PROFESSOR ? { professorId: actor.sub } : {}),
      },
      select: { id: true },
    });
    if (!course) {
      throw new NotFoundException("La asignatura indicada no existe");
    }
  }

  private async assertNotSharedWithOtherProfessor(
    assistantId: string,
    actor: AuthUser,
    message: string,
  ) {
    if (actor.role !== Role.PROFESSOR) return;
    const shared = await this.prisma.courseAssistant.findFirst({
      where: {
        assistantId,
        course: { professorId: { not: actor.sub } },
      },
      select: { id: true },
    });
    if (shared) {
      throw new ConflictException(message);
    }
  }

  async create(dto: CreateAssistantDto, actor: AuthUser) {
    if (actor.role === Role.PROFESSOR && !dto.courseId) {
      throw new BadRequestException(
        "Debes seleccionar una asignatura tuya para registrar al ayudante.",
      );
    }

    const passwordHash = await this.passwords.hash(dto.password);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.user.findUnique({
          where: { email: dto.email },
          select: { id: true },
        });
        if (existing) {
          throw new ConflictException(
            "Ya existe un usuario con este correo electrónico",
          );
        }

        if (dto.courseId) {
          await this.assertProfessorCourse(tx, dto.courseId, actor);
        }

        const assistant = await tx.user.create({
          data: {
            email: dto.email,
            name: dto.name,
            passwordHash,
            role: Role.ASSISTANT,
          },
          select: assistantPublicSelect,
        });

        if (dto.courseId) {
          await tx.courseAssistant.create({
            data: {
              assistantId: assistant.id,
              courseId: dto.courseId,
              maxHours: dto.maxHours ?? 20,
              status: dto.status ?? "ACTIVE",
            },
          });
        }

        return assistant;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException(
          "Ya existe un usuario con este correo electrónico",
        );
      }
      throw error;
    }
  }

  findAll(query: ListAssistantsQueryDto, actor: AuthUser) {
    return this.prisma.user.findMany({
      where: this.assistantVisibilityFilter(actor),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: query.skip,
      take: query.take,
      select: assistantPublicSelect,
    });
  }

  async findOne(id: string, actor: AuthUser) {
    this.assertAssistantSelfAccess(id, actor);

    const assistant = await this.prisma.user.findFirst({
      where: { id, ...this.assistantVisibilityFilter(actor) },
      select: {
        ...assistantPublicSelect,
        assignments: {
          where: this.assignmentOwnerFilter(actor),
          include: {
            course: { select: courseSummarySelect },
          },
        },
      },
    });

    if (!assistant) {
      throw new NotFoundException("Ayudante no encontrado");
    }
    return assistant;
  }

  async update(id: string, dto: UpdateAssistantDto, actor: AuthUser) {
    await this.findOne(id, actor);
    await this.assertNotSharedWithOtherProfessor(
      id,
      actor,
      "Este ayudante también pertenece a asignaturas de otro docente y no puede editarse desde esta cuenta.",
    );

    if (dto.email) {
      const existing = await this.prisma.user.findFirst({
        where: { email: dto.email, NOT: { id } },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException(
          "El correo ya está en uso por otro usuario",
        );
      }
    }

    const passwordHash = dto.password
      ? await this.passwords.hash(dto.password)
      : undefined;

    return this.prisma.user.update({
      where: { id },
      data: {
        email: dto.email,
        name: dto.name,
        ...(passwordHash ? { passwordHash } : {}),
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        updatedAt: true,
      },
    });
  }

  async remove(id: string, actor: AuthUser) {
    const existing = await this.prisma.user.findFirst({
      where: { id, ...this.assistantVisibilityFilter(actor) },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException("Ayudante no encontrado");
    }

    await this.assertNotSharedWithOtherProfessor(
      id,
      actor,
      "Este ayudante también está asignado a asignaturas de otro docente. Usa «Quitar asignatura» para desvincularlo de tus ramos.",
    );

    await this.prisma.user.delete({ where: { id } });
    return { ok: true, id };
  }

  async assignCourse(
    assistantId: string,
    dto: AssignCourseDto,
    actor: AuthUser,
  ) {
    await this.findOne(assistantId, actor);
    return this.createAssignment(assistantId, dto, actor);
  }

  async assignCourseByEmail(dto: AssignCourseByEmailDto, actor: AuthUser) {
    const assistant = await this.prisma.user.findFirst({
      where: { email: dto.email, role: Role.ASSISTANT },
      select: { id: true },
    });
    if (!assistant) {
      throw new NotFoundException(
        "No existe un ayudante registrado con ese correo electrónico",
      );
    }

    return this.createAssignment(assistant.id, dto, actor);
  }

  private async createAssignment(
    assistantId: string,
    dto: AssignCourseDto,
    actor: AuthUser,
  ) {
    await this.assertProfessorCourse(this.prisma, dto.courseId, actor);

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
        "El ayudante ya está asignado a esta asignatura",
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
        course: { select: courseSummarySelect },
      },
    });
  }

  async getAssignments(assistantId: string, actor: AuthUser) {
    await this.findOne(assistantId, actor);
    return this.prisma.courseAssistant.findMany({
      where: {
        assistantId,
        ...this.assignmentOwnerFilter(actor),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: {
        course: { select: courseSummarySelect },
        timeLogs: { orderBy: [{ date: "desc" }, { createdAt: "desc" }] },
      },
    });
  }

  async removeAssignment(
    assistantId: string,
    assignmentId: string,
    actor: AuthUser,
  ) {
    const assignment = await this.prisma.courseAssistant.findFirst({
      where: {
        id: assignmentId,
        assistantId,
        ...this.assignmentOwnerFilter(actor),
      },
      select: { id: true },
    });
    if (!assignment) {
      throw new NotFoundException(
        "La asignación indicada no existe para este ayudante",
      );
    }
    await this.prisma.courseAssistant.delete({ where: { id: assignment.id } });
    return { ok: true, id: assignment.id };
  }

  async createTimeLog(
    assistantId: string,
    assignmentId: string,
    dto: CreateTimeLogDto,
    actor: AuthUser,
  ) {
    await this.findOne(assistantId, actor);

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const assignment = await tx.courseAssistant.findFirst({
            where: { id: assignmentId, assistantId },
            select: { id: true, maxHours: true },
          });
          if (!assignment) {
            throw new NotFoundException(
              "La asignación indicada no existe para este ayudante",
            );
          }

          const loggedHours = await tx.timeLog.aggregate({
            where: {
              courseAssistantId: assignment.id,
              status: { in: ["APPROVED", "PENDING"] },
            },
            _sum: { hours: true },
          });
          const usedCents = Math.round(
            Number(loggedHours._sum.hours ?? 0) * 100,
          );
          const availableCents = Math.max(
            assignment.maxHours * 100 - usedCents,
            0,
          );
          const requestedCents = Math.round(dto.hours * 100);
          if (requestedCents > availableCents) {
            throw new ConflictException(
              `Solo puedes registrar ${availableCents / 100} horas más para esta asignación.`,
            );
          }

          return tx.timeLog.create({
            data: {
              courseAssistantId: assignment.id,
              date: new Date(`${dto.date}T00:00:00.000Z`),
              hours: dto.hours,
              description: dto.description,
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2034"
      ) {
        throw new ConflictException(
          "El saldo de horas cambió mientras registrabas. Recarga e inténtalo nuevamente.",
        );
      }
      throw error;
    }
  }

  async reviewTimeLog(
    assistantId: string,
    assignmentId: string,
    logId: string,
    dto: ReviewTimeLogDto,
    actor: AuthUser,
  ) {
    const timeLog = await this.prisma.timeLog.findFirst({
      where: {
        id: logId,
        courseAssistantId: assignmentId,
        courseAssistant: {
          assistantId,
          ...this.assignmentOwnerFilter(actor),
        },
      },
      select: { id: true },
    });
    if (!timeLog) {
      throw new NotFoundException("El registro de horas indicado no existe");
    }

    const rejectionReason =
      dto.status === "REJECTED" ? dto.rejectionReason?.trim() || null : null;

    return this.prisma.timeLog.update({
      where: { id: timeLog.id },
      data: {
        status: dto.status,
        reviewedById: actor.sub,
        rejectionReason,
      },
    });
  }
}
