import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma/prisma.service';
import { DiscordService } from '../lolbugi/scrim-stats/discord.service';

@Injectable()
export class AccessRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly discord: DiscordService,
  ) {}

  /** 요청 생성 후 호출 — SUPER 들에게 Discord DM */
  private async notifyNewRequest(reqId: number) {
    const row = await this.prisma.accessRequest.findUnique({
      where: { id: reqId },
      select: { id: true, email: true, username: true, name: true, memberId: true },
    });
    if (!row) return;
    const memberName = row.memberId
      ? (await this.prisma.member.findUnique({ where: { id: row.memberId }, select: { name: true } }))?.name ?? null
      : null;
    this.discord.notifyAccessRequest({ ...row, memberName }).catch(() => undefined);
  }

  async findAll(filter: { status?: string } = {}) {
    const rows = await this.prisma.accessRequest.findMany({
      where: {
        ...(filter.status && { status: filter.status }),
      },
      orderBy: [{ status: 'asc' }, { requestedAt: 'desc' }],
    });
    // 선택한 운영 회원 이름을 함께 — 승인 화면에서 "누구로 매핑하려는지" 보이게
    const ids = Array.from(new Set(rows.map((r) => r.memberId).filter((x): x is number => x != null)));
    const members = ids.length > 0
      ? await this.prisma.member.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
      : [];
    const nameOf = new Map(members.map((m) => [m.id, m.name]));
    return rows.map((r) => ({ ...r, memberName: r.memberId ? nameOf.get(r.memberId) ?? null : null }));
  }

  countPending() {
    return this.prisma.accessRequest.count({ where: { status: 'PENDING' } });
  }

  async approve(id: number, approverId: number, role: string = 'USER') {
    const req = await this.prisma.accessRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException(`Request ${id} not found`);
    if (req.status !== 'PENDING') {
      throw new ConflictException(
        `이미 처리된 요청입니다 (status=${req.status}).`,
      );
    }

    // 이메일 or username 으로 이미 Admin 이 있으면 그대로 사용, 없으면 신규 생성
    // 지운 계정도 찾는다 — 같은 이메일·아이디로 다시 가입하면 그 계정을 되살린다
    let admin = req.email
      ? await this.prisma.admin.findFirst({ where: { email: req.email, deletedAt: undefined } })
      : null;
    if (!admin && req.username) {
      admin = await this.prisma.admin.findFirst({ where: { username: req.username, deletedAt: undefined } });
    }
    if (admin?.deletedAt) {
      admin = await this.prisma.admin.update({
        where: { id: admin.id },
        data: { deletedAt: null, role, ...(req.passwordHash ? { passwordHash: req.passwordHash } : {}), tokenVersion: { increment: 1 } },
      });
    }

    if (!admin) {
      // username 결정: 일반 가입은 요청의 username 그대로, Google 은 이메일 로컬파트
      let username: string;
      if (req.username) {
        username = req.username;
      } else if (req.email) {
        const base = req.email.split('@')[0].replace(/[^a-z0-9_.-]/gi, '').toLowerCase() || 'user';
        username = base;
        let suffix = 0;
        // eslint-disable-next-line no-constant-condition
        while (true) {
          const dup = await this.prisma.admin.findFirst({ where: { username, deletedAt: undefined } });
          if (!dup) break;
          suffix += 1;
          username = `${base}${suffix}`;
        }
      } else {
        throw new ConflictException('요청에 email 과 username 중 하나는 있어야 합니다');
      }

      // passwordHash: 일반 가입은 요청자 입력 그대로, Google 은 임시 난수
      const passwordHash = req.passwordHash
        ?? await bcrypt.hash(crypto.randomBytes(24).toString('base64url'), 10);

      // memberId 검증 — 아직 다른 Admin 이 선점 안 했을 때만 연결
      let memberIdForAdmin: number | null = null;
      if (req.memberId) {
        const taken = await this.prisma.admin.findUnique({ where: { memberId: req.memberId }, select: { id: true } });
        if (!taken) memberIdForAdmin = req.memberId;
      }

      admin = await this.prisma.admin.create({
        data: {
          username,
          email: req.email,
          passwordHash,
          name: req.name,
          avatarUrl: req.avatarUrl,
          role,
          memberId: memberIdForAdmin,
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

  /** 일반 가입 요청 — SUPER 가 승인해야 Admin 생성. 중복 username·이미 가입된 username 은 거절 */
  async signup(dto: { username: string; name: string; password: string; memberId?: number | null }) {
    const username = dto.username.trim().toLowerCase();
    if (!/^[a-z0-9_.-]{3,30}$/.test(username)) {
      throw new ConflictException('아이디는 영문/숫자/_.- 3~30자');
    }
    if (dto.password.length < 8) {
      throw new ConflictException('비밀번호는 최소 8자');
    }
    // username 중복 — Admin, AccessRequest 양쪽
    const takenAdmin = await this.prisma.admin.findFirst({ where: { username, deletedAt: undefined }, select: { id: true } });
    if (takenAdmin) throw new ConflictException('이미 가입된 아이디입니다');
    const takenReq = await this.prisma.accessRequest.findFirst({ where: { username, deletedAt: undefined }, select: { id: true, status: true, deletedAt: true } });
    if (takenReq) {
      if (takenReq.status === 'PENDING' && !takenReq.deletedAt) throw new ConflictException('이미 신청된 아이디입니다 (승인 대기 중)');
      // REJECTED/APPROVED 였다가 다시 신청 — 기존 레코드 재사용 (PENDING 으로 되돌림)
      const passwordHash = await bcrypt.hash(dto.password, 10);
      const updated = await this.prisma.accessRequest.update({
        where: { id: takenReq.id },
        data: {
          username, passwordHash, name: dto.name, memberId: dto.memberId ?? null, deletedAt: null,
          status: 'PENDING', requestedAt: new Date(), respondedAt: null, respondedBy: null,
        },
        select: { id: true },
      });
      this.notifyNewRequest(updated.id).catch(() => undefined);
      return updated;
    }
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const created = await this.prisma.accessRequest.create({
      data: {
        username,
        passwordHash,
        name: dto.name.trim(),
        memberId: dto.memberId ?? null,
      },
      select: { id: true },
    });
    this.notifyNewRequest(created.id).catch(() => undefined);
    return created;
  }

  /** 가입 폼에서 "내 회원 선택" 드롭다운에 쓸 명단 — 이미 다른 Admin 에 매핑된 회원은 제외 */
  async memberNames() {
    const members = await this.prisma.member.findMany({
      where: { status: 'ACTIVE', admin: null },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    return members;
  }
}
