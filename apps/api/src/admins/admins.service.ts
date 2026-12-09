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
    const existing = await this.prisma.admin.findUnique({ where: { username } });
    if (existing) throw new ConflictException(`Admin ${username} already exists`);

    const email = dto.email?.toLowerCase() ?? null;
    if (email) {
      const emailDup = await this.prisma.admin.findUnique({ where: { email } });
      if (emailDup) throw new ConflictException(`Email ${email} already registered`);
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
