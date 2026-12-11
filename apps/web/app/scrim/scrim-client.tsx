'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  DndContext, PointerSensor, TouchSensor, KeyboardSensor,
  useSensor, useSensors, useDraggable, useDroppable,
  DragOverlay, pointerWithin,
  type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import {
  Shuffle, RotateCcw, Search, Users, ClipboardPaste, AlertTriangle, Plus, X,
  Sword, Trees, Target, Crosshair, ShieldCheck, Handshake, Swords, Check, Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { tierRank, normalizeTier } from '@/lib/lol';
import { TierChip, Panel, PageHeader, Chip } from './ui';

export type ScrimMember = {
  id: number;
  name: string;
  mainLane: string | null;
  subLane: string | null;
  currentTier: string | null;
  internalTier: { internalTier: string } | null;
};

type LaneScore = { score: number; games: number; fit: 'main' | 'sub' | 'off'; laneGames: number; laneWinRate: number; csDiff: number };
type Scored = ScrimMember & { score: number; tierDisplay: string; laneFirst: string; games: number; lanes?: Record<string, LaneScore> };
// 서버가 주는 팀 짜기 기준 점수 — 예상 승률과 같은 값 (티어 1단계 = 1)
type TeamRating = { memberId: number; score: number; tier: string; games: number; source: string; lanes: Record<string, LaneScore> };

type Lane = 'TOP' | 'JUNGLE' | 'MID' | 'BOT' | 'SUPPORT';
type Side = 'A' | 'B';
type Team = Record<Lane, Scored | null>;
type Lineup = { A: Team; B: Team };

const LANES: Lane[] = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'];
const LANE_KR: Record<Lane, string> = { TOP: '탑', JUNGLE: '정글', MID: '미드', BOT: '원딜', SUPPORT: '서폿' };
const KR_TO_LANE: Record<string, Lane> = { '탑': 'TOP', '정글': 'JUNGLE', '미드': 'MID', '원딜': 'BOT', '서폿': 'SUPPORT' };
const LANE_ICONS: Record<Lane, typeof Users> = {
  TOP: Sword,
  JUNGLE: Trees,
  MID: Target,
  BOT: Crosshair,
  SUPPORT: ShieldCheck,
};

function lanesOf(m: ScrimMember): string[] {
  return [m.mainLane, m.subLane].flatMap((s) => (s ?? '').split(',')).map((s) => s.trim()).filter(Boolean);
}

function toScored(m: ScrimMember, r?: TeamRating): Scored {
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
function placements(members: Scored[]): Placement[] {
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
      if (slots[l]) continue;
      slots[l] = members[i]; scores[l] = score[i][l];
      walk(i + 1, sum + score[i][l], c + cost[i][l]);
      slots[l] = null; scores[l] = 0;
    }
  };
  walk(0, 0, 0);
  return out;
}
const toTeam = (p: Placement): Team =>
  ({ TOP: p.slots[0], JUNGLE: p.slots[1], MID: p.slots[2], BOT: p.slots[3], SUPPORT: p.slots[4] });
// 라인 선호만 보고 놓기 — 11명 이상일 때
function bestLanes(team: Scored[]): Team {
  return toTeam(placements(team).reduce((a, b) => (b.cost < a.cost ? b : a)));
}

// 예전 방식(티어만 번갈아 나눔) — 11명 이상일 때만 쓴다
function splitBySum(scored: Scored[]): [Scored[], Scored[]] {
  const sorted = [...scored].sort((a, b) => b.score - a.score || Math.random() - 0.5);
  const capA = Math.ceil(scored.length / 2);
  const A: Scored[] = [], B: Scored[] = [];
  let sa = 0, sb = 0;
  for (const m of sorted) {
    if (A.length < capA && (sa <= sb || B.length >= scored.length - capA)) { A.push(m); sa += m.score; }
    else { B.push(m); sb += m.score; }
  }
  return [A, B];
}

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
function buildLineup(scored: Scored[]): Lineup {
  if (scored.length > 10) {
    const [A, B] = splitBySum(scored);
    return { A: bestLanes(A.slice(0, 5)), B: bestLanes(B.slice(0, 5)) };
  }
  const n = scored.length;
  const sizeA = Math.ceil(n / 2);
  const splits: [Placement[], Placement[]][] = [];
  const pick = (start: number, chosen: number[]) => {
    if (chosen.length === sizeA) {
      splits.push([
        placements(scored.filter((_, i) => chosen.includes(i))),
        placements(scored.filter((_, i) => !chosen.includes(i))),
      ]);
      return;
    }
    for (let i = start; i < n; i++) { chosen.push(i); pick(i + 1, chosen); chosen.pop(); }
  };
  // 인원이 같으면 0번을 한쪽에 고정해 좌우만 바뀐 같은 안을 두 번 세지 않는다
  if (n % 2 === 0) pick(1, [0]); else pick(0, []);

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
  return Math.random() < 0.5 ? { A: toTeam(b), B: toTeam(a) } : { A: toTeam(a), B: toTeam(b) };
}

