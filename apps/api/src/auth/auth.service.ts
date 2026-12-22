import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { Response } from 'express';
import { PrismaService } from '../common/prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { AdminJwtPayload } from './current-admin.decorator';
import { DiscordService } from '../lolbugi/scrim-stats/discord.service';

export type GoogleProfile = {
  email: string;
  name: string | null;
  picture: string | null;
};

@Injectable()
export class AuthService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly discord: DiscordService,
  ) {}

  /** 가입 요청 생기면 SUPER 들에게 Discord DM — 실패는 무시. Google 경로는 보통 memberId 없음. */
  private async notifyNewRequest(reqId: number) {
    const row = await this.prisma.accessRequest.findUnique({
      where: { id: reqId },
      select: { id: true, email: true, username: true, name: true, memberId: true },
    });
    if (!row) return;
    const memberName = row.memberId
      ? (await this.prisma.member.findUnique({ where: { id: row.memberId }, select: { name: true } }))?.name ?? null
      : null;
    await this.discord.notifyAccessRequest({ ...row, memberName }).catch(() => undefined);
  }

  async onApplicationBootstrap() {
    const count = await this.prisma.admin.count();
    if (count > 0) return;

    const username = this.config.get<string>('ADMIN_INIT_USERNAME');
    const password = this.config.get<string>('ADMIN_INIT_PASSWORD');
    const name = this.config.get<string>('ADMIN_INIT_NAME') ?? 'Admin';
    const email = this.config.get<string>('ADMIN_INIT_EMAIL');
    if (!username || !password) {
      this.logger.warn(
        'No admins in DB and ADMIN_INIT_USERNAME/PASSWORD not set — skipping bootstrap.',
      );
      return;
    }
    const passwordHash = await bcrypt.hash(password, 10);
    await this.prisma.admin.create({
      data: {
        username: username.toLowerCase(),
        email: email?.toLowerCase() ?? null,
        passwordHash,
        name,
        role: 'SUPER',
      },
    });
    this.logger.log(`Initial admin bootstrapped: ${username}`);
  }

  async validate(dto: LoginDto) {
    const admin = await this.prisma.admin.findUnique({
      where: { username: dto.username.toLowerCase() },
    });
    if (!admin) throw new UnauthorizedException('아이디 또는 비밀번호가 맞지 않습니다');
    const ok = await bcrypt.compare(dto.password, admin.passwordHash);
    if (!ok) throw new UnauthorizedException('아이디 또는 비밀번호가 맞지 않습니다');

    await this.prisma.admin.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });

    return admin;
  }

  // Google OAuth 로그인: 이메일이 Admin에 있어야 로그인 성공
  // 없으면 AccessRequest에 저장 (PENDING)
  async validateGoogle(profile: GoogleProfile): Promise<
    | {
        kind: 'LOGGED_IN';
        admin: { id: number; username: string; name: string | null; role: string };
      }
    | { kind: 'REQUESTED'; email: string }
  > {
    const email = profile.email.toLowerCase();
    const admin = await this.prisma.admin.findUnique({ where: { email } });

    if (admin) {
      const updates: any = { lastLoginAt: new Date() };
      if (profile.name && profile.name !== admin.name) updates.name = profile.name;
      if (profile.picture && profile.picture !== admin.avatarUrl) {
        updates.avatarUrl = profile.picture;
      }
      const updated = await this.prisma.admin.update({
        where: { id: admin.id },
        data: updates,
      });
      return { kind: 'LOGGED_IN', admin: updated };
    }

    // 기존 요청이 있는지 확인
    // 지운 요청도 찾아 다시 쓴다 (같은 이메일은 하나뿐)
    const existing = await this.prisma.accessRequest.findFirst({
      where: { email, deletedAt: undefined },
    });

    if (existing) {
      if (existing.status === 'REJECTED' || existing.deletedAt) {
        // 재요청 허용 — PENDING 으로 되돌림
        const updated = await this.prisma.accessRequest.update({
          where: { email },
          data: {
            deletedAt: null,
            status: 'PENDING',
            requestedAt: new Date(),
            respondedAt: null,
            respondedBy: null,
            name: profile.name ?? existing.name,
            avatarUrl: profile.picture ?? existing.avatarUrl,
          },
        });
        this.notifyNewRequest(updated.id).catch(() => undefined);
        return { kind: 'REQUESTED', email };
      }
      // APPROVED인데 Admin이 없으면(삭제됐을 때) 새로 요청 처리
      if (existing.status === 'APPROVED') {
        const updated = await this.prisma.accessRequest.update({
          where: { email },
          data: {
            deletedAt: null,
            status: 'PENDING',
            requestedAt: new Date(),
            respondedAt: null,
            respondedBy: null,
          },
        });
        this.notifyNewRequest(updated.id).catch(() => undefined);
      }
      return { kind: 'REQUESTED', email };
    }

    // 신규 요청
    const created = await this.prisma.accessRequest.create({
      data: {
        email,
        name: profile.name ?? null,
        avatarUrl: profile.picture ?? null,
      },
    });
    this.notifyNewRequest(created.id).catch(() => undefined);
    return { kind: 'REQUESTED', email };
  }

  async signToken(admin: {
    id: number;
    username: string;
    name: string | null;
    role: string;
  }): Promise<string> {
    const row = await this.prisma.admin.findUnique({ where: { id: admin.id }, select: { tokenVersion: true } });
    const payload: AdminJwtPayload = {
      sub: admin.id,
      tv: row?.tokenVersion ?? 0,
      username: admin.username,
      name: admin.name,
      role: admin.role,
    };
    return this.jwtService.signAsync(payload);
  }

  /** 토큰을 새로 찍어 로그인 쿠키에 담는다 — 로그인·자동 연장·내 비밀번호 변경 뒤에 쓴다 */
  async issueCookie(res: Response, admin: { id: number; username: string; name: string | null; role: string }) {
    const token = await this.signToken(admin);
    res.cookie('tj_auth', token, {
      httpOnly: true,
      secure: this.config.get<string>('NODE_ENV') === 'production',
      sameSite: 'lax',
      maxAge: this.getCookieMaxAgeMs(),
      path: '/',
    });
  }

  /** 이 계정의 모든 로그인을 끊는다 (토큰 세대 +1) */
  async revokeAll(adminId: number) {
    await this.prisma.admin.update({ where: { id: adminId }, data: { tokenVersion: { increment: 1 } } });
  }

  getCookieMaxAgeMs(): number {
    const raw = this.config.get<string>('JWT_EXPIRES_IN') ?? '7d';
    const m = raw.match(/^(\d+)([smhd])$/);
    if (!m) return 7 * 24 * 60 * 60 * 1000;
    const n = parseInt(m[1], 10);
    const unit = m[2];
    if (unit === 's') return n * 1000;
    if (unit === 'm') return n * 60 * 1000;
    if (unit === 'h') return n * 60 * 60 * 1000;
    return n * 24 * 60 * 60 * 1000;
  }
}
