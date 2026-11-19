import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Prisma } from "../generated/prisma/client.js";
import type { Role } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { AUTH_SETTINGS } from "./auth-settings.js";
import type { AuthSettings } from "./auth-settings.js";
import { refreshClaims } from "./auth-user.js";

type RefreshClaims = NonNullable<ReturnType<typeof refreshClaims>>;
type Account = { id: string; email: string; role: Role };
type Tx = Prisma.TransactionClient;

function digest(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest();
}

function hashMatches(stored: string, token: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(stored)) return false;
  return timingSafeEqual(Buffer.from(stored, "hex"), digest(token));
}

@Injectable()
export class SessionTokensService {
  // Instancia sin defaults de firma: el refresh usa su propio secreto y audiencia.
  private readonly refreshJwt = new JwtService();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings,
  ) {}

  async start(user: Account, db: Pick<Tx, "refreshToken"> = this.prisma) {
    const id = randomUUID();
    const exp = Math.floor(Date.now() / 1000) + this.settings.refreshExpiresIn;
    const issued = await this.issue(user, id, id, exp);
    await db.refreshToken.create({ data: issued.row });
    return issued.response;
  }

  async rotate(token: string) {
    const claims = await this.verifyRefresh(token);
    if (!claims) throw new UnauthorizedException("Renovación no válida.");

    const response = await this.prisma.$transaction(
      async (tx) => {
        const row = await this.readLocked(tx, claims, token);
        if (!row) return null;
        if (row.revoked) {
          // Reutilización de un refresh ya rotado: se revoca toda la familia.
          if (row.replacedByTokenId) await this.revokeFamily(tx, claims);
          return null;
        }

        const id = randomUUID();
        const issued = await this.issue(row.user, id, claims.fid, claims.exp);
        await tx.refreshToken.create({ data: issued.row });
        await tx.refreshToken.update({
          where: { id: row.id },
          data: { revoked: true, replacedByTokenId: id },
        });
        return issued.response;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );

    if (!response) throw new UnauthorizedException("Renovación no válida.");
    return response;
  }

  async logout(token: string) {
    const claims = await this.verifyRefresh(token);
    if (!claims) {
      throw new UnauthorizedException("Credencial de sesión no válida.");
    }

    const ok = await this.prisma.$transaction(
      async (tx) => {
        const row = await this.readLocked(tx, claims, token);
        if (!row) return false;
        await this.revokeFamily(tx, claims);
        return true;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );

    if (!ok) throw new UnauthorizedException("Credencial de sesión no válida.");
    return { ok: true } as const;
  }

  private async verifyRefresh(
    token: string,
  ): Promise<RefreshClaims | undefined> {
    try {
      return refreshClaims(
        await this.refreshJwt.verifyAsync(token, {
          secret: this.settings.refreshSecret,
          algorithms: ["HS256"],
          issuer: this.settings.issuer,
          audience: this.settings.refreshAudience,
          ignoreExpiration: false,
        }),
      );
    } catch {
      return undefined;
    }
  }

  private async readLocked(tx: Tx, claims: RefreshClaims, token: string) {
    // La fila inicial de la familia actúa como punto común de bloqueo.
    const root = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM refresh_tokens
      WHERE id = ${claims.fid}::uuid AND "userId" = ${claims.sub}::uuid
      FOR UPDATE
    `;
    if (root.length !== 1) return null;

    const row = await tx.refreshToken.findUnique({
      where: { id: claims.jti },
      include: { user: { select: { id: true, email: true, role: true } } },
    });
    if (
      !row ||
      row.userId !== claims.sub ||
      row.familyId !== claims.fid ||
      row.expiresAt.getTime() !== claims.exp * 1000 ||
      row.expiresAt.getTime() <= Date.now() ||
      !hashMatches(row.tokenHash, token)
    )
      return null;
    return row;
  }

  private revokeFamily(tx: Tx, claims: RefreshClaims) {
    return tx.refreshToken.updateMany({
      where: { familyId: claims.fid, userId: claims.sub, revoked: false },
      data: { revoked: true },
    });
  }

  private async issue(
    user: Account,
    id: string,
    familyId: string,
    exp: number,
  ) {
    const now = Math.floor(Date.now() / 1000);
    if (exp <= now) throw new UnauthorizedException("Renovación no válida.");

    const accessToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email, role: user.role, kind: "access" },
      { jwtid: randomUUID() },
    );

    // El exp absoluto de la familia se fija una sola vez al iniciar sesión.
    const refreshToken = await this.refreshJwt.signAsync(
      { sub: user.id, kind: "refresh", fid: familyId, exp },
      {
        secret: this.settings.refreshSecret,
        algorithm: "HS256",
        issuer: this.settings.issuer,
        audience: this.settings.refreshAudience,
        jwtid: id,
      },
    );

    return {
      row: {
        id,
        familyId,
        userId: user.id,
        tokenHash: digest(refreshToken).toString("hex"),
        expiresAt: new Date(exp * 1000),
      },
      response: {
        access_token: accessToken,
        refresh_token: refreshToken,
        token_type: "Bearer" as const,
        expires_in: this.settings.expiresIn,
        refresh_expires_in: exp - now,
      },
    };
  }
}
