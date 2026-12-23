import { Controller, Get, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import { CurrentAdmin, AdminJwtPayload } from '../auth/current-admin.decorator';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly svc: NotificationsService) {}

  @Get()
  list(@CurrentAdmin() admin: AdminJwtPayload) {
    return this.svc.list(admin.sub);
  }

  @Get('unread')
  unread(@CurrentAdmin() admin: AdminJwtPayload) {
    return this.svc.unread(admin.sub);
  }

  @Post('read-all')
  @HttpCode(200)
  readAll(@CurrentAdmin() admin: AdminJwtPayload) {
    return this.svc.read(admin.sub);
  }

  @Post(':id/read')
  @HttpCode(200)
  readOne(@CurrentAdmin() admin: AdminJwtPayload, @Param('id', ParseIntPipe) id: number) {
    return this.svc.read(admin.sub, id);
  }
}
