import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";
import { UsersService } from "../users/users.service.js";
import { PasswordService } from "../users/password.service.js";
import type { SignupDto } from "./dto/signup.dto.js";
import type { LoginDto } from "./dto/login.dto.js";
import { SessionTokensService } from "./session-tokens.service.js";

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionTokensService,
  ) {}

  signup(dto: SignupDto) {
    return this.prisma.$transaction(async (tx) => {
      const user = await this.users.create(dto, tx);
      return this.sessions.start(user, tx);
    });
  }

  async login(dto: LoginDto) {
    const user = await this.users.findForLogin(dto.email);
    const matches = await this.passwords.verify(
      dto.password,
      user?.passwordHash,
    );
    if (!user || !matches) {
      throw new UnauthorizedException("Credenciales inválidas.");
    }
    return this.sessions.start(user);
  }

  refresh(token: string) {
    return this.sessions.rotate(token);
  }

  logout(token: string) {
    return this.sessions.logout(token);
  }
}
