// 리그전 순수 계산 — 화면과 떼어 놓아 경매·드래프트·대진표 규칙을 한곳에서 본다
// 서버에는 LeagueData 한 덩어리로 저장한다 (api: lolbugi/leagues/:id)

export type Player = {
  id: string;           // m12 (회원) · g3k9x (비회원)
  memberId?: number;
  name: string;
  lane?: string | null; // 주 라인 (회원 정보)
  tier?: string | null; // 내부티어 → 현재 티어
};
export type Team = { id: string; name: string; captain: string | null };

export type AuctionLog = { kind: 'sold' | 'pass' | 'assign'; player: string; team?: string; price?: number; at: number };
export type Auction = {
  queue: string[];         // 아직 안 나온 선수 (앞이 다음)
  current: string | null;  // 지금 경매 중인 선수
  bid: { team: string; amount: number } | null;
  unsold: string[];        // 유찰 — 줄이 끝나면 다시 경매하거나 배정
  log: AuctionLog[];
  started: boolean;
};
export type Draft = { order: string[]; snake: boolean; picks: string[]; started: boolean };

// winner: 팀 id · 'draw'(승점제 무승부) · null(아직)
export type Match = { id: string; a: string | null; b: string | null; winner: string | null; sa?: number | null; sb?: number | null };
export type Format = 'league' | 'points' | 'cup';
export type Points = { win: number; draw: number; loss: number };
export type Bracket = {
  title: string;
  format: Format;
  double: boolean;          // 풀리그·승점제 2회전
  points: Points;           // 승점제 점수
  teams: string[];          // 참가 팀 (토너먼트는 이 순서가 시드)
  rounds: Partial<Record<Format, Match[][]>>; // 형식마다 따로 — 바꿔 봐도 앞 결과가 남는다
};
export const DRAW = 'draw';
export const emptyBracket = (): Bracket => ({ title: '', format: 'cup', double: false, points: { win: 3, draw: 1, loss: 0 }, teams: [], rounds: {} });

type Snapshot = { assign: Record<string, string>; prices: Record<string, number>; auction: Auction; draft: Draft };

export type LeagueData = {
  v: 1;
  players: Player[];
  teams: Team[];
  teamSize: number;                 // 팀장 포함
  points: number;                   // 경매 시작 포인트
  step: number;                     // 최소 입찰 단위
  timer: number;                    // 경매 표시용 초 (0 = 끔)
  assign: Record<string, string>;   // 선수 → 팀 (팀장은 빼고)
  prices: Record<string, number>;   // 선수 → 낙찰가
  auction: Auction;
  draft: Draft;
  bracket: Bracket;
  undo: Snapshot[];                 // 경매·드래프트 되돌리기
};

const UNDO_MAX = 15;

export const emptyAuction = (): Auction => ({ queue: [], current: null, bid: null, unsold: [], log: [], started: false });
export const emptyDraft = (order: string[] = []): Draft => ({ order, snake: true, picks: [], started: false });

export function emptyData(): LeagueData {
  return {
    v: 1, players: [], teams: makeTeams([], 2), teamSize: 5, points: 1000, step: 10, timer: 0,
    assign: {}, prices: {}, auction: emptyAuction(), draft: emptyDraft(), bracket: emptyBracket(), undo: [],
  };
}

export const uid = () => Math.random().toString(36).slice(2, 8);

export function makeTeams(prev: Team[], n: number): Team[] {
  return Array.from({ length: n }, (_, i) => prev[i] ?? { id: `t${uid()}`, name: `${i + 1}팀`, captain: null });
}

