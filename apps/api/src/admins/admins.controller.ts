import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthService } from '../auth/auth.service';
import { AdminsService } from './admins.service';
import { CreateAdminDto } from './dto/create-admin.dto';
import { UpdateAdminDto } from './dto/update-admin.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CurrentAdmin, AdminJwtPayload } from '../auth/current-admin.decorator';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER')
@Controller('admins')
export class AdminsController {
  constructor(
    private readonly adminsService: AdminsService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  findAll() {
    return this.adminsService.findAll();
  }

  /** 회원 연결 추천 (이름이 같은 회원) */
  /** 접속자 — 최고관리자만 (2026-12-23 박태진) */
  @Get('presence')
  @Roles('SUPER')
  presence() {
    return this.adminsService.presence();
  }

  @Get('member-suggestions')
  memberSuggestions() {
    return this.adminsService.memberSuggestions();
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.adminsService.findOne(id);
  }

  @Post()
  create(@Body() dto: CreateAdminDto) {
    return this.adminsService.create(dto);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAdminDto,
    @CurrentAdmin() current: AdminJwtPayload,
    @Res({ passthrough: true }) res: Response,
  ) {
    const saved = await this.adminsService.update(id, dto);
    // 내 비밀번호를 바꿨으면 지금 이 기기는 로그인을 이어 준다 (다른 기기만 끊김)
    if (id === current.sub && dto.password !== undefined) await this.authService.issueCookie(res, saved);
    return saved;
  }

  /** 계정 합치기 — :id 로 남기고 fromId 는 없어진다 */
  @Post(':id/merge')
  @HttpCode(200)
  merge(@Param('id', ParseIntPipe) id: number, @Body() body: { fromId?: number }, @CurrentAdmin() current: AdminJwtPayload) {
    if (typeof body?.fromId !== 'number') throw new BadRequestException('합칠 계정을 골라 주세요');
    return this.adminsService.merge(id, body.fromId, current.sub);
  }

  /** 이 계정의 모든 기기 로그인을 끊는다 */
  @Post(':id/logout-all')
  @HttpCode(200)
  async logoutAll(@Param('id', ParseIntPipe) id: number) {
    await this.adminsService.findOne(id);
    await this.authService.revokeAll(id);
    return { ok: true };
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentAdmin() current: AdminJwtPayload,
  ) {
    return this.adminsService.remove(id, current.sub);
  }
}
