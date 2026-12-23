import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { IsArray, IsBoolean, IsInt, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ScrimStatsService } from './scrim-stats.service';
import { ScrimScorecardService } from './scrim-scorecard.service';
import { ScrimSyncService } from './scrim-sync.service';
import { AdminJwtPayload, CurrentAdmin } from '../../auth/current-admin.decorator';
import { Roles } from '../../auth/roles.decorator';

class TeamSlotDto {
  @IsInt() memberId!: number;
  @IsOptional() @IsString() lane?: string;
}
class PredictDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => TeamSlotDto) teamA!: TeamSlotDto[];
  @IsArray() @ValidateNested({ each: true }) @Type(() => TeamSlotDto) teamB!: TeamSlotDto[];
}
class ApplyTiersDto {
  @IsOptional() @IsArray() @IsInt({ each: true }) memberIds?: number[];
}
class LinkDto {
  @IsOptional() @IsInt() memberId!: number | null;
}
class DepartedDto {
  @IsBoolean() departed!: boolean;
}
class UpdateInternalTierDto {
  @IsOptional() @IsString() @MaxLength(20) internalTier?: string | null;
  @IsOptional() @IsString() @MaxLength(20) currentTier?: string | null;
  @IsOptional() @IsBoolean() locked?: boolean;
}
class SetTop10Dto {
  @IsArray() @IsInt({ each: true }) memberIds!: number[];
}

@Controller('lolbugi/scrim-stats')
export class ScrimStatsController {
  constructor(
    private readonly stats: ScrimStatsService,
    private readonly sync: ScrimSyncService,
    private readonly score: ScrimScorecardService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  summary(@Query('period') period?: string) {
    return this.stats.summary(period);
  }

  /** 경기 기록 — 기간·선수로 거르고 페이지로 나눠 준다. any = 이 중 한 명이라도 뛴 판 (쉼표로 이은 선수 key) */
  @Get('matches')
  matches(
    @Query('period') period?: string, @Query('player') player?: string, @Query('any') any?: string,
    @Query('page') page?: string, @Query('size') size?: string,
  ) {
    return this.stats.matchList({
      period, player: player || undefined, any: any === undefined ? undefined : any.split(','),
      page: Math.max(1, Number(page) || 1), size: Math.min(100, Math.max(1, Number(size) || 20)),
    });
  }

  @Get('team-ratings')
  teamRatings() {
    return this.stats.teamRatings();
  }

  @Get('scorecard')
  scorecard() {
    return this.score.scorecard();
  }

  @Post('predict')
  @HttpCode(200)
  predict(@Body() dto: PredictDto) {
    return this.stats.predict(dto.teamA, dto.teamB);
  }

  @Post('apply-tiers')
  @HttpCode(200)
  applyTiers(@Body() dto: ApplyTiersDto, @CurrentAdmin() admin: AdminJwtPayload) {
    return this.stats.applySuggestedTiers(dto.memberIds, admin.name ?? admin.username);
  }

  @Get('champions')
  champions() {
    return this.stats.champions();
  }

  @Get('accounts')
  accounts(@Query('all') all?: string) {
    return this.stats.accounts({ includeOutOfGroup: all === '1' || all === 'true' });
  }

  /** 이번 달 자동 집계 Top 10 — 지정 참고용 (지정 저장은 별도) */
  @Get('top-players')
  topPlayers() {
    return this.stats.topPlayersThisMonth(10);
  }

  /** 수동 지정된 Top 10 memberId — 핀볼 공 개수·티어 지정 메뉴 기준 */
  @Get('top-players/designated')
  getDesignatedTop10() {
    return this.stats.getDesignated().then((d) => ({ memberIds: d.ids, savedIds: d.saved, members: d.members, from: d.from, until: d.until }));
  }

  @Patch('top-players/designated')
  @Roles('SUPER', 'ADMIN')
  async setDesignatedTop10(@Body() dto: SetTop10Dto, @CurrentAdmin() admin: AdminJwtPayload) {
    const d = await this.stats.setDesignatedTop10(dto.memberIds ?? [], admin.name ?? admin.username);
    return ({ memberIds: d.ids, savedIds: d.saved, members: d.members, from: d.from, until: d.until });
  }

  /** 내부티어 수정 — SUPER·ADMIN 은 항상, USER 는 이번 달 Top 10 만 */
  @Patch('internal-tier/:memberId')
  async setInternalTier(
    @Param('memberId') memberIdStr: string,
    @Body() dto: UpdateInternalTierDto,
    @CurrentAdmin() admin: AdminJwtPayload,
  ) {
    const memberId = Number(memberIdStr);
    if (!Number.isFinite(memberId)) throw new BadRequestException('memberId');
    const privileged = admin.role === 'SUPER' || admin.role === 'ADMIN';
    if (!privileged) {
      const allowed = await this.stats.isTopPlayer(admin.sub);
      if (!allowed) throw new ForbiddenException('핀볼로 뽑힌 사람만 (권한 기간 안에) 수정할 수 있습니다');
    }
    return this.stats.setInternalTier(memberId, dto);
  }

  @Patch('accounts/:puuid')
  link(@Param('puuid') puuid: string, @Body() dto: LinkDto) {
    return this.stats.linkAccount(puuid, dto.memberId ?? null);
  }

  @Patch('accounts/:puuid/departed')
  departed(@Param('puuid') puuid: string, @Body() dto: DepartedDto) {
    return this.stats.setDeparted(puuid, dto.departed);
  }

  @Post('accounts/auto-link')
  @HttpCode(200)
  async autoLink() {
    return { linked: await this.sync.autoLinkMembers() };
  }

  @Post('sync')
  @HttpCode(202)
  @Roles('SUPER', 'ADMIN')
  startSync() {
    if (!this.sync.start()) throw new ConflictException('이미 수집 중입니다');
    return { started: true };
  }

  @Get('sync')
  async syncStatus() {
    const last = await this.prisma.scrimSyncLog.findMany({ orderBy: { id: 'desc' }, take: 5 });
    return { running: this.sync.isRunning(), progress: this.sync.progress, logs: last };
  }
}
