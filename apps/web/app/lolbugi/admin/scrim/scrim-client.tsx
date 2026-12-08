'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  DndContext, PointerSensor, TouchSensor, KeyboardSensor,
  useSensor, useSensors, useDraggable, useDroppable,
  DragOverlay, pointerWithin,
  type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import {
  Swords, Shuffle, RotateCcw, Search, Users, Scale,
  ClipboardPaste, AlertTriangle, Plus, X, GripVertical, BarChart3,
  Sword, Trees, Target, Crosshair, ShieldCheck, Handshake, Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { tierRank, laneLabel, normalizeTier } from '@/lib/lol';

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

function LaneTag({ lane, className = '' }: { lane: string | null; className?: string }) {
  const first = (lane ?? '').split(',')[0].trim();
  if (!first || !LANES.includes(first as Lane)) {
    return <span className={`text-muted-foreground ${className}`}>-</span>;
  }
  const Icon = LANE_ICONS[first as Lane];
  return (
    <span className={`inline-flex items-center gap-0.5 ${className}`}>
      <Icon className="h-3 w-3" strokeWidth={2} />
      {LANE_KR[first as Lane]}
    </span>
  );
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
      toast.error('공고에서 이름을 찾지 못했습니다');
      return;
    }
    const { matched, unmatched } = matchMembers(names, members);
    setSelected(new Set(matched.map((m) => m.id)));
    setUnmatchedNames(unmatched);
    setLineups([]);
    toast.success(`${matched.length}명 매칭됨${unmatched.length ? ` · 실패 ${unmatched.length}명` : ''}`);
  };

  const handleGenerate = () => {
    if (selectedList.length < 2) return;
    setLineups([buildLineup(selectedList)]);
  };

  const handleReshuffleVariant = (idx: number) => {
    if (selectedList.length < 2) return;
    setLineups((prev) => {
      const next = [...prev];
      next[idx] = buildLineup(selectedList);
      return next;
    });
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
  const idealTen = selectedList.length === 10;

  return (
    <>
      <div className="mb-6 flex items-center gap-3">
        <Swords className="h-6 w-6 text-rose-400" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">내전 팀 짜기</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            5라인 배치 · 카드를 끌어서 라인을 바꿔보세요
          </p>
        </div>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setDraggingMember(null)}
      >
        {/* 상단: 공고 + 참가자 좌우 분할 */}
        <div className="mb-4 grid gap-4 lg:grid-cols-2">
          {/* 구인공고 */}
          <section className="rounded-md border border-border bg-card p-4">
            <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
              <ClipboardPaste className="h-4 w-4 text-sky-400" /> 구인공고 붙여넣기
              <span className="text-xs text-muted-foreground font-normal">@이름 자동 매칭</span>
            </h2>
            <textarea
              value={recruitText}
              onChange={(e) => setRecruitText(e.target.value)}
              rows={9}
              placeholder={`😆내전 하실분 모집합니다😆\n1. @김건아/92/고멘나사나이#kr1\n2. @문경록/99/...\n...`}
              className="form-input font-mono text-xs"
              style={{ lineHeight: 1.5 }}
            />
            <div className="mt-2 flex items-center gap-2">
              <button type="button" onClick={handleParseRecruit} className="btn-primary flex-1">
                <ClipboardPaste className="h-3.5 w-3.5" /> 파싱 → 자동 선택
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecruitText('');
                  setUnmatchedNames([]);
                }}
                className="btn-ghost"
                title="입력 비우기"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
            {unmatchedNames.length > 0 && (
              <div className="mt-3 flex items-start gap-2 rounded-md border border-amber-400/40 bg-amber-400/5 p-2.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-amber-400" />
                <div className="flex-1 text-xs">
                  <div className="font-medium text-amber-400">매칭 실패 {unmatchedNames.length}명</div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {unmatchedNames.map((n, i) => (
                      <code key={i} className="rounded bg-background px-1.5 py-0.5">@{n}</code>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 참가자 선택 */}
          <section className="rounded-md border border-border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <Users className="h-4 w-4 text-sky-400" /> 참가자
              </h2>
              <span
                className={
                  idealTen
                    ? 'text-xs font-semibold text-emerald-400'
                    : 'text-xs text-muted-foreground'
                }
              >
                {selectedList.length} / 10
              </span>
            </div>

            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="이름 검색"
                className="w-full rounded-md border border-border bg-background py-1.5 pl-7 pr-2 text-sm"
              />
            </div>

            <div
              className="overflow-y-auto rounded-md border border-border"
              style={{ maxHeight: 360 }}
            >
              {filteredList.length === 0 ? (
                <div className="p-4 text-center text-xs text-muted-foreground">검색 결과 없음</div>
              ) : (
                <ul className="divide-y divide-border">
                  {filteredList.map((m) => {
                    const checked = selected.has(m.id);
                    return (
                      <li key={m.id}>
                        <label
                          className={
                            checked
                              ? 'flex cursor-pointer items-center gap-2 bg-[var(--legacy-accent)]/10 px-2.5 py-1.5 text-sm'
                              : 'flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-sm hover:bg-muted/30'
                          }
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggle(m.id)}
                            className="h-4 w-4"
                          />
                          <span className="flex-1 truncate font-medium">{m.name}</span>
                          <LaneTag lane={m.mainLane} className="w-12 text-xs text-muted-foreground" />
                          <span className="w-16 truncate text-right text-[11px] text-muted-foreground">
                            {m.tierDisplay}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={handleGenerate}
                disabled={!canRun}
                className="btn-primary flex-1 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Shuffle className="h-3.5 w-3.5" /> 팀 짜기
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="btn-ghost"
                title="선택 초기화"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </section>
        </div>

        {/* 하단: 결과 (전체 폭) */}
        <section>
          {lineups.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-border bg-card py-16 text-center text-sm text-muted-foreground">
              <Swords className="h-8 w-8 opacity-40" />
              <p>위에서 참가자를 선택하고 &quot;팀 짜기&quot; 버튼을 눌러주세요</p>
            </div>
          ) : (
            <div className="space-y-4">
              {lineups.map((lineup, idx) => (
                <LineupPanel
                  key={idx}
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
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-border bg-card/50 px-3 py-3 text-xs text-muted-foreground hover:bg-card hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" /> {lineups.length + 1}안 추가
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

function LineupPanel({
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
  const diff = Math.round(Math.abs(statA.total - statB.total) * 10) / 10;
  const roundTotal = (n: number) => Math.round(n * 10) / 10;

  return (
    <div className="rounded-md border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-[var(--legacy-accent)] px-2 py-0.5 text-xs font-semibold text-black">
            {variantIdx + 1}안
          </span>
          <span
            className={
              diff === 0
                ? 'inline-flex items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-400/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-400'
                : diff <= 2
                  ? 'inline-flex items-center gap-1 rounded-md border border-sky-400/40 bg-sky-400/10 px-2 py-0.5 text-[11px] text-sky-400'
                  : 'inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[11px] text-amber-400'
            }
          >
            <Scale className="h-3 w-3" />
            {roundTotal(statA.total)} vs {roundTotal(statB.total)} · 차이 {diff}
            {diff === 0 && ' · 완벽'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onReshuffle}
            disabled={!canReshuffle}
            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
            title="이 안 재추첨"
          >
            <Shuffle className="h-3 w-3" /> 재추첨
          </button>
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground hover:border-destructive/60 hover:text-destructive"
              title="이 안 삭제"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <Prediction lineup={lineup} />

      <div className="grid gap-3 md:grid-cols-2">
        <TeamPanel
          variantIdx={variantIdx}
          side="A"
          team={lineup.A}
          stat={statA}
          accent="border-sky-400/40"
          labelColor="text-sky-400"
        />
        <TeamPanel
          variantIdx={variantIdx}
          side="B"
          team={lineup.B}
          stat={statB}
          accent="border-rose-400/40"
          labelColor="text-rose-400"
        />
      </div>
    </div>
  );
}

function TeamPanel({
  variantIdx,
  side,
  team,
  stat,
  accent,
  labelColor,
}: {
  variantIdx: number;
  side: Side;
  team: Team;
  stat: { total: number; count: number; avg: number };
  accent: string;
  labelColor: string;
}) {
  return (
    <div className={`rounded-md border ${accent} bg-background/50 p-3`}>
      <div className="mb-2 flex items-baseline justify-between">
        <div className={`text-sm font-bold ${labelColor}`}>
          {side} 팀 <span className="text-xs text-muted-foreground">({stat.count}명)</span>
        </div>
        <div className="text-xs text-muted-foreground">
          합 <b className="text-foreground">{stat.total}</b>
          {' · 평 '}<b className="text-foreground">{stat.avg.toFixed(1)}</b>
        </div>
      </div>

      <ul className="space-y-1">
        {LANES.map((lane) => (
          <Slot
            key={lane}
            id={slotId(variantIdx, side, lane)}
            lane={lane}
            member={team[lane]}
          />
        ))}
      </ul>
    </div>
  );
}

function Slot({ id, lane, member }: { id: string; lane: Lane; member: Scored | null }) {
  const { isOver, setNodeRef } = useDroppable({ id });

  return (
    <li
      ref={setNodeRef}
      className={
        isOver
          ? 'rounded-md border border-[var(--legacy-accent)] bg-[var(--legacy-accent)]/15 transition-colors'
          : 'rounded-md border border-transparent transition-colors'
      }
    >
      <div className="flex items-center gap-2 px-1 py-0.5">
        <span className="w-10 flex-shrink-0 font-mono text-[10px] text-muted-foreground">
          {LANE_KR[lane]}
        </span>
        {member ? (
          <DraggableCard id={id} member={member} />
        ) : (
          <div className="flex-1 rounded-md border border-dashed border-border bg-background/30 px-2.5 py-1.5 text-xs italic text-muted-foreground">
            — 비어있음 —
          </div>
        )}
      </div>
    </li>
  );
}

function DraggableCard({ id, member }: { id: string; member: Scored }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={
        isDragging
          ? 'flex flex-1 cursor-grabbing items-center gap-2 rounded-md border border-[var(--legacy-accent)] bg-background px-2.5 py-1.5 text-xs opacity-30 shadow-sm'
          : 'flex flex-1 cursor-grab items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs transition-colors hover:border-[var(--legacy-accent)]/60 active:cursor-grabbing'
      }
    >
      <GripVertical className="h-3 w-3 flex-shrink-0 text-muted-foreground" />
      <span className="flex-1 truncate font-medium">{member.name}</span>
      <LaneTag lane={member.mainLane} className="text-[10px] text-muted-foreground" />
      <span className="w-16 truncate text-right text-[10px] text-muted-foreground">
        {member.tierDisplay}
      </span>
    </div>
  );
}

function DragCard({ member }: { member: Scored }) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-[var(--legacy-accent)] bg-background px-2.5 py-1.5 text-xs shadow-lg">
      <GripVertical className="h-3 w-3 flex-shrink-0 text-[var(--legacy-accent)]" />
      <span className="font-medium">{member.name}</span>
      <LaneTag lane={member.mainLane} className="text-[10px] text-muted-foreground" />
      <span className="text-[10px] text-muted-foreground">{member.tierDisplay}</span>
    </div>
  );
}

// 내전 기록 기반 예상 승률 + 같은 팀 궁합 · 맞라인 전적
type PredictResult = {
  probA: number; tierA: string; tierB: string;
  notes: { kind: 'synergy' | 'matchup'; text: string; favor: 'A' | 'B' | null }[];
};

function Prediction({ lineup }: { lineup: Lineup }) {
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

  if (!result) return null;
  const probA = Math.round(result.probA * 10) / 10;
  const probB = Math.round((100 - result.probA) * 10) / 10;
  const skew = Math.abs(probA - 50);
  const skewTone =
    skew < 5 ? 'emerald' : skew < 10 ? 'sky' : skew < 20 ? 'amber' : 'rose';
  const skewLabel =
    skew < 5 ? '완벽 밸런스' :
    skew < 10 ? '밸런스 좋음' :
    skew < 20 ? '한쪽 우세' : '큰 격차';
  // (주: "재추첨 추천" 문구는 제거)
  const synergyNotes = result.notes.filter((n) => n.kind === 'synergy');
  const matchupNotes = result.notes.filter((n) => n.kind === 'matchup');

  return (
    <div className="mb-3 overflow-hidden rounded-lg border border-border bg-gradient-to-r from-sky-500/5 via-background to-rose-500/5">
      {/* 승률 바 */}
      <div className="px-3.5 pt-3 pb-2.5">
        <div className="mb-1.5 flex items-center justify-between text-[10px]">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-sky-400">A팀</span>
            <span className="text-muted-foreground">· {result.tierA}</span>
          </div>
          <div className="flex items-center gap-1 text-muted-foreground">
            <BarChart3 className="h-3 w-3 text-violet-400" />
            예상 승률
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-muted-foreground">{result.tierB} ·</span>
            <span className="font-bold text-rose-400">B팀</span>
          </div>
        </div>

        <div className="relative h-6 overflow-hidden rounded-md bg-rose-500/25">
          <div
            className="absolute inset-y-0 left-0 bg-gradient-to-r from-sky-500 to-sky-400"
            style={{ width: `${probA}%` }}
          />
          <div className="relative flex h-full items-center justify-between px-3 text-[11px] font-bold">
            <span className="text-black drop-shadow-sm">{probA}%</span>
            <span className="text-white drop-shadow-sm">{probB}%</span>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-center">
          <span
            className={
              skewTone === 'emerald'
                ? 'inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400'
                : skewTone === 'sky'
                  ? 'inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-400/10 px-2 py-0.5 text-[10px] font-semibold text-sky-400'
                  : skewTone === 'amber'
                    ? 'inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold text-amber-400'
                    : 'inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-400/10 px-2 py-0.5 text-[10px] font-semibold text-rose-400'
            }
          >
            {skewTone === 'emerald' || skewTone === 'sky'
              ? <Zap className="h-2.5 w-2.5" />
              : <AlertTriangle className="h-2.5 w-2.5" />}
            {skewLabel}
          </span>
        </div>
      </div>

      {/* 노트 */}
      {(synergyNotes.length > 0 || matchupNotes.length > 0) && (
        <div className="grid border-t border-border bg-background/40 md:grid-cols-2 md:divide-x md:divide-border">
          {synergyNotes.length > 0 && (
            <div className="px-3.5 py-2.5">
              <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <Handshake className="h-3 w-3 text-emerald-400" /> 궁합 {synergyNotes.length}건
              </div>
              <ul className="space-y-0.5 text-[11px]">
                {synergyNotes.map((n, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <span className={n.favor === 'A' ? 'text-sky-400' : 'text-rose-400'}>●</span>
                    <span className="text-foreground/80">{n.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {matchupNotes.length > 0 && (
            <div className="px-3.5 py-2.5">
              <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <Swords className="h-3 w-3 text-amber-400" /> 맞라인 {matchupNotes.length}건
              </div>
              <ul className="space-y-0.5 text-[11px]">
                {matchupNotes.map((n, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <span className={n.favor === 'A' ? 'text-sky-400' : n.favor === 'B' ? 'text-rose-400' : 'text-muted-foreground'}>●</span>
                    <span className="text-foreground/80">{n.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
