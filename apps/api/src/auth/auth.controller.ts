import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes, timingSafeEqual } from 'crypto';
import { Request, Response } from 'express';
import { AuthService, GoogleProfile } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { Public } from './public.decorator';
import { AUTH_COOKIE, JwtAuthGuard } from './jwt-auth.guard';
import { CurrentAdmin, AdminJwtPayload } from './current-admin.decorator';

const OAUTH_STATE_COOKIE = 'tj_oauth_state';
const OAUTH_STATE_PATH = '/api/auth/google';
const DEFAULT_NEXT = '/'; // 첫 화면에서 운영 관리 / 내전 선택

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const admin = await this.authService.validate(dto);
    const token = await this.authService.signToken(admin);
    this.setAuthCookie(res, token);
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

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async me(@CurrentAdmin() admin: AdminJwtPayload) {
    return {
      user: {
        id: admin.sub,
        username: admin.username,
        name: admin.name,
        role: admin.role,
      },
    };
  }

  // ========== Google OAuth ==========

  @Public()
  @Get('google')
  googleStart(@Query('next') next: string | undefined, @Res() res: Response) {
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
    const state = `${nonce}.${Buffer.from(safeNext).toString('base64url')}`;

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

    const [nonce, encodedNext] = (state ?? '').split('.');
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

      // 3) Admin 매칭 or AccessRequest 저장
      const result = await this.authService.validateGoogle(profile);

      if (result.kind === 'LOGGED_IN') {
        const token = await this.authService.signToken(result.admin);
        this.setAuthCookie(res, token);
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

  private setAuthCookie(res: Response, token: string) {
    res.cookie(AUTH_COOKIE, token, {
      httpOnly: true,
      secure: this.isProd(),
      sameSite: 'lax',
      maxAge: this.authService.getCookieMaxAgeMs(),
      path: '/',
    });
  }
}
