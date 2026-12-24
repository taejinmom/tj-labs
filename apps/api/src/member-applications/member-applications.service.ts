import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { DiscordService } from '../lolbugi/scrim-stats/discord.service';
import { DeeplolClient } from '../lolbugi/scrim-stats/deeplol.client';
import { syncMemberProfile } from '../lolbugi/scrim-stats/member-profile';
import { NotificationsService } from '../notifications/notifications.service';

// 롤부기 회원 등록 신청 — 본인이 공개 링크(/join)나 디스코드 버튼으로 넣고, 운영진이 사이트·디스코드에서 승인한다 (2026-12-24 박태진)
// 공개 입력이라 바로 회원으로 넣지 않는다. 롤 아이디는 딥롤에서 실제로 있는지 확인한다.

export const LANES = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'] as const;
const LANE_WORDS: Record<string, string> = {
  탑: 'TOP', top: 'TOP', 정글: 'JUNGLE', jungle: 'JUNGLE', jg: 'JUNGLE', jgl: 'JUNGLE', 미드: 'MID', mid: 'MID',
  원딜: 'BOT', 바텀: 'BOT', 봇: 'BOT', bot: 'BOT', adc: 'BOT', ad: 'BOT', 서폿: 'SUPPORT', 서포터: 'SUPPORT', 서포트: 'SUPPORT', sup: 'SUPPORT', support: 'SUPPORT', 폿: 'SUPPORT',
};
/** 「미드」「mid」「MID」 → MID. 모르는 말이면 undefined */
export const parseLane = (s?: string | null) => {
  const v = (s ?? '').trim().toLowerCase();
  if (!v) return undefined;
  return LANE_WORDS[v] ?? (LANES as readonly string[]).find((l) => l.toLowerCase() === v);
};
const ROMAN = ['', 'I', 'II', 'III', 'IV'];

export type ApplyInput = { name: string; riotId: string; mainLane?: string | null; subLane?: string | null };
type DiscordWho = { id: string; name: string };

@Injectable()
export class MemberApplicationsService implements OnModuleInit {
  private readonly deeplol = new DeeplolClient(300);

  constructor(
    private readonly prisma: PrismaService,
    private readonly discord: DiscordService,
    private readonly notify: NotificationsService,
  ) {}

  onModuleInit() {
    this.discord.setApplicationHandler({
      apply: (input, who) => this.apply(input, 'DISCORD', who),
      approve: (id, actorId) => this.approve(id, actorId),
      reject: (id, actorId, note) => this.reject(id, actorId, note),
    });
  }

  private async actorName(id: number) {
    const a = await this.prisma.admin.findFirst({ where: { id, deletedAt: undefined }, select: { name: true, username: true } });
    return a?.name || a?.username || '알 수 없음';
  }

  /** 롤 아이디 확인 — 딥롤에서 찾고 솔랭 티어까지 */
  async lookup(riotId: string) {
    const [rawName, rawTag] = (riotId ?? '').split('#');
    const name = (rawName ?? '').trim(), tag = (rawTag ?? '').trim();
    if (!name || !tag) throw new BadRequestException('롤 아이디를 「이름#태그」 형식으로 넣어 주세요 (예: 홍길동#KR1)');
    let acc: Awaited<ReturnType<DeeplolClient['findByRiotId']>>;
    try {
      acc = await this.deeplol.findByRiotId(name, tag);
    } catch {
      throw new BadRequestException('지금 롤 아이디를 확인할 수 없어요. 잠시 뒤 다시 시도해 주세요');
    }
    if (!acc) throw new BadRequestException(`「${name}#${tag}」 계정을 찾을 수 없어요. 이름과 #태그를 확인해 주세요`);
    const rank = await this.deeplol.soloRank(acc.puuid).catch(() => null);
    return { ...acc, soloTier: rank ? `${rank.tier} ${ROMAN[rank.division] ?? 'IV'}` : null, soloLp: rank?.lp ?? null };
  }

