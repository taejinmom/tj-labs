import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateLeagueDto, UpdateLeagueDto } from './dto/league.dto';

// 요청 본문 한도(100kb)보다 조금 작게 — 되돌리기 기록이 쌓여도 넘지 않게 화면이 줄여 보낸다
const MAX_DATA = 90_000;

const parse = (s: string) => {
  try { return JSON.parse(s) as unknown; } catch { return {}; }
};

@Injectable()
export class LeagueService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    const rows = await this.prisma.league.findMany({ orderBy: { updatedAt: 'desc' }, select: { id: true, name: true, createdAt: true, updatedAt: true } });
    return rows;
  }

  async findOne(id: number) {
    const row = await this.prisma.league.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('리그가 없습니다');
    return { ...row, data: parse(row.data) };
  }

  async create(dto: CreateLeagueDto) {
    const row = await this.prisma.league.create({ data: { name: dto.name.trim(), data: '{}' } });
    return { ...row, data: {} };
  }

  async update(id: number, dto: UpdateLeagueDto) {
    await this.findOne(id);
    let data: string | undefined;
    if (dto.data !== undefined) {
      data = JSON.stringify(dto.data);
      if (data.length > MAX_DATA) throw new BadRequestException('저장할 내용이 너무 큽니다');
    }
    const row = await this.prisma.league.update({
      where: { id },
      data: { ...(dto.name !== undefined && { name: dto.name.trim() }), ...(data !== undefined && { data }) },
    });
    return { id: row.id, name: row.name, updatedAt: row.updatedAt };
  }

  async remove(id: number) {
    await this.findOne(id);
    await this.prisma.league.delete({ where: { id } });
  }
}
