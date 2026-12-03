import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../src/auth/auth-user.js";
import { Role } from "../src/generated/prisma/client.js";
import { AssistantsService } from "../src/assistants/assistants.service.js";
import { CreateAssistantDto } from "../src/assistants/dto/create-assistant.dto.js";
import { ReviewTimeLogDto } from "../src/assistants/dto/review-time-log.dto.js";

const adminActor: AuthUser = {
  sub: "00000000-0000-4000-8000-000000000001",
  email: "admin@example.test",
  name: "Admin",
  role: Role.ADMIN,
};

const professorActor: AuthUser = {
  sub: "11111111-1111-4111-8111-111111111111",
  email: "profesor@example.test",
  name: "Profesor",
  role: Role.PROFESSOR,
};

const assistantActor: AuthUser = {
  sub: "22222222-2222-4222-8222-222222222222",
  email: "ayudante@example.test",
  name: "Ayudante",
  role: Role.ASSISTANT,
};

describe("Assistants DTOs", () => {
  it("accepts APPROVED and REJECTED in ReviewTimeLogDto and rejects PENDING", async () => {
    const ok = plainToInstance(ReviewTimeLogDto, {
      status: "REJECTED",
      rejectionReason: "  Falta detalle  ",
    });
    expect(ok.rejectionReason).toBe("Falta detalle");
    await expect(validate(ok)).resolves.toHaveLength(0);

    const invalid = plainToInstance(ReviewTimeLogDto, { status: "PENDING" });
    await expect(validate(invalid)).resolves.not.toHaveLength(0);
  });

  it("enforces 72-byte UTF-8 limit on CreateAssistantDto password", async () => {
    const valid = plainToInstance(CreateAssistantDto, {
      email: "a@example.test",
      name: "Camila",
      password: "clave-segura-123",
    });
    await expect(validate(valid)).resolves.toHaveLength(0);

    const tooManyBytes = plainToInstance(CreateAssistantDto, {
      email: "a@example.test",
      name: "Camila",
      password: "😀".repeat(19),
    });
    await expect(validate(tooManyBytes)).resolves.not.toHaveLength(0);
  });
});

