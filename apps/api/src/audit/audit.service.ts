import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

export type AuditEntry = {
  actorId: number | null;
  actorName: string | null;
  actorRole: string | null;
  method: string;
  path: string;
  resource: string | null;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'READ' | 'LIST';
  body: string | null;
  statusCode: number | null;
};

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditEntry) {
    try {
      await this.prisma.auditLog.create({ data: entry });
    } catch {
      // 감사 로깅 실패가 비즈니스 로직을 막으면 안 됨
    }
  }

  async list(opts: {
    actorId?: number;
    resource?: string;
    action?: string;
    method?: string;
    q?: string;
    changesOnly?: boolean;
    from?: Date;
    to?: Date;
    limit?: number;
    offset?: number;
  }) {
    const where: Record<string, unknown> = {};
    // admin 계정(초기 bootstrap 계정)이 한 작업은 기록은 남기되 조회 시 숨긴다.
    // 특정 actorId로 조회하는 경우엔 의도 존중하여 그대로 보여준다.
    const adminAccount = await this.prisma.admin.findUnique({ where: { username: 'admin' } });
    if (opts.actorId !== undefined) {
      where.actorId = opts.actorId;
    } else if (adminAccount) {
      where.actorId = { not: adminAccount.id };
    }
    if (opts.resource) where.resource = opts.resource;
    if (opts.action) where.action = opts.action;
    if (opts.method) where.method = opts.method;
    if (!opts.action && opts.changesOnly) where.action = { in: ['CREATE', 'UPDATE', 'DELETE'] };
    if (opts.q) {
      where.OR = [{ actorName: { contains: opts.q } }, { path: { contains: opts.q } }, { body: { contains: opts.q } }];
    }
    if (opts.from || opts.to) {
      const createdAt: Record<string, Date> = {};
      if (opts.from) createdAt.gte = opts.from;
      if (opts.to) createdAt.lte = opts.to;
      where.createdAt = createdAt;
    }
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: opts.limit ?? 50,
        skip: opts.offset ?? 0,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { rows, total };
  }
}
