import { Transform } from "class-transformer";
import {
  IsByteLength,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { AssistantStatus } from "../../generated/prisma/enums.js";

export class CreateAssistantDto {
  @ApiProperty({
    example: "ignacio.ayudante@utalca.cl",
    description: "Correo institucional del ayudante",
  })
  @Transform(({ value }) =>
    typeof value === "string" ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @IsNotEmpty()
  @MaxLength(254)
  email!: string;

  @ApiProperty({
    example: "Ignacio Guerra",
    description: "Nombre completo del ayudante",
  })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiProperty({
    example: "temporal123",
    minLength: 6,
    maxLength: 72,
    writeOnly: true,
    description: "Contraseña inicial provisoria (máximo 72 bytes UTF-8)",
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  @MaxLength(72)
  @IsByteLength(1, 72)
  password!: string;

  @ApiPropertyOptional({
    example: "00000000-0000-4000-8000-000000000000",
    description:
      "UUID de la asignatura inicial (obligatorio cuando registra un PROFESSOR)",
  })
  @IsOptional()
  @IsUUID("4")
  courseId?: string;

  @ApiPropertyOptional({
    default: 20,
    minimum: 1,
    maximum: 80,
    description: "Tope de horas para la asignación inicial",
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(80)
  maxHours?: number;

  @ApiPropertyOptional({
    enum: AssistantStatus,
    enumName: "AssistantStatus",
    default: AssistantStatus.ACTIVE,
  })
  @IsOptional()
  @IsEnum(AssistantStatus)
  status?: AssistantStatus;
}
