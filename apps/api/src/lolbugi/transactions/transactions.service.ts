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
