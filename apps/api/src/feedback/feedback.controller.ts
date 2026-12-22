import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { FEEDBACK_STATUSES, FeedbackService, type FeedbackStatus } from './feedback.service';
import { CurrentAdmin, AdminJwtPayload } from '../auth/current-admin.decorator';

class CreateFeedbackDto {
  @IsOptional() @IsString() @Length(1, 80) title?: string;
  @IsString() @Length(1, 2000) body!: string;
}
class AnswerDto {
  @IsIn(FEEDBACK_STATUSES as unknown as string[]) status!: FeedbackStatus;
  @IsOptional() @IsString() @Length(0, 2000) reply?: string;
}

@Controller('feedback')
export class FeedbackController {
  constructor(private readonly svc: FeedbackService) {}

  /** 내 글 (기본) · ?mine=0 이면 볼 수 있는 글 전부 (SUPER 전부 · ADMIN 은 USER 글 + 내 글) */
  @Get()
  list(@CurrentAdmin() admin: AdminJwtPayload, @Query('mine') mine?: string, @Query('status') status?: string) {
    return this.svc.list({ adminId: admin.sub, role: admin.role, mine: mine !== '0', status: status || undefined });
  }

  /** 위쪽 아이콘 숫자 */
  @Get('badge')
  badge(@CurrentAdmin() admin: AdminJwtPayload) {
    return this.svc.badge(admin.sub, admin.role);
  }

  @Post()
  create(@CurrentAdmin() admin: AdminJwtPayload, @Body() dto: CreateFeedbackDto) {
    return this.svc.create(admin.sub, dto);
  }

  /** 답변·상태 변경 (ADMIN 이상) */
  @Patch(':id/answer')
  answer(@Param('id', ParseIntPipe) id: number, @CurrentAdmin() admin: AdminJwtPayload, @Body() dto: AnswerDto) {
    return this.svc.answer(id, { id: admin.sub, role: admin.role, name: admin.name || admin.username }, dto);
  }

  /** 쓴 사람이 답변을 읽음 */
  @Patch(':id/read')
  @HttpCode(204)
  async read(@Param('id', ParseIntPipe) id: number, @CurrentAdmin() admin: AdminJwtPayload) {
    await this.svc.markRead(id, admin.sub);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseIntPipe) id: number, @CurrentAdmin() admin: AdminJwtPayload) {
    await this.svc.remove(id, admin.sub);
  }
}