/** 서버에서 받은 값 — 빠진 칸은 기본값으로 (예전 모양·깨진 값에도 화면이 죽지 않게) */
export function normalize(raw: unknown): LeagueData {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Partial<LeagueData>;
  const base = emptyData();
  const out: LeagueData = {
    ...base, ...d, v: 1,
    players: Array.isArray(d.players) ? d.players : [],
    teams: Array.isArray(d.teams) && d.teams.length ? d.teams : base.teams,
    assign: d.assign ?? {}, prices: d.prices ?? {},
    auction: { ...emptyAuction(), ...(d.auction ?? {}) },
    draft: { ...emptyDraft(), ...(d.draft ?? {}) },
    bracket: (() => {
      const b = { ...emptyBracket(), ...(d.bracket && 'format' in d.bracket ? d.bracket : {}) };
      return { ...b, rounds: b.rounds && !Array.isArray(b.rounds) && typeof b.rounds === 'object' ? b.rounds : {} };
    })(),
    undo: Array.isArray(d.undo) ? d.undo : [],
  };
  return out;
}

export function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── 팀 구성 ───────────────────────────────────────────────

export const captainIds = (d: LeagueData) => new Set(d.teams.map((t) => t.captain).filter((x): x is string => !!x));

/** 팀 명단 — 팀장이 맨 앞 */
export function roster(d: LeagueData, teamId: string): string[] {
  const t = d.teams.find((x) => x.id === teamId);
  const rest = d.players.filter((p) => d.assign[p.id] === teamId).map((p) => p.id);
  return t?.captain ? [t.captain, ...rest] : rest;
}

export const isFull = (d: LeagueData, teamId: string) => roster(d, teamId).length >= d.teamSize;
export const emptySlots = (d: LeagueData, teamId: string) => Math.max(0, d.teamSize - roster(d, teamId).length);

/** 아직 팀이 없는 선수 (팀장 제외) */
export function freePlayers(d: LeagueData): string[] {
  const caps = captainIds(d);
  return d.players.filter((p) => !caps.has(p.id) && !d.assign[p.id]).map((p) => p.id);
}

export function teamOf(d: LeagueData, playerId: string): string | null {
  const cap = d.teams.find((t) => t.captain === playerId);
  return cap ? cap.id : d.assign[playerId] ?? null;
}

/** 팀장을 바꾸면 그 선수는 다른 팀 배정·낙찰가에서 뺀다 */
export function setCaptain(d: LeagueData, teamId: string, playerId: string | null): LeagueData {
  const teams = d.teams.map((t) => {
    if (t.id === teamId) return { ...t, captain: playerId };
    return playerId && t.captain === playerId ? { ...t, captain: null } : t;
  });
  const assign = { ...d.assign }, prices = { ...d.prices };
  if (playerId) { delete assign[playerId]; delete prices[playerId]; }
  return { ...d, teams, assign, prices };
}

/** 팀 구성을 처음으로 (팀장만 남긴다) */
export function resetRosters(d: LeagueData): LeagueData {
  return { ...d, assign: {}, prices: {}, auction: emptyAuction(), draft: { ...emptyDraft(d.draft.order), snake: d.draft.snake }, undo: [] };
}

function snap(d: LeagueData): LeagueData {
  const s: Snapshot = { assign: d.assign, prices: d.prices, auction: d.auction, draft: d.draft };
  return { ...d, undo: [...d.undo, s].slice(-UNDO_MAX) };
}

export function undo(d: LeagueData): LeagueData {
  const last = d.undo[d.undo.length - 1];
  if (!last) return d;
  return { ...d, ...last, undo: d.undo.slice(0, -1) };
}

// ── 경매 ─────────────────────────────────────────────────

export const spent = (d: LeagueData, teamId: string) =>
  Object.entries(d.prices).reduce((s, [pid, price]) => s + (d.assign[pid] === teamId ? price : 0), 0);
export const left = (d: LeagueData, teamId: string) => d.points - spent(d, teamId);

/** 이 팀이 부를 수 있는 최고가 — 이번 선수 뒤 남은 빈자리마다 최소 단위는 남겨야 한다 */
export function maxBid(d: LeagueData, teamId: string): number {
  const slots = emptySlots(d, teamId);
  if (slots <= 0) return 0;
  return Math.max(0, left(d, teamId) - (slots - 1) * d.step);
}