  async apply(input: ApplyInput, source: 'WEB' | 'DISCORD', who?: DiscordWho) {
    const name = (input.name ?? '').trim();
    if (!name || name.length > 20) throw new BadRequestException('이름을 1~20자로 넣어 주세요');
    const mainLane = input.mainLane ? parseLane(input.mainLane) : undefined;
    const subLane = input.subLane ? parseLane(input.subLane) : undefined;
    if (input.mainLane && !mainLane) throw new BadRequestException('주 라인은 탑·정글·미드·원딜·서폿 중에서 골라 주세요');
    if (input.subLane && !subLane) throw new BadRequestException('부 라인은 탑·정글·미드·원딜·서폿 중에서 골라 주세요');

    const acc = await this.lookup(input.riotId);
    const linked = await this.prisma.lolAccount.findUnique({ where: { puuid: acc.puuid }, select: { member: { select: { name: true, status: true, deletedAt: true } } } });
    if (linked?.member && !linked.member.deletedAt && linked.member.status !== 'LEFT') {
      throw new ConflictException(`이 롤 계정은 이미 롤부기 회원(${linked.member.name})으로 등록돼 있어요`);
    }
    const dup = await this.prisma.memberApplication.findFirst({
      where: { status: 'PENDING', OR: [{ puuid: acc.puuid }, ...(who ? [{ discordUserId: who.id }] : [])] }, select: { id: true },
    });
    if (dup) throw new ConflictException('이미 신청돼 있어요. 운영진 승인을 기다려 주세요');

    const row = await this.prisma.memberApplication.create({
      data: {
        name, riotName: acc.riotName, riotTag: acc.riotTag, puuid: acc.puuid, soloTier: acc.soloTier, soloLp: acc.soloLp,
        mainLane, subLane: subLane && subLane !== mainLane ? subLane : undefined, source, discordUserId: who?.id, discordName: who?.name,
      },
    });
    const sameName = await this.prisma.member.findFirst({ where: { name, status: { not: 'LEFT' } }, select: { id: true } });
    void this.discord.notifyApplication({ ...row, sameName: !!sameName })
      .then(async (ref) => { if (ref) await this.prisma.memberApplication.update({ where: { id: row.id }, data: { opsMessage: ref } }); })
      .catch(() => undefined);
    void this.notify.sendToRoles(['SUPER', 'ADMIN'], {
      kind: 'MEMBER_APPLY', title: `회원 등록 신청: ${name}`, body: `${acc.riotName}#${acc.riotTag}${acc.soloTier ? ` · ${acc.soloTier}` : ''}`,
      link: '/lolbugi/admin/access-requests?kind=member',
    }).catch(() => undefined);
    return { id: row.id, name, riotId: `${acc.riotName}#${acc.riotTag}`, soloTier: acc.soloTier };
  }

  async findAll(status?: string) {
    const rows = await this.prisma.memberApplication.findMany({
      where: status && status !== 'ALL' ? { status } : {}, orderBy: { requestedAt: 'desc' }, take: 300,
    });
    const names = new Set((await this.prisma.member.findMany({ where: { status: { not: 'LEFT' } }, select: { name: true } })).map((m) => m.name));
    const linked = new Map((await this.prisma.lolAccount.findMany({
      where: { puuid: { in: rows.map((r) => r.puuid).filter((x): x is string => !!x) }, memberId: { not: null } },
      select: { puuid: true, member: { select: { name: true } } },
    })).map((a) => [a.puuid, a.member?.name ?? null]));
    const deciders = new Map((await this.prisma.admin.findMany({
      where: { id: { in: rows.map((r) => r.respondedBy).filter((x): x is number => x != null) }, deletedAt: undefined }, select: { id: true, name: true, username: true },
    })).map((a) => [a.id, a.name || a.username]));
    return rows.map(({ opsMessage: _o, ...r }) => ({
      ...r,
      sameName: r.status === 'PENDING' && names.has(r.name),
      linkedTo: r.status === 'PENDING' && r.puuid ? linked.get(r.puuid) ?? null : null,
      respondedByName: r.respondedBy ? deciders.get(r.respondedBy) ?? null : null,
    }));
  }

  countPending() {
    return this.prisma.memberApplication.count({ where: { status: 'PENDING' } });
  }

