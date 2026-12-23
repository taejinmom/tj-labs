import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

export type NotifyInput = { kind: string; title: string; body?: string | null; link?: string | null };

/** 사이트 안 알림함 — 디스코드 DM 을 안 쓰는 사람도 사이트에서 볼 수 있게 (2026-12-23 박태진) */
@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    void this.prune().catch(() => undefined);
    this.timer = setInterval(() => void this.prune().catch(() => undefined), 24 * 3600_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** 실패해도 본 작업은 막지 않는다 */
  async send(adminIds: number[], n: NotifyInput) {
    const ids = [...new Set(adminIds)].filter((x) => Number.isInteger(x));
    if (!ids.length) return;
    try {
      await this.prisma.notification.createMany({
        data: ids.map((adminId) => ({ adminId, kind: n.kind, title: n.title.slice(0, 120), body: n.body?.slice(0, 500) ?? null, link: n.link ?? null })),
      });
    } catch (e) {
      this.logger.warn(`알림 저장 실패: ${(e as Error).message}`);
    }
  }

  async sendToRoles(roles: string[], n: NotifyInput, exceptId?: number) {
    const rows = await this.prisma.admin.findMany({ where: { role: { in: roles } }, select: { id: true } });
    await this.send(rows.map((r) => r.id).filter((id) => id !== exceptId), n);
  }

  /** 회원 id → 그 회원과 연결된 계정 */
  async sendToMembers(memberIds: number[], n: NotifyInput) {
    if (!memberIds.length) return;
    const rows = await this.prisma.admin.findMany({ where: { memberId: { in: memberIds } }, select: { id: true } });
    await this.send(rows.map((r) => r.id), n);
  }

  async list(adminId: number) {
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({ where: { adminId }, orderBy: { id: 'desc' }, take: 30 }),
      this.prisma.notification.count({ where: { adminId, readAt: null } }),
    ]);
    return { unread, items };
  }

  async unread(adminId: number) {
    return { unread: await this.prisma.notification.count({ where: { adminId, readAt: null } }) };
  }

  async read(adminId: number, id?: number) {
    await this.prisma.notification.updateMany({ where: { adminId, readAt: null, ...(id ? { id } : {}) }, data: { readAt: new Date() } });
    return this.unread(adminId);
  }

  /** 90일 지난 알림은 지운다 (알림은 기록이 아니라 안내라 실제로 지움) */
  async prune() {
    const before = new Date(Date.now() - 90 * 864e5);
    await this.prisma.notification.deleteMany({ where: { createdAt: { lt: before } } });
  }
}
