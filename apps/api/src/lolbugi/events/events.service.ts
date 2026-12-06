import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import {
  UpsertParticipationDto,
  UpdateParticipationDto,
} from './dto/upsert-participation.dto';

@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.event.findMany({
      orderBy: { heldAt: 'desc' },
      include: {
        _count: { select: { participations: true } },
        participations: {
          select: { amount: true, status: true },
        },
      },
    });
  }

  async findOne(id: number) {
    const event = await this.prisma.event.findUnique({
      where: { id },
      include: {
        participations: {
          include: { member: true },
          orderBy: { id: 'asc' },
        },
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
    await this.findOne(id);
    return this.prisma.event.update({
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
  }

  async remove(id: number) {
    await this.findOne(id);
    await this.prisma.event.delete({ where: { id } });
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
        ...(dto.paidAt !== undefined && {
          paidAt: dto.paidAt ? new Date(dto.paidAt) : null,
        }),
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
