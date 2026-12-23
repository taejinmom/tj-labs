import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Param, Patch, Post, Query, ForbiddenException } from '@nestjs/common';
import { IsArray, IsBoolean, IsInt, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ScrimStatsService } from './scrim-stats.service';
import { ScrimScorecardService } from './scrim-scorecard.service';
import { ScrimSyncService } from './scrim-sync.service';
import { AdminJwtPayload, CurrentAdmin } from '../../auth/current-admin.decorator';
import { Roles } from '../../auth/roles.decorator';
import { MenuAccess } from '../../auth/menu-access.decorator';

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

  @MenuAccess(['scrim', 'captain'], 'READ')
  @Post('predict')
  @HttpCode(200)
  predict(@Body() dto: PredictDto) {
    return this.stats.predict(dto.teamA, dto.teamB);
  }

  @MenuAccess('tiers', 'WRITE')
  @Post('apply-tiers')
  @HttpCode(200)
  applyTiers(@Body() dto: ApplyTiersDto, @CurrentAdmin() admin: AdminJwtPayload) {
    return this.stats.applySuggestedTiers(dto.memberIds, admin.name ?? admin.username, admin.sub);
  }

  /** 첫 화면 「내 내전」 — 내 것만이라 로그인만 되면 본다 */
  @Get('me')
  mine(@CurrentAdmin() admin: AdminJwtPayload) {
    return this.stats.mySummary(admin.sub);
  }

  /** 내부 티어 변경 기록 — 「티어 지정」을 볼 수 있으면 (2026-12-23 박태진) */
  @MenuAccess('tiers', 'READ')
  @Get('tier-history')
  tierHistory(@Query('memberId') memberId?: string, @Query('limit') limit?: string) {
    const id = memberId ? Number(memberId) : undefined;
    return this.stats.tierHistory(Number.isFinite(id) ? id : undefined, Number(limit) || 50);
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

  @MenuAccess('pinball', 'WRITE')
  @Patch('top-players/designated')
  @Roles('SUPER', 'ADMIN')
  async setDesignatedTop10(@Body() dto: SetTop10Dto, @CurrentAdmin() admin: AdminJwtPayload) {
    const d = await this.stats.setDesignatedTop10(dto.memberIds ?? [], admin.name ?? admin.username);
    return ({ memberIds: d.ids, savedIds: d.saved, members: d.members, from: d.from, until: d.until });
  }

  /** 내부티어 수정 — 「티어 지정」 쓰기 권한 */
  @MenuAccess('tiers', 'WRITE')
  @Patch('internal-tier/:memberId')
  async setInternalTier(
    @Param('memberId') memberIdStr: string,
    @Body() dto: UpdateInternalTierDto,
    @CurrentAdmin() admin: AdminJwtPayload,
  ) {
    const memberId = Number(memberIdStr);
    if (!Number.isFinite(memberId)) throw new BadRequestException('memberId');
    // 누가 바꿀 수 있는지는 「티어 지정」 메뉴의 쓰기 권한 — 인증 가드가 확인한다.
    // 운영진이 아니면 자기 티어는 못 바꾸고, 자동 갱신 잠금도 못 건드린다 (2026-12-23 박태진)
    if (admin.role === 'USER') {
      const me = await this.prisma.admin.findUnique({ where: { id: admin.sub }, select: { memberId: true } });
      if (me?.memberId === memberId) throw new ForbiddenException('자기 티어는 바꿀 수 없어요');
      if (dto.locked !== undefined) throw new ForbiddenException('자동 갱신 잠금은 운영진만 바꿀 수 있어요');
    }
    return this.stats.setInternalTier(memberId, dto, { id: admin.sub, name: admin.name ?? admin.username });
  }

  @MenuAccess('stats', 'WRITE')
  @Patch('accounts/:puuid')
  link(@Param('puuid') puuid: string, @Body() dto: LinkDto) {
    return this.stats.linkAccount(puuid, dto.memberId ?? null);
  }

  @MenuAccess('stats', 'WRITE')
  @Patch('accounts/:puuid/departed')
  departed(@Param('puuid') puuid: string, @Body() dto: DepartedDto) {
    return this.stats.setDeparted(puuid, dto.departed);
  }

  @MenuAccess('stats', 'WRITE')
  @Post('accounts/auto-link')
  @HttpCode(200)
  async autoLink() {
    return { linked: await this.sync.autoLinkMembers() };
  }

  @MenuAccess('stats', 'WRITE')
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
