import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { DiscordService } from '../lolbugi/scrim-stats/discord.service';
import { DeeplolClient } from '../lolbugi/scrim-stats/deeplol.client';
import { syncMemberProfile } from '../lolbugi/scrim-stats/member-profile';
import { tierName, tierScore } from '../lolbugi/scrim-stats/tier';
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
export const MBTI = /^[EI][NS][TF][JP]$/;
const LANE_KR: Record<string, string> = { TOP: '탑', JUNGLE: '정글', MID: '미드', BOT: '원딜', SUPPORT: '서폿' };
const APPLY_KEY = 'memberApply.enabled';

// 간편 = 이름 · 롤 아이디 · 라인 / 정식 = 간편 + 출생연도 · 최고 티어 · 거주지 · MBTI (소개글·단톡방 여부는 받지 않음)
export type ApplyInput = {
  name?: string | null; riotId?: string | null; mainLane?: string | null; subLane?: string | null;
  birthYear?: number | null; peakTier?: string | null; address?: string | null; mbti?: string | null;
};
type DiscordWho = { id: string; name: string };
type Extras = { birthYear?: number; peakTier?: string; address?: string; mbti?: string };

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
      enabled: () => this.isEnabled(),
      check: (riotId) => this.check(riotId),
      apply: (input, who) => this.apply(input, 'DISCORD', who),
      full: (input, who) => this.fullFromDiscord(input, who),
      approve: (id, actorId) => this.approve(id, actorId),
      reject: (id, actorId, note) => this.reject(id, actorId, note),
    });
  }

  private async actorName(id: number) {
    const a = await this.prisma.admin.findFirst({ where: { id, deletedAt: undefined }, select: { name: true, username: true } });
    return a?.name || a?.username || '알 수 없음';
  }

  /** 회원 등록 신청을 받는지 — 설정 화면 스위치, 기본은 안 받음 (2026-12-24 박태진) */
  async isEnabled() {
    const row = await this.prisma.appSetting.findUnique({ where: { key: APPLY_KEY } }).catch(() => null);
    return row?.value === 'true';
  }

  async setEnabled(on: boolean) {
    await this.prisma.appSetting.upsert({ where: { key: APPLY_KEY }, create: { key: APPLY_KEY, value: String(on) }, update: { value: String(on) } });
    return { enabled: on };
  }

  /** 정식 항목 검사 — 넣은 것만 돌려준다 */
  private extras(input: ApplyInput): Extras {
    const out: Extras = {};
    if (input.birthYear != null && String(input.birthYear) !== '') {
      const y = Number(input.birthYear), max = new Date().getFullYear() - 10;
      if (!Number.isInteger(y) || y < 1950 || y > max) throw new BadRequestException(`출생연도는 1950~${max} 사이 숫자로 넣어 주세요`);
      out.birthYear = y;
    }
    const peak = input.peakTier?.trim();
    if (peak) {
      if (tierScore(peak) == null) throw new BadRequestException('최고 티어를 목록에서 골라 주세요 (예: 다이아2, 마스터)');
      out.peakTier = peak;
    }
    const addr = input.address?.trim();
    if (addr) {
      if (addr.length > 30) throw new BadRequestException('거주지는 30자 안으로 넣어 주세요');
      out.address = addr;
    }
    const mbti = input.mbti?.trim().toUpperCase();
    if (mbti) {
      if (!MBTI.test(mbti)) throw new BadRequestException('MBTI 는 ENFP 처럼 네 글자로 넣어 주세요');
      out.mbti = mbti;
    }
    return out;
  }

  private lanes(input: ApplyInput) {
    const mainLane = input.mainLane ? parseLane(input.mainLane) : undefined;
    const subLane = input.subLane ? parseLane(input.subLane) : undefined;
    if (input.mainLane && !mainLane) throw new BadRequestException('주 라인은 탑·정글·미드·원딜·서폿 중에서 골라 주세요');
    if (input.subLane && !subLane) throw new BadRequestException('부 라인은 탑·정글·미드·원딜·서폿 중에서 골라 주세요');
    return { mainLane, subLane: subLane && subLane !== mainLane ? subLane : undefined };
  }

  /**
   * 디스코드 /회원등록 정식 — 이미 회원이면 승인 없이 내 정보를 채우고 운영진 채널에 알린다.
   * 이름 · 롤 아이디는 여기서 바꾸지 않는다 (남의 계정으로 바꿔치기 방지 — 운영진에게 요청)
   */
  async fullFromDiscord(input: ApplyInput, who: DiscordWho) {
    const member = await this.prisma.member.findFirst({
      where: { discordUserId: who.id, status: { not: 'LEFT' } },
      select: { id: true, name: true, mainLane: true, subLane: true, birthYear: true, peakTier: true, address: true, mbti: true },
    });
    if (!member) return { mode: 'applied' as const, ...(await this.apply(input, 'DISCORD', who, 'FULL')) };
    if (!(await this.isEnabled())) throw new ForbiddenException('지금은 회원 정보를 받지 않아요');

    const ex = this.extras(input);
    const ln = this.lanes(input);
    const data: Record<string, string | number> = {};
    const changes: string[] = [];
    const put = (key: keyof typeof member, label: string, v: string | number | undefined, show = (x: string | number) => String(x)) => {
      if (v === undefined || member[key] === v) return;
      data[key] = v;
      changes.push(`${label} ${member[key] != null ? `${show(member[key] as string | number)} → ` : ''}${show(v)}`);
    };
    put('mainLane', '주 라인', ln.mainLane, (x) => LANE_KR[x as string] ?? String(x));
    put('subLane', '부 라인', ln.subLane, (x) => LANE_KR[x as string] ?? String(x));
    put('birthYear', '출생연도', ex.birthYear);
    put('peakTier', '최고 티어', ex.peakTier);
    put('address', '거주지', ex.address);
    put('mbti', 'MBTI', ex.mbti);
    if (changes.length) {
      await this.prisma.member.update({ where: { id: member.id }, data });
      await this.prisma.auditLog.create({
        data: {
          actorName: `디스코드 ${who.name}`, actorRole: 'DISCORD', method: 'PATCH', path: `/discord/members/${member.id}`,
          resource: 'members', action: 'UPDATE', summary: `회원 · ${member.name} 본인이 정보 채움 — ${changes.join(', ')}`, statusCode: 200,
        },
      }).catch(() => undefined);
      void this.discord.notifyOps(`📝 **${member.name}** 님이 디스코드에서 정보를 채웠어요 — ${changes.join(' · ')}`);
    }
    const ignored = [input.name?.trim() && input.name.trim() !== member.name ? '이름' : null, input.riotId?.trim() ? '롤 아이디' : null].filter(Boolean);
    return { mode: 'updated' as const, name: member.name, changes, ignored };
  }

  // 입력하는 동안 조회 (디스코드 자동완성 · /join) — 같은 아이디는 10분 동안 다시 묻지 않는다
  private checkCache = new Map<string, { at: number; v: { found: boolean; riotId?: string; tier?: string | null } }>();

  /** 바로 조회 — 못 찾으면 found:false, 딥롤이 느리면(2초) null. 오류를 던지지 않는다 */
  async check(riotId: string): Promise<{ found: boolean; riotId?: string; tier?: string | null } | null> {
    const [n, t] = (riotId ?? '').split('#').map((x) => (x ?? '').trim());
    if (!n || !t || t.length < 2) return null;
    const key = `${n}#${t}`.replace(/\s+/g, '').toLowerCase();
    const hit = this.checkCache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60_000) return hit.v;
    const work = (async () => {
      const acc = await this.deeplol.findByRiotId(n, t);
      if (!acc) return { found: false };
      const rank = await this.deeplol.soloRank(acc.puuid).catch(() => null);
      const score = rank ? tierScore(`${rank.tier} ${ROMAN[rank.division] ?? 'IV'}`, rank.lp) : null;
      return { found: true, riotId: `${acc.riotName}#${acc.riotTag}`, tier: score != null ? tierName(score) : null };
    })().catch(() => null);
    const v = await Promise.race([work, new Promise<null>((r) => setTimeout(() => r(null), 2000))]);
    if (v) {
      this.checkCache.set(key, { at: Date.now(), v });
      if (this.checkCache.size > 2000) this.checkCache.clear();
    } else {
      void work.then((late) => { if (late) this.checkCache.set(key, { at: Date.now(), v: late }); }); // 늦게 온 답은 다음 입력 때 쓰도록 담아 둔다
    }
    return v;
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

  async apply(input: ApplyInput, source: 'WEB' | 'DISCORD', who?: DiscordWho, kind?: 'SIMPLE' | 'FULL') {
    if (!(await this.isEnabled())) throw new ForbiddenException('지금은 회원 등록 신청을 받지 않아요. 운영진에게 문의해 주세요');
    const name = (input.name ?? '').trim();
    if (!name || name.length > 20) throw new BadRequestException('이름을 1~20자로 넣어 주세요');
    if (!input.riotId?.trim()) throw new BadRequestException('롤 아이디를 「이름#태그」 형식으로 넣어 주세요 (예: 홍길동#KR1)');
    const { mainLane, subLane } = this.lanes(input);
    const ex = this.extras(input);
    const isFull = kind === 'FULL' || Object.keys(ex).length > 0;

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
        mainLane, subLane, ...ex, kind: isFull ? 'FULL' : 'SIMPLE', source, discordUserId: who?.id, discordName: who?.name,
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
        data: {
          name: app.name, lolId, mainLane: app.mainLane, subLane: app.subLane, discordUserId: app.discordUserId,
          birthYear: app.birthYear, peakTier: app.peakTier, address: app.address, mbti: app.mbti,
        },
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
