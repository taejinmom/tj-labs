import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { RolesGuard } from '../../auth/roles.guard';
import { Roles } from '../../auth/roles.decorator';
import { LeagueService } from './league.service';
import { CreateLeagueDto, UpdateLeagueDto } from './dto/league.dto';

// 리그전 — 시험 중이라 SUPER 만
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER')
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

  @Post()
  create(@Body() dto: CreateLeagueDto) {
    return this.svc.create(dto);
  }

  // 화면이 조작할 때마다 저장한다 (활동 기록에서는 뺀다 — audit.interceptor)
  @Put(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateLeagueDto) {
    return this.svc.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.svc.remove(id);
  }
}
