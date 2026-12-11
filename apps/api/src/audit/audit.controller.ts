import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { AuditService } from './audit.service';

@Controller('audit')
@Roles('SUPER')
export class AuditController {
  constructor(private readonly svc: AuditService) {}

  @Get()
  list(
    @Query('actorId') actorId?: string,
    @Query('resource') resource?: string,
    @Query('action') action?: string,
    @Query('method') method?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('q') q?: string,
    @Query('changes') changes?: string,
  ) {
    return this.svc.list({
      actorId: actorId ? parseInt(actorId, 10) : undefined,
      resource: resource || undefined,
      action: action || undefined,
      method: method || undefined,
      q: q?.trim() || undefined,
      changesOnly: changes === '1',
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      limit: limit ? Math.min(parseInt(limit, 10), 200) : 50,
      offset: offset ? parseInt(offset, 10) : 0,
    });
  }
}
