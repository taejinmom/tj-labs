import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

/**
 * 삭제된 항목 보기 · 되살리기 — 삭제는 「삭제됨」 표시만 하므로 표시를 지우면 그대로 돌아온다 (2026-12-23 박태진)
 */
export const TRASH_TYPES = ['member', 'admin', 'accessRequest', 'feedback', 'event', 'participation', 'fee', 'transaction', 'league', 'group'] as const;
export type TrashType = (typeof TRASH_TYPES)[number];

const TYPE_LABEL: Record<TrashType, string> = {
  member: '회원', admin: '계정', accessRequest: '가입 요청', feedback: '건의사항', event: '행사',
  participation: '행사 참가', fee: '회비', transaction: '장부', league: '리그', group: '권한',
};
// 지운 요청의 주소 — 활동기록에서 지운 사람을 찾는 데 쓴다
const PATH_HINT: Record<TrashType, string> = {
  member: '/lolbugi/members', admin: '/admins', accessRequest: '/access-requests', feedback: '/feedback', event: '/lolbugi/events',
  participation: '/participations', fee: '/lolbugi/fees', transaction: '/lolbugi/transactions', league: '/lolbugi/leagues', group: '/settings/permissions',
};
const ROLE_KR: Record<string, string> = { SUPER: '최고관리자', ADMIN: '운영자', USER: '일반 사용자' };
const REQ_KR: Record<string, string> = { PENDING: '대기', APPROVED: '승인', REJECTED: '거절' };
const FEE_KR: Record<string, string> = { PAID: '납부', UNPAID: '미납', LEFT: '나감' };
const won = (n: number | null | undefined) => (n == null ? '' : `₩${n.toLocaleString('ko-KR')}`);
const day = (d: Date) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);

type Item = { id: number; title: string; detail: string; deletedAt: Date; deletedBy?: string | null };
const DELETED = { deletedAt: { not: null } } as const;

@Injectable()
export class TrashService {
  constructor(private readonly prisma: PrismaService) {}

  private async items(type: TrashType, id?: number): Promise<Item[]> {
    const p = this.prisma;
    const where = id ? { id, ...DELETED } : DELETED;
    const order = { deletedAt: 'desc' } as const;
    switch (type) {
      case 'member':
        return (await p.member.findMany({ where, orderBy: order })).map((m) => ({
          id: m.id, title: m.name, detail: [m.lolId, m.status === 'LEFT' ? '탈퇴' : ''].filter(Boolean).join(' · '), deletedAt: m.deletedAt!,
        }));
      case 'admin':
        return (await p.admin.findMany({ where, orderBy: order })).map((a) => ({
          id: a.id, title: `${a.name ?? a.username} (${a.username})`, detail: ROLE_KR[a.role] ?? a.role, deletedAt: a.deletedAt!,
        }));
      case 'accessRequest':
        return (await p.accessRequest.findMany({ where, orderBy: order })).map((r) => ({
          id: r.id, title: r.name ?? r.username ?? r.email ?? `#${r.id}`, detail: [r.username ?? r.email, REQ_KR[r.status] ?? r.status].filter(Boolean).join(' · '), deletedAt: r.deletedAt!,
        }));
      case 'feedback':
        return (await p.feedback.findMany({ where, orderBy: order, include: { author: { select: { name: true, username: true } } } })).map((f) => ({
          id: f.id, title: `「${f.title || f.body.slice(0, 30)}」`, detail: `쓴 사람 ${f.author?.name ?? f.author?.username ?? '-'}`, deletedAt: f.deletedAt!,
        }));
      case 'event':
        return (await p.event.findMany({ where, orderBy: order, include: { _count: { select: { participations: { where: { deletedAt: null } } } } } })).map((e) => ({
          id: e.id, title: e.name, detail: `${day(e.heldAt)} · 참가 ${e._count.participations}명`, deletedAt: e.deletedAt!,
        }));
      case 'participation':
        return (await p.eventParticipation.findMany({ where, orderBy: order, include: { event: { select: { name: true } }, member: { select: { name: true } } } })).map((x) => ({
          id: x.id, title: `${x.member.name} — ${x.event.name}`, detail: [won(x.amount), x.status === 'PAID' ? '납부' : '미납'].join(' · '), deletedAt: x.deletedAt!,
        }));
      case 'fee':
        return (await p.fee.findMany({ where, orderBy: order, include: { member: { select: { name: true } } } })).map((f) => ({
          id: f.id, title: `${f.member.name} — ${f.year}년 ${f.quarter}분기`, detail: [won(f.amount), FEE_KR[f.status] ?? f.status].join(' · '), deletedAt: f.deletedAt!,
        }));
      case 'transaction':
        return (await p.transaction.findMany({ where, orderBy: order })).map((t) => ({
          id: t.id, title: `${t.type === 'INCOME' ? '수입' : '지출'} ${won(t.amount)}`, detail: [t.description, day(t.occurredAt)].filter(Boolean).join(' · '), deletedAt: t.deletedAt!,
        }));
      case 'league':
        return (await p.league.findMany({ where, orderBy: order })).map((l) => ({ id: l.id, title: l.name, detail: '', deletedAt: l.deletedAt! }));
      case 'group':
        return (await p.permissionGroup.findMany({ where, orderBy: order, include: { _count: { select: { members: true } } } })).map((g) => ({
          id: g.id, title: g.name, detail: `사람 ${g._count.members}명`, deletedAt: g.deletedAt!,
        }));
    }
  }

