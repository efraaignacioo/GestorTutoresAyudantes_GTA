import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { UsersModule } from "../users/users.module.js";
import { AssistantsService } from "./assistants.service.js";
import { AssistantsController } from "./assistants.controller.js";

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [AssistantsController],
  providers: [AssistantsService],
})
export class AssistantsModule {}
