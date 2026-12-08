import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

/**
 * 내전 통계 계산. 경기 수가 많아야 수천 판이라 DB 에서 한 번에 읽어 메모리에서 집계한다.
 * 선수(player) 단위 = 회원에 연결된 계정은 회원 기준(부계정 합산), 아니면 계정 기준.
 */

export const POSITIONS = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'] as const;
type Pos = (typeof POSITIONS)[number];

const BASE_RATING = 1500;
const MIN_GAMES_FOR_TIER = 5;
const DAY = 86400_000;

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

@Injectable()
export class ScrimStatsService {
  private readonly logger = new Logger(ScrimStatsService.name);
  private champCache: { at: number; data: unknown } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  private async load() {
    const [matches, accounts, members] = await Promise.all([
      this.prisma.scrimMatch.findMany({
        where: { remake: false },
        orderBy: { playedAt: 'asc' },
        include: { players: true },
      }),
      this.prisma.lolAccount.findMany(),
      this.prisma.member.findMany({
        select: { id: true, name: true, status: true, mainLane: true, currentTier: true, internalTier: { select: { internalTier: true } } },
      }),
    ]);
    const memberById = new Map(members.map((m) => [m.id, m]));
    const accByPuuid = new Map(accounts.map((a) => [a.puuid, a]));
    const keyOf = (puuid: string) => {
      const a = accByPuuid.get(puuid);
      return a?.memberId ? `m:${a.memberId}` : `p:${puuid}`;
    };
    // 선수 이름표
    const players = new Map<string, { key: string; name: string; memberId: number | null; accounts: string[]; inGroup: boolean }>();
    for (const a of accounts) {
      const key = keyOf(a.puuid);
      const member = a.memberId ? memberById.get(a.memberId) : undefined;
      const p = players.get(key) ?? {
        key, name: member?.name ?? a.riotName, memberId: a.memberId ?? null, accounts: [], inGroup: false,
      };
      p.accounts.push(`${a.riotName}#${a.riotTag}`);
      p.inGroup = p.inGroup || a.inGroup || !!a.memberId;
      players.set(key, p);
    }
    return { matches, players, members, keyOf };
  }

