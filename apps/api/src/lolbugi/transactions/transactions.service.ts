import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(filter: { type?: string; category?: string; limit?: number } = {}) {
    return this.prisma.transaction.findMany({
      where: {
        ...(filter.type && { type: filter.type }),
        ...(filter.category && { category: filter.category }),
      },
      include: { member: { select: { id: true, name: true } } },
      orderBy: { occurredAt: 'desc' },
      take: filter.limit,
    });
  }

  /**
   * 장부 통합 타임라인 — Transaction + Fee(PAID) + EventParticipation(PAID)
   * source 로 구분, id는 "tx:{n}" / "fee:{n}" / "evt:{n}" 형태
   */
  async getTimeline(filter: { type?: 'INCOME' | 'EXPENSE' } = {}) {
    const includeIncome = !filter.type || filter.type === 'INCOME';
    const includeExpense = !filter.type || filter.type === 'EXPENSE';

    const [txs, fees, evtPs] = await Promise.all([
      this.prisma.transaction.findMany({
        where: {
          ...(filter.type && { type: filter.type }),
        },
        include: { member: { select: { id: true, name: true } }, event: { select: { id: true, name: true } } },
        orderBy: { occurredAt: 'desc' },
      }),
      includeIncome
        ? this.prisma.fee.findMany({
            where: { status: 'PAID' },
            include: { member: { select: { id: true, name: true } } },
            orderBy: { paidAt: 'desc' },
          })
        : [],
      includeIncome
        ? this.prisma.eventParticipation.findMany({
            where: { status: 'PAID' },
            include: {
              member: { select: { id: true, name: true } },
              event: { select: { id: true, name: true } },
            },
            orderBy: { paidAt: 'desc' },
          })
        : [],
    ]);

    const rows = [
      ...txs.map((t) => ({
        id: `tx:${t.id}`,
        source: 'transaction' as const,
        type: t.type as 'INCOME' | 'EXPENSE',
        category: t.category,
        amount: t.amount,
        description: t.description,
        occurredAt: t.occurredAt.toISOString(),
        member: t.member,
        relatedTeam: t.relatedTeam,
        txId: t.id, // 수정·삭제용
        event: t.event,
        period: null as { year: number; quarter: number } | null,
      })),
      ...fees.map((f) => ({
        id: `fee:${f.id}`,
        source: 'fee' as const,
        type: 'INCOME' as const,
        category: 'FEE_INCOME',
        amount: f.amount,
        description: `${f.year}년 ${f.quarter}분기 회비`,
        occurredAt: (f.paidAt ?? f.createdAt).toISOString(),
        member: f.member,
        relatedTeam: null as string | null,
        txId: null as number | null,
        event: null as { id: number; name: string } | null,
        period: { year: f.year, quarter: f.quarter },
      })),
      ...evtPs.map((p) => ({
        id: `evt:${p.id}`,
        source: 'event' as const,
        type: 'INCOME' as const,
        category: 'EVENT_INCOME',
        amount: p.amount,
        description: p.event?.name ? `${p.event.name} 참가비` : '행사 참가비',
        occurredAt: (p.paidAt ?? p.createdAt).toISOString(),
        member: p.member,
        relatedTeam: p.team,
        txId: null as number | null,
        event: p.event,
        period: null,
      })),
    ].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

    return includeExpense ? rows : rows.filter((r) => r.type === 'INCOME');
  }

  async findOne(id: number) {
    const tx = await this.prisma.transaction.findUnique({
      where: { id },
      include: { member: { select: { id: true, name: true } } },
    });
    if (!tx) throw new NotFoundException(`Transaction ${id} not found`);
    return tx;
  }

  async create(dto: CreateTransactionDto) {
    await this.checkEvent(dto.type, dto.eventId);
    return this.prisma.transaction.create({
      data: {
        type: dto.type,
        category: dto.category,
        amount: dto.amount,
        description: dto.description ?? null,
        occurredAt: new Date(dto.occurredAt),
        memberId: dto.memberId ?? null,
        relatedTeam: dto.relatedTeam ?? null,
        eventId: dto.eventId ?? null,
      },
    });
  }

  // 행사 연결은 지출만 — 걷은 참가비는 참석자 기록에서 이미 장부로 들어온다 (이중 계산 방지)
  private async checkEvent(type: string, eventId?: number | null) {
    if (eventId == null) return;
    if (type !== 'EXPENSE') throw new BadRequestException('행사 연결은 지출에만 할 수 있습니다');
    if (!(await this.prisma.event.findUnique({ where: { id: eventId } }))) throw new BadRequestException('없는 행사입니다');
  }

  async update(id: number, dto: UpdateTransactionDto) {
    const old = await this.findOne(id);
    await this.checkEvent(dto.type ?? old.type, dto.eventId === undefined ? old.eventId : dto.eventId);
    return this.prisma.transaction.update({
      where: { id },
      data: {
        ...(dto.type !== undefined && { type: dto.type }),
        ...(dto.category !== undefined && { category: dto.category }),
        ...(dto.amount !== undefined && { amount: dto.amount }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.occurredAt !== undefined && { occurredAt: new Date(dto.occurredAt) }),
        ...(dto.memberId !== undefined && { memberId: dto.memberId }),
        ...(dto.relatedTeam !== undefined && { relatedTeam: dto.relatedTeam }),
        ...(dto.eventId !== undefined && { eventId: dto.eventId }),
      },
    });
  }

  async remove(id: number) {
    await this.findOne(id);
    await this.prisma.transaction.delete({ where: { id } });
  }

  // 전체 잔액 집계
  // Fee(PAID) + EventParticipation(PAID) + Transaction(INCOME) - Transaction(EXPENSE)
  async getBalance() {
    const [feeAgg, evtAgg, incomeAgg, expenseAgg, recent] = await Promise.all([
      this.prisma.fee.aggregate({
        where: { status: 'PAID' },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.eventParticipation.aggregate({
        where: { status: 'PAID' },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.transaction.aggregate({
        where: { type: 'INCOME' },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.transaction.aggregate({
        where: { type: 'EXPENSE' },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.transaction.findMany({
        include: { member: { select: { id: true, name: true } } },
        orderBy: { occurredAt: 'desc' },
        take: 5,
      }),
    ]);

    const feesTotal = feeAgg._sum.amount ?? 0;
    const eventsTotal = evtAgg._sum.amount ?? 0;
    const miscIncome = incomeAgg._sum.amount ?? 0;
    const expenses = expenseAgg._sum.amount ?? 0;
    const totalBalance = feesTotal + eventsTotal + miscIncome - expenses;

    return {
      totalBalance,
      breakdown: {
        feesTotal,
        feesCount: feeAgg._count,
        eventsTotal,
        eventsCount: evtAgg._count,
        miscIncome,
        miscIncomeCount: incomeAgg._count,
        expenses,
        expensesCount: expenseAgg._count,
      },
      recent,
    };
  }
}
