import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateMemberDto } from './dto/create-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';

@Injectable()
export class MembersService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.member.findMany({
      orderBy: { id: 'asc' },
      include: { internalTier: true },
    });
  }

  async findOne(id: number) {
    const member = await this.prisma.member.findUnique({
      where: { id },
      include: { fees: true, internalTier: true },
    });
    if (!member) {
      throw new NotFoundException(`Member ${id} not found`);
    }
    return member;
  }

  async create(dto: CreateMemberDto) {
    const { internalTier, ...memberData } = dto;
    const member = await this.prisma.member.create({ data: memberData });
    if (internalTier && internalTier.trim() !== '') {
      await this.prisma.internalTier.create({
        data: { memberId: member.id, internalTier: internalTier.trim() },
      });
    }
    return this.findOne(member.id);
  }

  async update(id: number, dto: UpdateMemberDto) {
    await this.findOne(id); // 존재 확인
    const { internalTier, ...memberData } = dto;

    await this.prisma.member.update({ where: { id }, data: memberData });

    if (internalTier !== undefined) {
      const trimmed = internalTier?.trim() ?? '';
      if (trimmed === '') {
        await this.prisma.internalTier.deleteMany({ where: { memberId: id } });
      } else {
        await this.prisma.internalTier.upsert({
          where: { memberId: id },
          create: { memberId: id, internalTier: trimmed },
          update: { internalTier: trimmed },
        });
      }
    }

    return this.findOne(id);
  }

  async remove(id: number) {
    await this.findOne(id);
    await this.prisma.member.delete({ where: { id } });
  }
}
