import { Injectable, NotFoundException } from '@nestjs/common';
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
        include: { member: { select: { id: true, name: true } } },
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
        txId: t.id, // 삭제용
      })),
      ...fees.map((f) => ({
        id: `fee:${f.id}`,
        source: 'fee' as const,
        type: 'INCOME' as const,
        category: 'FEE_INCOME',
        amount: f.amount,
        description: `${f.year} Q${f.quarter} 회비`,
        occurredAt: (f.paidAt ?? f.createdAt).toISOString(),
        member: f.member,
        relatedTeam: null as string | null,
        txId: null as number | null,
      })),
      ...evtPs.map((p) => ({
        id: `evt:${p.id}`,
        source: 'event' as const,
        type: 'INCOME' as const,
        category: 'EVENT_INCOME',
        amount: p.amount,
        description: p.event?.name ? `${p.event.name} 참가비` : '이벤트 참가비',
        occurredAt: (p.paidAt ?? p.createdAt).toISOString(),
        member: p.member,
        relatedTeam: p.team,
        txId: null as number | null,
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

  create(dto: CreateTransactionDto) {
    return this.prisma.transaction.create({
      data: {
        type: dto.type,
        category: dto.category,
        amount: dto.amount,
        description: dto.description ?? null,
        occurredAt: new Date(dto.occurredAt),
        memberId: dto.memberId ?? null,
        relatedTeam: dto.relatedTeam ?? null,
      },
    });
  }

  async update(id: number, dto: UpdateTransactionDto) {
    await this.findOne(id);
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
