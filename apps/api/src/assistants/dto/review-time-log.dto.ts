import { Transform } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import { LogStatus } from "../../generated/prisma/enums.js";

const REVIEWABLE_STATUSES = [LogStatus.APPROVED, LogStatus.REJECTED] as const;
export type ReviewableLogStatus = (typeof REVIEWABLE_STATUSES)[number];

export class ReviewTimeLogDto {
  @ApiProperty({
    enum: REVIEWABLE_STATUSES,
    description: "Decisión de revisión del registro de horas",
  })
  @IsIn(REVIEWABLE_STATUSES)
  status!: ReviewableLogStatus;

  @ApiPropertyOptional({
    maxLength: 500,
    nullable: true,
    description: "Motivo opcional cuando el registro es rechazado",
  })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(500)
  rejectionReason?: string | null;
}