function teamStat(team: Team) {
  const members = Object.values(team).filter((m): m is Scored => m !== null);
  const total = members.reduce((s, m) => s + m.score, 0);
  const count = members.length;
  return { total, count, avg: count > 0 ? total / count : 0 };
}

function parseRecruitNames(text: string): string[] {
  const names = new Set<string>();
  for (const line of text.split('\n')) {
    const matches = line.matchAll(/@([^\s/#]+)/g);
    for (const m of matches) {
      const name = m[1].trim();
      if (name) names.add(name);
    }
  }
  return Array.from(names);
}

function matchMembers(names: string[], members: ScrimMember[]): { matched: ScrimMember[]; unmatched: string[] } {
  const matched: ScrimMember[] = [];
  const matchedIds = new Set<number>();
  const unmatched: string[] = [];
  for (const name of names) {
    const cleaned = name.replace(/\s+/g, '');
    const found = members.find((m) => {
      if (matchedIds.has(m.id)) return false;
      const mn = m.name.replace(/\s+/g, '');
      return mn === cleaned || mn.includes(cleaned) || cleaned.includes(mn);
    });
    if (found) {
      matched.push(found);
      matchedIds.add(found.id);
    } else {
      unmatched.push(name);
    }
  }
  return { matched, unmatched };
}

// id 포맷: "V{variantIdx}-{side}-{lane}"
function slotId(variantIdx: number, side: Side, lane: Lane): string {
  return `V${variantIdx}-${side}-${lane}`;
}
function parseSlotId(id: string): { variantIdx: number; side: Side; lane: Lane } | null {
  const m = id.match(/^V(\d+)-(A|B)-(TOP|JUNGLE|MID|BOT|SUPPORT)$/);
  if (!m) return null;
  return { variantIdx: parseInt(m[1], 10), side: m[2] as Side, lane: m[3] as Lane };
}

function swapInLineup(lineup: Lineup, a: { side: Side; lane: Lane }, b: { side: Side; lane: Lane }): Lineup {
  const aMember = lineup[a.side][a.lane];
  const bMember = lineup[b.side][b.lane];
  const next: Lineup = {
    A: { ...lineup.A },
    B: { ...lineup.B },
  };
  next[a.side] = { ...next[a.side], [a.lane]: bMember };
  next[b.side] = { ...next[b.side], [b.lane]: aMember };
  return next;
}

export default function ScrimClient({ members }: { members: ScrimMember[] }) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [query, setQuery] = useState('');
  const [lineups, setLineups] = useState<Lineup[]>([]);
  const [recruitText, setRecruitText] = useState('');
  const [unmatchedNames, setUnmatchedNames] = useState<string[]>([]);
  const [draggingMember, setDraggingMember] = useState<Scored | null>(null);
  const [round, setRound] = useState(0); // 새로 짤 때마다 등장 애니메이션 다시

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const [ratings, setRatings] = useState<Map<number, TeamRating> | null>(null);
  useEffect(() => {
    fetch('/api/lolbugi/scrim-stats/team-ratings')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: TeamRating[] | null) => { if (d) setRatings(new Map(d.map((x) => [x.memberId, x]))); })
      .catch(() => {});
  }, []);
  const scoredAll = useMemo(() => members.map((m) => toScored(m, ratings?.get(m.id))), [members, ratings]);

  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = [...scoredAll].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    if (!q) return base;
    return base.filter((m) => m.name.toLowerCase().includes(q));
  }, [scoredAll, query]);

  const selectedList = useMemo(
    () => scoredAll.filter((m) => selected.has(m.id)),
    [scoredAll, selected],
  );

  const toggle = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleParseRecruit = () => {
    const names = parseRecruitNames(recruitText);
    if (names.length === 0) {
      toast.error('구인글에서 @이름 못 찾음');
      return;
    }
    const { matched, unmatched } = matchMembers(names, members);
    setSelected(new Set(matched.map((m) => m.id)));
    setUnmatchedNames(unmatched);
    setLineups([]);
    toast.success(`${matched.length}명 선택${unmatched.length ? ` · ${unmatched.length}명 확인 필요` : ''}`);
  };

  const handleGenerate = () => {
    if (selectedList.length < 2) return;
    setLineups([buildLineup(selectedList)]);
    setRound((r) => r + 1);
  };

  const handleReshuffleVariant = (idx: number) => {
    if (selectedList.length < 2) return;
    setLineups((prev) => {
      const next = [...prev];
      next[idx] = buildLineup(selectedList);
      return next;
    });
    setRound((r) => r + 1);
  };

  const handleAddVariant = () => {
    if (selectedList.length < 2) return;
    setLineups((prev) => [...prev, buildLineup(selectedList)]);
  };

  const handleRemoveVariant = (idx: number) => {
    setLineups((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleReset = () => {
    setSelected(new Set());
    setLineups([]);
    setRecruitText('');
    setUnmatchedNames([]);
  };

  const handleDragStart = (e: DragStartEvent) => {
    const parsed = parseSlotId(e.active.id as string);
    if (!parsed) return;
    const m = lineups[parsed.variantIdx]?.[parsed.side]?.[parsed.lane];
    if (m) setDraggingMember(m);
  };

  const handleDragEnd = (e: DragEndEvent) => {
    setDraggingMember(null);
    if (!e.over) return;
    const from = parseSlotId(e.active.id as string);
    const to = parseSlotId(e.over.id as string);
    if (!from || !to) return;
    if (from.variantIdx !== to.variantIdx) return; // 다른 안끼리는 금지
    if (from.side === to.side && from.lane === to.lane) return;
    setLineups((prev) => {
      const next = [...prev];
      next[from.variantIdx] = swapInLineup(next[from.variantIdx], from, to);
      return next;
    });
  };

  const canRun = selectedList.length >= 2;
  const count = selectedList.length;

  return (
    <>
      <PageHeader
        kicker="Scrim · Team Builder"
        title="내전 팀 짜기"
        sub={
          <>
            <Chip>내전 레이팅 기준 밸런스</Chip>
            <Chip>주·부라인 자동 배치</Chip>
            <Chip>카드 드래그 · 자리 교체</Chip>
          </>
        }
      />

      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setDraggingMember(null)}
      >
        {/* 참가자 선택 — 구인글 + 멤버 선택을 하나의 Panel에 */}
        <Panel
          title="참가자 선택"
          Icon={Users}
          accent="text-violet-300"
          delay={60}
          right={<Counter count={count} />}
        >
          <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            {/* 왼쪽: 구인글 */}
            <div className="flex flex-col">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white/60">
                  <ClipboardPaste className="h-3.5 w-3.5 text-sky-300" /> 구인글 붙여넣기
                </h3>
                <span className="text-[10px] text-white/35">@이름 자동 선택</span>
              </div>
              <textarea
                value={recruitText}
                onChange={(e) => setRecruitText(e.target.value)}
                rows={9}
                placeholder={`😆내전 하실분 모집합니다😆\n1. @김건아/92/고멘나사나이#kr1\n2. @문경록/99/...`}
                className="scrim-input font-mono text-xs leading-relaxed"
              />
              <div className="mt-3 flex items-center gap-2">
                <button type="button" onClick={handleParseRecruit} className="scrim-btn flex-1">
                  <Sparkles className="h-4 w-4" /> 자동 선택
                </button>
                <button
                  type="button"
                  onClick={() => { setRecruitText(''); setUnmatchedNames([]); }}
                  className="scrim-ghost"
                  title="입력 비우기"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
              {unmatchedNames.length > 0 && (
                <div className="scrim-pop mt-3 rounded-xl bg-amber-400/[0.07] p-3 ring-1 ring-inset ring-amber-300/30">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                    <AlertTriangle className="h-3.5 w-3.5" /> 확인 필요 {unmatchedNames.length}명 · 회원 목록에 없는 이름
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {unmatchedNames.map((n, i) => (
                      <span key={i} className="rounded-md bg-black/30 px-1.5 py-0.5 font-mono text-[11px] text-amber-100/80">@{n}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 오른쪽: 멤버 선택 */}
            <div className="flex flex-col lg:border-l lg:border-white/[0.06] lg:pl-5">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white/60">
                  <Users className="h-3.5 w-3.5 text-violet-300" /> 멤버
                </h3>
              </div>
              <div className="relative mb-3">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="이름 검색"
                  className="scrim-input !pl-8"
                />
              </div>
              <div className="-mx-1 overflow-y-auto px-1" style={{ maxHeight: 300 }}>
                {filteredList.length === 0 ? (
                  <div className="py-10 text-center text-xs text-white/40">검색 결과 없음</div>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {filteredList.map((m) => {
                      const on = selected.has(m.id);
                      const first = m.laneFirst as Lane;
                      const Icon = LANES.includes(first) ? LANE_ICONS[first] : null;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => toggle(m.id)}
                          className={`group relative flex items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-all ${
                            on
                              ? 'bg-white/10 ring-1 ring-inset ring-white/30'
                              : 'bg-white/[0.03] ring-1 ring-inset ring-white/[0.06] hover:bg-white/[0.07]'
                          }`}
                        >
                          <span className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-md transition-colors ${on ? 'bg-white/85 text-black' : 'bg-white/5 text-white/30'}`}>
                            {on ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : Icon ? <Icon className="h-3 w-3" /> : null}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={`block truncate text-[13px] font-semibold ${on ? 'text-white' : 'text-white/80'}`}>{m.name}</span>
                            <span className="block truncate text-[10px] text-white/40">
                              {LANES.includes(first) ? LANE_KR[first] : '라인 미정'} · {m.tierDisplay}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="mt-4 flex gap-2">
                <button type="button" onClick={handleGenerate} disabled={!canRun} className="scrim-btn flex-1 !py-3 text-base">
                  <Shuffle className="h-4 w-4" /> 팀 짜기
                </button>
                <button type="button" onClick={handleReset} className="scrim-ghost" title="선택 초기화">
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </Panel>
        <div className="mb-5" />

        {/* 결과 */}
        <section>
          {lineups.length === 0 ? (
            <div className="scrim-panel scrim-rise flex flex-col items-center justify-center gap-3 py-16 text-center" style={{ animationDelay: '180ms' }}>
              <div className="flex items-center gap-3 text-3xl font-black tracking-tight">
                <span className="text-sky-400/70">BLUE</span>
                <Swords className="h-7 w-7 text-white/30" />
                <span className="text-rose-400/70">RED</span>
              </div>
              <p className="text-sm text-white/40">참가자 선택 → 팀 짜기</p>
            </div>
          ) : (
            <div className="space-y-5">
              {lineups.map((lineup, idx) => (
                <LineupBoard
                  key={`${idx}-${round}`}
                  variantIdx={idx}
                  lineup={lineup}
                  onReshuffle={() => handleReshuffleVariant(idx)}
                  onRemove={lineups.length > 1 ? () => handleRemoveVariant(idx) : undefined}
                  canReshuffle={canRun}
                />
              ))}
              <button
                type="button"
                onClick={handleAddVariant}
                disabled={!canRun}
                className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-white/10 py-4 text-sm text-white/40 transition-colors hover:border-white/25 hover:bg-white/[0.03] hover:text-white disabled:opacity-30"
              >
                <Plus className="h-4 w-4" /> {lineups.length + 1}안 추가
              </button>
            </div>
          )}
        </section>

        <DragOverlay dropAnimation={null}>
          {draggingMember ? <DragCard member={draggingMember} /> : null}
        </DragOverlay>
      </DndContext>
    </>
  );
}

function Counter({ count }: { count: number }) {
  const full = count === 10;
  const over = count > 10;
  return (
    <span className="flex items-center gap-2">
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-white/10">
        <span
          className={`block h-full rounded-full transition-all duration-500 ${over ? 'bg-amber-400' : full ? 'bg-emerald-400' : 'bg-white/60'}`}
          style={{ width: `${Math.min(100, count * 10)}%` }}
        />
      </span>
      <span className={`text-xs font-bold tabular-nums ${over ? 'text-amber-300' : full ? 'text-emerald-300' : 'text-white/60'}`}>
        {count}<span className="font-normal text-white/30"> / 10</span>
      </span>
    </span>
  );
}

function LineupBoard({
  variantIdx,
  lineup,
  onReshuffle,
  onRemove,
  canReshuffle,
}: {
  variantIdx: number;
  lineup: Lineup;
  onReshuffle: () => void;
  onRemove?: () => void;
  canReshuffle: boolean;
}) {
  const statA = teamStat(lineup.A);
  const statB = teamStat(lineup.B);

  // Prediction fetch를 LineupBoard 레벨로 끌어올려 라인 뱃지에도 공유
  const [predict, setPredict] = useState<PredictResult | null>(null);
  const body = JSON.stringify({
    teamA: LANES.flatMap((l) => (lineup.A[l] ? [{ memberId: lineup.A[l]!.id, lane: l }] : [])),
    teamB: LANES.flatMap((l) => (lineup.B[l] ? [{ memberId: lineup.B[l]!.id, lane: l }] : [])),
  });
  useEffect(() => {
    const ac = new AbortController();
    const t = setTimeout(() => {
      fetch('/api/lolbugi/scrim-stats/predict', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: ac.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d) setPredict(d); })
        .catch(() => {});
    }, 400);
    return () => { clearTimeout(t); ac.abort(); };
  }, [body]);

  const matchupByLane: Partial<Record<Lane, MatchupNote>> = {};
  for (const n of predict?.notes ?? []) {
    if (n.kind !== 'matchup') continue;
    const lane = KR_TO_LANE[n.laneKr];
    if (lane) matchupByLane[lane] = n;
  }

  return (
    <div className="scrim-panel scrim-rise overflow-hidden" style={{ animationDelay: `${variantIdx * 80}ms` }}>
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3 sm:px-5">
        <span className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-black tracking-wide text-white">{variantIdx + 1}안</span>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={onReshuffle} disabled={!canReshuffle} className="scrim-ghost !py-1.5 text-xs" title="이 안 다시 짜기">
            <Shuffle className="h-3.5 w-3.5" /> 다시 짜기
          </button>
          {onRemove && (
            <button type="button" onClick={onRemove} className="scrim-ghost !px-2 !py-1.5 hover:!text-rose-300" title="이 안 삭제">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <Prediction result={predict} statA={statA} statB={statB} />

      {/* 라인별 맞대결 — 라인전 승률 기준 */}
      <div className="space-y-1.5 px-3 pb-4 sm:px-5">
        {LANES.map((lane, i) => {
          const Icon = LANE_ICONS[lane];
          const mu = matchupByLane[lane];
          // 라인전만 (게임 승패는 반영 X)
          const toTen = (w: number, g: number) => g > 0 ? Math.round((w / g) * 10) : 0;
          const blueOnTen = mu && mu.laneGames > 0 ? toTen(mu.laneBlue, mu.laneGames) : null;
          const redOnTen = blueOnTen !== null ? 10 - blueOnTen : null;
          const hasData = blueOnTen !== null && mu && mu.laneGames > 0;
          return (
            <div key={lane} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3">
              <Slot
                id={slotId(variantIdx, 'A', lane)}
                lane={lane} side="A" member={lineup.A[lane]} order={i}
                matchup={hasData ? { ownTen: blueOnTen!, oppTen: redOnTen!, games: mu!.laneGames } : undefined}
              />
              <div className="flex w-12 flex-col items-center gap-0.5 sm:w-14">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] ring-1 ring-inset ring-white/10">
                  <Icon className="h-4 w-4 text-white/70" />
                </span>
                <span className="text-[10px] font-semibold text-white/40">{LANE_KR[lane]}</span>
              </div>
              <Slot
                id={slotId(variantIdx, 'B', lane)}
                lane={lane} side="B" member={lineup.B[lane]} order={i}
                matchup={hasData ? { ownTen: redOnTen!, oppTen: blueOnTen!, games: mu!.laneGames } : undefined}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

type Matchup = { ownTen: number; oppTen: number; games: number };

function Slot({ id, lane, side, member, order, matchup }: { id: string; lane: Lane; side: Side; member: Scored | null; order: number; matchup?: Matchup }) {
  const { isOver, setNodeRef } = useDroppable({ id });
  const ring = side === 'A' ? 'ring-sky-300/70 bg-sky-400/10' : 'ring-rose-300/70 bg-rose-400/10';
  return (
    <div ref={setNodeRef} className={`rounded-xl transition-all ${isOver ? `ring-2 ${ring}` : ''}`}>
      {member ? (
        <DraggableCard key={member.id} id={id} member={member} side={side} lane={lane} order={order} matchup={matchup} />
      ) : (
        <div className={`flex h-[72px] items-center rounded-xl border border-dashed border-white/10 px-3 text-xs text-white/30 ${side === 'A' ? 'justify-end' : ''}`}>
          빈 자리
        </div>
      )}
    </div>
  );
}

function DraggableCard({ id, member, side, lane, order, matchup }: { id: string; member: Scored; side: Side; lane: Lane; order: number; matchup?: Matchup }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id });
  const offLane = !lanesOf(member).includes(lane);
  const blue = side === 'A';
  const mu = matchup && matchup.games > 0 ? matchup : undefined;
  // 이 자리에 놓인 근거 — 그 라인 내전 기록
  const rec = member.lanes?.[lane];
  const reason = !rec ? null : rec.games === 0 ? '이 라인 기록 없음' : [
    `${rec.games}판`,
    rec.laneGames > 0 && `라인전 ${Math.round(rec.laneWinRate)}%`,
    lane !== 'SUPPORT' && lane !== 'JUNGLE' && `CS ${rec.csDiff > 0 ? '+' : ''}${Math.round(rec.csDiff)}`,
  ].filter(Boolean).join(' · ');
  const mColor = mu
    ? mu.ownTen > mu.oppTen
      ? 'text-emerald-300'
      : mu.ownTen < mu.oppTen
        ? 'text-rose-300'
        : 'text-white/60'
    : '';
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={`scrim-pop relative flex h-[72px] cursor-grab items-center gap-3 overflow-hidden rounded-xl px-3 ring-1 ring-inset transition-all active:cursor-grabbing ${
        blue
          ? 'flex-row-reverse bg-gradient-to-l from-sky-500/[0.18] to-sky-500/[0.03] ring-sky-300/20 hover:ring-sky-300/50'
          : 'bg-gradient-to-r from-rose-500/[0.18] to-rose-500/[0.03] ring-rose-300/20 hover:ring-rose-300/50'
      } ${isDragging ? 'opacity-30' : ''}`}
      style={{ animationDelay: `${order * 60 + (blue ? 0 : 30)}ms` }}
    >
      <span className={`absolute inset-y-2 w-1 rounded-full ${blue ? 'right-0 bg-sky-400' : 'left-0 bg-rose-400'}`} />
      <div className={`min-w-0 flex-1 ${blue ? 'text-right' : ''}`}>
        <div className="truncate text-[15px] font-bold tracking-tight text-white">{member.name}</div>
        <div className={`mt-0.5 flex items-center gap-1.5 ${blue ? 'justify-end' : ''}`}>
          <TierChip tier={member.tierDisplay} size="xs" />
          {offLane && (
            <span className="whitespace-nowrap text-[10px] text-amber-200/80">
              주 {LANES.includes(member.laneFirst as Lane) ? LANE_KR[member.laneFirst as Lane] : '라인 미정'}
            </span>
          )}
        </div>
        {reason && <div className="mt-0.5 truncate text-[10px] tabular-nums text-white/45">{reason}</div>}
      </div>
      {mu && (
        <span
          className={`text-lg font-black tabular-nums leading-none ${mColor}`}
          title={`라인전 ${mu.games}판 기준 · 10전 환산 ${mu.ownTen}승 (상대 ${mu.oppTen}승)`}
        >
          {mu.ownTen}
        </span>
      )}
    </div>
  );
}

function DragCard({ member }: { member: Scored }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-violet-500/30 px-3 py-2 text-sm font-bold text-white shadow-2xl ring-1 ring-violet-300/60 backdrop-blur">
      {member.name}
      <TierChip tier={member.tierDisplay} size="xs" />
    </div>
  );
}

// 내전 기록 기반 예상 승률 + 같은 팀 궁합 · 맞라인 전적
type TeamSynergy = { pairs: number; games: number; wins: number; winRate: number | null };
type PredictResult = {
  probA: number; tierA: string; tierB: string;
  notes: PredictNote[];
  teamSynergy?: { A: TeamSynergy; B: TeamSynergy };
};
type SynergyNote = { kind: 'synergy'; side: 'A' | 'B'; names: [string, string]; games: number; wins: number; winRate: number };
type MatchupNote = {
  kind: 'matchup'; laneKr: string; blue: string; red: string; games: number;
  laneGames: number; laneBlue: number; laneRed: number; winBlue: number; winRed: number;
};
type PredictNote = SynergyNote | MatchupNote;

function Prediction({ result, statA, statB }: {
  result: PredictResult | null;
  statA: { total: number; count: number; avg: number };
  statB: { total: number; count: number; avg: number };
}) {

  const probA = result ? Math.round(result.probA * 10) / 10 : 50;
  const probB = Math.round((100 - probA) * 10) / 10;
  const skew = Math.abs(probA - 50);
  const verdict =
    !result ? { label: '계산 중', tone: 'text-white/50 ring-white/10' } :
    skew < 5 ? { label: '팽팽함', tone: 'text-emerald-200 ring-emerald-300/40 bg-emerald-400/10' } :
    skew < 10 ? { label: '균형 좋음', tone: 'text-sky-200 ring-sky-300/40 bg-sky-400/10' } :
    skew < 20 ? { label: `${probA > 50 ? '블루' : '레드'} 우세`, tone: 'text-amber-200 ring-amber-300/40 bg-amber-400/10' } :
    { label: `${probA > 50 ? '블루' : '레드'} 크게 우세 · 다시 짜기 권장`, tone: 'text-rose-200 ring-rose-300/40 bg-rose-400/10' };
  const synergyNotes = (result?.notes.filter((n) => n.kind === 'synergy') ?? []) as SynergyNote[];
  const matchupNotes = (result?.notes.filter((n) => n.kind === 'matchup') ?? []) as MatchupNote[];

  return (
    <div className="px-4 pb-4 pt-4 sm:px-5">
      {/* 팀 이름 + 평균 티어 */}
      <div className="mb-2 flex items-end justify-between">
        <div>
          <div className="text-2xl font-black tracking-tight text-sky-400 sm:text-3xl">BLUE</div>
          <div className="mt-0.5 text-[11px] text-white/45">
            평균 {result?.tierA ?? '-'} · {statA.count}명
          </div>
        </div>
        <span className={`mb-1 rounded-full px-3 py-1 text-xs font-bold ring-1 ring-inset ${verdict.tone}`}>{verdict.label}</span>
        <div className="text-right">
          <div className="text-2xl font-black tracking-tight text-rose-400 sm:text-3xl">RED</div>
          <div className="mt-0.5 text-[11px] text-white/45">
            {statB.count}명 · 평균 {result?.tierB ?? '-'}
          </div>
        </div>
      </div>

      {/* 승률 바 */}
      <div className="relative h-9 overflow-hidden rounded-xl bg-rose-500/55">
        <div
          className="absolute inset-y-0 left-0 bg-sky-600/80 transition-[width] duration-700 ease-out"
          style={{ width: `${probA}%` }}
        />
        <div className="absolute inset-y-0 w-0.5 bg-white/80 transition-[left] duration-700 ease-out" style={{ left: `calc(${probA}% - 1px)` }} />
        <div className="relative flex h-full items-center justify-between px-4 text-sm font-black tabular-nums text-white drop-shadow">
          <span>{probA}%</span>
          <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/70">예상 승률</span>
          <span>{probB}%</span>
        </div>
      </div>
      <p className="mt-1.5 text-center text-[10px] text-white/35">내전 레이팅 · 라인전 기록 · 고정 내부티어 기준 예측</p>

      {result?.teamSynergy && (result.teamSynergy.A.games > 0 || result.teamSynergy.B.games > 0) && (
        <TeamSynergySummary a={result.teamSynergy.A} b={result.teamSynergy.B} />
      )}

      {matchupNotes.length > 0 && (
        <div className="mt-4">
          <MatchupBox notes={matchupNotes} />
        </div>
      )}
    </div>
  );
}

// 팀 전체 통합 궁합 — 팀 내 모든 2인 조합의 과거 같은 팀 승률을 합산
function TeamSynergySummary({ a, b }: { a: TeamSynergy; b: TeamSynergy }) {
  const label = (s: TeamSynergy) => {
    if (s.games < 3) return { text: '데이터 부족', tone: 'text-white/40' };
    if (s.winRate == null) return { text: '데이터 부족', tone: 'text-white/40' };
    if (s.winRate >= 60) return { text: '잘 맞음', tone: 'text-emerald-200' };
    if (s.winRate >= 50) return { text: '괜찮음', tone: 'text-sky-200' };
    if (s.winRate >= 40) return { text: '보통', tone: 'text-white/60' };
    return { text: '안 맞음', tone: 'text-rose-200' };
  };
  const la = label(a);
  const lb = label(b);
  return (
    <div className="mt-4 rounded-xl bg-black/20 p-3.5 ring-1 ring-inset ring-white/[0.05]">
      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-white/70">
        <Handshake className="h-3.5 w-3.5" /> 팀 전체 궁합 <span className="font-normal text-white/35">· 팀 안 모든 2인 조합의 과거 같은 팀 전적 합산</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <SynergyTeamRow side="A" s={a} label={la} />
        <SynergyTeamRow side="B" s={b} label={lb} />
      </div>
    </div>
  );
}

function SynergyTeamRow({ side, s, label }: { side: 'A' | 'B'; s: TeamSynergy; label: { text: string; tone: string } }) {
  const color = side === 'A' ? 'text-sky-300' : 'text-rose-300';
  const bar = side === 'A' ? 'bg-sky-500/60' : 'bg-rose-500/60';
  const pct = s.winRate ?? 0;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <span className={`text-sm font-bold ${color}`}>{side === 'A' ? 'BLUE' : 'RED'}</span>
        <span className="tabular-nums text-xs text-white/85">
          {s.winRate != null ? <span className="font-bold">{s.winRate}%</span> : <span className="text-white/35">-</span>}
          <span className="ml-1 text-white/45">({s.games}판 · {s.pairs}쌍)</span>
        </span>
      </div>
      <div className="relative h-2 overflow-hidden rounded-full bg-white/[0.08]">
        {s.winRate != null && (
          <div className={`absolute inset-y-0 left-0 ${bar} transition-[width] duration-500`} style={{ width: `${pct}%` }} />
        )}
      </div>
      <div className={`mt-1 text-[11px] font-semibold ${label.tone}`}>{label.text}</div>
    </div>
  );
}

// 같은 팀 궁합 — 이번 조합 안에서 예전에 같은 팀으로 3판 이상, 승률이 아주 높거나 낮았던 두 사람
function SynergyBox({ notes }: { notes: SynergyNote[] }) {
  return (
    <div className="rounded-xl bg-black/20 p-3.5 ring-1 ring-inset ring-white/[0.05]">
      <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-white/70">
        <Handshake className="h-3.5 w-3.5" /> 같은 팀 궁합
      </div>
      <p className="mb-2.5 text-[11px] text-white/35">같은 팀으로 3판 이상 · 승률 65% 이상이면 잘 맞음, 35% 이하면 안 맞음</p>
      <div className="space-y-3">
        {(['A', 'B'] as const).map((side) => {
          const list = notes.filter((n) => n.side === side);
          if (list.length === 0) return null;
          return (
            <div key={side}>
              <div className={`mb-1 text-[11px] font-bold ${side === 'A' ? 'text-sky-300' : 'text-rose-300'}`}>{side === 'A' ? 'BLUE' : 'RED'}</div>
              <table className="w-full text-xs">
                <tbody>
                  {list.map((n, i) => {
                    const good = n.winRate >= 50;
                    return (
                      <tr key={i} className="border-t border-white/[0.04] first:border-0">
                        <td className="py-1 pr-2 text-white/85">{n.names[0]} <span className="text-white/30">+</span> {n.names[1]}</td>
                        <td className="w-12 py-1 text-right tabular-nums text-white/45">{n.games}판</td>
                        <td className="w-14 py-1 text-right font-semibold tabular-nums text-white/85">{n.winRate}%</td>
                        <td className="w-16 py-1 text-right">
                          <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${good ? 'bg-emerald-400/10 text-emerald-200' : 'bg-white/[0.06] text-white/50'}`}>
                            {good ? '잘 맞음' : '안 맞음'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// 맞라인 전적 — 라인마다 블루 vs 레드 한 줄. 막대가 길고 진한 쪽이 라인전 우위 (2판 이상 맞붙은 라인만)
function MatchupBox({ notes }: { notes: MatchupNote[] }) {
  return (
    <div className="rounded-xl bg-black/20 p-3.5 ring-1 ring-inset ring-white/[0.05] sm:p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-white/80">
          <Swords className="h-4 w-4 self-center" /> 맞라인 전적
        </span>
        <span className="text-xs text-white/45">두 사람이 같은 라인에서 만난 기록</span>
      </div>
      <div className="space-y-2">
        {notes.map((n) => <MatchupRow key={n.laneKr} n={n} />)}
      </div>
    </div>
  );
}

function MatchupRow({ n }: { n: MatchupNote }) {
  const lane = KR_TO_LANE[n.laneKr];
  const Icon = lane ? LANE_ICONS[lane] : Swords;
  const lead = n.laneBlue > n.laneRed ? 'A' : n.laneBlue < n.laneRed ? 'B' : null;
  const bluePct = n.laneGames > 0 ? (n.laneBlue / n.laneGames) * 100 : 50;
  const name = (side: 'A' | 'B') => (
    <div className={`min-w-0 ${side === 'B' ? 'text-right' : ''}`}>
      <div className={`truncate text-base font-bold ${lead && lead !== side ? 'text-white/50' : side === 'A' ? 'text-sky-200' : 'text-rose-200'}`}>
        {side === 'A' ? n.blue : n.red}
      </div>
      <div className="text-xs tabular-nums text-white/50">경기 {side === 'A' ? n.winBlue : n.winRed}승</div>
    </div>
  );
  return (
    <div className="rounded-xl bg-white/[0.03] px-3 py-2.5 ring-1 ring-inset ring-white/[0.05] sm:px-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
        {name('A')}
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-white/60">
            <Icon className="h-3.5 w-3.5" /> {n.laneKr} <span className="text-white/40">· {n.games}판</span>
          </div>
          {n.laneGames > 0 ? (
            <div className="text-xl font-black leading-tight tabular-nums">
              <span className={lead === 'B' ? 'text-white/40' : 'text-sky-300'}>{fmt(n.laneBlue)}</span>
              <span className="px-1.5 text-white/25">:</span>
              <span className={lead === 'A' ? 'text-white/40' : 'text-rose-300'}>{fmt(n.laneRed)}</span>
            </div>
          ) : <div className="text-xs text-white/40">라인전 기록 없음</div>}
        </div>
        {name('B')}
      </div>
      {n.laneGames > 0 && (
        <>
          <div className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
            <div className={lead === 'B' ? 'bg-sky-500/30' : 'bg-sky-500'} style={{ width: `${bluePct}%` }} />
            <div className={`flex-1 ${lead === 'A' ? 'bg-rose-500/30' : 'bg-rose-500'}`} />
          </div>
          <div className={`mt-1.5 text-xs font-semibold ${lead === 'A' ? 'text-sky-300' : lead === 'B' ? 'text-right text-rose-300' : 'text-center text-white/55'}`}>
            {lead ? `라인전 ${lead === 'A' ? n.blue : n.red} 우세` : '라인전 비슷함'}
          </div>
        </>
      )}
    </div>
  );
}

// 라인전 무승부는 0.5 로 세므로 소수 한 자리까지
function fmt(v: number) {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}
