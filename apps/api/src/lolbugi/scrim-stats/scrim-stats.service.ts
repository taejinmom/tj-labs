import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DEFAULT_PARAMS, LaneSkill, LOCKED_TIER_WEIGHT, ModelParams } from './lane-skill';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SettingsService, parseTop10, tierGrantRange } from '../../settings/settings.service';
import { tierName, tierScore } from './tier';
import { MIN_GROUP_PLAYERS } from './deeplol.client';
import { syncMemberProfile } from './member-profile';
import { NotificationsService } from '../../notifications/notifications.service';

/**
 * 내전 통계 계산. 경기 수가 많아야 수천 판이라 DB 에서 한 번에 읽어 메모리에서 집계한다.
 * 선수(player) 단위 = 회원에 연결된 계정은 회원 기준(부계정 합산), 아니면 계정 기준.
 */

export const POSITIONS = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'] as const;
type Pos = (typeof POSITIONS)[number];

// 내부 레이팅은 롤 티어와 같은 눈금: 한 단계(디비전) = 25점, 아이언4 = 1000.
// 각자 현재 티어에서 시작해 내전 승패로 오르내리고, 화면에는 다시 롤 티어로 바꿔 보여준다.
const RATING_ZERO = 1000;
const PER_DIVISION = 25;
const DEFAULT_TIER_SCORE = 15; // 티어 정보가 전혀 없으면 골드1 로 본다
const MIN_GAMES_FOR_TIER = 5;
// 내부티어 자동 갱신은 판수가 충분한 회원만 (5판짜리 '잠정' 추천으로 내부티어가 흔들리지 않게)
const AUTO_TIER_MIN_GAMES = 10;
const MIN_LANE_GAMES_FOR_TIER = 3;
const toRating = (score: number) => RATING_ZERO + score * PER_DIVISION;
const toScore = (rating: number) => (rating - RATING_ZERO) / PER_DIVISION;
const LANE_KR: Record<string, string> = { TOP: '탑', JUNGLE: '정글', MID: '미드', BOT: '원딜', SUPPORT: '서폿' };
const DAY = 86400_000;
function laneFit(mainLane: string | null, subLane: string | null) {
  const list = (raw: string | null) => (raw ?? '').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
  const main = list(mainLane), sub = list(subLane);
  return (pos: string): 'main' | 'sub' | 'off' => {
    if (main.length === 0 && sub.length === 0) return 'sub';
    if (main.includes(pos)) return 'main';
    if (sub.includes(pos) || sub.includes('ALL') || main.includes('ALL')) return 'sub';
    return 'off';
  };
}
// 티어 차이 → 이길 확률 기울기. 200 이면 1단계 차 57%, 1티어(4단계) 차 76%, 10단계 차(마스터 500점 vs 에메랄드1) 95%
// (일반 Elo 의 400 은 10단계 차가 81% 에 그쳐, 혼자 티어가 높은 사람이 약한 상대에게 지는 판을 너무 가볍게 봤다)
const ELO_SCALE = 200;
// 주 라인이 아닌 곳에서 뛴 판은 내부티어에 절반만 — 팀을 맞추려고 다른 라인을 서 준 사람이 손해 보지 않게
const OFF_LANE_WEIGHT = 0.5;

type Row = {
  matchId: string; playedAt: Date; side: string; position: string; win: boolean; championId: number;
  kills: number; deaths: number; assists: number; cs: number; gold: number; damageToChampions: number;
  killParticipation: number; aiScore: number; mvp: boolean; ace: boolean; visionWardsBought: number; wardsPlaced: number;
  laneKills: number; laneDeaths: number; laneCs: number; laneAiScore: number; laneScore10: number | null; laneScore15: number | null;
  key: string;
};

type Agg = { games: number; wins: number };
const agg = (): Agg => ({ games: 0, wins: 0 });
const rate = (a: Agg) => (a.games ? Math.round((a.wins / a.games) * 1000) / 10 : 0);
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : 0);

/** 지금 쓰는 예측 계산식 (AppSetting 에 저장 — 성적표가 관리) */
export const MODEL_KEY = 'scrim.model';
type Measured = { params: ModelParams; select: number; valid: number; validHit: number };
export type ModelState = {
  version: number; since: string; params: ModelParams; lastTunedLive: number;
  log: { at: string; games: number; applied: boolean; now: Measured; next: Measured }[];
};

/** 한 라인의 선수들 — 라인 레이팅 높은 순 */
function lanePlayers<T extends { laneRating: number }>(players: { key: string; name: string; positions: Record<string, T> }[], pos: string) {
  return players
    .filter((p) => p.positions[pos])
    .map((p) => ({ key: p.key, name: p.name, ...p.positions[pos] }))
    .sort((a, b) => b.laneRating - a.laneRating);
}

/** 화면의 기간 필터(한국시간 기준) → 그 기간의 판인지. 전체면 null */
function inPeriod(period: string | undefined, now = Date.now()): ((at: Date) => boolean) | null {
  const KST = 9 * 3600_000;
  const d = new Date(now + KST);
  const monthStart = (back: number) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1) - KST;
  if (period === '30d') return (at) => now - at.getTime() <= 30 * DAY;
  if (period === 'month') return (at) => at.getTime() >= monthStart(0);
  if (period === 'prev') return (at) => at.getTime() >= monthStart(1) && at.getTime() < monthStart(0);
  return null;
}

// 내전이 아닌 판 — 딥롤 매치 이름으로 통계·티어·디스코드에서 뺀다 (2026-12-16 박태진: 「롤부기 외전」 제외)
export const EXCLUDED_MATCH_NAMES = ['롤부기 외전'];

