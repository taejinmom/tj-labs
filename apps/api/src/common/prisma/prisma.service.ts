import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@tj-labs/db';

// 삭제는 실제로 지우지 않고 deletedAt 표시만 한다 — 이 표들의 delete 는 표시로 바뀌고, 조회는 표시된 것을 뺀다 (2026-12-23 박태진)
// 삭제된 것까지 보려면 where 에 deletedAt 키를 직접 넣는다 (예: { username, deletedAt: undefined })
// 주의: include 로 딸려 오는 관계 목록은 여기서 걸러지지 않는다 → 그 자리에서 where: { deletedAt: null } 을 넣는다
export const SOFT_DELETE_MODELS = new Set(['Member', 'Admin', 'AccessRequest', 'Feedback', 'Event', 'EventParticipation', 'Fee', 'Transaction', 'League', 'PermissionGroup', 'MemberApplication']);
const FILTERED = new Set(['findFirst', 'findFirstOrThrow', 'findMany', 'count', 'aggregate', 'groupBy', 'updateMany']);

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super();
    this.$use(async (params, next) => {
      if (!params.model || !SOFT_DELETE_MODELS.has(params.model)) return next(params);
      const args = (params.args ??= {});
      const now = new Date();

      if (params.action === 'delete') {
        params.action = 'update';
        // 지운 계정은 회원 연결을 풀어 그 회원을 다른 계정이 쓸 수 있게 한다
        if (params.model === 'Admin') {
          // 풀었던 회원 연결은 기억해 두고 되살릴 때 다시 잇는다 (2026-12-23 박태진)
          const cur = await this.admin.findFirst({ where: { ...(args.where ?? {}), deletedAt: undefined }, select: { memberId: true } });
          args.data = { deletedAt: now, memberId: null, prevMemberId: cur?.memberId ?? null };
        } else {
          args.data = { deletedAt: now };
        }
        return next(params);
      }
      if (params.action === 'deleteMany') {
        params.action = 'updateMany';
        args.where = { ...(args.where ?? {}) };
        if (!('deletedAt' in args.where)) args.where.deletedAt = null;
        args.data = { deletedAt: now };
        return next(params);
      }
      // 지운 줄이 같은 키로 다시 만들어지면 되살린다
      if (params.action === 'upsert') {
        args.update = { deletedAt: null, ...(args.update ?? {}) };
        return next(params);
      }
      if (FILTERED.has(params.action)) {
        args.where = { ...(args.where ?? {}) };
        if (!('deletedAt' in args.where)) args.where.deletedAt = null;
        return next(params);
      }
      if (params.action === 'findUnique' || params.action === 'findUniqueOrThrow') {
        // select 로 고른 칸만 읽을 때도 삭제 표시는 함께 읽고, 돌려줄 때는 뺀다
        const added = !!args.select && !args.select.deletedAt;
        if (added) args.select = { ...args.select, deletedAt: true };
        const row = (await next(params)) as Record<string, unknown> | null;
        if (row && row.deletedAt) {
          if (params.action === 'findUniqueOrThrow') throw new Error(`${params.model} not found`);
          return null;
        }
        if (row && added) delete row.deletedAt;
        return row;
      }
      return next(params);
    });
  }

  async onModuleInit() {
    await this.$connect();
    this.logger.log('Prisma connected');
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
