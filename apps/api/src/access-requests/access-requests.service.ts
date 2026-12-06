import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma/prisma.service';

@Injectable()
export class AccessRequestsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(filter: { status?: string } = {}) {
    return this.prisma.accessRequest.findMany({
      where: {
        ...(filter.status && { status: filter.status }),
      },
      orderBy: [{ status: 'asc' }, { requestedAt: 'desc' }],
    });
  }

  countPending() {
    return this.prisma.accessRequest.count({ where: { status: 'PENDING' } });
  }

  async approve(id: number, approverId: number, role: string = 'ADMIN') {
    const req = await this.prisma.accessRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException(`Request ${id} not found`);
    if (req.status !== 'PENDING') {
      throw new ConflictException(
        `이미 처리된 요청입니다 (status=${req.status}).`,
      );
    }

    // 이메일로 이미 Admin이 있으면 그대로 사용, 없으면 신규 생성
    let admin = await this.prisma.admin.findUnique({
      where: { email: req.email },
    });

    if (!admin) {
      // username 자동 생성: 이메일 로컬 파트 (중복 시 뒤에 suffix)
      const base = req.email.split('@')[0].replace(/[^a-z0-9_.-]/gi, '').toLowerCase() || 'user';
      let username = base;
      let suffix = 0;
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const dup = await this.prisma.admin.findUnique({ where: { username } });
        if (!dup) break;
        suffix += 1;
        username = `${base}${suffix}`;
      }
      const randomPassword = crypto.randomBytes(24).toString('base64url');
      const passwordHash = await bcrypt.hash(randomPassword, 10);

      admin = await this.prisma.admin.create({
        data: {
          username,
          email: req.email,
          passwordHash,
          name: req.name,
          avatarUrl: req.avatarUrl,
          role,
        },
      });
    }

    await this.prisma.accessRequest.update({
      where: { id },
      data: {
        status: 'APPROVED',
        respondedAt: new Date(),
        respondedBy: approverId,
      },
    });

    // passwordHash 등 민감 정보 제외하고 반환
    return {
      admin: {
        id: admin.id,
        username: admin.username,
        email: admin.email,
        name: admin.name,
        avatarUrl: admin.avatarUrl,
        role: admin.role,
      },
      request: { id },
    };
  }

  async reject(id: number, approverId: number, note?: string) {
    const req = await this.prisma.accessRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException(`Request ${id} not found`);
    if (req.status !== 'PENDING') {
      throw new ConflictException(
        `이미 처리된 요청입니다 (status=${req.status}).`,
      );
    }
    return this.prisma.accessRequest.update({
      where: { id },
      data: {
        status: 'REJECTED',
        respondedAt: new Date(),
        respondedBy: approverId,
        note: note ?? null,
      },
    });
  }

  async remove(id: number) {
    const req = await this.prisma.accessRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException(`Request ${id} not found`);
    await this.prisma.accessRequest.delete({ where: { id } });
  }
}