describe("AssistantsService authorization and hashing", () => {
  it("rejects registering hours above the remaining assignment limit", async () => {
    const createMock = vi.fn().mockResolvedValue({ id: "new-log" });
    const aggregateMock = vi.fn().mockResolvedValue({
      _sum: { hours: "10.00" },
    });
    const transaction = vi.fn(async (callback) =>
      callback({
        courseAssistant: {
          findFirst: vi.fn().mockResolvedValue({
            id: "66666666-6666-4666-8666-666666666666",
            maxHours: 20,
          }),
        },
        timeLog: { aggregate: aggregateMock, create: createMock },
      } as never),
    );
    const prisma = {
      user: {
        findFirst: vi.fn().mockResolvedValue({ id: assistantActor.sub }),
      },
      $transaction: transaction,
    };
    const service = new AssistantsService(prisma as never, {} as never);

    await expect(
      service.createTimeLog(
        assistantActor.sub,
        "66666666-6666-4666-8666-666666666666",
        { date: "2026-11-20", hours: 10.01, description: "Laboratorio" },
        assistantActor,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(aggregateMock).toHaveBeenCalledWith({
      where: {
        courseAssistantId: "66666666-6666-4666-8666-666666666666",
        status: { in: ["APPROVED", "PENDING"] },
      },
      _sum: { hours: true },
    });
    expect(createMock).not.toHaveBeenCalled();
  });

  it("accepts a time log exactly equal to the remaining assignment limit", async () => {
    const createMock = vi.fn().mockResolvedValue({ id: "new-log" });
    const transaction = vi.fn(async (callback) =>
      callback({
        courseAssistant: {
          findFirst: vi.fn().mockResolvedValue({
            id: "66666666-6666-4666-8666-666666666666",
            maxHours: 20,
          }),
        },
        timeLog: {
          aggregate: vi.fn().mockResolvedValue({
            _sum: { hours: "10.00" },
          }),
          create: createMock,
        },
      } as never),
    );
    const prisma = {
      user: {
        findFirst: vi.fn().mockResolvedValue({ id: assistantActor.sub }),
      },
      $transaction: transaction,
    };
    const service = new AssistantsService(prisma as never, {} as never);

    await expect(
      service.createTimeLog(
        assistantActor.sub,
        "66666666-6666-4666-8666-666666666666",
        { date: "2026-11-20", hours: 10, description: "Laboratorio" },
        assistantActor,
      ),
    ).resolves.toEqual({ id: "new-log" });
    expect(createMock).toHaveBeenCalledOnce();
  });

  it("hashes password on assistant creation instead of storing plaintext", async () => {
    const createMock = vi.fn().mockResolvedValue({
      id: assistantActor.sub,
      email: "nuevo@example.test",
      name: "Nuevo",
      role: Role.ASSISTANT,
      createdAt: new Date(),
    });
    const assignmentCreateMock = vi.fn().mockResolvedValue({ id: "assign-1" });
    const prisma = {
      $transaction: vi.fn(async (callback) =>
        callback({
          user: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: createMock,
          },
          course: {
            findFirst: vi.fn().mockResolvedValue({
              id: "44444444-4444-4444-8444-444444444444",
            }),
          },
          courseAssistant: {
            create: assignmentCreateMock,
          },
        } as never),
      ),
    };
    const passwords = {
      hash: vi.fn().mockResolvedValue("$2b$12$hashed_value"),
    };

    const service = new AssistantsService(prisma as never, passwords as never);
    await service.create(
      {
        email: "nuevo@example.test",
        name: "Nuevo",
        password: "temporal123",
        courseId: "44444444-4444-4444-8444-444444444444",
      },
      professorActor,
    );

    expect(passwords.hash).toHaveBeenCalledWith("temporal123");
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          passwordHash: "$2b$12$hashed_value",
          role: Role.ASSISTANT,
        }),
      }),
    );
    expect(assignmentCreateMock).toHaveBeenCalledOnce();
  });

  it("requires initial courseId when professor creates an assistant", async () => {
    const service = new AssistantsService({} as never, {} as never);
    await expect(
      service.create(
        {
          email: "nuevo@example.test",
          name: "Nuevo",
          password: "temporal123",
        },
        professorActor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("scopes findAll to professor's courses while ADMIN sees all assistants", async () => {
    const findManyMock = vi.fn().mockResolvedValue([]);
    const service = new AssistantsService(
      { user: { findMany: findManyMock } } as never,
      {} as never,
    );

    await service.findAll({ skip: 0, take: 20 }, professorActor);
    expect(findManyMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          role: Role.ASSISTANT,
          assignments: {
            some: { course: { professorId: professorActor.sub } },
          },
        },
      }),
    );

    await service.findAll({ skip: 0, take: 20 }, adminActor);
    expect(findManyMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { role: Role.ASSISTANT },
      }),
    );
  });

  it("allows professor to delete exclusive assistant but blocks deleting shared assistant", async () => {
    const deleteMock = vi.fn().mockResolvedValue({ id: assistantActor.sub });
    const sharedPrisma = {
      user: {
        findFirst: vi.fn().mockResolvedValue({ id: assistantActor.sub }),
        delete: deleteMock,
      },
      courseAssistant: {
        findFirst: vi.fn().mockResolvedValue({ id: "other-course-assign" }),
      },
    };
    const sharedService = new AssistantsService(
      sharedPrisma as never,
      {} as never,
    );
    await expect(
      sharedService.remove(assistantActor.sub, professorActor),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(deleteMock).not.toHaveBeenCalled();

    const exclusivePrisma = {
      user: {
        findFirst: vi.fn().mockResolvedValue({ id: assistantActor.sub }),
        delete: deleteMock,
      },
      courseAssistant: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    const exclusiveService = new AssistantsService(
      exclusivePrisma as never,
      {} as never,
    );
    await expect(
      exclusiveService.remove(assistantActor.sub, professorActor),
    ).resolves.toEqual({ ok: true, id: assistantActor.sub });
    expect(deleteMock).toHaveBeenCalledWith({
      where: { id: assistantActor.sub },
    });
  });

  it("blocks assistant from reading another assistant's assignments", async () => {
    const service = new AssistantsService({} as never, {} as never);
    await expect(
      service.getAssignments(
        "33333333-3333-4333-8333-333333333333",
        assistantActor,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("blocks professor from assigning a course owned by someone else", async () => {
    const prisma = {
      user: {
        findFirst: vi.fn().mockResolvedValue({ id: assistantActor.sub }),
      },
      course: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    const service = new AssistantsService(prisma as never, {} as never);
    await expect(
      service.assignCourse(
        assistantActor.sub,
        { courseId: "44444444-4444-4444-8444-444444444444" },
        professorActor,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("assigns an existing assistant by email to professor's own course", async () => {
    const createMock = vi.fn().mockResolvedValue({ id: "assign-by-email" });
    const prisma = {
      user: {
        findFirst: vi.fn().mockResolvedValue({ id: assistantActor.sub }),
      },
      course: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: "44444444-4444-4444-8444-444444444444" }),
      },
      courseAssistant: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: createMock,
      },
    };
    const service = new AssistantsService(prisma as never, {} as never);

    await expect(
      service.assignCourseByEmail(
        {
          email: "ayudante@example.test",
          courseId: "44444444-4444-4444-8444-444444444444",
          maxHours: 15,
        },
        professorActor,
      ),
    ).resolves.toEqual({ id: "assign-by-email" });
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          assistantId: assistantActor.sub,
          courseId: "44444444-4444-4444-8444-444444444444",
          maxHours: 15,
        }),
      }),
    );
  });

  it("clears rejectionReason when approving a time log", async () => {
    const updateMock = vi.fn().mockResolvedValue({
      id: "55555555-5555-4555-8555-555555555555",
      status: "APPROVED",
      rejectionReason: null,
    });
    const prisma = {
      timeLog: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: "55555555-5555-4555-8555-555555555555" }),
        update: updateMock,
      },
    };
    const service = new AssistantsService(prisma as never, {} as never);
    await service.reviewTimeLog(
      assistantActor.sub,
      "66666666-6666-4666-8666-666666666666",
      "55555555-5555-4555-8555-555555555555",
      { status: "APPROVED", rejectionReason: "Se ignora" },
      professorActor,
    );

    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "55555555-5555-4555-8555-555555555555" },
      data: {
        status: "APPROVED",
        reviewedById: professorActor.sub,
        rejectionReason: null,
      },
    });
  });

  it("blocks professor from removing an assignment from another professor's course", async () => {
    const prisma = {
      courseAssistant: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    const service = new AssistantsService(prisma as never, {} as never);
    await expect(
      service.removeAssignment(
        assistantActor.sub,
        "66666666-6666-4666-8666-666666666666",
        professorActor,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("removes assignment owned by the professor", async () => {
    const deleteMock = vi.fn().mockResolvedValue({
      id: "66666666-6666-4666-8666-666666666666",
    });
    const prisma = {
      courseAssistant: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: "66666666-6666-4666-8666-666666666666" }),
        delete: deleteMock,
      },
    };
    const service = new AssistantsService(prisma as never, {} as never);
    const result = await service.removeAssignment(
      assistantActor.sub,
      "66666666-6666-4666-8666-666666666666",
      professorActor,
    );

    expect(deleteMock).toHaveBeenCalledWith({
      where: { id: "66666666-6666-4666-8666-666666666666" },
    });
    expect(result).toEqual({
      ok: true,
      id: "66666666-6666-4666-8666-666666666666",
    });
  });
});