/** 이 팀이 지금 amount 를 부를 수 있는지 — 안 되면 이유 */
export function bidBlock(d: LeagueData, teamId: string, amount: number): string | null {
  if (!d.auction.current) return '경매 중인 선수가 없습니다';
  if (isFull(d, teamId)) return '팀이 다 찼습니다';
  if (d.auction.bid?.team === teamId) return '이미 최고가입니다';
  const now = d.auction.bid?.amount ?? 0;
  if (amount <= now) return `${now}보다 높아야 합니다`;
  if (amount % d.step !== 0) return `${d.step} 단위로 부릅니다`;
  if (amount > maxBid(d, teamId)) return `최대 ${maxBid(d, teamId)}까지 (빈자리 몫을 남겨야 함)`;
  return null;
}

export function bid(d: LeagueData, teamId: string, amount: number): LeagueData {
  if (bidBlock(d, teamId, amount)) return d;
  return { ...snap(d), auction: { ...d.auction, bid: { team: teamId, amount } } };
}

/** 경매 시작 — 남은 선수를 무작위(또는 목록 순서)로 줄 세운다 */
export function startAuction(d: LeagueData, random: boolean): LeagueData {
  const free = freePlayers(d);
  const queue = random ? shuffle(free) : free;
  return { ...snap(d), auction: { ...emptyAuction(), started: true, current: queue[0] ?? null, queue: queue.slice(1) } };
}

function nextUp(a: Auction): Auction {
  return { ...a, bid: null, current: a.queue[0] ?? null, queue: a.queue.slice(1) };
}

export function sell(d: LeagueData): LeagueData {
  const a = d.auction;
  if (!a.current || !a.bid) return d;
  const s = snap(d);
  return {
    ...s,
    assign: { ...d.assign, [a.current]: a.bid.team },
    prices: { ...d.prices, [a.current]: a.bid.amount },
    auction: nextUp({ ...a, log: [...a.log, { kind: 'sold', player: a.current, team: a.bid.team, price: a.bid.amount, at: Date.now() }] }),
  };
}

/** 유찰 — 뒤로 보내고, 줄이 끝나면 다시 경매하거나 배정한다 */
export function pass(d: LeagueData): LeagueData {
  const a = d.auction;
  if (!a.current) return d;
  return {
    ...snap(d),
    auction: nextUp({ ...a, unsold: [...a.unsold, a.current], log: [...a.log, { kind: 'pass', player: a.current, at: Date.now() }] }),
  };
}

/** 유찰된 선수로 한 바퀴 더 */
export function rerunUnsold(d: LeagueData, random: boolean): LeagueData {
  const list = d.auction.unsold.filter((p) => !teamOf(d, p));
  const queue = random ? shuffle(list) : list;
  return { ...snap(d), auction: { ...d.auction, unsold: [], current: queue[0] ?? null, queue: queue.slice(1), bid: null } };
}

/** 유찰 선수를 골라 배정 (0 포인트) */
export function assignFree(d: LeagueData, playerId: string, teamId: string): LeagueData {
  if (isFull(d, teamId) || teamOf(d, playerId)) return d;
  const s = snap(d);
  return {
    ...s,
    assign: { ...d.assign, [playerId]: teamId },
    prices: { ...d.prices, [playerId]: 0 },
    auction: {
      ...d.auction,
      unsold: d.auction.unsold.filter((x) => x !== playerId),
      log: [...d.auction.log, { kind: 'assign', player: playerId, team: teamId, price: 0, at: Date.now() }],
    },
  };
}

