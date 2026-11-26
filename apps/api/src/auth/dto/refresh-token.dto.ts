import { ApiProperty } from "@nestjs/swagger";
import { IsString, Matches, MaxLength } from "class-validator";

export class RefreshTokenDto {
  @ApiProperty({
    type: String,
    maxLength: 2048,
    writeOnly: true,
    description: "JWT de renovación recibido al iniciar o renovar la sesión.",
  })
  @IsString()
  @MaxLength(2048)
  @Matches(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
  refresh_token!: string;
}
