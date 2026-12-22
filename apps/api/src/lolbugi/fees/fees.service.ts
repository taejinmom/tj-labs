import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { UpsertFeeDto } from './dto/upsert-fee.dto';
import { UpdateFeeDto } from './dto/update-fee.dto';
import { ChangeFeeDto, UndoFeeDto } from './dto/change-fee.dto';
import { paidAtPatch } from '../common/paid-at';
import {
  getCurrentPeriod,
  periodCompare,
  suggestFeeFor,
  Period,
  recentPeriods,
  DEFAULT_QUARTER_FEE,
  DEFAULT_MONTHLY_RATE,
} from '../common/periods';

// NONE = 기록이 없는 미납
export type FeeStatus = 'PAID' | 'UNPAID' | 'EXEMPT' | 'LEFT' | 'NONE';

/**
 * 한 회원의 한 분기 회비 상태. null = 그 분기 회비 대상이 아님(목록에서 뺀다).
 * - 기록이 있으면 기록이 기준 (면제를 풀어 미납으로 둔 것이 다시 면제로 보이지 않게)
 * - 기록이 없으면 기준 금액 0원일 때만 면제
 * - 탈퇴자: 탈퇴한 분기부터 미납으로 세지 않는다. 낸 돈은 장부와 맞도록 계속 보여 준다
 */
export function feeStatusFor(
  member: { status: string; joinedAt: Date; leftAt: Date | null },
  fee: { status: string } | null,
  period: Period,
): FeeStatus | null {
  if (member.status === 'LEFT') {
    const cmp = member.leftAt ? periodCompare(period, getCurrentPeriod(member.leftAt)) : 1;
    if (cmp === 0) return fee ? (fee.status === 'UNPAID' ? 'LEFT' : (fee.status as FeeStatus)) : null;
    if (cmp > 0) return fee?.status === 'PAID' ? 'PAID' : null;
  }
  if (fee) return fee.status as FeeStatus;
  if (periodCompare(period, getCurrentPeriod(member.joinedAt)) < 0) return null; // 가입 전 분기
  return suggestFeeFor(member.joinedAt, period) === 0 ? 'EXEMPT' : 'NONE';
}

