import { Transform } from "class-transformer";
import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsNotEmpty, MaxLength } from "class-validator";
import { AssignCourseDto } from "./assign-course.dto.js";

export class AssignCourseByEmailDto extends AssignCourseDto {
  @ApiProperty({
    example: "ignacio.ayudante@utalca.cl",
    description: "Correo del ayudante ya registrado en el sistema",
  })
  @Transform(({ value }) =>
    typeof value === "string" ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @IsNotEmpty()
  @MaxLength(254)
  email!: string;
}
