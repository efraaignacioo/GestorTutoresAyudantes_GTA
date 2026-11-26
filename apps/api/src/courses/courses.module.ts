import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { CoursesController } from "./courses.controller.js";
import { CoursesService } from "./courses.service.js";

@Module({
  imports: [AuthModule],
  controllers: [CoursesController],
  providers: [CoursesService, RolesGuard],
})
export class CoursesModule {}
