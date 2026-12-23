import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { describe, targetLabel } from './audit-describe';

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
  summary?: string | null;
  error?: string | null;
};

// 활동기록은 1년만 보관 — 서버가 켜질 때와 하루 한 번 지난 기록을 지운다 (2026-12-23 박태진)
const KEEP_DAYS = 365;

@Injectable()
export class AuditService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    void this.prune();
    this.timer = setInterval(() => void this.prune(), 24 * 60 * 60 * 1000);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async prune() {
    const cutoff = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000);
    await this.prisma.auditLog.deleteMany({ where: { createdAt: { lt: cutoff } } }).catch(() => undefined);
  }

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
      where.OR = [{ actorName: { contains: opts.q } }, { summary: { contains: opts.q } }, { path: { contains: opts.q } }, { body: { contains: opts.q } }];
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
    // 예전 기록은 「무엇을」이 비어 있다 — 볼 때 문장을 만들어 채워 둔다 (2026-12-23 박태진)
    for (const r of rows) {
      if (r.summary) continue;
      let body: Record<string, unknown> = {};
      try { body = JSON.parse(r.body ?? '{}') ?? {}; } catch { /* 잘린 내용 */ }
      const label = await targetLabel(this.prisma, r.path).catch(() => null);
      const text = await describe(this.prisma, r.method, r.path, body, label).catch(() => null);
      if (text) {
        r.summary = text;
        await this.prisma.auditLog.update({ where: { id: r.id }, data: { summary: text } }).catch(() => undefined);
      }
    }
    return { rows, total };
  }
}
