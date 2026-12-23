import {
  BadRequestException,
  ForbiddenException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AccessRequestsService } from './access-requests.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CurrentAdmin, AdminJwtPayload } from '../auth/current-admin.decorator';
import { ADMIN_ROLES } from '../admins/dto/create-admin.dto';

// 가입 승인은 운영자(ADMIN)도 한다 — 단 일반 사용자로만. 운영자·최고관리자 권한 부여와 기록 삭제는 최고관리자만 (2026-12-23 박태진)
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER', 'ADMIN')
@Controller('access-requests')
export class AccessRequestsController {
  constructor(private readonly svc: AccessRequestsService) {}

  @Get()
  findAll(@Query('status') status?: string) {
    return this.svc.findAll({ status });
  }

  @Get('count-pending')
  countPending() {
    return this.svc.countPending().then((count) => ({ count }));
  }

  @Post(':id/approve')
  approve(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { role?: string },
    @CurrentAdmin() current: AdminJwtPayload,
  ) {
    const role = body?.role ?? 'USER'; // 새 가입자는 보기 전용으로 — 필요하면 관리자 관리에서 ADMIN 으로 올린다
    if (!(ADMIN_ROLES as readonly string[]).includes(role)) {
      throw new BadRequestException(`role 은 ${ADMIN_ROLES.join(', ')} 중 하나여야 합니다.`);
    }
    if (current.role !== 'SUPER' && role !== 'USER') throw new ForbiddenException('운영자는 일반 사용자로만 승인할 수 있어요');
    return this.svc.approve(id, current.sub, role);
  }

  @Post(':id/reject')
  reject(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { note?: string },
    @CurrentAdmin() current: AdminJwtPayload,
  ) {
    return this.svc.reject(id, current.sub, body?.note);
  }

  @Delete(':id')
  @Roles('SUPER')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.svc.remove(id);
  }
}
