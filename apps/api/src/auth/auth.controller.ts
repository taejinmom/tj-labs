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
import { Request, Response } from 'express';
import { AuthService, GoogleProfile } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { Public } from './public.decorator';
import { AUTH_COOKIE, JwtAuthGuard } from './jwt-auth.guard';
import { CurrentAdmin, AdminJwtPayload } from './current-admin.decorator';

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
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'online',
      prompt: 'select_account',
      ...(next ? { state: next } : {}),
    });
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  }

  @Public()
  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const webUrl = this.config.get<string>('WEB_URL') ?? 'http://localhost:3000';
    if (error || !code) {
      return res.redirect(`${webUrl}/login?error=google_cancelled`);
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
        const next = state && state.startsWith('/') ? state : '/lolbugi/admin';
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

  private setAuthCookie(res: Response, token: string) {
    const isProd = this.config.get<string>('NODE_ENV') === 'production';
    res.cookie(AUTH_COOKIE, token, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      maxAge: this.authService.getCookieMaxAgeMs(),
      path: '/',
    });
  }
}