/** 유찰 선수를 빈자리 있는 팀에 무작위로 */
export function assignRandom(d: LeagueData): LeagueData {
  let out = snap(d);
  const undoKeep = out.undo;
  for (const pid of shuffle(d.auction.unsold)) {
    const open = d.teams.filter((t) => !isFull(out, t.id));
    if (!open.length) break;
    // 빈자리가 많은 팀부터 채운다
    const most = Math.max(...open.map((t) => emptySlots(out, t.id)));
    const pick = shuffle(open.filter((t) => emptySlots(out, t.id) === most))[0];
    out = {
      ...out,
      assign: { ...out.assign, [pid]: pick.id },
      prices: { ...out.prices, [pid]: 0 },
      auction: {
        ...out.auction,
        unsold: out.auction.unsold.filter((x) => x !== pid),
        log: [...out.auction.log, { kind: 'assign', player: pid, team: pick.id, price: 0, at: Date.now() }],
      },
    };
  }
  return { ...out, undo: undoKeep };
}

// ── 드래프트 ──────────────────────────────────────────────

/** 드래프트 순서대로 지명 차례를 늘어놓는다 — 다 찬 팀은 건너뛴다 */
export function onClock(d: LeagueData): string | null {
  const order = d.draft.order.filter((id) => d.teams.some((t) => t.id === id));
  if (!order.length || !freePlayers(d).length) return null;
  // 지명 전 인원(팀장 + 드래프트 전에 배정된 사람)에서 시작해 지명 순서를 그대로 따라간다
  const picked = new Set(d.draft.picks);
  const count: Record<string, number> = {};
  for (const t of d.teams) count[t.id] = roster(d, t.id).filter((p) => !picked.has(p)).length;
  let made = 0;
  for (let round = 0; round < 1000; round++) {
    const seq = d.draft.snake && round % 2 === 1 ? [...order].reverse() : order;
    let any = false;
    for (const t of seq) {
      if (count[t] >= d.teamSize) continue;
      any = true;
      if (made === d.draft.picks.length) return t;
      count[t]++; made++;
    }
    if (!any) return null;
  }
  return null;
}

export function startDraft(d: LeagueData, order: string[]): LeagueData {
  return { ...snap(d), draft: { ...d.draft, order, picks: [], started: true } };
}

export function pick(d: LeagueData, playerId: string): LeagueData {
  const team = onClock(d);
  if (!team || teamOf(d, playerId)) return d;
  const s = snap(d);
  return { ...s, assign: { ...d.assign, [playerId]: team }, draft: { ...d.draft, picks: [...d.draft.picks, playerId] } };
}

// ── 대진표 ───────────────────────────────────────────────

/** 풀리그 일정 — 원형 돌리기(한 팀 고정, 나머지 회전). 홀수면 쉬는 팀이 생긴다 */
export function roundRobin(teamIds: string[], double: boolean): Match[][] {
  const ids: (string | null)[] = [...teamIds];
  if (ids.length % 2) ids.push(null);
  const n = ids.length, rounds: Match[][] = [];
  let arr = [...ids];
  for (let r = 0; r < n - 1; r++) {
    const ms: Match[] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      if (a && b) ms.push({ id: `m${uid()}`, a: r % 2 ? b : a, b: r % 2 ? a : b, winner: null });
    }
    rounds.push(ms);
    arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
  }
  if (!double) return rounds;
  // 2회전은 진영을 바꿔 한 번 더
  return [...rounds, ...rounds.map((ms) => ms.map((m) => ({ id: `m${uid()}`, a: m.b, b: m.a, winner: null })))];
}

export type Standing = { team: string; played: number; win: number; draw: number; loss: number; points: number; setFor: number; setAgainst: number };

