import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import type { AuthUser } from "../auth/auth-user.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { Roles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { Role } from "../generated/prisma/client.js";
import { AssistantsService } from "./assistants.service.js";
import { AssignCourseByEmailDto } from "./dto/assign-course-by-email.dto.js";
import { AssignCourseDto } from "./dto/assign-course.dto.js";
import { CreateAssistantDto } from "./dto/create-assistant.dto.js";
import { CreateTimeLogDto } from "./dto/create-time-log.dto.js";
import { ListAssistantsQueryDto } from "./dto/list-assistants-query.dto.js";
import { ReviewTimeLogDto } from "./dto/review-time-log.dto.js";
import { UpdateAssistantDto } from "./dto/update-assistant.dto.js";

@ApiTags("assistants")
@ApiBearerAuth("access-token")
@ApiResponse({ status: 401, description: "Token ausente o inválido." })
@ApiResponse({ status: 403, description: "Permisos insuficientes." })
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller("assistants")
export class AssistantsController {
  constructor(private readonly assistantsService: AssistantsService) {}

  @Post()
  @Roles(Role.ADMIN, Role.PROFESSOR)
  @ApiOperation({ summary: "Crear un nuevo ayudante" })
  @ApiCreatedResponse({ description: "Ayudante creado exitosamente" })
  @ApiBadRequestResponse({ description: "Datos de entrada inválidos" })
  @ApiConflictResponse({ description: "El correo ya existe" })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAssistantDto) {
    return this.assistantsService.create(dto, user);
  }

  @Get()
  @Roles(Role.ADMIN, Role.PROFESSOR)
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Listar ayudantes visibles (todos para ADMIN; asignados a sus ramos para PROFESSOR)",
  })
  @ApiOkResponse({ description: "Listado paginado de ayudantes" })
  @ApiBadRequestResponse({ description: "Paginación inválida" })
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ListAssistantsQueryDto,
  ) {
    return this.assistantsService.findAll(query, user);
  }

  @Post("assignments/by-email")
  @Roles(Role.ADMIN, Role.PROFESSOR)
  @ApiOperation({
    summary: "Asignar una asignatura a un ayudante ya existente por su correo",
  })
  @ApiCreatedResponse({ description: "Asignación realizada" })
  @ApiNotFoundResponse({ description: "Ayudante o asignatura no encontrada" })
  @ApiConflictResponse({
    description: "El ayudante ya estaba asignado a este ramo",
  })
  assignCourseByEmail(
    @CurrentUser() user: AuthUser,
    @Body() dto: AssignCourseByEmailDto,
  ) {
    return this.assistantsService.assignCourseByEmail(dto, user);
  }

  @Get("me/assignments")
  @Roles(Role.ASSISTANT)
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Consultar mis asignaciones y bitácora de horas como ayudante",
  })
  @ApiOkResponse({ description: "Listado de asignaciones del ayudante actual" })
  getMyAssignments(@CurrentUser() user: AuthUser) {
    return this.assistantsService.getAssignments(user.sub, user);
  }

  @Get(":id")
  @Roles(Role.ADMIN, Role.PROFESSOR, Role.ASSISTANT)
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Obtener un ayudante por UUID con sus ramos asignados",
  })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiOkResponse({ description: "Ayudante encontrado" })
  @ApiNotFoundResponse({ description: "Ayudante no encontrado" })
  findOne(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
  ) {
    return this.assistantsService.findOne(id, user);
  }

  @Patch(":id")
  @Roles(Role.ADMIN, Role.PROFESSOR)
  @ApiOperation({ summary: "Actualizar parcialmente un ayudante" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiOkResponse({ description: "Ayudante actualizado" })
  @ApiNotFoundResponse({ description: "Ayudante no encontrado" })
  @ApiConflictResponse({
    description: "Correo duplicado o ayudante compartido con otro docente",
  })
  update(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @Body() dto: UpdateAssistantDto,
  ) {
    return this.assistantsService.update(id, dto, user);
  }

  @Delete(":id")
  @Roles(Role.ADMIN, Role.PROFESSOR)
  @ApiOperation({
    summary:
      "Eliminar un ayudante (ADMIN cualquiera; PROFESSOR solo si es exclusivo de sus ramos)",
  })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiOkResponse({ description: "Ayudante eliminado" })
  @ApiNotFoundResponse({ description: "Ayudante no encontrado" })
  @ApiConflictResponse({
    description: "El ayudante también está asignado a ramos de otro docente",
  })
  remove(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
  ) {
    return this.assistantsService.remove(id, user);
  }

  @Post(":id/assignments")
  @Roles(Role.ADMIN, Role.PROFESSOR)
  @ApiOperation({
    summary: "Asignar una asignatura y fijar tope de horas a un ayudante",
  })
  @ApiParam({ name: "id", format: "uuid", description: "UUID del ayudante" })
  @ApiCreatedResponse({ description: "Asignación realizada" })
  @ApiNotFoundResponse({ description: "Ayudante o asignatura no encontrada" })
  @ApiConflictResponse({
    description: "El ayudante ya estaba asignado a este ramo",
  })
  assignCourse(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @Body() dto: AssignCourseDto,
  ) {
    return this.assistantsService.assignCourse(id, dto, user);
  }

  @Get(":id/assignments")
  @Roles(Role.ADMIN, Role.PROFESSOR, Role.ASSISTANT)
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Consultar las asignaciones y bitácora de horas del ayudante",
  })
  @ApiParam({ name: "id", format: "uuid", description: "UUID del ayudante" })
  @ApiOkResponse({ description: "Listado de asignaciones del ayudante" })
  @ApiNotFoundResponse({ description: "Ayudante no encontrado" })
  getAssignments(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
  ) {
    return this.assistantsService.getAssignments(id, user);
  }

  @Delete(":id/assignments/:assignmentId")
  @Roles(Role.ADMIN, Role.PROFESSOR)
  @ApiOperation({
    summary: "Quitar una asignatura asignada a un ayudante",
  })
  @ApiParam({ name: "id", format: "uuid", description: "UUID del ayudante" })
  @ApiParam({
    name: "assignmentId",
    format: "uuid",
    description: "UUID de la asignación",
  })
  @ApiOkResponse({ description: "Asignación eliminada" })
  @ApiNotFoundResponse({ description: "Ayudante o asignación no encontrada" })
  removeAssignment(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @Param("assignmentId", new ParseUUIDPipe({ version: "4" }))
    assignmentId: string,
  ) {
    return this.assistantsService.removeAssignment(id, assignmentId, user);
  }

  @Post(":id/assignments/:assignmentId/time-logs")
  @Roles(Role.ADMIN, Role.ASSISTANT)
  @ApiOperation({ summary: "Registrar horas trabajadas en una asignación" })
  @ApiParam({ name: "id", format: "uuid", description: "UUID del ayudante" })
  @ApiParam({
    name: "assignmentId",
    format: "uuid",
    description: "UUID de la asignación",
  })
  @ApiCreatedResponse({ description: "Registro de horas creado" })
  @ApiConflictResponse({
    description: "Las horas solicitadas superan el saldo de la asignación",
  })
  @ApiBadRequestResponse({
    description: "UUID, fecha, horas o descripción inválidos",
  })
  @ApiNotFoundResponse({ description: "Ayudante o asignación no encontrada" })
  createTimeLog(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @Param("assignmentId", new ParseUUIDPipe({ version: "4" }))
    assignmentId: string,
    @Body() dto: CreateTimeLogDto,
  ) {
    return this.assistantsService.createTimeLog(id, assignmentId, dto, user);
  }

  @Patch(":id/assignments/:assignmentId/time-logs/:logId/review")
  @Roles(Role.ADMIN, Role.PROFESSOR)
  @ApiOperation({
    summary: "Aprobar o rechazar un registro de horas trabajadas",
  })
  @ApiParam({ name: "id", format: "uuid", description: "UUID del ayudante" })
  @ApiParam({
    name: "assignmentId",
    format: "uuid",
    description: "UUID de la asignación",
  })
  @ApiParam({
    name: "logId",
    format: "uuid",
    description: "UUID del registro de horas",
  })
  @ApiOkResponse({ description: "Registro de horas revisado" })
  @ApiBadRequestResponse({ description: "Estado o motivo inválido" })
  @ApiNotFoundResponse({ description: "Registro de horas no encontrado" })
  reviewTimeLog(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @Param("assignmentId", new ParseUUIDPipe({ version: "4" }))
    assignmentId: string,
    @Param("logId", new ParseUUIDPipe({ version: "4" })) logId: string,
    @Body() dto: ReviewTimeLogDto,
  ) {
    return this.assistantsService.reviewTimeLog(
      id,
      assignmentId,
      logId,
      dto,
      user,
    );
  }
}
