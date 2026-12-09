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

type Scored = ScrimMember & { score: number; tierDisplay: string; laneFirst: string };

type Lane = 'TOP' | 'JUNGLE' | 'MID' | 'BOT' | 'SUPPORT';
type Side = 'A' | 'B';
type Team = Record<Lane, Scored | null>;
type Lineup = { A: Team; B: Team };

const LANES: Lane[] = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'];
const LANE_KR: Record<Lane, string> = { TOP: '탑', JUNGLE: '정글', MID: '미드', BOT: '원딜', SUPPORT: '서폿' };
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

function toScored(m: ScrimMember): Scored {
  const internal = m.internalTier?.internalTier;
  const baseTier = internal || m.currentTier;
  const rank = tierRank(baseTier);
  const score = rank < 0 ? 10 : rank;
  const laneFirst = (m.mainLane ?? '').split(',')[0].trim() || 'OTHER';
  return {
    ...m,
    score,
    laneFirst,
    tierDisplay: normalizeTier(internal) ?? normalizeTier(m.currentTier) ?? '언랭',
  };
}

function splitTeams(scored: Scored[]): { teamA: Scored[]; teamB: Scored[] } {
  const target = Math.floor(scored.length / 2);
  const extra = scored.length % 2;
  const sorted = [...scored].sort((a, b) => b.score - a.score || Math.random() - 0.5);
  const teamA: Scored[] = [];
  const teamB: Scored[] = [];
  let sumA = 0;
  let sumB = 0;
  for (const m of sorted) {
    const capA = target + extra;
    const capB = target;
    if (teamA.length >= capA) { teamB.push(m); sumB += m.score; continue; }
    if (teamB.length >= capB) { teamA.push(m); sumA += m.score; continue; }
    if (sumA < sumB || (sumA === sumB && Math.random() < 0.5)) {
      teamA.push(m); sumA += m.score;
    } else {
      teamB.push(m); sumB += m.score;
    }
  }
  return { teamA, teamB };
}

function assignLanes(team: Scored[]): Team {
  const slots: Partial<Record<Lane, Scored>> = {};
  const unassigned: Scored[] = [];
  const shuffled = [...team].sort(() => Math.random() - 0.5);

  for (const m of shuffled) {
    const lane = m.laneFirst as Lane;
    if (LANES.includes(lane) && !slots[lane]) slots[lane] = m;
    else unassigned.push(m);
  }
  for (const m of unassigned) {
    const empty = LANES.find((l) => !slots[l]);
    if (empty) slots[empty] = m;
  }
  return {
    TOP: slots.TOP ?? null,
    JUNGLE: slots.JUNGLE ?? null,
    MID: slots.MID ?? null,
    BOT: slots.BOT ?? null,
    SUPPORT: slots.SUPPORT ?? null,
  };
}

