import { Body, CanActivate, Controller, Delete, ExecutionContext, ForbiddenException, Get, HttpCode, Injectable, Param, ParseIntPipe, Post, Put, UseGuards } from '@nestjs/common';
import { SettingsService } from '../../settings/settings.service';
import { LeagueService } from './league.service';
import { MenuAccess } from '../../auth/menu-access.decorator';
import { CreateLeagueDto, UpdateLeagueDto } from './dto/league.dto';

/** 리그 탭이 이 계정에게 보일 때만 (설정 → 메뉴: 활성화 또는 미리보기 대상) */
@Injectable()
class LeagueMenuGuard implements CanActivate {
  constructor(private readonly settings: SettingsService) {}
  async canActivate(ctx: ExecutionContext) {
    const admin = ctx.switchToHttp().getRequest().admin as { sub: number } | undefined;
    if (admin && (await this.settings.canSee('area_league', admin.sub))) return true;
    throw new ForbiddenException('리그 메뉴 권한이 없습니다');
  }
}

// 리그전 — 로그인은 전역 가드가 확인하고, 메뉴 권한은 여기서
@UseGuards(LeagueMenuGuard)
@Controller('lolbugi/leagues')
export class LeagueController {
  constructor(private readonly svc: LeagueService) {}

  @Get()
  findAll() {
    return this.svc.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.svc.findOne(id);
  }

  @MenuAccess('league_home', 'WRITE')
  @Post()
  create(@Body() dto: CreateLeagueDto) {
    return this.svc.create(dto);
  }

  // 화면이 조작할 때마다 저장한다 (활동 기록에서는 뺀다 — audit.interceptor)
  // 경매·드래프트·대진표 화면이 이 주소로 저장한다 — 그 메뉴들의 쓰기 권한도 인정 (2026-12-23 박태진)
  @MenuAccess(['league_home', 'league_auction', 'league_draft', 'league_bracket'], 'WRITE')
  @Put(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateLeagueDto) {
    return this.svc.update(id, dto);
  }

  @MenuAccess('league_home', 'WRITE')
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.svc.remove(id);
  }
}
