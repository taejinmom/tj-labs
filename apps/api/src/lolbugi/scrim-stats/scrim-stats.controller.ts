import { Body, ConflictException, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { IsArray, IsBoolean, IsInt, IsOptional, IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ScrimStatsService } from './scrim-stats.service';
import { ScrimScorecardService } from './scrim-scorecard.service';
import { ScrimSyncService } from './scrim-sync.service';
import { AdminJwtPayload, CurrentAdmin } from '../../auth/current-admin.decorator';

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

@Controller('lolbugi/scrim-stats')
export class ScrimStatsController {
  constructor(
    private readonly stats: ScrimStatsService,
    private readonly sync: ScrimSyncService,
    private readonly score: ScrimScorecardService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  summary() {
    return this.stats.summary();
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
