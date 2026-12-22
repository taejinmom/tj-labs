import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { PrismaService } from '../common/prisma/prisma.service';
import { IS_PUBLIC_KEY } from './public.decorator';
import { AdminJwtPayload } from './current-admin.decorator';

export const AUTH_COOKIE = 'tj_auth';
// USER(보기 전용)도 할 수 있는 쓰기 — 로그아웃·내 화면 설정·건의사항 쓰기/내 글 지우기
const USER_WRITABLE = [/^POST .*\/auth\/logout$/, /^PATCH .*\/me\/preferences$/, /^POST .*\/feedback$/, /^DELETE .*\/feedback\/\d+$/, /^PATCH .*\/feedback\/\d+\/read$/];

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const token = this.extractToken(req);
    if (!token) throw new UnauthorizedException('Not authenticated');

    let payload: AdminJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<AdminJwtPayload>(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    // 토큰은 최대 JWT_EXPIRES_IN 동안 살아 있으므로, 삭제·권한 변경이 즉시 반영되도록
    // 매 요청 DB 의 현재 관리자 상태를 기준으로 삼는다.
    const admin = await this.prisma.admin.findUnique({
      where: { id: payload.sub },
      select: { id: true, username: true, name: true, role: true },
    });
    if (!admin) throw new UnauthorizedException('Account no longer exists');

    // USER 는 보기 전용 — 읽기 말고는 로그아웃·내 화면 설정만 (2026-12-16 박태진)
    if (admin.role === 'USER' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !USER_WRITABLE.some((p) => p.test(`${req.method} ${req.path}`))) {
      throw new ForbiddenException('보기 전용 계정이라 바꿀 수 없어요');
    }

    (req as any).admin = {
      sub: admin.id,
      username: admin.username,
      name: admin.name,
      role: admin.role,
    } satisfies AdminJwtPayload;
    return true;
  }

  private extractToken(req: Request): string | null {
    const cookies = (req as any).cookies as Record<string, string> | undefined;
    if (cookies && cookies[AUTH_COOKIE]) return cookies[AUTH_COOKIE];
    const auth = req.headers.authorization;
    if (auth && auth.startsWith('Bearer ')) return auth.slice(7);
    return null;
  }
}
