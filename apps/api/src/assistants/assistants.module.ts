import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { UsersModule } from "../users/users.module.js";
import { AssistantsController } from "./assistants.controller.js";
import { AssistantsService } from "./assistants.service.js";

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [AssistantsController],
  providers: [AssistantsService, RolesGuard],
})
export class AssistantsModule {}
