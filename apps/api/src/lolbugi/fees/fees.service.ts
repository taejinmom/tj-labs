import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { UpsertFeeDto } from './dto/upsert-fee.dto';
import { UpdateFeeDto } from './dto/update-fee.dto';
import { paidAtPatch } from '../common/paid-at';
import {
  calcMidJoinFee,
  getCurrentPeriod,
  periodCompare,
  suggestFeeFor,
  Period,
  recentPeriods,
  DEFAULT_QUARTER_FEE,
  DEFAULT_MONTHLY_RATE,
} from '../common/periods';

export type PivotCell = {
  id?: number;
  amount: number;
  status: string;
  paidAt: string | null;
  note: string | null;
};

export type PivotRow = {
  memberId: number;
  name: string;
  joinedAt: string;
  status: string;
  byPeriod: Record<string, PivotCell | null>;
};

export type PivotResponse = {
  periods: Period[];
  rows: PivotRow[];
  summary: {
    totalPaid: number;
    totalUnpaid: number;
    currentPeriod: Period;
  };
};

@Injectable()
export class FeesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(filter: {
    year?: number;
    quarter?: number;
    memberId?: number;
  } = {}) {
    return this.prisma.fee.findMany({
      where: {
        ...(filter.year !== undefined && { year: filter.year }),
        ...(filter.quarter !== undefined && { quarter: filter.quarter }),
        ...(filter.memberId !== undefined && { memberId: filter.memberId }),
      },
      include: { member: true },
      orderBy: [{ year: 'asc' }, { quarter: 'asc' }],
    });
  }

  async upsert(dto: UpsertFeeDto) {
    const { memberId, year, quarter, amount, status, paidAt, note } = dto;
    const paidAtDate = paidAt ? new Date(paidAt) : null;
    const resolvedStatus =
      status ?? (amount > 0 ? 'PAID' : 'UNPAID');
    const resolvedPaidAt =
      resolvedStatus === 'PAID' && paidAtDate === null
        ? new Date()
        : paidAtDate;

    return this.prisma.fee.upsert({
      where: {
        memberId_year_quarter: { memberId, year, quarter },
      },
      create: {
        memberId,
        year,
        quarter,
        amount,
        status: resolvedStatus,
        paidAt: resolvedPaidAt,
        note: note ?? null,
      },
      update: {
        amount,
        status: resolvedStatus,
        paidAt: resolvedPaidAt,
        ...(note !== undefined && { note }),
      },
    });
  }

  async update(id: number, dto: UpdateFeeDto) {
    const existing = await this.prisma.fee.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Fee ${id} not found`);
    return this.prisma.fee.update({
      where: { id },
      data: {
        ...(dto.amount !== undefined && { amount: dto.amount }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...paidAtPatch(existing, dto),
        ...(dto.note !== undefined && { note: dto.note }),
      },
    });
  }

  async remove(id: number) {
    const existing = await this.prisma.fee.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Fee ${id} not found`);
    await this.prisma.fee.delete({ where: { id } });
  }

  // 피벗 뷰: 최근 N개 분기 × 활성/최근 탈퇴 회원
  async getPivot(count = 6): Promise<PivotResponse> {
    const periods = recentPeriods(count);
    const earliest = periods[0];
    const latest = periods[periods.length - 1];

    const members = await this.prisma.member.findMany({
      orderBy: { id: 'asc' },
    });

    const fees = await this.prisma.fee.findMany({
      where: {
        OR: periods.map((p) => ({ year: p.year, quarter: p.quarter })),
      },
    });

    // memberId → { "2027Q1": PivotCell } 맵 생성
    const feeMap = new Map<number, Map<string, PivotCell>>();
    for (const fee of fees) {
      const key = `${fee.year}Q${fee.quarter}`;
      if (!feeMap.has(fee.memberId)) feeMap.set(fee.memberId, new Map());
      feeMap.get(fee.memberId)!.set(key, {
        id: fee.id,
        amount: fee.amount,
        status: fee.status,
        paidAt: fee.paidAt ? fee.paidAt.toISOString() : null,
        note: fee.note,
      });
    }

    let totalPaid = 0;
    let totalUnpaid = 0;

    const rows: PivotRow[] = members.map((m) => {
      const memberFees = feeMap.get(m.id) ?? new Map();
      const byPeriod: Record<string, PivotCell | null> = {};
      let seenLeft = false;
      for (const p of periods) {
        const key = `${p.year}Q${p.quarter}`;
        const cell = memberFees.get(key) ?? null;
        if (cell) {
          if (cell.status === 'LEFT') seenLeft = true;
          if (cell.status === 'PAID') totalPaid += cell.amount;
          else if (cell.status === 'UNPAID') totalUnpaid += DEFAULT_QUARTER_FEE;
          byPeriod[key] = cell;
        } else if (seenLeft) {
          byPeriod[key] = null; // 탈퇴 이후 분기는 skip
        } else {
          byPeriod[key] = null;
        }
      }
      return {
        memberId: m.id,
        name: m.name,
        joinedAt: m.joinedAt.toISOString(),
        status: m.status,
        byPeriod,
      };
    });

    return {
      periods,
      rows,
      summary: {
        totalPaid,
        totalUnpaid,
        currentPeriod: getCurrentPeriod(),
      },
    };
  }

  // 중간가입 월할 계산 (프리뷰용)
  calcSuggestedAmount(joinedAt: Date, period: Period): number {
    return calcMidJoinFee(joinedAt, period, DEFAULT_MONTHLY_RATE);
  }

  // 단일 분기 뷰: 모든 회원 × 해당 분기 납부 상태
  async getByPeriod(year: number, quarter: number) {
    const members = await this.prisma.member.findMany({ orderBy: { id: 'asc' } });
    const fees = await this.prisma.fee.findMany({
      where: { year, quarter },
    });
    const feeMap = new Map(fees.map((f) => [f.memberId, f]));

    let paidCount = 0;
    let paidAmount = 0;
    let unpaidCount = 0;
    let exemptCount = 0;
    let leftCount = 0;

    const rows = members.map((m) => {
      const fee = feeMap.get(m.id);
      // 가입일 기준 자동 면제 판정 — "첫 달 제외" 룰로 추천 금액이 0이면 면제
      const autoExempt = suggestFeeFor(m.joinedAt, { year, quarter }) === 0;

      // 수동 면제(status='EXEMPT') 또는 자동 면제(+0원)
      const exempt = fee
        ? fee.status === 'EXEMPT' || (autoExempt && fee.amount === 0)
        : autoExempt;

      const cell = fee
        ? {
            id: fee.id,
            amount: fee.amount,
            status: fee.status,
            paidAt: fee.paidAt ? fee.paidAt.toISOString() : null,
            note: fee.note,
            exempt,
          }
        : null;

      if (cell) {
        if (cell.exempt) exemptCount++;
        else if (cell.status === 'PAID') {
          paidCount++;
          paidAmount += cell.amount;
        } else if (cell.status === 'UNPAID') unpaidCount++;
        else if (cell.status === 'LEFT') leftCount++;
      } else if (autoExempt) {
        exemptCount++;
      } else {
        unpaidCount++;
      }

      return {
        memberId: m.id,
        name: m.name,
        joinedAt: m.joinedAt.toISOString(),
        memberStatus: m.status,
        autoExempt,
        cell,
      };
    });

    return {
      period: { year, quarter },
      rows,
      summary: {
        quarterFee: DEFAULT_QUARTER_FEE,
        totalMembers: members.length,
        paidCount,
        paidAmount,
        unpaidCount,
        exemptCount,
        leftCount,
      },
    };
  }
}
