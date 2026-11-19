import {
  Body,
  Controller,
  Delete,
  Get,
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
import { Role } from "../generated/prisma/client.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import type { AuthUser } from "../auth/auth-user.js";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { Roles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { AssistantsService } from "./assistants.service.js";
import { AssignCourseDto } from "./dto/assign-course.dto.js";
import { CreateAssistantDto } from "./dto/create-assistant.dto.js";
import { CreateTimeLogDto } from "./dto/create-time-log.dto.js";
import { ListAssistantsQueryDto } from "./dto/list-assistants-query.dto.js";
import { ReviewTimeLogDto } from "./dto/review-time-log.dto.js";
import { UpdateAssignmentDto } from "./dto/update-assignment.dto.js";
import { UpdateAssistantDto } from "./dto/update-assistant.dto.js";

@ApiTags("assistants")
@ApiBearerAuth("access-token")
@ApiResponse({ status: 401, description: "Token ausente o inválido." })
@ApiResponse({ status: 403, description: "Rol sin permisos." })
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
  create(@Body() dto: CreateAssistantDto) {
    return this.assistantsService.create(dto);
  }

  @Get()
  @Roles(Role.ADMIN, Role.PROFESSOR, Role.ASSISTANT)
  @ApiOperation({ summary: "Listar ayudantes registrados" })
  @ApiOkResponse({ description: "Listado paginado de ayudantes" })
  @ApiBadRequestResponse({ description: "Paginación inválida" })
  findAll(
    @Query() query: ListAssistantsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assistantsService.findAll(query, user);
  }

  @Get(":id")
  @Roles(Role.ADMIN, Role.PROFESSOR, Role.ASSISTANT)
  @ApiOperation({
    summary: "Obtener un ayudante por UUID con sus ramos asignados",
  })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiOkResponse({ description: "Ayudante encontrado" })
  @ApiNotFoundResponse({ description: "Ayudante no encontrado" })
  findOne(
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assistantsService.findOne(id, user);
  }

  @Patch(":id")
  @Roles(Role.ADMIN, Role.PROFESSOR)
  @ApiOperation({ summary: "Actualizar parcialmente un ayudante" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiOkResponse({ description: "Ayudante actualizado" })
  @ApiNotFoundResponse({ description: "Ayudante no encontrado" })
  update(
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @Body() dto: UpdateAssistantDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assistantsService.update(id, dto, user);
  }

  @Delete(":id")
  @Roles(Role.ADMIN, Role.PROFESSOR)
  @ApiOperation({
    summary: "Eliminar la cuenta o desactivar las asignaciones del profesor",
  })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiOkResponse({ description: "Ayudante eliminado" })
  @ApiNotFoundResponse({ description: "Ayudante no encontrado" })
  remove(
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @CurrentUser() user: AuthUser,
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
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @Body() dto: AssignCourseDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assistantsService.assignCourse(id, dto, user);
  }

  @Patch(":id/assignments/:assignmentId")
  @Roles(Role.ADMIN, Role.PROFESSOR)
  @ApiOperation({ summary: "Actualizar el tope o estado de una asignación" })
  @ApiParam({ name: "id", format: "uuid", description: "UUID del ayudante" })
  @ApiParam({
    name: "assignmentId",
    format: "uuid",
    description: "UUID de la asignación",
  })
  @ApiOkResponse({ description: "Asignación actualizada" })
  @ApiNotFoundResponse({ description: "Asignación no disponible" })
  updateAssignment(
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @Param("assignmentId", new ParseUUIDPipe({ version: "4" }))
    assignmentId: string,
    @Body() dto: UpdateAssignmentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assistantsService.updateAssignment(id, assignmentId, dto, user);
  }

  @Get(":id/assignments")
  @Roles(Role.ADMIN, Role.PROFESSOR, Role.ASSISTANT)
  @ApiOperation({
    summary: "Consultar las asignaciones y bitácora de horas del ayudante",
  })
  @ApiParam({ name: "id", format: "uuid", description: "UUID del ayudante" })
  @ApiOkResponse({ description: "Listado de asignaciones del ayudante" })
  @ApiNotFoundResponse({ description: "Ayudante no encontrado" })
  getAssignments(
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assistantsService.getAssignments(id, user);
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
  @ApiBadRequestResponse({
    description: "UUID, fecha, horas o descripción inválidos",
  })
  @ApiNotFoundResponse({ description: "Ayudante o asignación no encontrada" })
  createTimeLog(
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @Param("assignmentId", new ParseUUIDPipe({ version: "4" }))
    assignmentId: string,
    @Body() dto: CreateTimeLogDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assistantsService.createTimeLog(id, assignmentId, dto, user);
  }

  @Patch(":id/assignments/:assignmentId/time-logs/:timeLogId/review")
  @Roles(Role.ADMIN, Role.PROFESSOR)
  @ApiOperation({ summary: "Aprobar o rechazar un registro de horas" })
  @ApiParam({ name: "id", format: "uuid", description: "UUID del ayudante" })
  @ApiParam({
    name: "assignmentId",
    format: "uuid",
    description: "UUID de la asignación",
  })
  @ApiParam({
    name: "timeLogId",
    format: "uuid",
    description: "UUID del registro de horas",
  })
  @ApiOkResponse({ description: "Registro de horas revisado" })
  @ApiBadRequestResponse({ description: "Revisión inválida" })
  @ApiConflictResponse({ description: "El registro ya fue revisado" })
  @ApiNotFoundResponse({ description: "Registro no disponible" })
  reviewTimeLog(
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @Param("assignmentId", new ParseUUIDPipe({ version: "4" }))
    assignmentId: string,
    @Param("timeLogId", new ParseUUIDPipe({ version: "4" }))
    timeLogId: string,
    @Body() dto: ReviewTimeLogDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assistantsService.reviewTimeLog(
      id,
      assignmentId,
      timeLogId,
      dto,
      user,
    );
  }
}
