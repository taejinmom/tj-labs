import { Body, Controller, Delete, Get, Headers, Put, HttpException, HttpStatus, Ip, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { IsBoolean, IsInt, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Public } from '../auth/public.decorator';
import { CurrentAdmin, AdminJwtPayload } from '../auth/current-admin.decorator';
import { MemberApplicationsService } from './member-applications.service';

class ApplyDto {
  @IsString() @Length(1, 20) name!: string;
  @IsString() @Length(3, 40) riotId!: string;
  @IsOptional() @IsString() mainLane?: string | null;
  @IsOptional() @IsString() subLane?: string | null;
  @IsOptional() @IsInt() birthYear?: number | null;
  @IsOptional() @IsString() @MaxLength(20) peakTier?: string | null;
  @IsOptional() @IsString() @MaxLength(30) address?: string | null;
  @IsOptional() @IsString() @MaxLength(4) mbti?: string | null;
}

class EnabledDto {
  @IsBoolean() enabled!: boolean;
}

// 입력 중 조회는 자주 불린다 — 같은 곳에서 10분에 40번까지
const checks = new Map<string, number[]>();
function limitCheck(ip: string) {
  const now = Date.now();
  const list = (checks.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (list.length >= 40) throw new HttpException('잠시 뒤 다시 시도해 주세요', HttpStatus.TOO_MANY_REQUESTS);
  list.push(now);
  checks.set(ip, list);
  if (checks.size > 5000) checks.clear();
}

// 공개 신청은 아무나 부를 수 있다 — 같은 곳에서 10분에 8번까지 (장난 신청·딥롤 과호출 막기)
const hits = new Map<string, number[]>();
function limit(ip: string) {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (list.length >= 8) throw new HttpException('잠시 뒤 다시 시도해 주세요', HttpStatus.TOO_MANY_REQUESTS);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
}

/** 로그인 없이 — 회원 등록 신청 (/join) */
@Public()
@Controller('member-applications/public')
export class MemberApplicationsPublicController {
  constructor(private readonly svc: MemberApplicationsService) {}

  /** /join 화면이 신청을 받는지 먼저 묻는다 */
  @Get('status')
  async status() {
    return { enabled: await this.svc.isEnabled() };
  }

  /** /join 롤 아이디 칸을 벗어날 때 바로 조회 */
  @Get('check')
  async check(@Query('riotId') riotId: string, @Ip() ip: string, @Headers('x-forwarded-for') xff?: string) {
    if (!(await this.svc.isEnabled())) return { found: false, closed: true };
    limitCheck(xff?.split(',')[0]?.trim() || ip);
    return (await this.svc.check(riotId ?? '')) ?? { found: false, pending: true };
  }

  @Post()
  apply(@Body() dto: ApplyDto, @Ip() ip: string, @Headers('x-forwarded-for') xff?: string) {
    limit(xff?.split(',')[0]?.trim() || ip); // 웹 서버를 거쳐 오므로 원래 주소는 x-forwarded-for 첫 칸
    return this.svc.apply(dto, 'WEB');
  }
}

/** 승인·거절은 운영자 이상 — 사이트와 디스코드 운영진 채널 둘 다에서 (2026-12-24 박태진) */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER', 'ADMIN')
@Controller('member-applications')
export class MemberApplicationsController {
  constructor(private readonly svc: MemberApplicationsService) {}

  @Get()
  findAll(@Query('status') status?: string) {
    return this.svc.findAll(status);
  }

  /** 신청 받기 켜기·끄기 — 최고관리자 (설정 화면) */
  @Put('enabled')
  @Roles('SUPER')
  setEnabled(@Body() body: EnabledDto) {
    return this.svc.setEnabled(body.enabled);
  }

  @Get('joins')
  joins() {
    return this.svc.recentJoins();
  }

  @Post(':id/approve')
  approve(@Param('id', ParseIntPipe) id: number, @CurrentAdmin() me: AdminJwtPayload) {
    return this.svc.approve(id, me.sub);
  }

  @Post(':id/reject')
  reject(@Param('id', ParseIntPipe) id: number, @Body() body: { note?: string }, @CurrentAdmin() me: AdminJwtPayload) {
    return this.svc.reject(id, me.sub, body?.note);
  }

  @Delete(':id')
  @Roles('SUPER')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.svc.remove(id);
  }
}
