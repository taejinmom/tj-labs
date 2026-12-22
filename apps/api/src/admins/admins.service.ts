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
}
