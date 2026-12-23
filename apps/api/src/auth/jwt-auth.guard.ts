import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request, Response } from 'express';
import { PrismaService } from '../common/prisma/prisma.service';
import { IS_PUBLIC_KEY } from './public.decorator';
import { AdminJwtPayload } from './current-admin.decorator';
import { AuthService } from './auth.service';
import { SettingsService, type MenuKey } from '../settings/settings.service';

// 메뉴에 딸린 쓰기 — 이 주소로 바꾸려면 그 메뉴의 「쓰기」 권한이 있어야 한다. 등급(@Roles)보다 먼저 본다 (2026-12-23 박태진)
// [주소, 메뉴, 필요한 권한] — predict 는 바꾸는 게 없는 계산이라 읽기면 된다
const MENU_WRITES: [RegExp, MenuKey, 'READ' | 'WRITE'][] = [
  [/\/lolbugi\/members(\/|$)/, 'members', 'WRITE'],
  [/\/lolbugi\/fees(\/|$)/, 'fees', 'WRITE'],
  [/\/lolbugi\/events(\/|$)/, 'events', 'WRITE'],
  [/\/lolbugi\/transactions(\/|$)/, 'ledger', 'WRITE'],
  [/\/lolbugi\/leagues(\/|$)/, 'league_home', 'WRITE'],
  [/\/scrim-stats\/internal-tier\/\d+$/, 'tiers', 'WRITE'],
  [/\/scrim-stats\/top-players\/designated$/, 'pinball', 'WRITE'],
  [/\/scrim-stats\/predict$/, 'scrim', 'READ'],
  [/\/scrim-stats\/(apply-tiers|sync|accounts)(\/|$)/, 'stats', 'WRITE'],
];

// 쓰는 동안은 로그인 자동 연장 — 토큰을 받은 지 하루가 지났으면 새로 찍어 준다 (2026-12-23 박태진)
const RENEW_AFTER_SEC = 24 * 60 * 60;
// 접속자 보기 — 마지막으로 쓴 때를 1분에 한 번만 적는다 (요청마다 쓰면 DB 가 바쁘다)
const SEEN_EVERY_MS = 60 * 1000;
const lastSeenWrite = new Map<number, number>();

export const AUTH_COOKIE = 'tj_auth';
// USER(보기 전용)도 할 수 있는 쓰기 — 로그아웃·내 화면 설정·건의사항 쓰기/내 글 지우기
const USER_WRITABLE = [/^POST .*\/auth\/logout$/, /^PATCH .*\/me\/preferences$/, /^POST .*\/feedback$/, /^DELETE .*\/feedback\/\d+$/, /^PATCH .*\/feedback\/\d+\/read$/, /^POST .*\/auth\/logout-all$/, /^PATCH .*\/auth\/me\/member$/, /^POST .*\/auth\/me\/member\/missing$/];

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly settings: SettingsService,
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
      select: { id: true, username: true, name: true, role: true, tokenVersion: true },
    });
    if (!admin) throw new UnauthorizedException('Account no longer exists');
    // 비밀번호 변경·「모든 기기에서 로그아웃」 뒤의 옛 토큰은 무효
    if ((payload.tv ?? 0) !== admin.tokenVersion) throw new UnauthorizedException('Session revoked');

    // 메뉴에 딸린 쓰기는 권한(읽기/쓰기)으로 — 최고관리자는 늘 된다
    const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    const menuRule = write ? MENU_WRITES.find(([re]) => re.test(req.path)) : undefined;
    if (menuRule && admin.role !== 'SUPER') {
      const lv = (await this.settings.getMyAccess(admin.id))[menuRule[1]];
      const ok = menuRule[2] === 'READ' ? lv !== 'NONE' : lv === 'WRITE';
      if (!ok) throw new ForbiddenException(menuRule[2] === 'READ' ? '이 메뉴를 볼 권한이 없어요' : '이 메뉴의 쓰기 권한이 없어요');
    }
    if (menuRule) (req as Request & { menuGranted?: boolean }).menuGranted = true;

    // 그 밖의 쓰기 — USER 는 로그아웃·내 화면 설정·건의사항만 (2026-12-16 박태진)
    if (!menuRule && admin.role === 'USER' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !USER_WRITABLE.some((p) => p.test(`${req.method} ${req.path}`))) {
      throw new ForbiddenException('보기 전용 계정이라 바꿀 수 없어요');
    }

    const now = Date.now();
    if (now - (lastSeenWrite.get(admin.id) ?? 0) > SEEN_EVERY_MS) {
      lastSeenWrite.set(admin.id, now);
      // updatedAt 이 매분 바뀌지 않게 직접 쓴다
      void this.prisma.$executeRaw`UPDATE admins SET last_seen_at = ${new Date(now)} WHERE id = ${admin.id}`.catch(() => {});
    }

    (req as any).admin = {
      sub: admin.id,
      username: admin.username,
      name: admin.name,
      role: admin.role,
    } satisfies AdminJwtPayload;
    // 쿠키로 들어온 로그인이면, 받은 지 하루 지난 토큰을 새로 찍어 「마지막으로 쓴 때부터 7일」이 되게 한다
    const fromCookie = !!(req as any).cookies?.[AUTH_COOKIE];
    // 유지 기간이 하루 이하로 짧게 설정돼 있으면 그 절반이 지났을 때 연장
    const life = payload.exp && payload.iat ? payload.exp - payload.iat : RENEW_AFTER_SEC * 2;
    if (fromCookie && payload.iat && Date.now() / 1000 - payload.iat > Math.min(RENEW_AFTER_SEC, life / 2)) {
      const res = context.switchToHttp().getResponse<Response>();
      if (!res.headersSent) await this.authService.issueCookie(res, admin);
    }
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
