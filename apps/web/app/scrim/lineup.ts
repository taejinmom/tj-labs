// 팀 짜기 순수 계산 — 화면과 떼어 놓아 따로 시험할 수 있게 한다
import { tierRank, normalizeTier } from '@/lib/lol';

export type ScrimMember = {
  id: number;
  name: string;
  lolId?: string | null;
  mainLane: string | null;
  subLane: string | null;
  currentTier: string | null;
  status?: string;
  internalTier: { internalTier: string } | null;
};

export type LaneScore = { score: number; games: number; fit: 'main' | 'sub' | 'off'; laneGames: number; laneWinRate: number; csDiff: number };
export type Scored = ScrimMember & { score: number; tierDisplay: string; laneFirst: string; games: number; lanes?: Record<string, LaneScore> };
// 서버가 주는 팀 짜기 기준 점수 — 예상 승률과 같은 값 (티어 1단계 = 1)
export type TeamRating = { memberId: number; score: number; tier: string; games: number; source: string; lanes: Record<string, LaneScore> };

export type Lane = 'TOP' | 'JUNGLE' | 'MID' | 'BOT' | 'SUPPORT';
export type Side = 'A' | 'B';
export type Slots = Record<Lane, number | null>; // 라인 → 회원 번호
export type Teams = { A: Slots; B: Slots; bench: number[] };
export type Variant = Teams & { id: string };
export type PairRule = { a: number; b: number; kind: 'same' | 'diff' };
export type Rules = { lanes: Record<number, Lane>; pairs: PairRule[] };

export const TEAM_MAX = 10;
export const LANES: Lane[] = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'];
export const LANE_KR: Record<Lane, string> = { TOP: '탑', JUNGLE: '정글', MID: '미드', BOT: '원딜', SUPPORT: '서폿' };
export const KR_TO_LANE: Record<string, Lane> = { '탑': 'TOP', '정글': 'JUNGLE', '미드': 'MID', '원딜': 'BOT', '서폿': 'SUPPORT' };
export const NO_RULES: Rules = { lanes: {}, pairs: [] };

export function lanesOf(m: ScrimMember): string[] {
  return [m.mainLane, m.subLane].flatMap((s) => (s ?? '').split(',')).map((s) => s.trim()).filter(Boolean);
}

export function toScored(m: ScrimMember, r?: TeamRating): Scored {
  // 참가자 카드 티어는 항상 "현재 티어(솔랭)" 우선, 없으면 내부티어 폴백.
  // 서버 r.tier는 내전 기반 추정값이라 팀 짜기 점수에만 쓰고 UI 표기엔 안 씀.
  const internal = m.internalTier?.internalTier;
  const displayTier = normalizeTier(m.currentTier) ?? normalizeTier(internal) ?? '언랭';
  if (r) {
    return {
      ...m,
      score: r.score,
      laneFirst: (m.mainLane ?? '').split(',')[0].trim() || 'OTHER',
      tierDisplay: displayTier,
      games: r.games,
      lanes: r.lanes,
    };
  }
  const baseTier = internal || m.currentTier;
  const rank = tierRank(baseTier);
  const score = rank < 0 ? 10 : rank;
  const laneFirst = (m.mainLane ?? '').split(',')[0].trim() || 'OTHER';
  return {
    ...m,
    score,
    laneFirst,
    games: 0,
    tierDisplay: displayTier,
  };
}

