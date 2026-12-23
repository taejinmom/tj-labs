import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  HttpCode,
  Body,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { MembersService } from './members.service';
import { MenuAccess } from '../../auth/menu-access.decorator';
import { CurrentAdmin, AdminJwtPayload } from '../../auth/current-admin.decorator';
import { SettingsService } from '../../settings/settings.service';

// 회원 명단은 내전·리그·운영 여러 화면이 쓴다 — 「회원」 읽기가 없으면 이름·티어 같은 공개 항목만 (주소·생년·MBTI 등은 빼고) (2026-12-23 박태진)
const ROSTER_MENUS = ['members', 'fees', 'events', 'ledger', 'area_scrim', 'scrim', 'stats', 'tiers', 'captain', 'pinball', 'ladder', 'area_league', 'league_home', 'league_auction', 'league_draft', 'league_bracket'] as const;
const PUBLIC_FIELDS = ['id', 'name', 'lolId', 'mainLane', 'subLane', 'currentTier', 'status', 'internalTier', 'lolAccounts'] as const;
const pick = (m: Record<string, unknown>) => Object.fromEntries(PUBLIC_FIELDS.filter((k) => k in m).map((k) => [k, m[k]]));
import { CreateMemberDto } from './dto/create-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';

@MenuAccess('members')
@Controller('lolbugi/members')
export class MembersController {
  constructor(private readonly membersService: MembersService, private readonly settings: SettingsService) {}

  private async full(admin: AdminJwtPayload) {
    return admin.role === 'SUPER' || (await this.settings.getMyAccess(admin.sub)).members !== 'NONE';
  }

  @Get()
  @MenuAccess([...ROSTER_MENUS], 'READ')
  async findAll(@CurrentAdmin() admin: AdminJwtPayload) {
    const list = await this.membersService.findAll();
    return (await this.full(admin)) ? list : list.map((m) => pick(m as unknown as Record<string, unknown>));
  }

  @Get(':id')
  @MenuAccess([...ROSTER_MENUS], 'READ')
  async findOne(@Param('id', ParseIntPipe) id: number, @CurrentAdmin() admin: AdminJwtPayload) {
    const m = await this.membersService.findOne(id);
    return (await this.full(admin)) ? m : pick(m as unknown as Record<string, unknown>);
  }

  @Post()
  create(@Body() dto: CreateMemberDto) {
    return this.membersService.create(dto);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateMemberDto,
  ) {
    return this.membersService.update(id, dto);
  }

  /** 회원 삭제 — 화면에 버튼은 있었는데 주소가 없어 늘 실패하던 것 (2026-12-23). 「삭제됨」 표시만 하고 삭제된 항목에서 되살린다 */
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.membersService.remove(id);
  }

  // 회원 삭제 API 제거됨 — 데이터 보존 정책. 탈퇴는 PATCH 로 status='LEFT' 전환만.
}