  /** 지운 사람 — 활동기록에서 그 항목 주소로 지운 기록, 없으면 같은 때(±10초) 같은 종류를 바꾼 기록 */
  private async withDeleter(type: TrashType, items: Item[]) {
    if (!items.length) return items;
    const times = items.map((i) => i.deletedAt.getTime());
    const logs = await this.prisma.auditLog.findMany({
      where: {
        createdAt: { gte: new Date(Math.min(...times) - 10_000), lte: new Date(Math.max(...times) + 10_000) },
        method: { in: ['DELETE', 'POST', 'PATCH', 'PUT'] },
        statusCode: { lt: 400 },
        path: { contains: PATH_HINT[type] },
      },
      select: { path: true, method: true, actorName: true, createdAt: true },
    });
    return items.map((it) => {
      const exact = logs.find((l) => l.method === 'DELETE' && l.path.endsWith(`${PATH_HINT[type]}/${it.id}`));
      const near = exact ?? logs
        .filter((l) => Math.abs(l.createdAt.getTime() - it.deletedAt.getTime()) <= 10_000)
        .sort((a, b) => Math.abs(a.createdAt.getTime() - it.deletedAt.getTime()) - Math.abs(b.createdAt.getTime() - it.deletedAt.getTime()))[0];
      return { ...it, deletedBy: near?.actorName ?? null };
    });
  }

  async list() {
    const groups = await Promise.all(TRASH_TYPES.map(async (type) => ({
      type, label: TYPE_LABEL[type], items: await this.withDeleter(type, await this.items(type)),
    })));
    return groups;
  }

  /** 활동기록용 이름 */
  async label(type: string, id: number): Promise<string | null> {
    if (!(TRASH_TYPES as readonly string[]).includes(type)) return null;
    const [it] = await this.items(type as TrashType, id).catch(() => []);
    return it ? `${TYPE_LABEL[type as TrashType]} ${it.title}` : null;
  }

  async restore(type: string, id: number) {
    if (!(TRASH_TYPES as readonly string[]).includes(type)) throw new BadRequestException('알 수 없는 종류입니다');
    const t = type as TrashType;
    const [it] = await this.items(t, id);
    if (!it) throw new NotFoundException('삭제된 항목에 없습니다 (이미 되살렸을 수 있어요)');
    const p = this.prisma;
    const live = { deletedAt: null };
    // 딸린 것이 지워져 있으면 그것부터 — 되살려도 화면에 안 보이기 때문
    const needMember = async (memberId: number) => {
      const m = await p.member.findFirst({ where: { id: memberId, deletedAt: undefined }, select: { name: true, deletedAt: true } });
      if (m?.deletedAt) throw new ConflictException(`회원 「${m.name}」이 삭제돼 있어요. 회원부터 되살려 주세요`);
    };
    const needEvent = async (eventId: number) => {
      const e = await p.event.findFirst({ where: { id: eventId, deletedAt: undefined }, select: { name: true, deletedAt: true } });
      if (e?.deletedAt) throw new ConflictException(`행사 「${e.name}」가 삭제돼 있어요. 행사부터 되살려 주세요`);
    };
    switch (t) {
      case 'member': await p.member.update({ where: { id }, data: live }); break;
      case 'admin': {
        const a = await p.admin.findFirst({ where: { id, deletedAt: undefined }, select: { email: true, prevMemberId: true } });
        if (a?.email && (await p.admin.findFirst({ where: { email: a.email, id: { not: id } } }))) {
          throw new ConflictException('같은 구글 계정을 쓰는 다른 계정이 있어 되살릴 수 없습니다');
        }
        // 지울 때 끊긴 로그인은 그대로 끊긴 채로 — 다시 로그인해야 한다
        // 지울 때 풀었던 회원 연결은 그 회원이 아직 비어 있으면 다시 잇는다 (2026-12-23 박태진)
        const relink = a?.prevMemberId && !(await p.admin.findFirst({ where: { memberId: a.prevMemberId } })) ? { memberId: a.prevMemberId } : {};
        await p.admin.update({ where: { id }, data: { ...live, ...relink, prevMemberId: null, tokenVersion: { increment: 1 } } });
        break;
      }
      case 'accessRequest': await p.accessRequest.update({ where: { id }, data: live }); break;
      case 'feedback': {
        const f = await p.feedback.findFirst({ where: { id, deletedAt: undefined }, select: { author: { select: { deletedAt: true, username: true } } } });
        if (f?.author.deletedAt) throw new ConflictException(`쓴 사람 계정(${f.author.username})이 삭제돼 있어요. 계정부터 되살려 주세요`);
        await p.feedback.update({ where: { id }, data: live });
        break;
      }
      case 'event': await p.event.update({ where: { id }, data: live }); break;
      case 'participation': {
        const x = await p.eventParticipation.findFirst({ where: { id, deletedAt: undefined }, select: { eventId: true, memberId: true } });
        await needEvent(x!.eventId); await needMember(x!.memberId);
        await p.eventParticipation.update({ where: { id }, data: live });
        break;
      }
      case 'fee': {
        const f = await p.fee.findFirst({ where: { id, deletedAt: undefined }, select: { memberId: true } });
        await needMember(f!.memberId);
        await p.fee.update({ where: { id }, data: live });
        break;
      }
      case 'transaction': {
        const x = await p.transaction.findFirst({ where: { id, deletedAt: undefined }, select: { eventId: true, memberId: true } });
        if (x?.eventId) await needEvent(x.eventId);
        if (x?.memberId) await needMember(x.memberId);
        await p.transaction.update({ where: { id }, data: live });
        break;
      }
      case 'league': await p.league.update({ where: { id }, data: live }); break;
      case 'group': await p.permissionGroup.update({ where: { id }, data: live }); break;
    }
    return { ok: true, type: t, id, title: it.title };
  }
}