  async summary() {
    const { matches, players, members, keyOf } = await this.load();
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

    // 레이팅 (경기 순서대로)
    const rating = new Map<string, number>();
    const laneRating = new Map<string, number>(); // `${key}|${pos}`
    const gamesSoFar = new Map<string, number>();
    const R = (k: string) => rating.get(k) ?? BASE_RATING;
    const LR = (k: string) => laneRating.get(k) ?? BASE_RATING;
    const kFactor = (key: string) => ((gamesSoFar.get(key) ?? 0) < 10 ? 40 : 24);

    const laneOutcome = (x: Row, y: Row): number | null => {
      if (x.laneScore15 != null && y.laneScore15 != null) {
        if (Math.abs(x.laneScore15 - y.laneScore15) < 0.5) return 0.5;
        return x.laneScore15 > y.laneScore15 ? 1 : 0;
      }
      if (x.laneAiScore === y.laneAiScore) return 0.5;
      return x.laneAiScore > y.laneAiScore ? 1 : 0;
    };

    for (const g of games) {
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

      // 맞라인 (같은 포지션 상대)
      const laneResults: { x: Row; y: Row; o: number }[] = [];
      for (const x of blue) {
        const y = red.find((r) => r.position === x.position);
        if (!y) continue;
        const o = laneOutcome(x, y);
        for (const [s, t, out] of [[x, y, o], [y, x, o == null ? null : 1 - o]] as const) {
          const pp = P(s.key).pos[s.position];
          pp.csDiff.push(s.laneCs - t.laneCs);
          if (out != null) { pp.laneGames++; if (out === 1) pp.laneWins++; }
        }
        if (o != null) laneResults.push({ x, y, o });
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
      const eBlue = 1 / (1 + 10 ** ((avgR(red) - avgR(blue)) / 400));
      const blueWon = g.blueWin ? 1 : 0;
      const deltas = g.rows.map((r) => {
        const e = r.side === 'BLUE' ? eBlue : 1 - eBlue;
        const s = r.side === 'BLUE' ? blueWon : 1 - blueWon;
        return [r.key, kFactor(r.key) * (s - e)] as const;
      });
      for (const [k, d] of deltas) { rating.set(k, R(k) + d); gamesSoFar.set(k, (gamesSoFar.get(k) ?? 0) + 1); }

      // 라인 레이팅: 맞라인 1:1 라인전 결과 기준 Elo
      for (const { x, y, o } of laneResults) {
        const kx = `${x.key}|${x.position}`, ky = `${y.key}|${y.position}`;
        const ex = 1 / (1 + 10 ** ((LR(ky) - LR(kx)) / 400));
        laneRating.set(kx, LR(kx) + 24 * (o - ex));
        laneRating.set(ky, LR(ky) + 24 * ((1 - o) - (1 - ex)));
      }
    }

    // 추천 내부 티어: 5판 이상 선수의 종합 레이팅 백분위
    const ranked = [...per.entries()]
      .filter(([, v]) => v.all.games >= MIN_GAMES_FOR_TIER)
      .sort((a, b) => R(b[0]) - R(a[0]));
    const suggested = new Map<string, string>();
    ranked.forEach(([k], i) => {
      const pct = (i + 0.5) / ranked.length;
      suggested.set(k, pct <= 0.1 ? 'S' : pct <= 0.3 ? 'A' : pct <= 0.7 ? 'B' : pct <= 0.9 ? 'C' : 'D');
    });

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
        games: v.all.games, wins: v.all.wins, winRate: rate(v.all),
        kills: v.k, deaths: v.d, assists: v.a,
        kda: Math.round(((v.k + v.a) / Math.max(v.d, 1)) * 100) / 100,
        avgAi: avg(v.ai), avgKp: avg(v.kp), mvp: v.mvp, ace: v.ace,
        lastPlayedAt: v.last ? new Date(v.last).toISOString() : null,
        games30d: v.recent30,
        streak,
        recentForm: v.streak.slice(-10).map((w) => (w ? 'W' : 'L')).join(''),
        rating: Math.round(R(key)),
        suggestedTier: suggested.get(key) ?? null,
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
          }]),
        ),
        champions: [...v.champs.entries()]
          .map(([id, c]) => ({ championId: id, games: c.games, wins: c.wins, winRate: rate(c), kda: Math.round(((c.k + c.a) / Math.max(c.d, 1)) * 100) / 100 }))
          .sort((a, b) => b.games - a.games),
      };
    }).sort((a, b) => b.games - a.games);

    // 라인별 랭킹
    const positions = Object.fromEntries(POSITIONS.map((pos) => [pos,
      playerList
        .filter((p) => p.positions[pos])
        .map((p) => ({ key: p.key, name: p.name, ...p.positions[pos] }))
        .sort((a, b) => b.laneRating - a.laneRating),
    ]));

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

    const recent = [...games].reverse().slice(0, 40).map((g) => ({
      id: g.id, playedAt: g.playedAt, name: g.name, durationSec: g.durationSec, blueWin: g.blueWin,
      players: g.rows.map((r) => ({
        key: r.key, name: nameOf(r.key), side: r.side, position: r.position, championId: r.championId,
        kills: r.kills, deaths: r.deaths, assists: r.assists, aiScore: r.aiScore, win: r.win, mvp: r.mvp,
      })),
    }));

    const lastSync = await this.prisma.scrimSyncLog.findFirst({ orderBy: { id: 'desc' } });
    return {
      totals: {
        matches: games.length,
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
      recent,
    };
  }

  /** 팀짜기 화면용: 두 팀 예상 승률 + 근거 */
  async predict(teamA: { memberId: number; lane?: string }[], teamB: { memberId: number; lane?: string }[]) {
    const s = await this.summary();
    const byMember = new Map(s.players.filter((p) => p.memberId).map((p) => [p.memberId!, p]));
    const ratingOf = (id: number) => byMember.get(id)?.rating ?? BASE_RATING;
    const avgR = (t: { memberId: number }[]) => t.reduce((x, m) => x + ratingOf(m.memberId), 0) / Math.max(t.length, 1);
    const probA = 1 / (1 + 10 ** ((avgR(teamB) - avgR(teamA)) / 400));
    const keyOf = (id: number) => `m:${id}`;
    const notes: { kind: 'synergy' | 'matchup'; text: string; favor: 'A' | 'B' | null }[] = [];

    for (const [team, label] of [[teamA, 'A'], [teamB, 'B']] as const) {
      for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++) {
        const [a, b] = [keyOf(team[i].memberId), keyOf(team[j].memberId)].sort();
        const syn = s.synergy.find((x) => x.a === a && x.b === b);
        if (syn && syn.games >= 3 && (syn.winRate >= 65 || syn.winRate <= 35)) {
          notes.push({
            kind: 'synergy',
            favor: syn.winRate >= 65 ? label : label === 'A' ? 'B' : 'A',
            text: `${label}팀 ${syn.aName}+${syn.bName} 같은 팀 ${syn.games}전 ${syn.wins}승 (${syn.winRate}%)`,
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
      if (!mu || mu.games < 2) continue;
      const aSide = mu.a === ka;
      const aLane = aSide ? mu.aLaneWins : mu.laneGames - mu.aLaneWins;
      const aWins = aSide ? mu.aWins : mu.games - mu.aWins;
      const nameA = aSide ? mu.aName : mu.bName, nameB = aSide ? mu.bName : mu.aName;
      notes.push({
        kind: 'matchup',
        favor: aLane > mu.laneGames / 2 ? 'A' : aLane < mu.laneGames / 2 ? 'B' : null,
        text: `${a.lane} ${nameA} vs ${nameB}: 맞라인 ${mu.games}전 — 라인전 ${aLane}/${mu.laneGames}, 승리 ${aWins}/${mu.games}`,
      });
    }
    return {
      probA: Math.round(probA * 1000) / 10,
      ratingA: Math.round(avgR(teamA)),
      ratingB: Math.round(avgR(teamB)),
      notes,
    };
  }

  async accounts() {
    return this.prisma.lolAccount.findMany({
      orderBy: [{ inGroup: 'desc' }, { groupGames: 'desc' }, { riotName: 'asc' }],
      include: { member: { select: { id: true, name: true } }, _count: { select: { players: true } } },
    });
  }

  async linkAccount(puuid: string, memberId: number | null) {
    return this.prisma.lolAccount.update({ where: { puuid }, data: { memberId } });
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
}