const snapshot = (f: { id: number; amount: number; status: string; paidAt: Date | null; note: string | null; createdAt: Date }) => ({
  id: f.id,
  amount: f.amount,
  status: f.status,
  paidAt: f.paidAt?.toISOString() ?? null,
  note: f.note,
  createdAt: f.createdAt.toISOString(),
});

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

  // 단일 분기 뷰: 회비 대상 회원 × 해당 분기 납부 상태
  async getByPeriod(year: number, quarter: number) {
    const period = { year, quarter };
    const [members, fees] = await Promise.all([
      this.prisma.member.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.fee.findMany({ where: period }),
    ]);
    const feeMap = new Map(fees.map((f) => [f.memberId, f]));

    const rows = members.flatMap((m) => {
      const fee = feeMap.get(m.id) ?? null;
      const status = feeStatusFor(m, fee, period);
      if (!status) return [];
      return [{
        memberId: m.id,
        name: m.name,
        joinedAt: m.joinedAt.toISOString(),
        memberStatus: m.status,
        status,
        suggested: suggestFeeFor(m.joinedAt, period),
        cell: fee && {
          id: fee.id,
          amount: fee.amount,
          paidAt: fee.paidAt?.toISOString() ?? null,
          note: fee.note,
        },
      }];
    });

    const count = (...st: FeeStatus[]) => rows.filter((r) => st.includes(r.status)).length;
    return {
      period,
      rows,
      summary: {
        quarterFee: DEFAULT_QUARTER_FEE,
        monthlyRate: DEFAULT_MONTHLY_RATE,
        totalMembers: rows.length,
        paidCount: count('PAID'),
        paidAmount: rows.reduce((s, r) => s + (r.status === 'PAID' ? r.cell?.amount ?? 0 : 0), 0),
        unpaidCount: count('UNPAID', 'NONE'),
        exemptCount: count('EXEMPT'),
        leftCount: count('LEFT'),
      },
    };
  }

  // 회원 한 명의 최근 6개 분기 (최신이 앞)
  async getByMember(memberId: number) {
    const member = await this.prisma.member.findUnique({ where: { id: memberId }, include: { fees: { where: { deletedAt: null } } } });
    if (!member) throw new NotFoundException('회원을 찾을 수 없습니다');
    return recentPeriods(6).reverse().flatMap((p) => {
      const fee = member.fees.find((f) => f.year === p.year && f.quarter === p.quarter) ?? null;
      // 가입 전 분기는 빼고 보여 준다
      if (!fee && periodCompare(p, getCurrentPeriod(member.joinedAt)) < 0) return [];
      const status = feeStatusFor(member, fee, p);
      return status ? [{ ...p, status, amount: fee?.amount ?? 0, paidAt: fee?.paidAt?.toISOString() ?? null }] : [];
    });
  }

  // 상태 바꾸기 — 되돌릴 수 있게 바꾸기 전 기록을 함께 돌려준다
  async change(dto: ChangeFeeDto) {
    const { year, quarter, action } = dto;
    const ids = [...new Set(dto.memberIds)];
    return this.prisma.$transaction(async (tx) => {
      const members = await tx.member.findMany({ where: { id: { in: ids } } });
      if (members.length !== ids.length) throw new NotFoundException('없는 회원이 섞여 있습니다');
      const fees = new Map(
        (await tx.fee.findMany({ where: { year, quarter, memberId: { in: ids } } })).map((f) => [f.memberId, f]),
      );
      const items: { memberId: number; before: ReturnType<typeof snapshot> | null; afterUpdatedAt: string | null }[] = [];

      for (const m of members) {
        const old = fees.get(m.id) ?? null;
        const before = old && snapshot(old);
        if (action === 'DELETE') {
          if (!old) continue;
          await tx.fee.delete({ where: { id: old.id } });
          items.push({ memberId: m.id, before, afterUpdatedAt: null });
          continue;
        }
        if (action === 'PAY' && old?.status === 'PAID') continue; // 이미 낸 사람은 건드리지 않는다
        if (action === 'AMOUNT' && old?.status !== 'PAID') {
          throw new ConflictException(`${m.name}님은 납부 상태가 아니라 금액을 고칠 수 없습니다`);
        }
        let amount = 0;
        if (action === 'PAY' || action === 'AMOUNT') {
          amount = dto.amount ?? suggestFeeFor(m.joinedAt, { year, quarter });
          if (amount <= 0) throw new BadRequestException(`${m.name}님은 이번 분기 기준 금액이 0원입니다. 금액을 직접 넣어 주세요`);
        }
        const status = action === 'PAY' || action === 'AMOUNT' ? 'PAID' : action;
        const paidAt = action === 'PAY' ? new Date() : action === 'AMOUNT' ? old!.paidAt : null;
        const data = { amount, status, paidAt };
        const saved = old
          ? await tx.fee.update({ where: { id: old.id }, data })
          // 지운 기록이 있으면 되살린다 (회원·분기마다 한 줄)
          : await tx.fee.upsert({ where: { memberId_year_quarter: { memberId: m.id, year, quarter } }, create: { memberId: m.id, year, quarter, ...data }, update: data });
        items.push({ memberId: m.id, before, afterUpdatedAt: saved.updatedAt.toISOString() });
      }
      return { items };
    });
  }

  // 실행취소 — 금액·납부일·메모까지 바꾸기 전 그대로
  async undo(dto: UndoFeeDto) {
    const { year, quarter } = dto;
    await this.prisma.$transaction(async (tx) => {
      for (const { memberId, before, afterUpdatedAt } of dto.items) {
        const cur = await tx.fee.findUnique({ where: { memberId_year_quarter: { memberId, year, quarter } } });
        if ((cur?.updatedAt.toISOString() ?? null) !== (afterUpdatedAt ?? null)) {
          throw new ConflictException('그 사이 기록이 다시 바뀌어 되돌리지 않았습니다');
        }
        if (!before) {
          if (cur) await tx.fee.delete({ where: { id: cur.id } });
          continue;
        }
        const data = {
          amount: before.amount,
          status: before.status,
          paidAt: before.paidAt ? new Date(before.paidAt) : null,
          note: before.note ?? null,
        };
        if (cur) await tx.fee.update({ where: { id: cur.id }, data });
        else {
          // 지운 기록(같은 회원·분기)이 남아 있으면 되살린다
          await tx.fee.upsert({
            where: { memberId_year_quarter: { memberId, year, quarter } },
            create: { id: before.id, memberId, year, quarter, createdAt: new Date(before.createdAt), ...data },
            update: data,
          });
        }
      }
    });
    return { restored: dto.items.length };
  }
}
