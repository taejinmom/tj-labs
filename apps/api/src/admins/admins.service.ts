import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma/prisma.service';
import { CreateAdminDto } from './dto/create-admin.dto';
import { UpdateAdminDto } from './dto/update-admin.dto';

const SELECT_SAFE = {
  id: true,
  username: true,
  email: true,
  name: true,
  avatarUrl: true,
  role: true,
  createdAt: true,
  lastLoginAt: true,
  memberId: true,
  member: { select: { id: true, name: true } },
  discordUserId: true,
};

@Injectable()
export class AdminsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.admin.findMany({
      select: SELECT_SAFE,
      orderBy: { id: 'asc' },
    });
  }

  async findOne(id: number) {
    const admin = await this.prisma.admin.findUnique({
      where: { id },
      select: SELECT_SAFE,
    });
    if (!admin) throw new NotFoundException(`Admin ${id} not found`);
    return admin;
  }

  async create(dto: CreateAdminDto) {
    const username = dto.username.toLowerCase();
    const existing = await this.prisma.admin.findFirst({ where: { username, deletedAt: undefined } });
    if (existing) throw new ConflictException(existing.deletedAt ? `삭제된 계정이 ${username} 아이디를 쓰고 있습니다` : `${username} 아이디는 이미 있습니다`);

    const email = dto.email?.toLowerCase() ?? null;
    if (email) {
      const emailDup = await this.prisma.admin.findFirst({ where: { email, deletedAt: undefined } });
      if (emailDup) throw new ConflictException(emailDup.deletedAt ? `삭제된 계정이 이 이메일을 쓰고 있습니다` : `이 이메일은 이미 등록돼 있습니다`);
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    return this.prisma.admin.create({
      data: {
        username,
        email,
        passwordHash,
        name: dto.name ?? null,
        role: dto.role ?? 'ADMIN',
      },
      select: SELECT_SAFE,
    });
  }

  async update(id: number, dto: UpdateAdminDto) {
    const current = await this.findOne(id);
    if (dto.role !== undefined && dto.role !== 'SUPER' && current.role === 'SUPER') {
      const superCount = await this.prisma.admin.count({ where: { role: 'SUPER' } });
      if (superCount <= 1) {
        throw new ConflictException('마지막 SUPER 관리자의 권한은 내릴 수 없습니다.');
      }
    }
    const data: any = {};
    if (dto.username !== undefined) data.username = dto.username.toLowerCase();
    if (dto.email !== undefined) {
      const newEmail = dto.email?.toLowerCase() || null;
      if (newEmail) {
        const dup = await this.prisma.admin.findUnique({ where: { email: newEmail } });
        if (dup && dup.id !== id) {
          throw new ConflictException(`Email ${newEmail} already registered`);
        }
      }
      data.email = newEmail;
    }
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.password !== undefined) {
      data.passwordHash = await bcrypt.hash(dto.password, 10);
      // 비밀번호가 바뀌면 이전 로그인은 모든 기기에서 끊는다 (2026-12-23 박태진)
      data.tokenVersion = { increment: 1 };
    }
    if (dto.discordUserId !== undefined) {
      data.discordUserId = (dto.discordUserId || '').trim() || null;
    }
    if (dto.memberId !== undefined) {
      // null 이면 매핑 해제. 다른 Admin 이 이미 선점한 회원이면 거절
      if (dto.memberId === null) {
        data.memberId = null;
      } else {
        const member = await this.prisma.member.findUnique({ where: { id: dto.memberId }, select: { status: true } });
        if (!member) throw new ConflictException('존재하지 않는 회원');
        if (member.status === 'LEFT') throw new ConflictException('탈퇴 회원에는 매핑할 수 없습니다');
        const taken = await this.prisma.admin.findUnique({ where: { memberId: dto.memberId }, select: { id: true } });
        if (taken && taken.id !== id) throw new ConflictException('다른 관리자가 이미 매핑한 회원입니다');
        data.memberId = dto.memberId;
      }
    }
    return this.prisma.admin.update({
      where: { id },
      data,
      select: SELECT_SAFE,
    });
  }

  /**
   * 계정 합치기 — 같은 사람의 계정 두 개를 하나로 (2026-12-23 박태진)
   * from 의 구글 이메일·디스코드 ID·회원 연결·사진을 into 가 비어 있을 때 가져오고, 권한은 높은 쪽, 건의글·답변은 into 로 옮긴다.
   * from 은 「삭제됨」으로 남는다 (로그인 불가).
   */
  async merge(intoId: number, fromId: number, requesterId: number) {
    if (intoId === fromId) throw new ConflictException('같은 계정끼리는 합칠 수 없습니다');
    if (fromId === requesterId) throw new ConflictException('지금 로그인한 계정은 없어지는 쪽이 될 수 없습니다');
    const [into, from] = await Promise.all([this.findOne(intoId), this.findOne(fromId)]);
    const full = await this.prisma.admin.findMany({ where: { id: { in: [intoId, fromId] } } });
    const I = full.find((a) => a.id === intoId)!;
    const F = full.find((a) => a.id === fromId)!;
    const rank: Record<string, number> = { USER: 0, ADMIN: 1, SUPER: 2 };
    const role = (rank[F.role] ?? 0) > (rank[I.role] ?? 0) ? F.role : I.role;
    await this.prisma.$transaction(async (tx) => {
      // 유일해야 하는 칸(이메일·회원 연결)은 먼저 from 에서 비운다
      await tx.admin.update({ where: { id: fromId }, data: { email: null, memberId: null, deletedAt: new Date(), tokenVersion: { increment: 1 } } });
      await tx.admin.update({
        where: { id: intoId },
        data: {
          role,
          email: I.email ?? F.email,
          memberId: I.memberId ?? F.memberId,
          discordUserId: I.discordUserId ?? F.discordUserId,
          avatarUrl: I.avatarUrl ?? F.avatarUrl,
          name: I.name ?? F.name,
        },
      });
      await tx.feedback.updateMany({ where: { authorId: fromId, deletedAt: undefined }, data: { authorId: intoId } });
      await tx.feedback.updateMany({ where: { replierId: fromId, deletedAt: undefined }, data: { replierId: intoId } });
    });
    return { into: into.username, from: from.username, role };
  }

  /** 회원 연결 추천 — 회원이 연결 안 된 계정 중 이름이 같은 활동 회원(아직 아무 계정에도 안 붙은)이 있는 것 */
  async memberSuggestions() {
    const admins = await this.prisma.admin.findMany({ where: { memberId: null, name: { not: null } }, select: { id: true, username: true, name: true } });
    const members = await this.prisma.member.findMany({ where: { status: 'ACTIVE', admin: null }, select: { id: true, name: true } });
    const byName = new Map<string, { id: number; name: string }[]>();
    for (const m of members) byName.set(m.name.trim(), [...(byName.get(m.name.trim()) ?? []), m]);
    return admins.flatMap((a) => {
      const hit = byName.get((a.name ?? '').trim());
      return hit && hit.length === 1 ? [{ adminId: a.id, username: a.username, name: a.name, memberId: hit[0].id, memberName: hit[0].name }] : [];
    });
  }

  async remove(id: number, requesterId: number) {
    if (id === requesterId) {
      throw new ConflictException('본인 계정은 삭제할 수 없습니다.');
    }
    await this.findOne(id);

    const target = await this.prisma.admin.findUnique({ where: { id } });
    if (target?.role === 'SUPER') {
      const superCount = await this.prisma.admin.count({ where: { role: 'SUPER' } });
      if (superCount <= 1) {
        throw new ConflictException('마지막 SUPER 관리자는 삭제할 수 없습니다.');
      }
    }

    await this.prisma.admin.delete({ where: { id } });
  }

  /** 접속자 목록 — 마지막으로 화면을 쓴 때 순 */
  async presence() {
    const rows = await this.prisma.admin.findMany({
      select: { id: true, username: true, name: true, role: true, lastSeenAt: true, avatarUrl: true, member: { select: { name: true } } },
    });
    return rows
      .map((r) => ({ id: r.id, username: r.username, name: r.name, role: r.role, avatarUrl: r.avatarUrl, memberName: r.member?.name ?? null, lastSeenAt: r.lastSeenAt }))
      .sort((a, b) => (b.lastSeenAt?.getTime() ?? 0) - (a.lastSeenAt?.getTime() ?? 0));
  }
}
