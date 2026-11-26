import { Transform } from "class-transformer";
import {
  IsByteLength,
  IsEmail,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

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
}
