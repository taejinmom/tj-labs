import { Body, Controller, Get, Patch, Put } from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Roles } from '../auth/roles.decorator';
import { Public } from '../auth/public.decorator';
import { CurrentAdmin, AdminJwtPayload } from '../auth/current-admin.decorator';
import { SettingsService, TIER_GRANT_PERIODS, TierGrantPeriod, tierGrantRange } from './settings.service';

const STATUSES = ['PUBLIC', 'PREVIEW', 'HIDDEN'] as const;

class MenuVisibilityDto {
  @IsOptional() @IsIn(STATUSES as unknown as string[]) members?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) fees?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) events?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) scrim?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) stats?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) ledger?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) area_scrim?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) area_league?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) captain?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) pinball?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) ladder?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) league_home?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) league_auction?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) league_draft?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
  @IsOptional() @IsIn(STATUSES as unknown as string[]) league_bracket?: 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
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

class TierGrantPeriodDto {
  @IsIn(TIER_GRANT_PERIODS as unknown as string[])
  period!: TierGrantPeriod;
}

class SessionDaysDto {
  @IsInt() @Min(1) @Max(90)
  days!: number;
}

class StartStyleDto {
  @IsIn(['poster', 'icons', 'list'])
  style!: 'poster' | 'icons' | 'list';
}

@Controller('settings')
export class SettingsController {
  constructor(private readonly svc: SettingsService) {}

  // 로그인 전에는 쓰는 곳이 없어 공개하지 않는다 (2026-12-23 박태진)
  @Get('menu-visibility')
  getMenuVisibility() {
    return this.svc.getMenuVisibility();
  }

  @Patch('menu-visibility')
  @Roles('SUPER')
  setMenuVisibility(@Body() dto: MenuVisibilityDto, @CurrentAdmin() admin: AdminJwtPayload) {
    return this.svc.setMenuVisibility(dto, admin.username);
  }

  /** 로그인한 계정의 메뉴별 권한 (NONE·READ·WRITE) — 화면에서 고치기 버튼을 보일지 정할 때 */
  @Get('my-access')
  getMyAccess(@CurrentAdmin() admin: AdminJwtPayload) {
    return this.svc.getMyAccess(admin.sub);
  }

  /** 권한 화면 — 권한(그룹)·사람·메뉴별 읽기/쓰기·메뉴 상태 */
  @Get('permissions')
  @Roles('SUPER')
  getPermissions() {
    return this.svc.getPermissions();
  }

  @Put('permissions')
  @Roles('SUPER')
  savePermissions(@Body() body: Record<string, unknown>, @CurrentAdmin() admin: AdminJwtPayload) {
    return this.svc.savePermissions(body ?? {}, admin.username);
  }

  /** 로그인한 계정에게 실제로 보이는 메뉴 — 화면 메뉴·진입 확인이 이걸 쓴다 */
  @Get('my-menus')
  getMyMenus(@CurrentAdmin() admin: AdminJwtPayload) {
    return this.svc.getMyMenus(admin.sub);
  }

  @Get('menu-previewers')
  @Roles('SUPER')
  getMenuPreviewers() {
    return this.svc.getMenuPreviewers();
  }

  // 값은 메뉴별 관리자 id 배열 — 없는 계정·이상한 값은 서비스가 걸러 낸다
  @Patch('menu-previewers')
  @Roles('SUPER')
  setMenuPreviewers(@Body() body: Record<string, unknown>, @CurrentAdmin() admin: AdminJwtPayload) {
    return this.svc.setMenuPreviewers(body ?? {}, admin.username);
  }

  /** 활성화 메뉴를 볼 수 있는 권한 — 값은 메뉴별 ['ADMIN','USER'] 중 고른 것 (SUPER 는 늘 봄) */
  @Get('menu-roles')
  @Roles('SUPER')
  getMenuRoles() {
    return this.svc.getMenuRoles();
  }

  @Patch('menu-roles')
  @Roles('SUPER')
  setMenuRoles(@Body() body: Record<string, unknown>, @CurrentAdmin() admin: AdminJwtPayload) {
    return this.svc.setMenuRoles(body ?? {}, admin.username);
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

  /** 로그인 뒤 첫 화면 모양 — 로그인한 누구나 읽고, SUPER 만 바꾼다 */
  @Get('start-style')
  async getStartStyle() {
    return { style: await this.svc.getStartStyle() };
  }

  @Patch('start-style')
  @Roles('SUPER')
  async setStartStyle(@Body() dto: StartStyleDto, @CurrentAdmin() admin: AdminJwtPayload) {
    return { style: await this.svc.setStartStyle(dto.style, admin.username) };
  }

  /** 핀볼로 뽑힌 사람의 티어 지정 권한 기간 */
  @Get('tier-grant-period')
  async getTierGrantPeriod() {
    const period = await this.svc.getTierGrantPeriod();
    return { period, ...tierGrantRange(period) };
  }

  @Patch('tier-grant-period')
  @Roles('SUPER')
  async setTierGrantPeriod(@Body() dto: TierGrantPeriodDto, @CurrentAdmin() admin: AdminJwtPayload) {
    const period = await this.svc.setTierGrantPeriod(dto.period, admin.username);
    return { period, ...tierGrantRange(period) };
  }

  /** 로그인 유지 기간 — 마지막으로 쓴 때부터 며칠 */
  @Get('session-days')
  @Roles('SUPER')
  async getSessionDays() {
    return { days: await this.svc.getSessionDays() };
  }

  @Patch('session-days')
  @Roles('SUPER')
  async setSessionDays(@Body() dto: SessionDaysDto, @CurrentAdmin() admin: AdminJwtPayload) {
    return { days: await this.svc.setSessionDays(dto.days, admin.username) };
  }
}
