import { Transform } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
} from "class-validator";

export class ReviewTimeLogDto {
  @ApiProperty({ enum: ["APPROVED", "REJECTED"] })
  @IsIn(["APPROVED", "REJECTED"])
  status!: "APPROVED" | "REJECTED";

  @ApiPropertyOptional({
    maxLength: 500,
    description: "Obligatoria al rechazar el registro.",
  })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((dto: ReviewTimeLogDto) => dto.status === "REJECTED")
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  rejectionReason?: string;
}
