import { SetMetadata } from "@nestjs/common";
import type { Role } from "../generated/prisma/client.js";

export const ROLES_KEY = Symbol("roles");
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
