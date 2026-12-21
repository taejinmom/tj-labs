import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { FeedbackService } from './feedback.service';
import { CurrentAdmin, AdminJwtPayload } from '../auth/current-admin.decorator';

class CreateFeedbackDto {
  @IsOptional() @IsString() @Length(1, 80) title?: string;
  @IsString() @Length(1, 2000) body!: string;
}
class ReplyDto {
  @IsString() @Length(1, 2000) reply!: string;
}
class StatusDto {
  @IsIn(['OPEN', 'ANSWERED', 'CLOSED']) status!: 'OPEN' | 'ANSWERED' | 'CLOSED';
}

@Controller('feedback')
export class FeedbackController {
  constructor(private readonly svc: FeedbackService) {}

  /** 내 글 (기본) · ?mine=0 이면 볼 수 있는 글 전부 (SUPER 전부 · ADMIN 은 USER 글 + 내 글) */
  @Get()
  list(
    @CurrentAdmin() admin: AdminJwtPayload,
    @Query('mine') mine?: string,
    @Query('status') status?: string,
  ) {
    return this.svc.list({
      adminId: admin.sub,
      role: admin.role,
      mine: mine !== '0',
      status: status || undefined,
    });
  }

  @Post()
  create(@CurrentAdmin() admin: AdminJwtPayload, @Body() dto: CreateFeedbackDto) {
    return this.svc.create(admin.sub, dto);
  }

  @Patch(':id/reply')
  reply(
    @Param('id', ParseIntPipe) id: number,
    @CurrentAdmin() admin: AdminJwtPayload,
    @Body() dto: ReplyDto,
  ) {
    return this.svc.reply(id, admin.sub, admin.role, dto.reply);
  }

  @Patch(':id/status')
  setStatus(
    @Param('id', ParseIntPipe) id: number,
    @CurrentAdmin() admin: AdminJwtPayload,
    @Body() dto: StatusDto,
  ) {
    return this.svc.setStatus(id, admin.sub, admin.role, dto.status);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseIntPipe) id: number, @CurrentAdmin() admin: AdminJwtPayload) {
    await this.svc.remove(id, admin.sub);
  }
}
