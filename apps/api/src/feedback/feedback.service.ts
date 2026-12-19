import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

const WITH_AUTHOR = {
  id: true, authorId: true, title: true, body: true, status: true,
  reply: true, replierId: true, repliedAt: true, createdAt: true, updatedAt: true,
  author: { select: { id: true, username: true, name: true } },
  replier: { select: { id: true, username: true, name: true } },
};

@Injectable()
export class FeedbackService {
  constructor(private readonly prisma: PrismaService) {}

  /** 내 글 목록 (ADMIN+ 는 mine=false 로 전체 조회) */
  async list(opts: { adminId: number; role: string; mine: boolean; status?: string }) {
    const privileged = opts.role === 'SUPER' || opts.role === 'ADMIN';
    const where: Record<string, unknown> = {};
    if (!privileged || opts.mine) where.authorId = opts.adminId;
    if (opts.status) where.status = opts.status;
    return this.prisma.feedback.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: WITH_AUTHOR,
    });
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
    if (role !== 'SUPER' && role !== 'ADMIN') throw new ForbiddenException('ADMIN 이상만 답장 가능');
    const row = await this.prisma.feedback.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('건의사항을 찾을 수 없습니다');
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

  async setStatus(id: number, role: string, status: 'OPEN' | 'ANSWERED' | 'CLOSED') {
    if (role !== 'SUPER' && role !== 'ADMIN') throw new ForbiddenException('ADMIN 이상만 상태 변경 가능');
    const row = await this.prisma.feedback.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('건의사항을 찾을 수 없습니다');
    return this.prisma.feedback.update({ where: { id }, data: { status }, select: WITH_AUTHOR });
  }

  async remove(id: number, requesterId: number, role: string) {
    const row = await this.prisma.feedback.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('건의사항을 찾을 수 없습니다');
    const isOwner = row.authorId === requesterId;
    const privileged = role === 'SUPER' || role === 'ADMIN';
    if (!isOwner && !privileged) throw new ForbiddenException('본인 글이 아닙니다');
    await this.prisma.feedback.delete({ where: { id } });
  }
}
