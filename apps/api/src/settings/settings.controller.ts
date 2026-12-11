import { Body, Controller, Get, Patch } from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';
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

class StatsTabsDto {
  @IsOptional() @IsBoolean() overview?: boolean;
  @IsOptional() @IsBoolean() ranking?: boolean;
  @IsOptional() @IsBoolean() lanes?: boolean;
  @IsOptional() @IsBoolean() matchups?: boolean;
  @IsOptional() @IsBoolean() synergy?: boolean;
  @IsOptional() @IsBoolean() rivals?: boolean;
  @IsOptional() @IsBoolean() player?: boolean;
  @IsOptional() @IsBoolean() recent?: boolean;
  @IsOptional() @IsBoolean() scorecard?: boolean;
  @IsOptional() @IsBoolean() accounts?: boolean;
}

const LAYOUTS = ['sidebar', 'cards', 'launcher'] as const;
class HomeLayoutDto {
  @IsIn(LAYOUTS as unknown as string[])
  layout!: 'sidebar' | 'cards' | 'launcher';
}

@Controller('settings')
export class SettingsController {
  constructor(private readonly svc: SettingsService) {}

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

  @Get('stats-tabs')
  @Public()
  getStatsTabs() {
    return this.svc.getStatsTabVisibility();
  }

  @Patch('stats-tabs')
  @Roles('SUPER')
  setStatsTabs(@Body() dto: StatsTabsDto, @CurrentAdmin() admin: AdminJwtPayload) {
    return this.svc.setStatsTabVisibility(dto, admin.username);
  }

  @Get('home-layout')
  @Public()
  async getHomeLayout() {
    return { layout: await this.svc.getHomeLayout() };
  }

  @Patch('home-layout')
  @Roles('SUPER')
  async setHomeLayout(@Body() dto: HomeLayoutDto, @CurrentAdmin() admin: AdminJwtPayload) {
    return { layout: await this.svc.setHomeLayout(dto.layout, admin.username) };
  }
}
