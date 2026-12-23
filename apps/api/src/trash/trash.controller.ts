import { Controller, Get, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { TrashService } from './trash.service';

/** 삭제된 항목 — 최고관리자만 */
@Controller('trash')
@Roles('SUPER')
export class TrashController {
  constructor(private readonly svc: TrashService) {}

  @Get()
  list() {
    return this.svc.list();
  }

  @Post(':type/:id/restore')
  @HttpCode(200)
  restore(@Param('type') type: string, @Param('id', ParseIntPipe) id: number) {
    return this.svc.restore(type, id);
  }
}
