import { OmitType, PartialType } from "@nestjs/swagger";
import { CreateAssistantDto } from "./create-assistant.dto.js";

export class UpdateAssistantDto extends PartialType(
  OmitType(CreateAssistantDto, ["courseId", "maxHours", "status"] as const),
) {}
