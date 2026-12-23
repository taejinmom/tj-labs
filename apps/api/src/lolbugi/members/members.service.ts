import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateMemberDto } from './dto/create-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';

@Injectable()
export class MembersService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.member.findMany({
      orderBy: { id: 'asc' },
      include: { internalTier: true, lolAccounts: { select: { riotName: true, riotTag: true, soloTier: true, soloLp: true, soloTierAt: true } } },
    });
  }

  async findOne(id: number) {
    const member = await this.prisma.member.findUnique({
      where: { id },
      include: {
        fees: { where: { deletedAt: null } },
        internalTier: true,
        eventParticipations: { where: { deletedAt: null, event: { deletedAt: null } }, include: { event: { select: { id: true, name: true, heldAt: true } } } },
      },
    });
    if (!member) {
      throw new NotFoundException(`Member ${id} not found`);
    }
    return member;
  }

  // 날짜 문자열 → Date, 상태와 탈퇴일을 서로 맞춘다
  private lifecycle(
    dto: { status?: string; joinedAt?: string; leftAt?: string | null },
    old?: { status: string; leftAt: Date | null },
  ) {
    const out: { status?: string; joinedAt?: Date; leftAt?: Date | null } = {};
    if (dto.joinedAt) out.joinedAt = new Date(dto.joinedAt); // 빈 값이면 가입일을 지우지 않는다
    if (dto.leftAt !== undefined) out.leftAt = dto.leftAt ? new Date(dto.leftAt) : null;
    if (dto.status !== undefined) {
      out.status = dto.status;
      if (dto.status === 'ACTIVE') out.leftAt = null;
      // 이미 탈퇴한 사람의 다른 정보를 고칠 때 탈퇴일이 오늘로 바뀌지 않게 한다
      else if (dto.status === 'LEFT' && out.leftAt == null) {
        out.leftAt = old?.status === 'LEFT' && old.leftAt ? old.leftAt : new Date();
      }
    }
    return out;
  }

  private async checkName(name: string, exceptId?: number) {
    const same = await this.prisma.member.findFirst({ where: { name, id: { not: exceptId } } });
    if (same) {
      throw new ConflictException({
        code: 'SAME_NAME',
        message: `같은 이름의 회원이 있습니다 (${name}${same.status === 'LEFT' ? ' · 탈퇴' : ''})`,
      });
    }
  }

  async create(dto: CreateMemberDto) {
    const { internalTier, internalTierAuto, status, joinedAt, leftAt, allowSameName, ...rest } = dto;
    if (!allowSameName) await this.checkName(dto.name);
    const member = await this.prisma.member.create({
      data: { ...rest, ...this.lifecycle({ status, joinedAt, leftAt }) },
    });
    if (internalTier && internalTier.trim() !== '') {
      await this.prisma.internalTier.create({
        // 등록 때 직접 넣은 값은 고정. 자동 갱신을 켜고 등록하면 내전 10판부터 매일 맞춰진다
        data: { memberId: member.id, internalTier: internalTier.trim(), baseTier: internalTier.trim(), baseAt: new Date(), locked: internalTierAuto !== true },
      });
    }
    return this.findOne(member.id);
  }

  async update(id: number, dto: UpdateMemberDto) {
    const old = await this.findOne(id); // 존재 확인
    const { internalTier, internalTierAuto, status, joinedAt, leftAt, allowSameName, ...rest } = dto;
    if (!allowSameName && dto.name && dto.name !== old.name) await this.checkName(dto.name, id);

    await this.prisma.member.update({
      where: { id },
      data: { ...rest, ...this.lifecycle({ status, joinedAt, leftAt }, old) },
    });

    if (internalTier !== undefined) {
      const trimmed = internalTier?.trim() ?? '';
      if (trimmed === '') {
        await this.prisma.internalTier.deleteMany({ where: { memberId: id } });
      } else {
        const lock = internalTierAuto === undefined ? {} : { locked: !internalTierAuto };
        // 값이 바뀌면 그 값·시각을 출발점으로 — 다음 날 자동 갱신에 덮어써지지 않게 (2026-12-23 박태진)
        const cur = await this.prisma.internalTier.findUnique({ where: { memberId: id }, select: { internalTier: true } });
        const base = cur?.internalTier === trimmed ? {} : { baseTier: trimmed, baseAt: new Date() };
        if (cur?.internalTier !== trimmed) {
          await this.prisma.tierChange.create({ data: { memberId: id, before: cur?.internalTier ?? null, after: trimmed, kind: 'MANUAL', actorName: '회원 정보 수정' } });
        }
        await this.prisma.internalTier.upsert({
          where: { memberId: id },
          create: { memberId: id, internalTier: trimmed, baseTier: trimmed, baseAt: new Date(), ...lock },
          update: { internalTier: trimmed, ...base, ...lock },
        });
      }
    }

    return this.findOne(id);
  }

  async remove(id: number) {
    await this.findOne(id);
    // 회비·참가비 기록이 있으면 지우면 잔액이 소급해서 바뀐다 → 탈퇴 처리로 유도
    const [fees, parts, txs] = await Promise.all([
      this.prisma.fee.count({ where: { memberId: id } }),
      this.prisma.eventParticipation.count({ where: { memberId: id } }),
      this.prisma.transaction.count({ where: { memberId: id } }),
    ]);
    if (fees + parts + txs > 0) {
      throw new ConflictException(
        `회비·참가비·장부 기록 ${fees + parts + txs}건이 있어 삭제할 수 없습니다. 탈퇴 처리를 해 주세요.`,
      );
    }
    await this.prisma.member.delete({ where: { id } });
  }
}
