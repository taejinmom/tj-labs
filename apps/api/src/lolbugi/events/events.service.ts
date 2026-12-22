import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import {
  BulkParticipationDto,
  UpsertParticipationDto,
  UpdateParticipationDto,
} from './dto/upsert-participation.dto';
import { paidAtPatch } from '../common/paid-at';

@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.event.findMany({
      orderBy: { heldAt: 'desc' },
      include: {
        _count: { select: { participations: { where: { deletedAt: null } } } },
        participations: {
          where: { deletedAt: null },
          select: { amount: true, status: true },
        },
        transactions: { where: { type: 'EXPENSE', deletedAt: null }, select: { amount: true } },
      },
    });
  }

  async findOne(id: number) {
    const event = await this.prisma.event.findUnique({
      where: { id },
      include: {
        participations: {
          where: { deletedAt: null },
          include: { member: true },
          orderBy: { id: 'asc' },
        },
        // 이 행사에 쓴 돈 (장부의 지출)
        transactions: { where: { type: 'EXPENSE', deletedAt: null }, orderBy: { occurredAt: 'asc' } },
      },
    });
    if (!event) throw new NotFoundException(`Event ${id} not found`);
    return event;
  }

  create(dto: CreateEventDto) {
    return this.prisma.event.create({
      data: {
        name: dto.name,
        type: dto.type ?? 'TOURNAMENT',
        heldAt: new Date(dto.heldAt),
        feePerPerson: dto.feePerPerson ?? null,
        totalFee: dto.totalFee ?? null,
        description: dto.description ?? null,
      },
    });
  }

  async update(id: number, dto: UpdateEventDto) {
    const old = await this.findOne(id);
    const updated = await this.prisma.event.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.type !== undefined && { type: dto.type }),
        ...(dto.heldAt !== undefined && { heldAt: new Date(dto.heldAt) }),
        ...(dto.feePerPerson !== undefined && { feePerPerson: dto.feePerPerson }),
        ...(dto.totalFee !== undefined && { totalFee: dto.totalFee }),
        ...(dto.description !== undefined && { description: dto.description }),
      },
    });
    // 금액을 따로 정해 둔 사람은 빼고, 예전 1인당 금액 그대로인 미납자만
    if (dto.applyFeeToUnpaid && dto.feePerPerson !== undefined) {
      await this.prisma.eventParticipation.updateMany({
        where: { eventId: id, status: 'UNPAID', amount: old.feePerPerson ?? 0 },
        data: { amount: dto.feePerPerson ?? 0 },
      });
    }
    return updated;
  }

  async remove(id: number) {
    await this.findOne(id);
    // 걷은 참가비가 있으면 지우는 순간 잔액이 소급해서 바뀐다
    const paid = await this.prisma.eventParticipation.count({ where: { eventId: id, status: 'PAID' } });
    if (paid > 0) {
      throw new ConflictException(
        `납부한 참가자 ${paid}명이 있어 삭제할 수 없습니다. 먼저 참가자를 미납으로 바꾸거나 제외해 주세요.`,
      );
    }
    await this.prisma.event.delete({ where: { id } });
  }

  // 여러 명 추가 — 이미 있는 사람의 금액·납부 기록은 건드리지 않는다
  async addParticipations(eventId: number, dto: BulkParticipationDto) {
    const event = await this.findOne(eventId);
    const has = new Set(event.participations.map((p) => p.memberId));
    const members = await this.prisma.member.findMany({
      where: { id: { in: dto.memberIds }, status: 'ACTIVE' },
      select: { id: true },
    });
    const ids = members.map((m) => m.id).filter((id) => !has.has(id));
    // 한 명씩 — 지운 참가 기록이 있으면 되살린다
    await this.prisma.$transaction(
      ids.map((memberId) => {
        const data = { amount: dto.amount, team: dto.team || null, status: dto.status, paidAt: dto.status === 'PAID' ? new Date() : null };
        return this.prisma.eventParticipation.upsert({
          where: { eventId_memberId: { eventId, memberId } },
          create: { eventId, memberId, ...data },
          update: data,
        });
      }),
    );
    return { added: ids.length, skipped: dto.memberIds.length - ids.length };
  }

  // Participation CRUD
  async upsertParticipation(eventId: number, dto: UpsertParticipationDto) {
    await this.findOne(eventId);
    const paidAt = dto.paidAt ? new Date(dto.paidAt) : null;
    const resolvedStatus = dto.status ?? (dto.amount > 0 ? 'PAID' : 'UNPAID');
    const resolvedPaidAt =
      resolvedStatus === 'PAID' && paidAt === null ? new Date() : paidAt;

    return this.prisma.eventParticipation.upsert({
      where: {
        eventId_memberId: { eventId, memberId: dto.memberId },
      },
      create: {
        eventId,
        memberId: dto.memberId,
        amount: dto.amount,
        team: dto.team ?? null,
        status: resolvedStatus,
        paidAt: resolvedPaidAt,
        note: dto.note ?? null,
      },
      update: {
        amount: dto.amount,
        ...(dto.team !== undefined && { team: dto.team }),
        status: resolvedStatus,
        paidAt: resolvedPaidAt,
        ...(dto.note !== undefined && { note: dto.note }),
      },
    });
  }

  async updateParticipation(
    eventId: number,
    participationId: number,
    dto: UpdateParticipationDto,
  ) {
    const existing = await this.prisma.eventParticipation.findUnique({
      where: { id: participationId },
    });
    if (!existing || existing.eventId !== eventId) {
      throw new NotFoundException(
        `Participation ${participationId} not found in event ${eventId}`,
      );
    }
    return this.prisma.eventParticipation.update({
      where: { id: participationId },
      data: {
        ...(dto.amount !== undefined && { amount: dto.amount }),
        ...(dto.team !== undefined && { team: dto.team }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...paidAtPatch(existing, dto),
        ...(dto.note !== undefined && { note: dto.note }),
      },
    });
  }

  async removeParticipation(eventId: number, participationId: number) {
    const existing = await this.prisma.eventParticipation.findUnique({
      where: { id: participationId },
    });
    if (!existing || existing.eventId !== eventId) {
      throw new NotFoundException(
        `Participation ${participationId} not found in event ${eventId}`,
      );
    }
    await this.prisma.eventParticipation.delete({
      where: { id: participationId },
    });
  }
}
