import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

const WITH_AUTHOR = {
  id: true, authorId: true, title: true, body: true, status: true,
  reply: true, replierId: true, repliedAt: true, createdAt: true, updatedAt: true,
  author: { select: { id: true, username: true, name: true, role: true } },
  replier: { select: { id: true, username: true, name: true } },
};

@Injectable()
export class FeedbackService {
  constructor(private readonly prisma: PrismaService) {}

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
    return this.prisma.feedback.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: WITH_AUTHOR,
    });
  }

  /** 답장·상태 변경 대상 — ADMIN 이상이고, 그 사람이 볼 수 있는 글이어야 한다 */
  private async manageable(id: number, adminId: number, role: string) {
    if (role !== 'SUPER' && role !== 'ADMIN') throw new ForbiddenException('ADMIN 이상만 처리할 수 있어요');
    const row = await this.prisma.feedback.findFirst({ where: { id, ...this.visible(adminId, role) } });
    if (!row) throw new NotFoundException('건의사항을 찾을 수 없습니다');
    return row;
  }

  async create(authorId: number, dto: { title?: string; body: string }) {
    return this.prisma.feedback.create({
      data: {
        authorId,
        title: dto.title?.trim() || null,
        body: dto.body.trim(),
      },
      select: WITH_AUTHOR,
    });
  }

  async reply(id: number, replierId: number, role: string, reply: string) {
    await this.manageable(id, replierId, role);
    return this.prisma.feedback.update({
      where: { id },
      data: {
        reply: reply.trim(),
        replierId,
        repliedAt: new Date(),
        status: 'ANSWERED',
      },
      select: WITH_AUTHOR,
    });
  }

  async setStatus(id: number, adminId: number, role: string, status: 'OPEN' | 'ANSWERED' | 'CLOSED') {
    await this.manageable(id, adminId, role);
    return this.prisma.feedback.update({ where: { id }, data: { status }, select: WITH_AUTHOR });
  }

  /** 지우기는 쓴 본인만 (2026-12-22 박태진) */
  async remove(id: number, requesterId: number) {
    const row = await this.prisma.feedback.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('건의사항을 찾을 수 없습니다');
    if (row.authorId !== requesterId) throw new ForbiddenException('본인이 쓴 글만 지울 수 있어요');
    await this.prisma.feedback.delete({ where: { id } });
  }
}
