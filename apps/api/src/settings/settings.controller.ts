import { Body, Controller, Get, Patch } from '@nestjs/common';
import { IsIn, IsOptional } from 'class-validator';
import { Roles } from '../auth/roles.decorator';
import { Public } from '../auth/public.decorator';
import { CurrentAdmin, AdminJwtPayload } from '../auth/current-admin.decorator';
import { SettingsService } from './settings.service';

const STATUSES = ['PUBLIC', 'PREVIEW', 'HIDDEN'] as const;

class MenuVisibilityDto {
  @IsOptional() @IsIn(STATUSES as unknown as string[]) members?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) fees?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) events?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) scrim?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) stats?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) ledger?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
}

@Controller('settings')
export class SettingsController {
  constructor(private readonly svc: SettingsService) {}

  // 설정 자체는 로그인된 모두가 조회 가능 — 각 Role이 자기 가시 범위를 알아야 함
  @Get('menu-visibility')
  @Public()
  getMenuVisibility() {
    return this.svc.getMenuVisibility();
  }

  @Patch('menu-visibility')
  @Roles('SUPER')
  setMenuVisibility(@Body() dto: MenuVisibilityDto, @CurrentAdmin() admin: AdminJwtPayload) {
    return this.svc.setMenuVisibility(dto, admin.username);
  }
}
