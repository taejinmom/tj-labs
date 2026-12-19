import { Module, Global } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import { ScrimStatsModule } from '../lolbugi/scrim-stats/scrim-stats.module';

@Global()
@Module({
  imports: [
    ScrimStatsModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secret = config.get<string>('JWT_SECRET');
        const isProd = config.get<string>('NODE_ENV') === 'production';
        // 운영에서 비밀키가 없거나 예시값 그대로면 누구나 토큰을 위조할 수 있으므로 기동을 막는다.
        if (isProd && (!secret || secret.startsWith('change-me'))) {
          throw new Error('JWT_SECRET must be set to a long random string in production');
        }
        return {
          secret: secret ?? 'dev-insecure-secret',
          signOptions: {
            expiresIn: config.get<string>('JWT_EXPIRES_IN') ?? '7d',
          },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, RolesGuard],
  exports: [AuthService, JwtAuthGuard, RolesGuard, JwtModule],
})
export class AuthModule {}
