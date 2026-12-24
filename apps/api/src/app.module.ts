import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { join } from 'path';
import { PrismaModule } from './common/prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { AdminsModule } from './admins/admins.module';
import { AccessRequestsModule } from './access-requests/access-requests.module';
import { MemberApplicationsModule } from './member-applications/member-applications.module';
import { LolbugiModule } from './lolbugi/lolbugi.module';
import { LogsModule } from './logs/logs.module';
import { SettingsModule } from './settings/settings.module';
import { PreferencesModule } from './preferences/preferences.module';
import { AuditModule } from './audit/audit.module';
import { TrashModule } from './trash/trash.module';
import { FeedbackModule } from './feedback/feedback.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { RolesGuard } from './auth/roles.guard';
import { NotificationsModule } from './notifications/notifications.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        join(process.cwd(), '.env'),
        join(process.cwd(), '..', '..', '.env'),
      ],
    }),
    LogsModule,
    SettingsModule,
    AuditModule,
    PreferencesModule,
    PrismaModule,
    NotificationsModule,
    AuthModule,
    AdminsModule,
    AccessRequestsModule,
    MemberApplicationsModule,
    FeedbackModule,
    TrashModule,
    LolbugiModule,
  ],
  providers: [
    // 전역 가드: 모든 라우트가 기본적으로 인증 필요.
    // @Public() 데코레이터가 붙은 라우트만 예외 (예: POST /auth/login).
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // @Roles() 는 이 가드가 있어야 실제로 검사된다 — 인증 가드 다음에 돌아 req.admin 을 본다.
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
