import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  Logger,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsInt, IsOptional, Min } from 'class-validator';
import { randomBytes, timingSafeEqual } from 'crypto';
import { Request, Response } from 'express';
import { AuthService, GoogleProfile } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { Public } from './public.decorator';
import { AUTH_COOKIE, JwtAuthGuard } from './jwt-auth.guard';
import { CurrentAdmin, AdminJwtPayload } from './current-admin.decorator';
import { DiscordService } from '../lolbugi/scrim-stats/discord.service';
import { PrismaService } from '../common/prisma/prisma.service';

class SetMyMemberDto {
  @IsOptional() @IsInt() @Min(1) memberId?: number | null;
}

const OAUTH_STATE_COOKIE = 'tj_oauth_state';
const OAUTH_STATE_PATH = '/api/auth/google';
const DEFAULT_NEXT = '/'; // 첫 화면에서 운영 관리 / 내전 선택

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly discord: DiscordService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const admin = await this.authService.validate(dto);
    await this.authService.issueCookie(res, admin);
    return {
      user: {
        id: admin.id,
        username: admin.username,
        name: admin.name,
        role: admin.role,
      },
    };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(AUTH_COOKIE, { path: '/' });
    return { ok: true };
  }

  /** 모든 기기에서 로그아웃 — 이 계정의 다른 기기 로그인까지 모두 끊는다 */
  @UseGuards(JwtAuthGuard)
  @Post('logout-all')
  @HttpCode(200)
  async logoutAll(@CurrentAdmin() admin: AdminJwtPayload, @Res({ passthrough: true }) res: Response) {
    await this.authService.revokeAll(admin.sub);
    res.clearCookie(AUTH_COOKIE, { path: '/' });
    return { ok: true };
  }

  @UseGuards(JwtAuthGuard)
  /** 열어 둔 화면이 1분마다 부른다 — 가드가 「마지막으로 본 때」를 적는다 */
  @Get('ping')
  ping() {
    return { ok: true };
  }

  @Get('me')
  async me(@CurrentAdmin() admin: AdminJwtPayload, @Res({ passthrough: true }) res: Response) {
    // memberId · member 이름은 매핑 다이얼로그·권한 체크에 필요 — DB 에서 매번 조회
    const row = await this.prisma.admin.findUnique({
      where: { id: admin.sub },
      select: { memberId: true, email: true, member: { select: { id: true, name: true } } },
    });
    // 다른 사람이 연결해 줬거나 풀었으면 토큰의 「연결됨」 표시를 맞춰 새로 찍는다
    if (admin.mb !== !!row?.memberId) {
      await this.authService.issueCookie(res, { id: admin.sub, username: admin.username, name: admin.name, role: admin.role });
    }
    return {
      user: {
        id: admin.sub,
        username: admin.username,
        name: admin.name,
        role: admin.role,
        memberId: row?.memberId ?? null,
        memberName: row?.member?.name ?? null,
        email: row?.email ?? null,
      },
    };
  }

  /** 내 Admin 계정에 운영-회원 매핑 설정/해제. 이미 다른 Admin 이 선점한 회원이면 거절. */
  @UseGuards(JwtAuthGuard)
  @Patch('me/member')
  async setMyMember(@CurrentAdmin() admin: AdminJwtPayload, @Body() dto: SetMyMemberDto, @Res({ passthrough: true }) res: Response) {
    const next = dto.memberId ?? null;
    // 최고관리자 말고는 연결을 스스로 풀 수 없다 — 풀리면 다시 연결 화면으로 막히므로
    if (next === null && admin.role !== 'SUPER') throw new BadRequestException('회원 연결은 운영진에게 바꿔 달라고 해 주세요');
    if (next !== null) {
      const member = await this.prisma.member.findUnique({ where: { id: next }, select: { id: true, status: true } });
      if (!member) throw new BadRequestException('존재하지 않는 회원입니다');
      if (member.status === 'LEFT') throw new BadRequestException('탈퇴 회원에는 매핑할 수 없습니다');
      const taken = await this.prisma.admin.findUnique({ where: { memberId: next }, select: { id: true } });
      if (taken && taken.id !== admin.sub) throw new ConflictException('다른 사용자가 이미 매핑한 회원입니다');
    }
    await this.prisma.admin.update({ where: { id: admin.sub }, data: { memberId: next } });
    await this.authService.issueCookie(res, { id: admin.sub, username: admin.username, name: admin.name, role: admin.role });
    return { memberId: next };
  }

  /** 명단에 내 이름이 없을 때 — 운영진 채널에 알린다 (계정마다 10분에 한 번) */
  private missingAt = new Map<number, number>();
  @UseGuards(JwtAuthGuard)
  @Post('me/member/missing')
  @HttpCode(200)
  async memberMissing(@CurrentAdmin() admin: AdminJwtPayload) {
    const last = this.missingAt.get(admin.sub) ?? 0;
    if (Date.now() - last < 10 * 60_000) return { ok: true, already: true };
    this.missingAt.set(admin.sub, Date.now());
    await this.discord.notifyOps(`❓ **${admin.name ?? admin.username}** (${admin.username}) 님이 회원 명단에서 본인을 찾지 못했어요 — 소모임 가입 여부를 확인하고, 회원 추가 후 **계정 · 권한**에서 연결해 주세요.`);
    return { ok: true };
  }

  /** 매핑 다이얼로그용 — 아직 다른 Admin 에게 매핑 안 된 ACTIVE 회원 명단 */
  @UseGuards(JwtAuthGuard)
  @Get('me/member/candidates')
  async memberCandidates() {
    const members = await this.prisma.member.findMany({
      where: { status: 'ACTIVE', admin: null },
      select: { id: true, name: true, lolId: true, mainLane: true },
      orderBy: { name: 'asc' },
    });
    return members;
  }

  // ========== Google OAuth ==========

  @Public()
  @Get('google')
  googleStart(@Query('next') next: string | undefined, @Query('link') link: string | undefined, @Res() res: Response) {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    const redirectUri = this.config.get<string>('GOOGLE_REDIRECT_URI');
    if (!clientId || !redirectUri) {
      res.status(500).send('Google OAuth is not configured on the server.');
      return;
    }
    // state = nonce.base64url(next) — nonce 는 브라우저 쿠키와 대조해 로그인 CSRF 를 막는다.
    const nonce = randomBytes(16).toString('hex');
    res.cookie(OAUTH_STATE_COOKIE, nonce, {
      httpOnly: true,
      secure: this.isProd(),
      sameSite: 'lax',
      maxAge: 10 * 60 * 1000,
      path: OAUTH_STATE_PATH,
    });
    const safeNext = this.sanitizeNext(next);
    // 세 번째 칸 L = 로그인이 아니라 「내 계정에 구글 연결」
    const state = `${nonce}.${Buffer.from(safeNext).toString('base64url')}${link === '1' ? '.L' : ''}`;

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'online',
      prompt: 'select_account',
      state,
    });
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  }

  @Public()
  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const webUrl = this.config.get<string>('WEB_URL') ?? 'http://localhost:3000';
    const expectedNonce = (req as any).cookies?.[OAUTH_STATE_COOKIE] as string | undefined;
    res.clearCookie(OAUTH_STATE_COOKIE, { path: OAUTH_STATE_PATH });

    if (error || !code) {
      return res.redirect(`${webUrl}/login?error=google_cancelled`);
    }

    const [nonce, encodedNext, mode] = (state ?? '').split('.');
    if (!expectedNonce || !nonce || !this.safeEqual(nonce, expectedNonce)) {
      return res.redirect(`${webUrl}/login?error=google_state_mismatch`);
    }
    let next = DEFAULT_NEXT;
    try {
      next = this.sanitizeNext(Buffer.from(encodedNext ?? '', 'base64url').toString());
    } catch {
      next = DEFAULT_NEXT;
    }

    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    const clientSecret = this.config.get<string>('GOOGLE_CLIENT_SECRET');
    const redirectUri = this.config.get<string>('GOOGLE_REDIRECT_URI');
    if (!clientId || !clientSecret || !redirectUri) {
      return res.redirect(`${webUrl}/login?error=google_not_configured`);
    }

    try {
      // 1) code → access_token
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });
      if (!tokenRes.ok) {
        this.logger.error(`Google token exchange failed: ${await tokenRes.text()}`);
        return res.redirect(`${webUrl}/login?error=google_token_failed`);
      }
      const tokenJson = (await tokenRes.json()) as { access_token: string };

      // 2) access_token → user info
      const userRes = await fetch(
        'https://www.googleapis.com/oauth2/v3/userinfo',
        { headers: { Authorization: `Bearer ${tokenJson.access_token}` } },
      );
      if (!userRes.ok) {
        this.logger.error(`Google userinfo failed: ${await userRes.text()}`);
        return res.redirect(`${webUrl}/login?error=google_userinfo_failed`);
      }
      const userJson = (await userRes.json()) as {
        email?: string;
        name?: string;
        picture?: string;
      };
      if (!userJson.email) {
        return res.redirect(`${webUrl}/login?error=no_email`);
      }

      const profile: GoogleProfile = {
        email: userJson.email,
        name: userJson.name ?? null,
        picture: userJson.picture ?? null,
      };

      // 3-a) 내 계정에 구글 연결
      if (mode === 'L') {
        const me = await this.authService.adminFromToken((req as any).cookies?.[AUTH_COOKIE]);
        if (!me) return res.redirect(`${webUrl}/login?expired=1&next=${encodeURIComponent(next)}`);
        const r = await this.authService.linkGoogle(me.id, profile.email);
        return res.redirect(`${webUrl}${next}${next.includes('?') ? '&' : '?'}google=${r}`);
      }

      // 3) Admin 매칭 or AccessRequest 저장
      const result = await this.authService.validateGoogle(profile);

      if (result.kind === 'LOGGED_IN') {
        await this.authService.issueCookie(res, result.admin);
        return res.redirect(`${webUrl}${next}`);
      }

      // 미등록 → 접근 요청 완료 (kind === 'REQUESTED')
      return res.redirect(
        `${webUrl}/login?status=requested&email=${encodeURIComponent(result.email)}`,
      );
    } catch (e: any) {
      this.logger.error(`Google callback error: ${e?.message ?? e}`);
      return res.redirect(`${webUrl}/login?error=google_callback_error`);
    }
  }

  // ========== helpers ==========

  private isProd(): boolean {
    return this.config.get<string>('NODE_ENV') === 'production';
  }

  // 같은 사이트 안의 경로만 허용 ('//host' · '/\host' 같은 프로토콜 상대 주소 차단)
  private sanitizeNext(next: string | undefined): string {
    if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) {
      return DEFAULT_NEXT;
    }
    return next;
  }

  private safeEqual(a: string, b: string): boolean {
    const ba = Buffer.from(a);
    const bb = Buffer.from(b);
    return ba.length === bb.length && timingSafeEqual(ba, bb);
  }
}
