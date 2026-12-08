import { Controller, Delete, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { LogBufferService } from './log-buffer.service';

@Controller('logs')
@Roles('SUPER')
export class LogsController {
  constructor(private readonly buffer: LogBufferService) {}

  @Get()
  recent(@Query('after') after?: string, @Query('limit') limit?: string) {
    const afterId = after !== undefined && after !== '' ? parseInt(after, 10) : undefined;
    const lim = limit !== undefined && limit !== '' ? parseInt(limit, 10) : 200;
    return this.buffer.recent(lim, Number.isFinite(afterId as number) ? afterId : undefined);
  }

  @Delete()
  clear() {
    this.buffer.clear();
    return { cleared: true };
  }
}