  /** 승인 — 회원을 만들고 롤 계정을 연결한다. 두 사람이 동시에 눌러도 한 번만 */
  async approve(id: number, actorId: number) {
    const app = await this.prisma.memberApplication.findUnique({ where: { id } });
    if (!app) throw new NotFoundException('신청을 찾을 수 없어요');
    if (app.status !== 'PENDING') throw new ConflictException('이미 처리된 신청이에요');
    const lolId = `${app.riotName}#${app.riotTag}`;

    const member = await this.prisma.$transaction(async (tx) => {
      const took = await tx.memberApplication.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'APPROVED', respondedAt: new Date(), respondedBy: actorId } });
      if (!took.count) throw new ConflictException('이미 처리된 신청이에요');
      const acc = app.puuid ? await tx.lolAccount.findUnique({ where: { puuid: app.puuid }, select: { memberId: true, member: { select: { name: true, status: true, deletedAt: true } } } }) : null;
      if (acc?.member && !acc.member.deletedAt && acc.member.status !== 'LEFT') {
        throw new ConflictException(`이 롤 계정은 이미 ${acc.member.name} 회원에 연결돼 있어요`);
      }
      const m = await tx.member.create({
        data: { name: app.name, lolId, mainLane: app.mainLane, subLane: app.subLane, discordUserId: app.discordUserId },
      });
      if (app.puuid) {
        await tx.lolAccount.upsert({
          where: { puuid: app.puuid },
          create: { puuid: app.puuid, riotName: app.riotName, riotTag: app.riotTag, memberId: m.id, soloTier: app.soloTier, soloLp: app.soloLp, soloTierAt: new Date() },
          update: { memberId: m.id, departed: false },
        });
      }
      await tx.memberApplication.update({ where: { id }, data: { memberId: m.id } });
      return m;
    });
    await syncMemberProfile(this.prisma, member.id).catch(() => undefined);

    const by = await this.actorName(actorId);
    void this.discord.notifyApplicationResult(app, `✅ **${by}** 님이 승인 — **${app.name}** 회원으로 등록했어요 (${lolId})`, true).catch(() => undefined);
    return { ok: true, memberId: member.id };
  }

  async reject(id: number, actorId: number, note?: string) {
    const app = await this.prisma.memberApplication.findUnique({ where: { id } });
    if (!app) throw new NotFoundException('신청을 찾을 수 없어요');
    const took = await this.prisma.memberApplication.updateMany({
      where: { id, status: 'PENDING' }, data: { status: 'REJECTED', respondedAt: new Date(), respondedBy: actorId, note: note?.trim() || null },
    });
    if (!took.count) throw new ConflictException('이미 처리된 신청이에요');
    const by = await this.actorName(actorId);
    void this.discord.notifyApplicationResult(app, `❌ **${by}** 님이 거절 — ${app.name} (${app.riotName}#${app.riotTag})${note?.trim() ? `\n사유: ${note.trim()}` : ''}`, false).catch(() => undefined);
    return { ok: true };
  }

  async remove(id: number) {
    await this.prisma.memberApplication.delete({ where: { id } });
    return { ok: true };
  }

  /** 디스코드에 새로 들어온 사람 (기록 시작 전부터 있던 사람 제외) — 등록했는지 같이 */
  async recentJoins(days = 60) {
    const since = new Date(Date.now() - days * 86400_000);
    const joins = await this.prisma.discordJoin.findMany({ where: { baseline: false, lastJoinedAt: { gte: since } }, orderBy: { lastJoinedAt: 'desc' }, take: 200 });
    const ids = joins.map((j) => j.userId);
    const members = new Map((await this.prisma.member.findMany({ where: { discordUserId: { in: ids } }, select: { discordUserId: true, name: true } })).map((m) => [m.discordUserId!, m.name]));
    const apps = new Map((await this.prisma.memberApplication.findMany({ where: { discordUserId: { in: ids } }, orderBy: { requestedAt: 'asc' }, select: { discordUserId: true, status: true, name: true } })).map((a) => [a.discordUserId!, a]));
    const rows = joins.map((j) => ({
      userId: j.userId, username: j.username, firstJoinedAt: j.firstJoinedAt, lastJoinedAt: j.lastJoinedAt, joinCount: j.joinCount, leftAt: j.leftAt,
      memberName: members.get(j.userId) ?? null,
      application: apps.get(j.userId) ? { status: apps.get(j.userId)!.status, name: apps.get(j.userId)!.name } : null,
    }));
    return { intent: this.discord.memberIntent, rows };
  }
}