// 라인 선호: 주라인 0 · 부라인(또는 ALL) 1 · 그 외 3. 밸런스가 비슷한 안끼리 고를 때만 쓴다.
const LANE_COST = { main: 0, sub: 1, off: 3 } as const;
function laneList(raw: string | null): string[] {
  return (raw ?? '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
}
function laneCost(m: Scored, lane: Lane): number {
  const declared = declaredCost(m, lane);
  // 적어 둔 라인이 아니어도 실제로 자주 서던 라인이면 선호 라인으로 본다 (가장 많이 선 라인 = 0)
  const played = LANES.map((l) => m.lanes?.[l]?.games ?? 0);
  if (played.reduce((a, b) => a + b, 0) < 5) return declared;
  return Math.min(declared, LANE_COST.off * (1 - (m.lanes?.[lane]?.games ?? 0) / Math.max(...played)));
}
function declaredCost(m: Scored, lane: Lane): number {
  const fit = m.lanes?.[lane]?.fit;
  if (fit) return LANE_COST[fit];
  const main = laneList(m.mainLane);
  const sub = laneList(m.subLane);
  if (main.length === 0 && sub.length === 0) return LANE_COST.sub;
  if (main.includes(lane)) return LANE_COST.main;
  if (sub.includes(lane) || sub.includes('ALL') || main.includes('ALL')) return LANE_COST.sub;
  return LANE_COST.off;
}

// 그 라인에 섰을 때의 실력 (서버가 내전 기록으로 계산 — 예상 승률과 같은 값)
function laneScore(m: Scored, lane: Lane): number {
  return m.lanes?.[lane]?.score ?? m.score;
}

// 한 팀(5명 이하)을 5개 라인에 놓는 모든 경우 (5명이면 120가지)
type Placement = { slots: (Scored | null)[]; scores: number[]; avg: number; cost: number };
function placements(members: Scored[], fixed: Record<number, Lane> = {}): Placement[] {
  const score = members.map((m) => LANES.map((l) => laneScore(m, l)));
  const cost = members.map((m) => LANES.map((l) => laneCost(m, l)));
  const out: Placement[] = [];
  const slots: (Scored | null)[] = [null, null, null, null, null];
  const scores = [0, 0, 0, 0, 0];
  const walk = (i: number, sum: number, c: number) => {
    if (i === members.length) {
      out.push({ slots: [...slots], scores: [...scores], avg: sum / Math.max(members.length, 1), cost: c });
      return;
    }
    for (let l = 0; l < 5; l++) {
      const only = fixed[members[i].id];
      if (slots[l] || (only && only !== LANES[l])) continue;
      slots[l] = members[i]; scores[l] = score[i][l];
      walk(i + 1, sum + score[i][l], c + cost[i][l]);
      slots[l] = null; scores[l] = 0;
    }
  };
  walk(0, 0, 0);
  return out;
}
const toSlots = (p: Placement): Slots => Object.fromEntries(LANES.map((l, i) => [l, p.slots[i]?.id ?? null])) as Slots;

/**
 * 팀 나누기 + 라인 배정을 한 번에 본다. 밸런스가 먼저, 라인 선호는 그다음.
 * 1) 나눌 수 있는 모든 경우 × 두 팀의 모든 라인 배치를 비교 (10명이면 126 × 120 × 120)
 *    불균형 = 두 팀 실력 차이(5명 합, 단계) + 맞라인 격차
 * 2) 불균형이 가장 작은 안과 BALANCE_TOLERANCE 이내면 '비슷한 안'으로 보고 (평균 0.5단계 = 예상 승률 52.4%)
 * 3) 그중 라인 선호를 가장 잘 지킨 안에서 무작위로 하나 — 「다시 짜기」마다 다른 안이 나오게
 */
const BALANCE_TOLERANCE = 2.5;
const COST_TOLERANCE = 1;
const LANE_GAP_FREE = 2; // 맞라인 격차는 2단계까지 봐준다
const LANE_GAP_WEIGHT = [0.25, 0.35, 0.25, 0.25, 0.25]; // 정글 격차가 승패에 가장 크게 이어졌다
export function buildLineup(scored: Scored[], rules: Rules = NO_RULES, avoid: string[] = []): { A: Slots; B: Slots } | { problem: string } {
  const n = scored.length;
  const sizeA = Math.ceil(n / 2);
  const nameOf = new Map(scored.map((m) => [m.id, m.name]));
  const problem = ruleProblem(nameOf, rules);
  if (problem) return { problem };
  const pairs = rules.pairs.filter((p) => nameOf.has(p.a) && nameOf.has(p.b));

  const collect = (avoidKeys: string[] = []) => {
    const splits: [Placement[], Placement[]][] = [];
    const add = (chosen: number[]) => {
      const a = scored.filter((_, i) => chosen.includes(i));
      const b = scored.filter((_, i) => !chosen.includes(i));
      const inA = new Set(a.map((m) => m.id));
      if (pairs.some((p) => (inA.has(p.a) === inA.has(p.b)) !== (p.kind === 'same'))) return;
      if (avoidKeys.length > 0 && avoidKeys.includes(splitKey(a.map((m) => m.id), b.map((m) => m.id)))) return;
      splits.push([placements(a, rules.lanes), placements(b, rules.lanes)]);
    };
    const pick = (start: number, chosen: number[]) => {
      if (chosen.length === sizeA) { add(chosen); return; }
      for (let i = start; i < n; i++) { chosen.push(i); pick(i + 1, chosen); chosen.pop(); }
    };
    // 인원이 같으면 0번을 한쪽에 고정해 좌우만 바뀐 같은 안을 두 번 세지 않는다
    if (n % 2 === 0) pick(1, [0]); else pick(0, []);
    return splits.filter(([a, b]) => a.length > 0 && b.length > 0);
  };
  let splits = collect(avoid);
  // 다른 편성이 하나도 없을 때만 같은 편성을 허용한다
  if (splits.length === 0 && avoid.length > 0) splits = collect();
  if (splits.length === 0) return { problem: '고정 조건을 모두 지키는 편성이 없어요. 조건을 하나 빼 주세요.' };

  const unfair = (a: Placement, b: Placement) => {
    let v = Math.abs(a.avg - b.avg) * 5;
    for (let l = 0; l < 5; l++) {
      if (!a.slots[l] || !b.slots[l]) continue;
      const gap = Math.abs(a.scores[l] - b.scores[l]) - LANE_GAP_FREE;
      if (gap > 0) v += gap * LANE_GAP_WEIGHT[l];
    }
    return v;
  };
  // 같은 결과를 세 번 훑는다: 최소 불균형 → 그 근처의 최소 라인 선호 → 남은 안에서 무작위
  let min = Infinity;
  for (const [pa, pb] of splits) for (const a of pa) for (const b of pb) min = Math.min(min, unfair(a, b));
  const limit = min + BALANCE_TOLERANCE;
  let minCost = Infinity;
  for (const [pa, pb] of splits) for (const a of pa) for (const b of pb) {
    if (a.cost + b.cost < minCost && unfair(a, b) <= limit) minCost = a.cost + b.cost;
  }
  let chosen: [Placement, Placement] | null = null;
  let seen = 0;
  for (const [pa, pb] of splits) for (const a of pa) for (const b of pb) {
    if (a.cost + b.cost <= minCost + COST_TOLERANCE && unfair(a, b) <= limit && Math.random() * ++seen < 1) chosen = [a, b];
  }
  const [a, b] = chosen!;
  return Math.random() < 0.5 ? { A: toSlots(b), B: toSlots(a) } : { A: toSlots(a), B: toSlots(b) };
}

// ---------------------------------------------------------------- 편성 다루기

export const slotIds = (s: Slots): number[] => LANES.flatMap((l) => (s[l] != null ? [s[l]!] : []));
export const playerIds = (t: Teams): number[] => [...slotIds(t.A), ...slotIds(t.B)];

/** 좌우·라인과 상관없이 '누구와 누가 한 팀인지' */
export function splitKey(a: number[], b: number[]): string {
  const k = (xs: number[]) => [...xs].sort((x, y) => x - y).join(',');
  return [k(a), k(b)].sort().join('|');
}

/** 자리 이름: 'A-TOP' = 블루 탑, 'W-12' = 대기 중인 12번 회원 */
export type Spot = string;
export const slotSpot = (side: Side, lane: Lane): Spot => `${side}-${lane}`;
export const benchSpot = (id: number): Spot => `W-${id}`;
export function memberAt(t: Teams, spot: Spot): number | null {
  const [side, rest] = spot.split('-');
  if (side === 'W') return t.bench.includes(Number(rest)) ? Number(rest) : null;
  return t[side as Side][rest as Lane];
}

/** 두 자리를 맞바꾼다. 빈 자리로 옮기기·대기자와 바꾸기 포함 */
export function swapSpots<T extends Teams>(t: T, x: Spot, y: Spot): T {
  const mx = memberAt(t, x), my = memberAt(t, y);
  const next: T = { ...t, A: { ...t.A }, B: { ...t.B }, bench: [...t.bench] };
  const put = (spot: Spot, from: number | null, to: number | null) => {
    const [side, rest] = spot.split('-');
    if (side !== 'W') { next[side as Side][rest as Lane] = to; return; }
    const i = next.bench.indexOf(from!);
    if (to == null) next.bench.splice(i, 1);
    else next.bench[i] = to;
  };
  put(x, mx, my);
  put(y, my, mx);
  return next;
}

/** 짠 뒤 선택이 바뀌었는지 */
export function diffFrom(t: Teams, selected: number[]): { removed: number[]; added: number[] } {
  const people = [...playerIds(t), ...t.bench];
  return {
    removed: people.filter((id) => !selected.includes(id)),
    added: selected.filter((id) => !people.includes(id)),
  };
}

/** 나머지는 그대로 두고 빠진 자리에만 새 사람을 넣는다. 새 사람이 모자라면 대기자가 들어간다 */
export function fillChanged<T extends Teams>(t: T, selected: number[], scored: Map<number, Scored>, rules: Rules): T {
  const { added } = diffFrom(t, selected);
  const next: T = { ...t, A: { ...t.A }, B: { ...t.B }, bench: t.bench.filter((id) => selected.includes(id)) };
  type Seat = { side: Side; lane: Lane; left: boolean };
  let seats: Seat[] = [];
  for (const side of ['A', 'B'] as const) for (const lane of LANES) {
    const id = next[side][lane];
    const left = id != null && !selected.includes(id);
    if (left) next[side][lane] = null;
    if (next[side][lane] == null) seats.push({ side, lane, left });
  }
  // 비워진 자리부터, 사람마다 가장 잘 맞는 라인으로. 원래 비어 있던 자리는 인원이 적은 팀부터
  const cost = (id: number, s: Seat) =>
    (s.left ? 0 : 1000) + (s.left ? 0 : slotIds(next[s.side]).length * 100) +
    (rules.lanes[id] && rules.lanes[id] !== s.lane ? 50 : 0) + laneCost(scored.get(id)!, s.lane);
  const queue = [...added, ...next.bench].filter((id) => scored.has(id));
  while (seats.length > 0 && queue.length > 0) {
    // 새 사람(앞쪽)부터 빠진 자리 수만큼만 본다 — 그 안에서 라인이 가장 잘 맞는 짝부터
    const people = queue.slice(0, Math.max(seats.filter((s) => s.left).length, 1));
    const best = people.flatMap((id) => seats.map((s) => ({ id, s, c: cost(id, s) }))).reduce((a, b) => (b.c < a.c ? b : a));
    next[best.s.side][best.s.lane] = best.id;
    seats = seats.filter((s) => s !== best.s);
    queue.splice(queue.indexOf(best.id), 1);
  }
  next.bench = [...next.bench, ...added].filter((id) => queue.includes(id));
  return next;
}

// ---------------------------------------------------------------- 고정 조건

const join = (names: (string | undefined)[]) => names.join('·');

/** 애초에 지킬 수 없는 조건이면 이유를 돌려준다 (names = 이번 판에 뛰는 사람) */
export function ruleProblem(names: Map<number, string>, rules: Rules): string | null {
  const size = Math.ceil(names.size / 2);
  for (const lane of LANES) {
    const ids = [...names.keys()].filter((id) => rules.lanes[id] === lane);
    if (ids.length > 2) return `${LANE_KR[lane]} 고정이 ${ids.length}명(${join(ids.map((i) => names.get(i)))})이에요. 한 라인에는 두 명까지만 설 수 있어요.`;
  }
  const pairs = rules.pairs.filter((p) => names.has(p.a) && names.has(p.b));
  const group = new Map([...names.keys()].map((id) => [id, id]));
  const root = (id: number): number => (group.get(id) === id ? id : root(group.get(id)!));
  for (const p of pairs) if (p.kind === 'same') group.set(root(p.a), root(p.b));
  const label = (p: PairRule) => `${names.get(p.a)}·${names.get(p.b)}`;
  for (const p of pairs) {
    if (p.kind === 'diff' && root(p.a) === root(p.b)) return `${label(p)}: 같은 팀으로도, 다른 팀으로도 묶여 있어요.`;
  }
  for (const r of new Set([...names.keys()].map(root))) {
    const ids = [...names.keys()].filter((id) => root(id) === r);
    if (ids.length > size) return `${join(ids.map((i) => names.get(i)))} ${ids.length}명을 같은 팀으로 묶었는데 한 팀은 ${size}명까지예요.`;
    for (const lane of LANES) {
      const same = ids.filter((id) => rules.lanes[id] === lane);
      if (same.length > 1) return `${join(same.map((i) => names.get(i)))}: 같은 팀인데 둘 다 ${LANE_KR[lane]} 고정이에요.`;
    }
  }
  for (const p of pairs) {
    // 서로 다른 팀이 홀수로 맞물리면(가-나, 나-다, 다-가) 두 팀으로 나눌 수 없다
    if (p.kind !== 'diff') continue;
    const side = new Map<number, number>([[root(p.a), 0]]);
    const todo = [root(p.a)];
    while (todo.length) {
      const cur = todo.pop()!;
      for (const q of pairs.filter((x) => x.kind === 'diff')) {
        const [qa, qb] = [root(q.a), root(q.b)];
        const other = qa === cur ? qb : qb === cur ? qa : null;
        if (other == null) continue;
        if (side.get(other) === side.get(cur)) return `${label(q)}: 「다른 팀」 조건이 서로 엇갈려 두 팀으로 나눌 수 없어요.`;
        if (!side.has(other)) { side.set(other, 1 - side.get(cur)!); todo.push(other); }
      }
    }
  }
  return null;
}

/** 손으로 자리를 바꾼 뒤 어긋난 고정 조건 */
export function brokenRules(t: Teams, rules: Rules, nameOf: (id: number) => string): string[] {
  const out: string[] = [];
  const where = new Map<number, { side: Side; lane: Lane }>();
  for (const side of ['A', 'B'] as const) for (const lane of LANES) if (t[side][lane] != null) where.set(t[side][lane]!, { side, lane });
  for (const [id, at] of where) {
    const lane = rules.lanes[id];
    if (lane && lane !== at.lane) out.push(`${nameOf(id)} ${LANE_KR[lane]} 고정`);
  }
  for (const p of rules.pairs) {
    const a = where.get(p.a), b = where.get(p.b);
    if (a && b && (a.side === b.side) !== (p.kind === 'same')) out.push(`${nameOf(p.a)}·${nameOf(p.b)} ${p.kind === 'same' ? '같은 팀' : '다른 팀'}`);
  }
  return out;
}

// ---------------------------------------------------------------- 다음 판

/**
 * 다음 판 명단 순서(앞 10명이 뛴다): 지난 판에 쉰 사람 → 적게 뛴 사람 → 최근에 쉰 사람 → 명단 순.
 * 뽑힌 사람끼리·쉬는 사람끼리는 원래 명단 순서를 지킨다.
 */
export function nextOrder(selected: number[], rounds: Teams[]): number[] {
  const last = rounds[rounds.length - 1];
  const played = (id: number) => rounds.filter((r) => playerIds(r).includes(id)).length;
  const waited = (id: number) => (last?.bench.includes(id) ? 0 : 1);
  // 똑같이 뛰었으면 쉰 지 오래된 사람이 쉰다 (방금 쉰 사람이 또 쉬지 않게)
  const rested = (id: number) => rounds.map((r) => r.bench.includes(id)).lastIndexOf(true);
  const rank = [...selected].sort((a, b) => waited(a) - waited(b) || played(a) - played(b) || rested(b) - rested(a) || selected.indexOf(a) - selected.indexOf(b));
  const on = new Set(rank.slice(0, TEAM_MAX));
  return [...selected.filter((id) => on.has(id)), ...selected.filter((id) => !on.has(id))];
}

/** 카톡에 붙여 넣을 글 */
export function shareText(t: Teams, title: string, nameOf: (id: number) => string): string {
  const team = (s: Slots) => LANES.flatMap((l) => (s[l] != null ? [`${LANE_KR[l]} ${nameOf(s[l]!)}`] : [])).join('\n');
  return [
    `[롤부기 내전] ${title}`,
    `\n🔵 블루\n${team(t.A)}`,
    `\n🔴 레드\n${team(t.B)}`,
    t.bench.length > 0 && `\n대기: ${t.bench.map(nameOf).join(', ')}`,
  ].filter(Boolean).join('\n');
}