@Injectable()
export class ScrimStatsService {
  private readonly logger = new Logger(ScrimStatsService.name);
  private champCache: { at: number; data: unknown } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notify: NotificationsService,
  ) {}

  /** 내부 티어 변경 기록 — 같은 값이면 남기지 않는다 (2026-12-23 박태진) */
  async logTierChange(memberId: number, before: string | null | undefined, after: string | null | undefined, kind: 'MANUAL' | 'AUTO' | 'SUGGEST', actor?: { id?: number | null; name?: string | null }) {
    if ((before ?? null) === (after ?? null)) return;
    await this.prisma.tierChange.create({ data: { memberId, before: before ?? null, after: after ?? null, kind, actorId: actor?.id ?? null, actorName: actor?.name ?? null } });
  }

  /** 첫 화면 「내 내전」 — 연결된 회원의 최근 전적·티어, 이번 주 모임 내전 수 (2026-12-23 박태진) */
  async mySummary(adminId: number) {
    const me = await this.prisma.admin.findUnique({ where: { id: adminId }, select: { memberId: true } });
    const data = await this.load();
    // 이번 주 = 한국시간 월요일 0시부터
    const kst = new Date(Date.now() + 9 * 3600_000);
    const monday = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() - ((kst.getUTCDay() + 6) % 7)) - 9 * 3600_000);
    const week = data.matches.filter((m) => m.playedAt >= monday);
    const base = { weekGames: week.length, lastPlayedAt: data.matches.at(-1)?.playedAt.toISOString() ?? null };
    if (!me?.memberId) return { linked: false as const, ...base };
    const key = `m:${me.memberId}`;
    const myWeek = week.filter((m) => m.players.some((p) => data.keyOf(p.puuid) === key)).length;
    const s = await this.compute(data);
    const p = s.players.find((x) => x.key === key);
    const last = await this.prisma.tierChange.findFirst({ where: { memberId: me.memberId }, orderBy: { id: 'desc' } });
    return {
      linked: true as const, ...base, myWeekGames: myWeek,
      name: p?.name ?? null, games: p?.games ?? 0, wins: p?.wins ?? 0, winRate: p?.winRate ?? null,
      recentForm: p?.recentForm ?? '', streak: p?.streak ?? 0, games30d: p?.games30d ?? 0,
      internalTier: p?.internalTier ?? null, suggestedTier: p?.suggestedTier ?? null, soloTier: p?.soloTier ?? null,
      lastTierChange: last ? { before: last.before, after: last.after, at: last.createdAt.toISOString() } : null,
    };
  }

  /** 티어 변경 기록 — 회원 하나 또는 최근 전체 */
  async tierHistory(memberId?: number, limit = 50) {
    const rows = await this.prisma.tierChange.findMany({
      where: memberId ? { memberId } : {},
      orderBy: { id: 'desc' },
      take: Math.min(Math.max(limit, 1), 200),
    });
    const names = new Map(
      (await this.prisma.member.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.memberId))] } }, select: { id: true, name: true } })).map((m) => [m.id, m.name]),
    );
    return rows.map((r) => ({ ...r, memberName: names.get(r.memberId) ?? null }));
  }

  async model(): Promise<ModelState> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: MODEL_KEY } });
    const base: ModelState = { version: 1, since: new Date().toISOString(), params: DEFAULT_PARAMS, log: [], lastTunedLive: 0 };
    if (!row) return base;
    try { return { ...base, ...(JSON.parse(row.value) as Partial<ModelState>) }; } catch { return base; }
  }

  async load() {
    const [matches, accounts, members] = await Promise.all([
      this.prisma.scrimMatch.findMany({
        // 이름 없는 판은 남기고(NOT IN 은 이름 없는 판까지 빼 버린다), 통계에서 뺄 판만 거른다
        where: { remake: false, OR: [{ name: null }, { name: { notIn: EXCLUDED_MATCH_NAMES } }] },
        orderBy: { playedAt: 'asc' },
        include: { players: true },
      }),
      this.prisma.lolAccount.findMany(),
      this.prisma.member.findMany({
        select: { id: true, name: true, status: true, mainLane: true, currentTier: true, internalTier: { select: { internalTier: true, baseTier: true, baseAt: true } } },
      }),
    ]);
    const memberById = new Map(members.map((m) => [m.id, m]));
    const accByPuuid = new Map(accounts.map((a) => [a.puuid, a]));
    const keyOf = (puuid: string) => {
      const a = accByPuuid.get(puuid);
      return a?.memberId ? `m:${a.memberId}` : `p:${puuid}`;
    };
    // 선수 이름표
    const players = new Map<string, { key: string; name: string; memberId: number | null; accounts: string[]; inGroup: boolean; departed: boolean; soloScore: number | null; memberScore: number | null }>();
    for (const a of accounts) {
      const key = keyOf(a.puuid);
      const member = a.memberId ? memberById.get(a.memberId) : undefined;
      const p = players.get(key) ?? {
        key, name: member?.name ?? a.riotName, memberId: a.memberId ?? null, accounts: [], inGroup: false,
        departed: !a.memberId && a.departed,
        // 내부티어는 이 계산의 '결과'를 적용해 두는 칸이라 출발점으로 쓰지 않는다 (이중 반영 방지)
        soloScore: null, memberScore: tierScore(member?.currentTier),
      };
      p.accounts.push(`${a.riotName}#${a.riotTag}`);
      const solo = tierScore(a.soloTier, a.soloLp);
      if (solo != null && (p.soloScore == null || solo > p.soloScore)) p.soloScore = solo;
      // 나간 사람으로 표시한 미연결 계정은 클랜 선수로 치지 않는다 (함께 뛴 판은 다른 사람 통계에 그대로 남음)
      p.inGroup = p.inGroup || (a.inGroup && !(a.departed && !a.memberId)) || !!a.memberId;
      players.set(key, p);
    }
    // 같은 계정으로 다른 모임 내전에 나간 판은 뺀다 — 딥롤 내전이라는 것만으로는 우리 모임 판인지 알 수 없다
    const ours = new Set(accounts.filter((a) => a.inGroup || a.memberId || a.departed).map((a) => a.puuid));
    const own = matches.filter((m) => m.players.filter((p) => ours.has(p.puuid)).length >= MIN_GROUP_PLAYERS);
    // 손으로 정한 내부 티어 — 그 시각부터 이 티어에서 다시 출발한다
    const anchors = new Map<string, { score: number; at: number }>();
    for (const m of members) {
      const sc = tierScore(m.internalTier?.baseTier);
      if (sc != null && m.internalTier?.baseAt) anchors.set(`m:${m.id}`, { score: sc, at: m.internalTier.baseAt.getTime() });
    }
    return { matches: own, players, members, keyOf, anchors };
  }

  /** 화면용 통계 (내부 계산 객체는 빼고 내보낸다) */
  async summary(period?: string) {
    const within = inPeriod(period);
    // 판수 기반 필터: "30g", "60g", "100g" — 최근 N판
    const lastNMatch = period?.match(/^(\d+)g$/);
    if (!within && !lastNMatch) {
      const { laneSkill: _, ...rest } = await this.compute();
      return rest;
    }
    // 판수·승률·KDA·맞라인·상대 전적은 그 기간 판만, 레이팅·티어는 언제나 전체 기록 기준
    const data = await this.load();
    const all = await this.compute(data);
    const filtered = lastNMatch
      ? [...data.matches].sort((a, b) => b.playedAt.getTime() - a.playedAt.getTime()).slice(0, Math.min(Number(lastNMatch[1]), 500))
      : data.matches.filter((m) => within!(m.playedAt));
    const { laneSkill: _, ...part } = await this.compute({ ...data, matches: filtered });
    const allByKey = new Map(all.players.map((p) => [p.key, p]));
    const players = part.players.map((p) => {
      const a = allByKey.get(p.key)!;
      return {
        ...p,
        rating: a.rating, baseTier: a.baseTier, suggestedTier: a.suggestedTier, tierDelta: a.tierDelta, tierDeltaExact: a.tierDeltaExact,
        perfTier: a.perfTier, laneTierAll: a.laneTierAll, teamAvgTier: a.teamAvgTier, oppAvgTier: a.oppAvgTier, laneOppAvgTier: a.laneOppAvgTier,
        positions: Object.fromEntries(Object.entries(p.positions).map(([pos, pp]) => {
          const { laneRating, gameRating, laneTier, gameTier } = a.positions[pos];
          return [pos, { ...pp, laneRating, gameRating, laneTier, gameTier }];
        })),
      };
    });
    return {
      ...part, players,
      positions: Object.fromEntries(POSITIONS.map((pos) => [pos, lanePlayers(players, pos)])),
    };
  }

  /** 경기 기록 한 페이지 (최근 판부터) */
  async matchList(q: { period?: string; player?: string; any?: string[]; page: number; size: number }) {
    const { matches, players, keyOf } = await this.load();
    const within = inPeriod(q.period);
    const any = q.any && new Set(q.any);
    const found = matches.filter((m) => {
      if (within && !within(m.playedAt)) return false;
      const keys = m.players.map((p) => keyOf(p.puuid));
      return (!q.player || keys.includes(q.player)) && (!any || keys.some((k) => any.has(k)));
    }).reverse();
    return {
      total: found.length,
      rows: found.slice((q.page - 1) * q.size, q.page * q.size).map((m) => ({
        id: m.id, playedAt: m.playedAt, name: m.name, durationSec: m.durationSec, blueWin: m.blueWin,
        players: m.players.map((p) => {
          const key = keyOf(p.puuid);
          return {
            key, name: players.get(key)?.name ?? key, side: p.side, position: p.position, championId: p.championId,
            kills: p.kills, deaths: p.deaths, assists: p.assists, aiScore: p.aiScore, win: p.win, mvp: p.mvp,
          };
        }),
      })),
    };
  }

  /** asOf = 언제 기준 레이팅인지 — 지난 판 예측(성적표)은 그 판 시각, 나머지는 지금 */
  private async compute(data?: Awaited<ReturnType<ScrimStatsService['load']>>, asOf = Date.now()) {
    const { matches, players, members, keyOf, anchors } = data ?? (await this.load());
    const now = Date.now();

    // 경기별 행으로 펼치기
    const games = matches.map((m) => ({
      id: m.id, playedAt: m.playedAt, name: m.name, durationSec: m.durationSec, blueWin: m.blueWin,
      rows: m.players.map((p) => ({ ...p, matchId: m.id, playedAt: m.playedAt, key: keyOf(p.puuid) }) as Row),
    }));

    const per = new Map<string, {
      all: Agg; k: number; d: number; a: number; ai: number[]; mvp: number; ace: number; kp: number[];
      last: number; recent30: number;
      pos: Record<string, Agg & { laneGames: number; laneWins: number; csDiff: number[]; score15: number[]; ai: number[]; k: number; d: number; a: number }>;
      champs: Map<number, Agg & { k: number; d: number; a: number }>;
      streak: boolean[];
    }>();
    const P = (key: string) => {
      let v = per.get(key);
      if (!v) {
        v = { all: agg(), k: 0, d: 0, a: 0, ai: [], mvp: 0, ace: 0, kp: [], last: 0, recent30: 0, pos: {}, champs: new Map(), streak: [] };
        per.set(key, v);
      }
      return v;
    };
    const matchups = new Map<string, { pos: string; a: string; b: string; games: number; aWins: number; laneGames: number; aLaneWins: number; aCsDiff: number[]; aKillDiff: number[] }>();
    const synergy = new Map<string, { a: string; b: string; games: number; wins: number }>();
    const rivals = new Map<string, { a: string; b: string; games: number; aWins: number }>();

    // 시작 티어: 딥롤 솔랭 티어(LP 포함, 매일 갱신) → 회원 정보의 현재 티어 → 마지막 경기 당시 티어 → 골드1
    const lastRowTier = new Map<string, number>();
    for (const m of matches) for (const p of m.players) {
      const sc = tierScore(p.tier);
      if (sc != null) lastRowTier.set(keyOf(p.puuid), sc);
    }
    // 손으로 정한 내부 티어가 있으면 그게 출발점 (2026-12-23 박태진)
    const baseScore = (k: string) => anchors.get(k)?.score ??
      players.get(k)?.soloScore ?? players.get(k)?.memberScore ?? lastRowTier.get(k) ?? DEFAULT_TIER_SCORE;

    // 레이팅 (경기 순서대로)
    const rating = new Map<string, number>();
    const laneRating = new Map<string, number>(); // `${key}|${pos}`
    const gamesSoFar = new Map<string, number>();
    const R = (k: string) => rating.get(k) ?? toRating(baseScore(k));
    const LR = (k: string) => laneRating.get(k) ?? toRating(baseScore(k.split('|')[0]));
    // 한 판 변동폭: 처음 5판은 32점(약 1.3단계), 이후 16점 — 운 좋은 연승 몇 번에 티어가 크게 튀지 않게
    const kFactor = (key: string) => ((gamesSoFar.get(key) ?? 0) < 5 ? 32 : 16);
    // 체감 티어들 — 모두 같은 출발점(baseScore)에서 시작하는 Elo, 보는 결과만 다르다
    const perfRating = new Map<string, number>();     // 퍼포먼스: 같은 판 9명과 딥롤 AI 점수 비교
    const laneAllRating = new Map<string, number>();  // 라인전 종합: 라인 구분 없이 맞라이너와 라인전 결과
    const posGameRating = new Map<string, number>();  // 라인별 경기: 그 라인으로 섰을 때의 팀 승패
    const PF = (k: string) => perfRating.get(k) ?? toRating(baseScore(k));
    const LA = (k: string) => laneAllRating.get(k) ?? toRating(baseScore(k));
    const PG = (k: string) => posGameRating.get(k) ?? toRating(baseScore(k.split('|')[0]));
    // 주 라인 = 회원 정보에 적은 주 라인 + 그때까지 실제로 가장 많이 선 라인
    const mainLanes = new Map(members.map((m) => [`m:${m.id}`, (m.mainLane ?? '').split(',').map((x) => x.trim().toUpperCase())]));
    const laneWeight = (r: Row) => {
      const main = mainLanes.get(r.key) ?? [];
      if (main.includes('ALL') || main.includes(r.position)) return 1;
      const most = Object.entries(per.get(r.key)?.pos ?? {}).sort((a, b) => b[1].games - a[1].games)[0]?.[0];
      return !most || most === r.position ? 1 : OFF_LANE_WEIGHT;
    };
    const elo = (mine: number, opp: number) => 1 / (1 + 10 ** ((opp - mine) / ELO_SCALE));
    // 근거: 판마다 우리 팀·상대 팀 평균(그 판 당시)
    const basis = new Map<string, { team: number[]; opp: number[] }>();
    const laneOppBasis = new Map<string, number[]>(); // 판마다 맞라인 상대의 그 판 당시 티어

    const laneSkill = new LaneSkill();
    // 라인전 승패 판정 — 15분 시점 점수 기준
    // 임계값 2.0점: 실측 분포상 차이 중앙값이 10.8점이라 '2점 미만'은 접전(약 10%)으로 보고 반승 처리.
    // 과거 0.5는 분포 대비 좁아 접전까지 승/패로 갈려 노이즈가 많았음.
    const laneOutcome = (x: Row, y: Row): number | null => {
      if (x.laneScore15 != null && y.laneScore15 != null) {
        if (Math.abs(x.laneScore15 - y.laneScore15) < 2.0) return 0.5;
        return x.laneScore15 > y.laneScore15 ? 1 : 0;
      }
      if (x.laneAiScore === y.laneAiScore) return 0.5;
      return x.laneAiScore > y.laneAiScore ? 1 : 0;
    };

    const anchored = new Set<string>();
    const applyAnchors = (t: number) => {
      for (const [k, a] of anchors) if (!anchored.has(k) && a.at <= t) { rating.set(k, toRating(a.score)); anchored.add(k); }
    };
    for (const g of games) {
      // 손으로 정한 시각을 지나면 그 티어로 다시 맞추고, 그 뒤 승패만 쌓는다
      applyAnchors(g.playedAt.getTime());
      const blue = g.rows.filter((r) => r.side === 'BLUE');
      const red = g.rows.filter((r) => r.side === 'RED');

      // 개인
      for (const r of g.rows) {
        const v = P(r.key);
        v.all.games++; if (r.win) v.all.wins++;
        v.k += r.kills; v.d += r.deaths; v.a += r.assists; v.ai.push(r.aiScore); v.kp.push(r.killParticipation);
        if (r.mvp) v.mvp++; if (r.ace) v.ace++;
        v.last = Math.max(v.last, r.playedAt.getTime());
        if (now - r.playedAt.getTime() <= 30 * DAY) v.recent30++;
        v.streak.push(r.win);
        const pp = (v.pos[r.position] ??= { ...agg(), laneGames: 0, laneWins: 0, csDiff: [], score15: [], ai: [], k: 0, d: 0, a: 0 });
        pp.games++; if (r.win) pp.wins++; pp.ai.push(r.aiScore); pp.k += r.kills; pp.d += r.deaths; pp.a += r.assists;
        if (r.laneScore15 != null) pp.score15.push(r.laneScore15);
        const c = v.champs.get(r.championId) ?? { ...agg(), k: 0, d: 0, a: 0 };
        c.games++; if (r.win) c.wins++; c.k += r.kills; c.d += r.deaths; c.a += r.assists;
        v.champs.set(r.championId, c);
      }

      // 맞라인 (같은 포지션 상대) — 레이팅이 이 판 결과로 바뀌기 전이라 '그 판 당시' 실력으로 기대값을 잡는다
      const laneResults: { x: Row; y: Row; o: number }[] = [];
      for (const x of blue) {
        const y = red.find((r) => r.position === x.position);
        if (!y) continue;
        const o = laneOutcome(x, y);
        for (const [s, t, out] of [[x, y, o], [y, x, o == null ? null : 1 - o]] as const) {
          const pp = P(s.key).pos[s.position];
          pp.csDiff.push(s.laneCs - t.laneCs);
          if (out != null) { pp.laneGames++; pp.laneWins += out === 1 ? 1 : out === 0.5 ? 0.5 : 0; }
        }
        if (o != null) {
          laneResults.push({ x, y, o });
          laneSkill.add(x, y, o, elo(R(x.key), R(y.key)));
        }
        for (const [s, t] of [[x, y], [y, x]] as const) {
          const arr = laneOppBasis.get(s.key) ?? [];
          arr.push(R(t.key));
          laneOppBasis.set(s.key, arr);
        }
        // 매치업은 키 순서를 고정해 한 줄로
        const [a, b] = x.key < y.key ? [x, y] : [y, x];
        const mk = `${x.position}|${a.key}|${b.key}`;
        const mu = matchups.get(mk) ?? { pos: x.position, a: a.key, b: b.key, games: 0, aWins: 0, laneGames: 0, aLaneWins: 0, aCsDiff: [], aKillDiff: [] };
        mu.games++; if (a.win) mu.aWins++;
        const ao = a === x ? o : o == null ? null : 1 - o;
        if (ao != null) { mu.laneGames++; mu.aLaneWins += ao === 1 ? 1 : ao === 0.5 ? 0.5 : 0; }
        mu.aCsDiff.push(a.laneCs - b.laneCs);
        mu.aKillDiff.push(a.laneKills - a.laneDeaths - (b.laneKills - b.laneDeaths));
        matchups.set(mk, mu);
      }

      // 같은 팀 궁합 / 상대 전적
      for (const team of [blue, red]) {
        for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++) {
          const [a, b] = [team[i].key, team[j].key].sort();
          const sk = `${a}|${b}`;
          const s = synergy.get(sk) ?? { a, b, games: 0, wins: 0 };
          s.games++; if (team[i].win) s.wins++;
          synergy.set(sk, s);
        }
      }
      for (const x of blue) for (const y of red) {
        const [a, b] = x.key < y.key ? [x, y] : [y, x];
        const rk = `${a.key}|${b.key}`;
        const rv = rivals.get(rk) ?? { a: a.key, b: b.key, games: 0, aWins: 0 };
        rv.games++; if (a.win) rv.aWins++;
        rivals.set(rk, rv);
      }

      // 종합 레이팅: 팀 평균 레이팅 기준 Elo
      const avgR = (t: Row[]) => t.reduce((s, r) => s + R(r.key), 0) / Math.max(t.length, 1);
      const eBlue = 1 / (1 + 10 ** ((avgR(red) - avgR(blue)) / ELO_SCALE));
      const blueWon = g.blueWin ? 1 : 0;
      const deltas = g.rows.map((r) => {
        const e = r.side === 'BLUE' ? eBlue : 1 - eBlue;
        const s = r.side === 'BLUE' ? blueWon : 1 - blueWon;
        return [r.key, kFactor(r.key) * (s - e) * laneWeight(r)] as const;
      });
      for (const r of g.rows) {
        const b = basis.get(r.key) ?? { team: [], opp: [] };
        b.team.push(avgR(r.side === 'BLUE' ? blue : red));
        b.opp.push(avgR(r.side === 'BLUE' ? red : blue));
        basis.set(r.key, b);
      }

      // 라인별 경기 체감: 우리 팀 평균에서 내 몫만 '그 라인 레이팅'으로 바꿔 기대 승률 계산
      const posDeltas = g.rows.map((r) => {
        const team = r.side === 'BLUE' ? blue : red, opp = r.side === 'BLUE' ? red : blue;
        const pk = `${r.key}|${r.position}`;
        const mine = (avgR(team) * team.length - R(r.key) + PG(pk)) / Math.max(team.length, 1);
        return [pk, kFactor(r.key) * ((r.win ? 1 : 0) - elo(mine, avgR(opp)))] as const;
      });

      // 퍼포먼스 체감: 같은 판 나머지 9명과 AI 점수 1:1 비교 (팀 승패와 무관)
      const perfDeltas = g.rows.map((r) => {
        const others = g.rows.filter((o) => o !== r);
        const sum = others.reduce((acc, o) => {
          const out = r.aiScore === o.aiScore ? 0.5 : r.aiScore > o.aiScore ? 1 : 0;
          return acc + out - elo(PF(r.key), PF(o.key));
        }, 0);
        return [r.key, kFactor(r.key) * (sum / Math.max(others.length, 1))] as const;
      });

      for (const [k, d] of deltas) { rating.set(k, R(k) + d); gamesSoFar.set(k, (gamesSoFar.get(k) ?? 0) + 1); }
      for (const [k, d] of posDeltas) posGameRating.set(k, PG(k) + d);
      for (const [k, d] of perfDeltas) perfRating.set(k, PF(k) + d);

      // 라인 레이팅: 맞라인 1:1 라인전 결과 기준 Elo
      for (const { x, y, o } of laneResults) {
        const kx = `${x.key}|${x.position}`, ky = `${y.key}|${y.position}`;
        const ex = 1 / (1 + 10 ** ((LR(ky) - LR(kx)) / ELO_SCALE));
        laneRating.set(kx, LR(kx) + 16 * (o - ex));
        laneRating.set(ky, LR(ky) + 16 * ((1 - o) - (1 - ex)));
        const ax = elo(LA(x.key), LA(y.key));
        laneAllRating.set(x.key, LA(x.key) + 16 * (o - ax));
        laneAllRating.set(y.key, LA(y.key) + 16 * ((1 - o) - (1 - ax)));
      }
    }

    // 정한 뒤로 내전이 없으면 정한 티어 그대로
    applyAnchors(asOf);

    const memberById = new Map(members.map((m) => [m.id, m]));
    const playerList = [...per.entries()].map(([key, v]) => {
      const info = players.get(key);
      const member = info?.memberId ? memberById.get(info.memberId) : undefined;
      let streak = 0;
      for (let i = v.streak.length - 1; i >= 0; i--) {
        if (i === v.streak.length - 1) streak = v.streak[i] ? 1 : -1;
        else if (v.streak[i] === v.streak[v.streak.length - 1]) streak += v.streak[i] ? 1 : -1;
        else break;
      }
      return {
        key,
        name: info?.name ?? key,
        memberId: info?.memberId ?? null,
        accounts: info?.accounts ?? [],
        inGroup: info?.inGroup ?? false,
        departed: info?.departed ?? false,
        games: v.all.games, wins: v.all.wins, winRate: rate(v.all),
        kills: v.k, deaths: v.d, assists: v.a,
        kda: Math.round(((v.k + v.a) / Math.max(v.d, 1)) * 100) / 100,
        avgAi: avg(v.ai), avgKp: avg(v.kp), mvp: v.mvp, ace: v.ace,
        lastPlayedAt: v.last ? new Date(v.last).toISOString() : null,
        games30d: v.recent30,
        streak,
        recentForm: v.streak.slice(-10).map((w) => (w ? 'W' : 'L')).join(''),
        rating: Math.round(R(key)),
        baseTier: tierName(baseScore(key)),
        soloTier: info?.soloScore != null ? tierName(info.soloScore) : null,
        suggestedTier: v.all.games >= MIN_GAMES_FOR_TIER ? tierName(toScore(R(key))) : null,
        tierDelta: v.all.games >= MIN_GAMES_FOR_TIER ? Math.round(toScore(R(key))) - Math.round(baseScore(key)) : null,
        // 시작 대비 몇 단계 움직였는지 (소수 첫째 자리, 마스터 위는 1단계 = 100점)
        tierDeltaExact: v.all.games >= MIN_GAMES_FOR_TIER ? Math.round((toScore(R(key)) - baseScore(key)) * 10) / 10 : null,
        perfTier: v.all.games >= MIN_GAMES_FOR_TIER ? tierName(toScore(PF(key))) : null,
        laneTierAll: [...Object.values(v.pos)].reduce((n, pp) => n + pp.laneGames, 0) >= MIN_LANE_GAMES_FOR_TIER
          ? tierName(toScore(LA(key))) : null,
        teamAvgTier: basis.get(key) ? tierName(toScore(basis.get(key)!.team.reduce((a, b) => a + b, 0) / basis.get(key)!.team.length)) : null,
        laneOppAvgTier: laneOppBasis.get(key)?.length
          ? tierName(toScore(laneOppBasis.get(key)!.reduce((a, b) => a + b, 0) / laneOppBasis.get(key)!.length)) : null,
        oppAvgTier: basis.get(key) ? tierName(toScore(basis.get(key)!.opp.reduce((a, b) => a + b, 0) / basis.get(key)!.opp.length)) : null,
        internalTier: member?.internalTier?.internalTier ?? null,
        currentTier: member?.currentTier ?? null,
        positions: Object.fromEntries(
          Object.entries(v.pos).map(([pos, pp]) => [pos, {
            games: pp.games, wins: pp.wins, winRate: rate(pp),
            laneGames: pp.laneGames, laneWins: pp.laneWins,
            laneWinRate: pp.laneGames ? Math.round((pp.laneWins / pp.laneGames) * 1000) / 10 : 0,
            avgCsDiff: avg(pp.csDiff), avgLaneScore15: avg(pp.score15), avgAi: avg(pp.ai),
            kda: Math.round(((pp.k + pp.a) / Math.max(pp.d, 1)) * 100) / 100,
            laneRating: Math.round(LR(`${key}|${pos}`)),
            gameRating: Math.round(PG(`${key}|${pos}`)),
            laneTier: pp.laneGames >= MIN_LANE_GAMES_FOR_TIER ? tierName(toScore(LR(`${key}|${pos}`))) : null,
            gameTier: pp.games >= MIN_LANE_GAMES_FOR_TIER ? tierName(toScore(PG(`${key}|${pos}`))) : null,
          }]),
        ),
        champions: [...v.champs.entries()]
          .map(([id, c]) => ({ championId: id, games: c.games, wins: c.wins, winRate: rate(c), kda: Math.round(((c.k + c.a) / Math.max(c.d, 1)) * 100) / 100 }))
          .sort((a, b) => b.games - a.games),
      };
    }).sort((a, b) => b.games - a.games);

    // 라인별 랭킹
    const positions = Object.fromEntries(POSITIONS.map((pos) => [pos, lanePlayers(playerList, pos)]));

    // 월간 리포트
    const byMonth = new Map<string, typeof games>();
    for (const g of games) {
      const d = new Date(g.playedAt.getTime() + 9 * 3600_000); // KST
      const mk = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      byMonth.set(mk, [...(byMonth.get(mk) ?? []), g]);
    }
    const nameOf = (k: string) => players.get(k)?.name ?? k;
    const monthly = [...byMonth.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([month, gs]) => {
      const pm = new Map<string, { games: number; wins: number; ai: number[]; mvp: number }>();
      const duo = new Map<string, Agg>();
      for (const g of gs) {
        for (const r of g.rows) {
          const v = pm.get(r.key) ?? { games: 0, wins: 0, ai: [], mvp: 0 };
          v.games++; if (r.win) v.wins++; v.ai.push(r.aiScore); if (r.mvp) v.mvp++;
          pm.set(r.key, v);
        }
        for (const side of ['BLUE', 'RED']) {
          const t = g.rows.filter((r) => r.side === side);
          for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
            const k = [t[i].key, t[j].key].sort().join('|');
            const d = duo.get(k) ?? agg(); d.games++; if (t[i].win) d.wins++; duo.set(k, d);
          }
        }
      }
      const elig = [...pm.entries()].filter(([, v]) => v.games >= 3);
      const mvp = elig.sort((a, b) => avg(b[1].ai) - avg(a[1].ai))[0];
      const most = [...pm.entries()].sort((a, b) => b[1].games - a[1].games)[0];
      const best = [...pm.entries()].filter(([, v]) => v.games >= 5).sort((a, b) => b[1].wins / b[1].games - a[1].wins / a[1].games)[0];
      const bestDuo = [...duo.entries()].filter(([, v]) => v.games >= 3).sort((a, b) => b[1].wins / b[1].games - a[1].wins / a[1].games || b[1].games - a[1].games)[0];
      return {
        month,
        games: gs.length,
        players: pm.size,
        mvp: mvp ? { key: mvp[0], name: nameOf(mvp[0]), avgAi: avg(mvp[1].ai), games: mvp[1].games } : null,
        mostPlayed: most ? { key: most[0], name: nameOf(most[0]), games: most[1].games } : null,
        bestWinRate: best ? { key: best[0], name: nameOf(best[0]), games: best[1].games, winRate: rate(best[1]) } : null,
        bestDuo: bestDuo ? { a: nameOf(bestDuo[0].split('|')[0]), b: nameOf(bestDuo[0].split('|')[1]), games: bestDuo[1].games, winRate: rate(bestDuo[1]) } : null,
      };
    });

    // 활동 현황 (회원 기준)
    const activity = members
      .filter((m) => m.status !== 'LEFT')
      .map((m) => {
        const p = playerList.find((x) => x.memberId === m.id);
        return {
          memberId: m.id, name: m.name, linked: !!p || [...players.values()].some((x) => x.memberId === m.id),
          games: p?.games ?? 0, games30d: p?.games30d ?? 0, lastPlayedAt: p?.lastPlayedAt ?? null,
        };
      })
      .sort((a, b) => (a.lastPlayedAt ?? '') < (b.lastPlayedAt ?? '') ? -1 : 1);

    const lastSync = await this.prisma.scrimSyncLog.findFirst({ orderBy: { id: 'desc' } });
    const since7d = new Date(Date.now() - 7 * 86_400_000);
    const matches7d = games.filter((g) => g.playedAt >= since7d).length;
    return {
      totals: {
        matches: games.length,
        matches7d,
        from: games[0]?.playedAt ?? null,
        to: games[games.length - 1]?.playedAt ?? null,
        players: playerList.length,
      },
      lastSync,
      players: playerList,
      positions,
      matchups: [...matchups.values()].map((m) => ({
        pos: m.pos, a: m.a, b: m.b, aName: nameOf(m.a), bName: nameOf(m.b),
        games: m.games, aWins: m.aWins, laneGames: m.laneGames, aLaneWins: m.aLaneWins,
        aCsDiff: avg(m.aCsDiff), aKillDiff: avg(m.aKillDiff),
      })).sort((a, b) => b.games - a.games),
      synergy: [...synergy.values()].map((s) => ({ ...s, aName: nameOf(s.a), bName: nameOf(s.b), winRate: rate(s) }))
        .sort((a, b) => b.games - a.games),
      rivals: [...rivals.values()].map((r) => ({ ...r, aName: nameOf(r.a), bName: nameOf(r.b) }))
        .sort((a, b) => b.games - a.games),
      monthly,
      activity,
      laneSkill,
    };
  }

  /** 팀짜기 화면용: 두 팀 예상 승률 + 근거 */
  /**
   * 회원별 팀 짜기 기준 레이팅 — 팀 나누기와 예상 승률이 같은 값을 쓰게 하는 단일 기준.
   * 내전 기록이 있으면 내전 레이팅(솔랭 티어에서 출발해 내전 승패로 오르내린 값),
   * 없으면 연결 계정 솔랭 → 내부티어 → 회원 정보 티어 → 골드1 순.
   */
  private async memberRatings(s?: Awaited<ReturnType<ScrimStatsService['compute']>>, q?: ModelParams) {
    s ??= await this.compute();
    q ??= (await this.model()).params;
    return this.ratingsFrom(s, await this.memberRows(), q);
  }

  private memberRows() {
    return this.prisma.member.findMany({
      select: {
        id: true, currentTier: true, mainLane: true, subLane: true, internalTier: { select: { internalTier: true, locked: true } },
        lolAccounts: { select: { soloTier: true, soloLp: true } },
      },
    });
  }

  private ratingsFrom(
    s: Awaited<ReturnType<ScrimStatsService['compute']>>,
    members: Awaited<ReturnType<ScrimStatsService['memberRows']>>,
    q: ModelParams,
  ) {
    const byMember = new Map(s.players.filter((p) => p.memberId).map((p) => [p.memberId!, p]));
    type LaneScore = { score: number; games: number; fit: 'main' | 'sub' | 'off'; laneGames: number; laneWinRate: number; csDiff: number };
    const out = new Map<number, { rating: number; games: number; source: 'scrim' | 'solo' | 'member' | 'default'; lanes: Record<string, LaneScore> }>();
    for (const m of members) {
      const p = byMember.get(m.id);
      let rating: number, games = 0, source: 'scrim' | 'solo' | 'member' | 'default';
      if (p && p.games > 0) { rating = p.rating; games = p.games; source = 'scrim'; }
      else {
        const solo = m.lolAccounts.map((a) => tierScore(a.soloTier, a.soloLp)).filter((x): x is number => x != null);
        const memberScore = tierScore(m.internalTier?.internalTier) ?? tierScore(m.currentTier);
        rating = toRating(solo.length ? Math.max(...solo) : memberScore ?? DEFAULT_TIER_SCORE);
        source = solo.length ? 'solo' : memberScore != null ? 'member' : 'default';
      }
      // 운영진이 고정한 내부티어는 기록보다 크게 본다. 자동 내부티어는 내전 레이팅에서 나온 값이라 다시 더하지 않는다
      const fixed = m.internalTier?.locked ? tierScore(m.internalTier.internalTier) : null;
      if (fixed != null) rating = LOCKED_TIER_WEIGHT * toRating(fixed) + (1 - LOCKED_TIER_WEIGHT) * rating;

      const base = toScore(rating);
      const fitOf = laneFit(m.mainLane, m.subLane);
      const lanes: Record<string, LaneScore> = {};
      for (const pos of POSITIONS) {
        const fit = fitOf(pos);
        const pp = p?.positions[pos];
        lanes[pos] = {
          score: Math.round((base + s.laneSkill.bonus(p?.key, pos, fit, q)) * 100) / 100,
          games: pp?.games ?? 0, fit,
          laneGames: pp?.laneGames ?? 0, laneWinRate: pp?.laneWinRate ?? 0, csDiff: pp?.avgCsDiff ?? 0,
        };
      }
      out.set(m.id, { rating, games, source, lanes });
    }
    return out;
  }

  /** 팀 짜기 화면용: 회원별 기준 점수(티어 1단계 = 1)와 티어 이름 */
  async teamRatings() {
    const r = await this.memberRatings();
    return [...r.entries()].map(([memberId, v]) => {
      const score = toScore(v.rating);
      return { memberId, score: Math.round(score * 100) / 100, tier: tierName(score), games: v.games, source: v.source, lanes: v.lanes };
    });
  }

  /** data.matches[i] 를 '그 판 직전까지의 기록'만으로 예측 — 비중 후보별 블루 승률 (성적표·비중 시험용) */
  async predictPast(data: Awaited<ReturnType<ScrimStatsService['load']>>, i: number, params: ModelParams[]): Promise<number[]> {
    const s = await this.compute({ ...data, matches: data.matches.slice(0, i) }, data.matches[i].playedAt.getTime());
    const members = await this.memberRows();
    const byKey = new Map(s.players.map((p) => [p.key, p]));
    return params.map((q) => {
      const ratings = this.ratingsFrom(s, members, q);
      const avg = (side: string) => {
        const team = data.matches[i].players.filter((p) => p.side === side);
        return team.reduce((x, p) => {
          const key = data.keyOf(p.puuid);
          const memberId = data.players.get(key)?.memberId;
          const lane = memberId != null ? ratings.get(memberId)?.lanes[p.position] : undefined;
          if (lane) return x + toRating(lane.score);
          // 회원과 연결 안 된 계정은 계정 기록으로
          const rating = byKey.get(key)?.rating ?? toRating(data.players.get(key)?.soloScore ?? DEFAULT_TIER_SCORE);
          return x + rating + s.laneSkill.bonus(key, p.position, 'sub', q) * PER_DIVISION;
        }, 0) / Math.max(team.length, 1);
      };
      return 1 / (1 + 10 ** ((avg('RED') - avg('BLUE')) / q.scale));
    });
  }

  async predict(teamA: { memberId: number; lane?: string }[], teamB: { memberId: number; lane?: string }[]) {
    const s = await this.compute();
    const { params } = await this.model();
    const ratings = await this.memberRatings(s, params);
    // 그 판에 선 라인 기준 실력 — 팀 짜기 화면과 같은 값
    const ratingOf = (id: number, lane?: string) => {
      const r = ratings.get(id);
      if (!r) return toRating(DEFAULT_TIER_SCORE);
      return lane && r.lanes[lane] ? toRating(r.lanes[lane].score) : r.rating;
    };
    const avgR = (t: { memberId: number; lane?: string }[]) => t.reduce((x, m) => x + ratingOf(m.memberId, m.lane), 0) / Math.max(t.length, 1);
    const probA = 1 / (1 + 10 ** ((avgR(teamB) - avgR(teamA)) / params.scale));
    const keyOf = (id: number) => `m:${id}`;
    // 화면이 표로 그릴 수 있게 숫자를 따로 준다 (text 는 예전 화면 호환용)
    type Note =
      | { kind: 'synergy'; text: string; favor: 'A' | 'B' | null; side: 'A' | 'B'; names: [string, string]; games: number; wins: number; winRate: number }
      | { kind: 'matchup'; text: string; favor: 'A' | 'B' | null; lane: string; laneKr: string; blue: string; red: string; games: number;
          laneGames: number; laneBlue: number; laneRed: number; winBlue: number; winRed: number };
    const notes: Note[] = [];

    for (const [team, label] of [[teamA, 'A'], [teamB, 'B']] as const) {
      for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++) {
        const [a, b] = [keyOf(team[i].memberId), keyOf(team[j].memberId)].sort();
        const syn = s.synergy.find((x) => x.a === a && x.b === b);
        if (syn && syn.games >= 3 && (syn.winRate >= 65 || syn.winRate <= 35)) {
          notes.push({
            kind: 'synergy',
            favor: syn.winRate >= 65 ? label : label === 'A' ? 'B' : 'A',
            text: `${label === 'A' ? '블루' : '레드'} ${syn.aName}·${syn.bName} · 같은 팀 ${syn.games}판 ${syn.wins}승 ${syn.winRate}%`,
            side: label, names: [syn.aName, syn.bName], games: syn.games, wins: syn.wins, winRate: syn.winRate,
          });
        }
      }
    }
    for (const a of teamA) {
      const b = teamB.find((x) => x.lane && x.lane === a.lane);
      if (!b || !a.lane) continue;
      const [ka, kb] = [keyOf(a.memberId), keyOf(b.memberId)];
      const [lo, hi] = ka < kb ? [ka, kb] : [kb, ka];
      const mu = s.matchups.find((m) => m.pos === a.lane && m.a === lo && m.b === hi);
      if (!mu || mu.games < 3) continue;
      const aSide = mu.a === ka;
      const aLane = aSide ? mu.aLaneWins : mu.laneGames - mu.aLaneWins;
      const aWins = aSide ? mu.aWins : mu.games - mu.aWins;
      const nameA = aSide ? mu.aName : mu.bName, nameB = aSide ? mu.bName : mu.aName;
      notes.push({
        kind: 'matchup',
        favor: aLane > mu.laneGames / 2 ? 'A' : aLane < mu.laneGames / 2 ? 'B' : null,
        text: `${LANE_KR[a.lane] ?? a.lane} ${nameA} vs ${nameB} · ${mu.games}판 · 라인전 ${aLane}:${mu.laneGames - aLane} · 경기 ${aWins}:${mu.games - aWins}`,
        lane: a.lane, laneKr: LANE_KR[a.lane] ?? a.lane, blue: nameA, red: nameB, games: mu.games,
        laneGames: mu.laneGames, laneBlue: aLane, laneRed: mu.laneGames - aLane, winBlue: aWins, winRed: mu.games - aWins,
      });
    }
    // 팀 통합 궁합 — 쌍별 승률을 산술 평균으로 집계 (한 선수가 여러 쌍에 포함돼도 과하게 가중되지 않게)
    // 최소 조건: 각 쌍 ≥3판, 집계 가능 쌍 ≥3개 (그 미만이면 winRate=null → UI에서 "데이터 부족")
    const teamSynergy = (team: { memberId: number }[]) => {
      const pairRates: number[] = [];
      let games = 0;
      let wins = 0;
      let pairs = 0;
      for (let i = 0; i < team.length; i++) {
        for (let j = i + 1; j < team.length; j++) {
          const [a, b] = [keyOf(team[i].memberId), keyOf(team[j].memberId)].sort();
          const syn = s.synergy.find((x) => x.a === a && x.b === b);
          if (syn && syn.games >= 3) {
            pairRates.push(syn.wins / syn.games);
            games += syn.games;
            wins += syn.wins;
            pairs += 1;
          }
        }
      }
      const avg = pairs >= 3 ? pairRates.reduce((s, x) => s + x, 0) / pairRates.length : null;
      return {
        pairs, games, wins,
        winRate: avg !== null ? Math.round(avg * 1000) / 10 : null,
      };
    };

    return {
      probA: Math.round(probA * 1000) / 10,
      tierA: tierName(toScore(avgR(teamA))),
      tierB: tierName(toScore(avgR(teamB))),
      notes,
      teamSynergy: {
        A: teamSynergy(teamA),
        B: teamSynergy(teamB),
      },
    };
  }

  /**
   * 매일 수집 뒤 자동 갱신 — 내전 AUTO_TIER_MIN_GAMES 판 이상인 활동 회원의 내부티어를 추천 티어로 맞춘다.
   * 운영진이 직접 정한 값(locked)은 건드리지 않는다.
   */
  async autoUpdateInternalTiers() {
    const s = await this.summary();
    const locked = new Set(
      (await this.prisma.internalTier.findMany({ where: { locked: true }, select: { memberId: true } })).map((t) => t.memberId),
    );
    const active = new Set(
      (await this.prisma.member.findMany({ where: { status: 'ACTIVE' }, select: { id: true } })).map((m) => m.id),
    );
    const targets = s.players.filter(
      (p) => p.memberId && active.has(p.memberId) && !locked.has(p.memberId) &&
        p.games >= AUTO_TIER_MIN_GAMES && p.suggestedTier && p.suggestedTier !== p.internalTier,
    );
    for (const p of targets) {
      await this.prisma.internalTier.upsert({
        where: { memberId: p.memberId! },
        create: { memberId: p.memberId!, internalTier: p.suggestedTier!, updatedBy: '자동', locked: false },
        update: { internalTier: p.suggestedTier!, updatedBy: '자동' },
      });
      await this.logTierChange(p.memberId!, p.internalTier, p.suggestedTier, 'AUTO', { name: '자동' });
    }
    return targets.map((p) => ({ name: p.name, from: p.internalTier, to: p.suggestedTier }));
  }

  /** 추천 내부티어를 회원의 내부티어로 저장. memberIds 없으면 5판 이상 + 값이 다른 회원 전체 */
  async applySuggestedTiers(memberIds: number[] | undefined, adminName: string, adminId?: number) {
    const s = await this.summary();
    const targets = s.players.filter(
      (p) => p.memberId && p.suggestedTier && p.suggestedTier !== p.internalTier &&
        (!memberIds || memberIds.includes(p.memberId)),
    );
    for (const p of targets) {
      await this.prisma.internalTier.upsert({
        where: { memberId: p.memberId! },
        // 운영진이 적용한 값도 손으로 정한 것과 같이 출발점이 된다 (2026-12-23 박태진)
        create: { memberId: p.memberId!, internalTier: p.suggestedTier!, baseTier: p.suggestedTier!, baseAt: new Date(), updatedBy: adminName },
        update: { internalTier: p.suggestedTier!, baseTier: p.suggestedTier!, baseAt: new Date(), updatedBy: adminName },
      });
      await this.logTierChange(p.memberId!, p.internalTier, p.suggestedTier, 'SUGGEST', { id: adminId ?? null, name: adminName });
    }
    return {
      applied: targets.map((p) => ({ memberId: p.memberId, name: p.name, from: p.internalTier, to: p.suggestedTier })),
    };
  }

  async accounts(opts: { includeOutOfGroup?: boolean } = {}) {
    const list = await this.prisma.lolAccount.findMany({
      where: opts.includeOutOfGroup ? undefined : { inGroup: true },
      orderBy: [{ inGroup: 'desc' }, { groupGames: 'desc' }, { riotName: 'asc' }],
      include: {
        member: { select: { id: true, name: true, status: true } },
        _count: { select: { players: true } },
      },
    });
    // 나간 회원(status=LEFT)에 연결된 계정은 리스트에서 제외
    return list.filter((a) => !a.member || a.member.status !== 'LEFT');
  }

  /** 미연결 계정을 '나간 사람'으로 표시하거나 되돌린다 */
  async setDeparted(puuid: string, departed: boolean) {
    return this.prisma.lolAccount.update({ where: { puuid }, data: { departed } });
  }

  /** 계정 ↔ 회원 연결. 연결하면 그 회원의 롤 아이디·현재 티어를 연결 계정 기준으로 맞춘다 */
  async linkAccount(puuid: string, memberId: number | null) {
    const before = await this.prisma.lolAccount.findUnique({ where: { puuid }, select: { memberId: true } });
    const account = await this.prisma.lolAccount.update({
      where: { puuid },
      data: { memberId, ...(memberId ? { departed: false } : {}) },
    });
    const profile = memberId ? await syncMemberProfile(this.prisma, memberId) : null;
    // 다른 회원에게서 떼어 온 경우 그 회원도 남은 계정 기준으로 다시 맞춘다
    if (before?.memberId && before.memberId !== memberId) await syncMemberProfile(this.prisma, before.memberId);
    return { ...account, profile };
  }

  /** 챔피언 이름·아이콘 (라이엇 공개 Data Dragon, 하루 캐시) */
  async champions() {
    if (this.champCache && Date.now() - this.champCache.at < DAY) return this.champCache.data;
    const versions = (await (await fetch('https://ddragon.leagueoflegends.com/api/versions.json')).json()) as string[];
    const version = versions[0];
    const json = (await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${version}/data/ko_KR/champion.json`)).json()) as {
      data: Record<string, { key: string; name: string; image: { full: string } }>;
    };
    const champions: Record<string, { name: string; icon: string }> = {};
    for (const c of Object.values(json.data)) {
      champions[c.key] = { name: c.name, icon: `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${c.image.full}` };
    }
    const data = { version, champions };
    this.champCache = { at: Date.now(), data };
    return data;
  }

  /** 최근 30일 내전 가장 많이 한 매핑된 Admin 상위 10명 (memberId 기준). 내부티어 수정 권한 체크에 사용 */
  async topPlayersThisMonth(limit = 10): Promise<{ memberId: number; name: string; games: number }[]> {
    const since = new Date(Date.now() - 30 * DAY);
    const rows = await this.prisma.scrimPlayer.findMany({
      where: { match: { playedAt: { gte: since } } },
      select: { puuid: true, account: { select: { memberId: true, member: { select: { name: true } } } } },
    });
    const byMember = new Map<number, { name: string; games: number }>();
    for (const r of rows) {
      const mid = r.account?.memberId;
      if (!mid || !r.account?.member) continue;
      const cur = byMember.get(mid) ?? { name: r.account.member.name, games: 0 };
      cur.games += 1;
      byMember.set(mid, cur);
    }
    return [...byMember.entries()]
      .map(([memberId, v]) => ({ memberId, name: v.name, games: v.games }))
      .sort((a, b) => b.games - a.games)
      .slice(0, limit);
  }

  /** 지정 Admin 이 Top 10 안에 들었는지 — AppSetting 'top10.members' 수동 지정 기준 */
  async isTopPlayer(adminId: number): Promise<boolean> {
    const admin = await this.prisma.admin.findUnique({ where: { id: adminId }, select: { memberId: true } });
    if (!admin?.memberId) return false;
    const ids = await this.getDesignatedTop10();
    return ids.includes(admin.memberId);
  }

  /** 티어 지정 권한이 있는 memberId — 핀볼로 뽑아 저장, 기한이 지나면 빈 목록 */
  async getDesignatedTop10(): Promise<number[]> {
    return (await this.getDesignated()).ids;
  }

  async getDesignated() {
    const row = await this.prisma.appSetting.findUnique({ where: { key: 'top10.members' } });
    const d = parseTop10(row?.value);
    const ms = d.saved.length ? await this.prisma.member.findMany({ where: { id: { in: d.saved } }, select: { id: true, name: true } }) : [];
    const members = d.saved.map((id) => ({ id, name: ms.find((m) => m.id === id)?.name ?? `#${id}` }));
    return { ...d, members };
  }

  /** 권한 저장 — 기간은 설정의 「티어 지정 권한 기간」(이번 달 / 다음 달, 한국시간 달력) */
  async setDesignatedTop10(memberIds: number[], updatedBy: string) {
    const uniq = [...new Set(memberIds.filter((x) => Number.isInteger(x) && x > 0))].slice(0, 10);
    const existing = uniq.length > 0
      ? await this.prisma.member.findMany({ where: { id: { in: uniq }, status: 'ACTIVE' }, select: { id: true } })
      : [];
    const valid = existing.map((m) => m.id);
    const ids = uniq.filter((id) => valid.includes(id));
    const range = ids.length ? tierGrantRange(await this.settings.getTierGrantPeriod()) : { from: null, until: null };
    const value = JSON.stringify({ ids, ...range });
    const prevIds = new Set(parseTop10((await this.prisma.appSetting.findUnique({ where: { key: 'top10.members' } }))?.value).saved);
    await this.prisma.appSetting.upsert({
      where: { key: 'top10.members' },
      create: { key: 'top10.members', value, updatedBy },
      update: { value, updatedBy },
    });
    // 새로 뽑힌 사람에게 알림 (2026-12-23 박태진)
    const fresh = ids.filter((id) => !prevIds.has(id));
    if (fresh.length && range.from && range.until) {
      const d = (x: string) => new Date(new Date(x).getTime() + 9 * 3600_000).toISOString().slice(5, 10).replace('-', '/');
      void this.notify.sendToMembers(fresh, { kind: 'TIER_GRANT', title: '티어 지정 권한을 받았어요', body: `${d(range.from)} ~ ${d(range.until)} 동안 라인별 내부 티어를 지정할 수 있어요`, link: '/scrim/tiers' });
    }
    return this.getDesignated();
  }

  /** 라인 지정자가 쓰는 내부티어·현재티어 변경. internalTier='' 는 삭제 */
  async setInternalTier(
    memberId: number,
    dto: { internalTier?: string | null; currentTier?: string | null; locked?: boolean },
    actor?: { id: number; name: string },
  ) {
    const before = (await this.prisma.internalTier.findUnique({ where: { memberId }, select: { internalTier: true } }))?.internalTier ?? null;
    const member = await this.prisma.member.findUnique({
      where: { id: memberId },
      select: { id: true, lolAccounts: { where: { soloTier: { not: null } }, select: { puuid: true }, take: 1 } },
    });
    if (!member) throw new Error(`member ${memberId} not found`);
    // 현재 티어는 매일 솔랭 수집값이 기준 — 솔랭이 잡힌 회원은 손으로 못 바꾼다 (2026-12-23 박태진)
    if (dto.currentTier !== undefined && member.lolAccounts.length > 0) {
      throw new BadRequestException('현재 티어는 매일 솔랭 수집값으로 정해져요 — 내부 티어만 바꿀 수 있어요');
    }
    // 오타가 들어가면 티어 계산이 깨지므로 읽을 수 있는 값만 받는다 (2026-12-23 박태진)
    for (const t of [dto.internalTier, dto.currentTier]) {
      if (t && t.trim() && tierScore(t.trim()) == null) throw new BadRequestException(`티어 표기를 읽을 수 없어요: ${t}`);
    }
    if (dto.currentTier !== undefined) {
      const v = dto.currentTier?.trim() || null;
      await this.prisma.member.update({ where: { id: memberId }, data: { currentTier: v } });
    }
    if (dto.internalTier !== undefined) {
      const v = (dto.internalTier ?? '').trim();
      if (v === '') {
        await this.prisma.internalTier.deleteMany({ where: { memberId } });
      } else {
        // 손으로 정하면 그 값·그 시각이 출발점 — 다음 날부터 그 뒤 내전 승패만큼 오르내린다 (2026-12-23 박태진)
        const base = { internalTier: v, baseTier: v, baseAt: new Date() };
        await this.prisma.internalTier.upsert({
          where: { memberId },
          create: { memberId, ...base, locked: dto.locked ?? false },
          update: { ...base, ...(dto.locked === undefined ? {} : { locked: dto.locked }) },
        });
      }
    } else if (dto.locked !== undefined) {
      await this.prisma.internalTier.updateMany({ where: { memberId }, data: { locked: dto.locked } });
    }
    if (dto.internalTier !== undefined) {
      const after = (dto.internalTier ?? '').trim() || null;
      await this.logTierChange(memberId, before, after, 'MANUAL', actor);
      if (before !== after) {
        void this.notify.sendToMembers([memberId], { kind: 'TIER_CHANGED', title: `내부 티어가 ${before ?? '없음'} → ${after ?? '없음'} 으로 바뀌었어요`, body: actor?.name ? `${actor.name} 님이 바꿨어요` : null, link: '/scrim/tiers' });
      }
    }
    return this.prisma.member.findUnique({
      where: { id: memberId },
      include: { internalTier: true },
    });
  }
}