/** 순위표 — 풀리그는 승수, 승점제는 승점이 먼저. 같으면 세트 득실 → 세트 득점 */
export function standings(teamIds: string[], rounds: Match[][], pts: Points | null): Standing[] {
  const map = new Map(teamIds.map((t) => [t, { team: t, played: 0, win: 0, draw: 0, loss: 0, points: 0, setFor: 0, setAgainst: 0 }]));
  for (const m of rounds.flat()) {
    if (!m.winner || !m.a || !m.b) continue;
    const A = map.get(m.a), B = map.get(m.b);
    if (!A || !B) continue;
    A.played++; B.played++;
    if (m.winner === DRAW) { A.draw++; B.draw++; }
    else if (m.winner === m.a) { A.win++; B.loss++; } else { B.win++; A.loss++; }
    // 세트 점수를 안 적었으면 이긴 쪽 1:0 으로 본다
    const sa = m.sa ?? (m.winner === m.a ? 1 : 0), sb = m.sb ?? (m.winner === m.b ? 1 : 0);
    A.setFor += sa; A.setAgainst += sb; B.setFor += sb; B.setAgainst += sa;
  }
  const list = [...map.values()].map((x) => ({ ...x, points: pts ? x.win * pts.win + x.draw * pts.draw + x.loss * pts.loss : x.win }));
  return list.sort((x, y) => y.points - x.points || y.win - x.win || (y.setFor - y.setAgainst) - (x.setFor - x.setAgainst) || y.setFor - x.setFor);
}

/** 대진 만들기 — 형식에 맞춰 */
export function buildRounds(b: Bracket): Match[][] {
  if (b.format === 'cup') return makeCup(b.teams).rounds;
  return roundRobin(b.teams, b.double);
}

/** 토너먼트 라운드 이름 */
export const roundName = (r: number, total: number) => {
  const left = total - r;
  if (left === 1) return '결승';
  if (left === 2) return '4강';
  return `${2 ** left}강`;
};

/** 시드 자리 — 1번 시드와 마지막 시드가 붙고, 위 시드일수록 부전승을 받는다 */
function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

export function makeCup(seeds: string[]): { rounds: Match[][] } {
  let size = 2;
  while (size < seeds.length) size *= 2;
  const order = seedOrder(size);
  const first: Match[] = [];
  for (let i = 0; i < size; i += 2) {
    first.push({ id: `c${uid()}`, a: seeds[order[i] - 1] ?? null, b: seeds[order[i + 1] - 1] ?? null, winner: null });
  }
  const rounds: Match[][] = [first];
  for (let n = size / 4; n >= 1; n /= 2) rounds.push(Array.from({ length: n }, () => ({ id: `c${uid()}`, a: null, b: null, winner: null })));
  return { rounds: advance(rounds) };
}

/** 승자를 다음 판으로 올린다 — 앞 판 결과가 바뀌면 뒤 판의 맞지 않는 결과는 지운다 */
export function advance(rounds: Match[][]): Match[][] {
  const out = rounds.map((r) => r.map((m) => ({ ...m })));
  out.forEach((ms, r) => ms.forEach((m, j) => {
    if (r > 0) {
      m.a = out[r - 1][2 * j].winner;
      m.b = out[r - 1][2 * j + 1].winner;
    }
    // 부전승: 한쪽만 있으면 바로 올라간다 (시드 배치상 첫 판에만 생긴다)
    if (r === 0 && (!m.a || !m.b)) m.winner = m.a ?? m.b ?? null;
    else if (m.winner && m.winner !== m.a && m.winner !== m.b) { m.winner = null; m.sa = null; m.sb = null; }
  }));
  return out;
}

/** 부전승 판 (결과를 고를 수 없다) */
export const isBye = (m: Match) => !m.a || !m.b;

export function setResult(rounds: Match[][], matchId: string, winner: string | null, sa?: number | null, sb?: number | null): Match[][] {
  return rounds.map((r) => r.map((m) => (m.id === matchId ? { ...m, winner, sa: sa ?? null, sb: sb ?? null } : m)));
}

/** 세트 점수를 적으면 승자는 점수로 정한다 (같으면 무승부를 허용할 때만 무승부) */
export function scoreWinner(m: Match, sa: number | null, sb: number | null, allowDraw: boolean): string | null {
  if (sa == null || sb == null) return m.winner;
  if (sa === sb) return allowDraw ? DRAW : m.winner;
  return sa > sb ? m.a : m.b;
}
