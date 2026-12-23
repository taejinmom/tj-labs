import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { DiscordService } from '../lolbugi/scrim-stats/discord.service';
import { NotificationsService } from '../notifications/notifications.service';

// 처리 흐름: 접수(OPEN) → 검토중(REVIEWING) → 반영완료(DONE) / 반려(REJECTED, 사유 필수) — 2026-12-22 박태진
export const FEEDBACK_STATUSES = ['OPEN', 'REVIEWING', 'DONE', 'REJECTED'] as const;
export type FeedbackStatus = typeof FEEDBACK_STATUSES[number];
export const STATUS_KR: Record<FeedbackStatus, string> = { OPEN: '접수', REVIEWING: '검토중', DONE: '반영완료', REJECTED: '반려' };

const WITH_AUTHOR = {
  id: true, authorId: true, title: true, body: true, status: true, authorUnread: true,
  reply: true, replierId: true, repliedAt: true, createdAt: true, updatedAt: true,
  author: { select: { id: true, username: true, name: true, role: true } },
  replier: { select: { id: true, username: true, name: true } },
};
const privileged = (role: string) => role === 'SUPER' || role === 'ADMIN';

@Injectable()
export class FeedbackService {
  private readonly logger = new Logger(FeedbackService.name);
  constructor(private readonly prisma: PrismaService, private readonly discord: DiscordService, private readonly notify: NotificationsService) {}

  /**
   * 볼 수 있는 글 — SUPER 는 전부, ADMIN 은 USER 가 쓴 글과 내 글, USER 는 내 글만
   * (2026-12-22 박태진: 운영자(ADMIN)가 쓴 건의는 SUPER 만 본다)
   */
  private visible(adminId: number, role: string) {
    if (role === 'SUPER') return {};
    if (role === 'ADMIN') return { OR: [{ authorId: adminId }, { author: { role: 'USER' } }] };
    return { authorId: adminId };
  }

  async list(opts: { adminId: number; role: string; mine: boolean; status?: string }) {
    const where: Record<string, unknown> = opts.mine ? { authorId: opts.adminId } : this.visible(opts.adminId, opts.role);
    if (opts.status) where.status = opts.status;
    return this.prisma.feedback.findMany({ where, orderBy: { createdAt: 'desc' }, select: WITH_AUTHOR });
  }

  /** 위쪽 건의사항 아이콘의 숫자 — 처리할 것(접수 상태, 남의 글) + 안 읽은 내 글 답변 */
  async badge(adminId: number, role: string) {
    const [toHandle, unread] = await Promise.all([
      privileged(role)
        ? this.prisma.feedback.count({ where: { AND: [this.visible(adminId, role), { status: 'OPEN', authorId: { not: adminId } }] } })
        : 0,
      this.prisma.feedback.count({ where: { authorId: adminId, authorUnread: true } }),
    ]);
    return { toHandle, unread, total: toHandle + unread };
  }

  async create(authorId: number, dto: { title?: string; body: string }) {
    const row = await this.prisma.feedback.create({
      data: { authorId, title: dto.title?.trim() || null, body: dto.body.trim() },
      select: WITH_AUTHOR,
    });
    // 새 건의 알림 — SUPER 에게, USER 글이면 ADMIN 에게도 (본인 제외)
    const roles = row.author.role === 'USER' ? ['SUPER', 'ADMIN'] : ['SUPER'];
    this.discord.notifyFeedbackNew({
      id: row.id, title: row.title, body: row.body, author: row.author.name || row.author.username,
      roles, exceptId: authorId,
    }).catch((e) => this.logger.warn(`건의 알림 실패: ${(e as Error).message}`));
    void this.notify.sendToRoles(roles, { kind: 'FEEDBACK_NEW', title: `새 건의: ${row.title || row.body.slice(0, 30)}`, body: `${row.author.name || row.author.username} 님이 남겼어요`, link: '/feedback' }, authorId);
    return row;
  }

  /** 답변·상태 변경 — ADMIN 이상, 볼 수 있는 남의 글만. 반려는 사유(답변) 필수 */
  async answer(id: number, actor: { id: number; role: string; name: string }, dto: { status: FeedbackStatus; reply?: string }) {
    if (!privileged(actor.role)) throw new ForbiddenException('ADMIN 이상만 처리할 수 있어요');
    const row = await this.prisma.feedback.findFirst({ where: { id, ...this.visible(actor.id, actor.role) }, include: { author: true } });
    if (!row) throw new NotFoundException('건의사항을 찾을 수 없습니다');
    if (row.authorId === actor.id) throw new ForbiddenException('내가 쓴 건의는 다른 관리자가 처리해요');
    const reply = dto.reply?.trim();
    if (dto.status === 'REJECTED' && !reply && !row.reply) throw new BadRequestException('반려할 때는 사유를 적어 주세요');
    const updated = await this.prisma.feedback.update({
      where: { id },
      data: {
        status: dto.status,
        authorUnread: true,
        ...(reply ? { reply, replierId: actor.id, repliedAt: new Date() } : {}),
      },
      select: WITH_AUTHOR,
    });
    // 쓴 사람에게 알림
    this.discord.notifyFeedbackAnswer({
      id, title: row.title, body: row.body, status: STATUS_KR[dto.status], reply: reply ?? null,
      by: actor.name, to: row.author.discordUserId,
    }).catch((e) => this.logger.warn(`답변 알림 실패: ${(e as Error).message}`));
    void this.notify.send([row.authorId], { kind: 'FEEDBACK_ANSWER', title: `건의가 「${STATUS_KR[dto.status]}」 처리됐어요`, body: reply ?? row.title ?? row.body.slice(0, 40), link: '/feedback' });
    return updated;
  }

  /** 쓴 사람이 답변을 열어 봤다 */
  async markRead(id: number, adminId: number) {
    await this.prisma.feedback.updateMany({ where: { id, authorId: adminId, authorUnread: true }, data: { authorUnread: false } });
  }

  /** 지우기는 쓴 본인만 (2026-12-22 박태진) */
  async remove(id: number, requesterId: number) {
    const row = await this.prisma.feedback.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('건의사항을 찾을 수 없습니다');
    if (row.authorId !== requesterId) throw new ForbiddenException('본인이 쓴 글만 지울 수 있어요');
    await this.prisma.feedback.delete({ where: { id } });
  }
}