function buildLineup(scored: Scored[]): Lineup {
  const { teamA, teamB } = splitTeams(scored);
  return { A: assignLanes(teamA), B: assignLanes(teamB) };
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

  const scoredAll = useMemo(() => members.map(toScored), [members]);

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
            <Chip>티어 · 내전 기록 기반 밸런스</Chip>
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
        <div className="mb-5 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          {/* 구인글 */}
          <Panel title="구인글 붙여넣기" Icon={ClipboardPaste} accent="text-sky-300" delay={60}
            right={<span className="text-[11px] text-white/40">@이름 자동 선택</span>}>
            <textarea
              value={recruitText}
              onChange={(e) => setRecruitText(e.target.value)}
              rows={10}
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
          </Panel>

          {/* 참가자 */}
          <Panel
            title="참가자"
            Icon={Users}
            accent="text-violet-300"
            delay={120}
            right={<Counter count={count} />}
          >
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
                            ? 'bg-gradient-to-r from-violet-500/25 to-sky-500/15 ring-1 ring-inset ring-violet-300/50'
                            : 'bg-white/[0.03] ring-1 ring-inset ring-white/[0.06] hover:bg-white/[0.07]'
                        }`}
                      >
                        <span className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-md transition-colors ${on ? 'bg-violet-400 text-black' : 'bg-white/5 text-white/30'}`}>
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
          </Panel>
        </div>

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
          className={`block h-full rounded-full transition-all duration-500 ${over ? 'bg-amber-400' : full ? 'bg-emerald-400' : 'bg-violet-400'}`}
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

      <Prediction lineup={lineup} statA={statA} statB={statB} />

      {/* 라인별 맞대결 */}
      <div className="space-y-1.5 px-3 pb-4 sm:px-5">
        {LANES.map((lane, i) => {
          const Icon = LANE_ICONS[lane];
          return (
            <div key={lane} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3">
              <Slot id={slotId(variantIdx, 'A', lane)} lane={lane} side="A" member={lineup.A[lane]} order={i} />
              <div className="flex w-12 flex-col items-center gap-0.5 sm:w-14">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] ring-1 ring-inset ring-white/10">
                  <Icon className="h-4 w-4 text-white/70" />
                </span>
                <span className="text-[10px] font-semibold text-white/40">{LANE_KR[lane]}</span>
              </div>
              <Slot id={slotId(variantIdx, 'B', lane)} lane={lane} side="B" member={lineup.B[lane]} order={i} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Slot({ id, lane, side, member, order }: { id: string; lane: Lane; side: Side; member: Scored | null; order: number }) {
  const { isOver, setNodeRef } = useDroppable({ id });
  const ring = side === 'A' ? 'ring-sky-300/70 bg-sky-400/10' : 'ring-rose-300/70 bg-rose-400/10';
  return (
    <div ref={setNodeRef} className={`rounded-xl transition-all ${isOver ? `ring-2 ${ring}` : ''}`}>
      {member ? (
        <DraggableCard key={member.id} id={id} member={member} side={side} lane={lane} order={order} />
      ) : (
        <div className={`flex h-[58px] items-center rounded-xl border border-dashed border-white/10 px-3 text-xs text-white/30 ${side === 'A' ? 'justify-end' : ''}`}>
          빈 자리
        </div>
      )}
    </div>
  );
}

function DraggableCard({ id, member, side, lane, order }: { id: string; member: Scored; side: Side; lane: Lane; order: number }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id });
  const offLane = !lanesOf(member).includes(lane);
  const blue = side === 'A';
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={`scrim-pop relative flex h-[58px] cursor-grab items-center gap-3 overflow-hidden rounded-xl px-3 ring-1 ring-inset transition-all active:cursor-grabbing ${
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
      </div>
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
type PredictResult = {
  probA: number; tierA: string; tierB: string;
  notes: { kind: 'synergy' | 'matchup'; text: string; favor: 'A' | 'B' | null }[];
};

function Prediction({ lineup, statA, statB }: {
  lineup: Lineup;
  statA: { total: number; count: number; avg: number };
  statB: { total: number; count: number; avg: number };
}) {
  const [result, setResult] = useState<PredictResult | null>(null);
  const toSlots = (team: Team) =>
    LANES.flatMap((lane) => (team[lane] ? [{ memberId: team[lane]!.id, lane }] : []));
  const body = JSON.stringify({ teamA: toSlots(lineup.A), teamB: toSlots(lineup.B) });

  // 디바운스 400ms + abort — 드래그 중 lineup이 빠르게 바뀌어도 네트워크 호출을 모아서 한 번만.
  useEffect(() => {
    const ac = new AbortController();
    const timer = setTimeout(() => {
      fetch('/api/lolbugi/scrim-stats/predict', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
        signal: ac.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d) setResult(d); })
        .catch(() => {}); // AbortError 포함 전부 무시
    }, 400);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [body]);

  const probA = result ? Math.round(result.probA * 10) / 10 : 50;
  const probB = Math.round((100 - probA) * 10) / 10;
  const skew = Math.abs(probA - 50);
  const verdict =
    !result ? { label: '계산 중', tone: 'text-white/50 ring-white/10' } :
    skew < 5 ? { label: '팽팽함', tone: 'text-emerald-200 ring-emerald-300/40 bg-emerald-400/10' } :
    skew < 10 ? { label: '균형 좋음', tone: 'text-sky-200 ring-sky-300/40 bg-sky-400/10' } :
    skew < 20 ? { label: `${probA > 50 ? '블루' : '레드'} 우세`, tone: 'text-amber-200 ring-amber-300/40 bg-amber-400/10' } :
    { label: `${probA > 50 ? '블루' : '레드'} 크게 우세 · 다시 짜기 권장`, tone: 'text-rose-200 ring-rose-300/40 bg-rose-400/10' };
  const synergyNotes = result?.notes.filter((n) => n.kind === 'synergy') ?? [];
  const matchupNotes = result?.notes.filter((n) => n.kind === 'matchup') ?? [];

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
      <div className="relative h-9 overflow-hidden rounded-xl bg-rose-500/80 shadow-[0_0_30px_-8px] shadow-violet-500/50">
        <div
          className="absolute inset-y-0 left-0 bg-gradient-to-r from-sky-600 to-sky-400 transition-[width] duration-700 ease-out"
          style={{ width: `${probA}%` }}
        />
        <div className="absolute inset-y-0 w-0.5 bg-white/80 transition-[left] duration-700 ease-out" style={{ left: `calc(${probA}% - 1px)` }} />
        <div className="relative flex h-full items-center justify-between px-4 text-sm font-black tabular-nums text-white drop-shadow">
          <span>{probA}%</span>
          <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/70">예상 승률</span>
          <span>{probB}%</span>
        </div>
      </div>
      <p className="mt-1.5 text-center text-[10px] text-white/35">티어 · 내전 기록 기준 예측</p>

      {(synergyNotes.length > 0 || matchupNotes.length > 0) && (
        <div className="mt-3 grid gap-2 md:grid-cols-2">
          {synergyNotes.length > 0 && (
            <NoteList title="같은 팀 궁합" Icon={Handshake} notes={synergyNotes} />
          )}
          {matchupNotes.length > 0 && (
            <NoteList title="맞라인 전적" Icon={Swords} notes={matchupNotes} />
          )}
        </div>
      )}
    </div>
  );
}

function NoteList({ title, Icon, notes }: {
  title: string;
  Icon: React.ComponentType<{ className?: string }>;
  notes: { text: string; favor: 'A' | 'B' | null }[];
}) {
  return (
    <div className="rounded-xl bg-black/20 p-3 ring-1 ring-inset ring-white/[0.05]">
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-white/50">
        <Icon className="h-3.5 w-3.5" /> {title} · {notes.length}
      </div>
      <ul className="space-y-1 text-xs">
        {notes.map((n, i) => (
          <li key={i} className="flex items-start gap-2">
            <span className={`mt-1 h-2 w-2 flex-shrink-0 rounded-full ${n.favor === 'A' ? 'bg-sky-400' : n.favor === 'B' ? 'bg-rose-400' : 'bg-white/30'}`} />
            <span className="text-white/75">{n.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
