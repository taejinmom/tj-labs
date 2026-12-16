'use client';

import { useEffect, useState } from 'react';
import { useDraggable, useDroppable, type Modifier } from '@dnd-kit/core';
import {
  Shuffle, X, Sword, Trees, Target, Crosshair, ShieldCheck, Handshake, Swords, Check, Copy, AlertTriangle, ArrowRight, UserPlus, Armchair,
Send, } from 'lucide-react';
import { TierChip } from './ui';
import {
  LANES, LANE_KR, KR_TO_LANE, benchSpot, brokenRules, diffFrom, lanesOf, playerIds, slotIds, slotSpot,
  type Lane, type Rules, type Scored, type Side, type Spot, type Variant,
} from './lineup';

export const LANE_ICONS: Record<Lane, typeof Sword> = { TOP: Sword, JUNGLE: Trees, MID: Target, BOT: Crosshair, SUPPORT: ShieldCheck };

// 내전 기록 기반 예상 승률 + 같은 팀 궁합 · 맞라인 전적
type TeamSynergy = { pairs: number; games: number; wins: number; winRate: number | null };
type MatchupNote = {
  kind: 'matchup'; laneKr: string; blue: string; red: string; games: number;
  laneGames: number; laneBlue: number; laneRed: number; winBlue: number; winRed: number;
};
export type PredictResult = {
  probA: number; tierA: string; tierB: string;
  notes: (MatchupNote | { kind: 'synergy' })[];
  teamSynergy?: { A: TeamSynergy; B: TeamSynergy };
};

export type Predicted = PredictResult | 'error' | 'uneven' | null; // uneven: 두 팀 인원이 달라 승률을 말할 수 없음

export function verdictOf(r: Predicted) {
  if (r === 'uneven') return { label: '두 팀 인원이 달라요', tone: 'text-amber-200 ring-amber-300/40' };
  if (!r) return { label: '계산 중', tone: 'text-white/70 ring-white/15' };
  if (r === 'error') return { label: '승률 계산 실패', tone: 'text-amber-200 ring-amber-300/40' };
  const skew = Math.abs(r.probA - 50), side = r.probA > 50 ? '블루' : '레드';
  if (skew < 5) return { label: '팽팽함', tone: 'text-emerald-200 ring-emerald-300/40 bg-emerald-400/10' };
  if (skew < 10) return { label: '균형 좋음', tone: 'text-sky-200 ring-sky-300/40 bg-sky-400/10' };
  if (skew < 20) return { label: `${side} 우세`, tone: 'text-amber-200 ring-amber-300/40 bg-amber-400/10' };
  return { label: `${side} 크게 우세 · 다시 짜기 권장`, tone: 'text-rose-200 ring-rose-300/40 bg-rose-400/10' };
}
const probs = (r: PredictResult) => {
  const a = Math.round(r.probA * 10) / 10;
  return [a, Math.round((100 - a) * 10) / 10] as const;
};
export const probText = (r: Predicted) => (r && typeof r !== 'string' ? `블루 ${probs(r)[0]}% : ${probs(r)[1]}% 레드` : verdictOf(r).label);

/** 편성이 바뀔 때마다 예상 승률을 다시 받는다 — 새 결과를 받을 때까지는 이전 결과를 유지해 하단 패널이 깜빡이지 않도록 한다 */
function usePredict(v: Variant): PredictResult | 'error' | null {
  const [got, setGot] = useState<{ body: string; result: PredictResult | 'error' } | null>(null);
  const team = (side: Side) => LANES.flatMap((lane) => (v[side][lane] != null ? [{ memberId: v[side][lane]!, lane }] : []));
  const body = JSON.stringify({ teamA: team('A'), teamB: team('B') });
  useEffect(() => {
    const ac = new AbortController();
    const t = setTimeout(() => {
      fetch('/api/lolbugi/scrim-stats/predict', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: ac.signal,
      })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((result: PredictResult) => setGot({ body, result }))
        .catch(() => { if (!ac.signal.aborted) setGot({ body, result: 'error' }); });
    }, 300);
    return () => { clearTimeout(t); ac.abort(); };
  }, [body]);
  // stale-while-revalidate: 편성이 바뀌어도 새 결과가 올 때까지 이전 결과를 계속 보여준다.
  // 첫 로드만 null 반환.
  return got?.result ?? null;
}

export function LineupBoard({
  variant: v, no, selected, rules, byId, confirmedRound, picked, canDelete,
  onSpot, onFill, onReshuffle, onRemove, onCopy, onDiscord, onConfirm, onUnconfirm, onNext, onPredict,
}: {
  variant: Variant;
  no: number;
  selected: number[];
  rules: Rules;
  byId: Map<number, Scored>;
  confirmedRound: number | null; // 이 안이 오늘 몇 판으로 확정됐는지
  picked: Spot | null;
  canDelete: boolean;
  onSpot: (spot: Spot) => void;
  onFill: () => void;
  onReshuffle: () => void;
  onRemove: () => void;
  onCopy: () => void;
  onDiscord?: () => void; // 봇이 켜져 있을 때만
  onConfirm: () => void;
  onUnconfirm: () => void;
  onNext: () => void;
  onPredict: (r: Predicted) => void;
}) {
  const got = usePredict(v);
  const result: Predicted = slotIds(v.A).length === slotIds(v.B).length ? got : 'uneven';
  useEffect(() => { onPredict(result); }, [result]); // eslint-disable-line react-hooks/exhaustive-deps
  const ok = got && got !== 'error' ? got : null;
  const name = (id: number) => byId.get(id)?.name ?? '?';
  const matchups = (ok?.notes.filter((n) => n.kind === 'matchup') ?? []) as MatchupNote[];
  const { removed, added } = diffFrom(v, selected);
  const broken = brokenRules(v, rules, name);
  const confirmed = confirmedRound != null;
  const pickedId = !picked ? null : picked.startsWith('W-') ? Number(picked.slice(2)) : v[picked[0] as Side][picked.slice(2) as Lane];

  const seat = (side: Side, lane: Lane, mu?: MatchupNote) => {
    const spot = slotSpot(side, lane);
    const id = v[side][lane];
    const own = mu ? (side === 'A' ? mu.laneBlue : mu.laneRed) : 0;
    return (
      <Seat dndId={`${v.id}|${spot}`} side={side} lane={lane} member={id != null ? byId.get(id) ?? null : null}
        picked={picked === spot} picking={picked != null} fixed={id != null && rules.lanes[id] === lane} onPress={() => onSpot(spot)}
        matchup={mu && { own, opp: mu.laneGames - own, games: mu.laneGames }} />
    );
  };

  return (
    <div id={`board-${v.id}`} className={`scrim-panel scroll-mt-28 md:scroll-mt-16 overflow-hidden ${confirmed ? '!border-emerald-300/40' : ''}`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-3 py-3 sm:px-5">
        <span className="rounded-lg bg-white/10 px-2.5 py-1 text-sm font-black text-white">{no}안</span>
        {confirmed && (
          <span className="flex items-center gap-1 rounded-lg bg-emerald-400/15 px-2.5 py-1 text-sm font-bold text-emerald-200">
            <Check className="h-4 w-4" /> {confirmedRound}판 확정
          </span>
        )}
        <div className="flex w-full flex-wrap items-center gap-1.5 max-sm:[&>button]:!px-2.5 sm:ml-auto sm:w-auto">
          {confirmed ? (
            <>
              <button type="button" onClick={onNext} className="scrim-btn !py-1.5">다음 판 짜기 <ArrowRight className="h-4 w-4" /></button>
              <button type="button" onClick={onUnconfirm} className="scrim-ghost !py-1.5">확정 취소</button>
            </>
          ) : (
            <>
              <button type="button" onClick={onConfirm} className="scrim-btn !py-1.5"><Check className="h-4 w-4" /> 이 팀으로 확정</button>
              <button type="button" onClick={onReshuffle} className="scrim-ghost !py-1.5"><Shuffle className="h-3.5 w-3.5" /> 다시 짜기</button>
            </>
          )}
          <button type="button" onClick={onCopy} className="scrim-ghost !py-1.5"><Copy className="h-3.5 w-3.5" /> 카톡용 복사</button>
          {onDiscord && <button type="button" onClick={onDiscord} className="scrim-ghost !py-1.5"><Send className="h-3.5 w-3.5" /> 디스코드</button>}
          {canDelete && (
            <button type="button" onClick={onRemove} className="scrim-ghost !px-2 !py-2 hover:!text-rose-300" aria-label={`${no}안 지우기`} title="이 안 지우기">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {(removed.length > 0 || added.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 bg-amber-400/10 px-3 py-2.5 text-sm text-amber-100 sm:px-5" role="status">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">
            선택과 다름: {[
              removed.length > 0 && `${removed.map(name).join('·')} 빠짐`,
              added.length > 0 && `${added.map(name).join('·')} 추가`,
            ].filter(Boolean).join(' / ')}
          </span>
{confirmed ? <span className="text-white/75">확정한 판은 그대로 두고 다음 판부터 반영돼요</span> : <button type="button" onClick={onFill} className="scrim-btn !py-1.5">
            <UserPlus className="h-4 w-4" /> {removed.some((id) => playerIds(v).includes(id)) ? '빠진 자리만 채우기' : '이 편성에 반영'}
          </button>}
        </div>
      )}

      <WinBar result={result} countA={slotIds(v.A).length} countB={slotIds(v.B).length} />
      <ReasonBox result={result} teamSynergy={ok?.teamSynergy ?? null} matchups={matchups} />

      {picked && (
        <div className="px-3 pb-2 text-center text-sm font-semibold text-amber-200 sm:px-5" aria-live="polite">
          {pickedId != null ? name(pickedId) : '빈 자리'} 선택됨 · 바꿀 자리를 누르세요
          <button type="button" onClick={() => onSpot(picked)} className="ml-2 underline underline-offset-2">취소</button>
        </div>
      )}

      {/* 라인별 맞대결 */}
      <div className="mx-auto max-w-5xl space-y-1.5 px-2.5 pb-4 sm:px-5">
        {LANES.map((lane) => {
          const Icon = LANE_ICONS[lane];
          const mu = matchups.find((n) => KR_TO_LANE[n.laneKr] === lane && n.laneGames >= 3);
          return (
            <div key={lane} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 sm:gap-3">
              {seat('A', lane, mu)}
              <div className="flex w-9 flex-col items-center gap-0.5 sm:w-14">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.06] ring-1 ring-inset ring-white/10">
                  <Icon className="h-4 w-4 text-white/80" />
                </span>
                <span className="text-xs font-semibold text-white/70">{LANE_KR[lane]}</span>
              </div>
              {seat('B', lane, mu)}
            </div>
          );
        })}

        {!picked && <p className="text-center text-xs text-white/60">두 사람을 차례로 누르거나 끌어서 자리 바꾸기</p>}
        {v.bench.length > 0 && (
          <div className="!mt-4 rounded-xl bg-black/25 p-3 ring-1 ring-inset ring-white/[0.06]">
            <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-white/80">
              <Armchair className="h-4 w-4" /> 대기 {v.bench.length}명
              <span className="text-xs font-normal text-white/60">· 선수와 맞바꿀 수 있어요</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {v.bench.map((id) => byId.has(id) && (
                <BenchChip key={id} dndId={`${v.id}|${benchSpot(id)}`} member={byId.get(id)!} picked={picked === benchSpot(id)} onPress={() => onSpot(benchSpot(id))} />
              ))}
            </div>
          </div>
        )}

        {broken.length > 0 && <p className="!mt-3 text-sm text-amber-200">고정 조건과 다름: {broken.join(' / ')}</p>}
        {/* 하단 정보 섹션 — min-height 로 라인업 교체 시 레이아웃 흔들림 최소화 */}
        <div className="!mt-5 min-h-[280px] space-y-4">
          {matchups.length > 0 && <MatchupBox notes={matchups} />}
          {ok?.teamSynergy && (ok.teamSynergy.A.games > 0 || ok.teamSynergy.B.games > 0) && (
            <TeamSynergySummary a={ok.teamSynergy.A} b={ok.teamSynergy.B} />
          )}
        </div>
      </div>
    </div>
  );
}

// 끌기와 누르기를 함께 받는 자리
function useSeat(dndId: string, empty: boolean) {
  const drag = useDraggable({ id: dndId, disabled: empty });
  const drop = useDroppable({ id: dndId });
  return {
    ref: (el: HTMLElement | null) => { drag.setNodeRef(el); drop.setNodeRef(el); },
    listeners: drag.listeners,
    isDragging: drag.isDragging,
    isOver: drop.isOver && !drag.isDragging,
  };
}
// 길게 눌러 끌 때 글자 선택·메뉴가 뜨지 않게 하고, 그냥 밀면 화면이 스크롤되게
const TOUCH = 'touch-manipulation select-none [-webkit-touch-callout:none]';

function Seat({ dndId, side, lane, member, matchup, picked, picking, fixed, onPress }: {
  dndId: string; side: Side; lane: Lane; member: Scored | null; picked: boolean; picking: boolean; fixed: boolean; onPress: () => void;
  matchup?: { own: number; opp: number; games: number };
}) {
  const seat = useSeat(dndId, !member);
  const blue = side === 'A';
  const where = `${blue ? '블루' : '레드'} ${LANE_KR[lane]}`;
  const mark = picked ? 'ring-2 ring-amber-300' : seat.isOver ? `ring-2 ${blue ? 'ring-sky-300' : 'ring-rose-300'}` : null;
  if (!member) {
    return (
      <button ref={seat.ref} type="button" onClick={onPress} aria-label={`${where} 빈 자리`} disabled={!picking}
        className={`flex h-16 w-full items-center rounded-xl border border-dashed border-white/15 px-3 text-sm text-white/60 sm:h-14 ${blue ? 'justify-end' : ''} ${picking ? 'hover:bg-white/[0.06]' : ''} ${mark ?? ''}`}>
        {picking ? '여기로 옮기기' : '빈 자리'}
      </button>
    );
  }
  const offLane = !lanesOf(member).includes(lane);
  const muColor = !matchup ? '' : matchup.own > matchup.opp ? 'text-emerald-300' : matchup.own < matchup.opp ? 'text-rose-300' : 'text-white/70';
  return (
    <button
      ref={seat.ref}
      {...seat.listeners}
      type="button"
      onClick={onPress}
      aria-pressed={picked}
      aria-label={`${where} ${member.name}`}
      className={`relative flex h-16 w-full cursor-grab items-center gap-2 overflow-hidden rounded-xl px-3 transition-all active:cursor-grabbing sm:h-14 sm:gap-3 sm:px-4 ${TOUCH} ${
        blue ? 'flex-row-reverse bg-gradient-to-l from-sky-500/25 to-sky-500/[0.05]' : 'bg-gradient-to-r from-rose-500/25 to-rose-500/[0.05]'
      } ${mark ?? `ring-1 ring-inset ${blue ? 'ring-sky-300/25 hover:ring-sky-300/60' : 'ring-rose-300/25 hover:ring-rose-300/60'}`} ${seat.isDragging ? 'opacity-30' : ''}`}
    >
      <span className={`absolute inset-y-2 w-1 rounded-full ${blue ? 'right-0 bg-sky-400' : 'left-0 bg-rose-400'}`} />
      <div className={`min-w-0 flex-1 ${blue ? 'text-right' : 'text-left'}`}>
        <div className={`flex flex-col gap-0.5 sm:items-center sm:gap-2 ${blue ? 'items-end sm:flex-row-reverse' : 'items-start sm:flex-row'}`}>
          <span className="max-w-full truncate text-base font-bold leading-tight text-white sm:text-xl">{member.name}</span>
          <div className="flex items-center gap-1.5 overflow-hidden">
          <TierChip tier={member.tierDisplay} size="xs" />
          {fixed && <span className="whitespace-nowrap text-xs text-white/75">라인 고정</span>}
          {offLane && !fixed && (
            <span className="hidden whitespace-nowrap text-xs text-amber-200/90 sm:inline">
              주 {LANE_KR[member.laneFirst as Lane] ?? '라인 미정'}
            </span>
          )}
          </div>
        </div>
      </div>
      {matchup && (
        <span className={`hidden text-center sm:block ${muColor}`} title={`맞라인 상대와 라인전 ${matchup.games}판 중 ${fmt(matchup.own)}판 우세`}>
          <span className="block text-lg font-bold leading-none tabular-nums">{fmt(matchup.own)}</span>
          <span className="mt-1 block text-xs text-white/60">{matchup.games}판 중</span>
        </span>
      )}
    </button>
  );
}

function BenchChip({ dndId, member, picked, onPress }: { dndId: string; member: Scored; picked: boolean; onPress: () => void }) {
  const seat = useSeat(dndId, false);
  return (
    <button ref={seat.ref} {...seat.listeners} type="button" onClick={onPress} aria-pressed={picked} aria-label={`대기 ${member.name}`}
      className={`flex min-h-11 cursor-grab items-center gap-2 rounded-xl bg-white/[0.07] px-3 py-2 text-base font-bold text-white ${TOUCH} ${
        picked ? 'ring-2 ring-amber-300' : seat.isOver ? 'ring-2 ring-white/60' : 'ring-1 ring-inset ring-white/15 hover:ring-white/40'} ${seat.isDragging ? 'opacity-30' : ''}`}>
      {member.name} <TierChip tier={member.tierDisplay} size="xs" />
    </button>
  );
}

/** 끄는 배너를 선수 칸의 왼쪽 끝이 아니라 누른 자리에 띄운다 */
export const toPointer: Modifier = ({ activatorEvent: ev, activeNodeRect: rect, transform }) => {
  const at = !ev ? null : 'touches' in ev ? (ev as TouchEvent).touches[0] : 'clientX' in ev ? (ev as MouseEvent) : null;
  return !at || !rect ? transform : { ...transform, x: transform.x + at.clientX - rect.left, y: transform.y + at.clientY - rect.top };
};

export function DragCard({ member }: { member: Scored }) {
  return (
    <div className="pointer-events-none flex w-max -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-xl bg-zinc-700/90 px-4 py-3 text-base font-bold text-white shadow-2xl ring-1 ring-white/50 backdrop-blur">
      {member.name}
      <TierChip tier={member.tierDisplay} size="xs" />
    </div>
  );
}

function WinBar({ result, countA, countB }: { result: Predicted; countA: number; countB: number }) {
  const r = result && typeof result !== 'string' ? result : null;
  const [a, b] = r ? probs(r) : [50, 50];
  const verdict = verdictOf(result);
  return (
    <div className="mx-auto grid max-w-5xl grid-cols-2 items-center gap-x-4 gap-y-2 px-3 pb-3 pt-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:px-5">
      <div>
        <div className="text-xl font-black leading-none tracking-tight text-sky-400 sm:text-2xl">BLUE</div>
        <div className="mt-1 text-xs text-white/70">평균 {r?.tierA ?? '-'} · {countA}명</div>
      </div>
      <div className="text-right sm:order-last">
        <div className="text-xl font-black leading-none tracking-tight text-rose-400 sm:text-2xl">RED</div>
        <div className="mt-1 text-xs text-white/70">{countB}명 · 평균 {r?.tierB ?? '-'}</div>
      </div>
      <div className="relative col-span-2 h-9 overflow-hidden rounded-lg bg-rose-600/60 sm:col-span-1 sm:h-10">
        <div className="absolute inset-y-0 left-0 bg-sky-600/80 transition-[width] duration-700 ease-out" style={{ width: `${a}%` }} />
        <div className="absolute inset-y-0 w-0.5 bg-white/80 transition-[left] duration-700 ease-out" style={{ left: `calc(${a}% - 1px)` }} />
        <div className="relative flex h-full items-center justify-between gap-2 px-3 text-lg font-bold tabular-nums text-white drop-shadow sm:px-4">
          <span>{r ? `${a}%` : '-'}</span>
          <span className={`rounded-full bg-[#0b0d14]/85 px-2.5 py-0.5 text-xs font-bold ring-1 ring-inset ${verdict.tone.replace(/bg-\S+/, '')}`}>{verdict.label}</span>
          <span>{r ? `${b}%` : '-'}</span>
        </div>
      </div>
    </div>
  );
}

// 승률 "근거" 토글 — 티어차·궁합·맞라인을 한 줄씩 요약
function ReasonBox({ result, teamSynergy, matchups }: {
  result: Predicted;
  teamSynergy: { A: TeamSynergy; B: TeamSynergy } | null;
  matchups: MatchupNote[];
}) {
  const [open, setOpen] = useState(false);
  if (!result || typeof result === 'string') return null;
  const skew = Math.abs(result.probA - 50);
  const favor = result.probA > 50 ? '블루' : '레드';
  const reasons: string[] = [];
  if (result.tierA && result.tierB) reasons.push(`평균 티어 — 블루 ${result.tierA} · 레드 ${result.tierB}${skew >= 3 ? ` → ${favor} 유리` : ' → 비슷'}`);
  if (teamSynergy) {
    const a = teamSynergy.A; const b = teamSynergy.B;
    if (a.winRate != null || b.winRate != null) {
      const fmt = (s: TeamSynergy) => s.winRate != null ? `${s.winRate}% (${s.pairs}쌍)` : '-';
      reasons.push(`팀 궁합 — 블루 ${fmt(a)} · 레드 ${fmt(b)}`);
    }
  }
  if (matchups.length > 0) {
    const blueWon = matchups.filter((m) => m.laneBlue > m.laneRed).length;
    const redWon = matchups.filter((m) => m.laneRed > m.laneBlue).length;
    if (blueWon !== redWon) reasons.push(`과거 맞라인 — 블루 유리 ${blueWon}라인 · 레드 유리 ${redWon}라인`);
  }
  if (reasons.length === 0) return null;
  return (
    <div className="mx-auto max-w-5xl px-3 pb-2 sm:px-5">
      <button type="button" onClick={() => setOpen(!open)}
        className="text-[11px] font-medium text-white/50 underline-offset-2 hover:text-white/80 hover:underline">
        {open ? '근거 접기 ▲' : '왜 이 숫자? 근거 보기 ▼'}
      </button>
      {open && (
        <ul className="mt-2 space-y-1 rounded-lg bg-black/25 p-3 text-[12px] text-white/75 ring-1 ring-inset ring-white/[0.06]">
          {reasons.map((r, i) => <li key={i}>· {r}</li>)}
        </ul>
      )}
    </div>
  );
}

// 팀 전체 통합 궁합 — 팀 내 모든 2인 조합의 과거 같은 팀 승률을 합산
function TeamSynergySummary({ a, b }: { a: TeamSynergy; b: TeamSynergy }) {
  const label = (s: TeamSynergy) => {
    if (s.games < 3) return { text: '데이터 부족', tone: 'text-white/60' };
    if (s.winRate == null) return { text: '데이터 부족', tone: 'text-white/60' };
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
        <Handshake className="h-3.5 w-3.5" /> 팀 전체 궁합 <span className="font-normal text-white/60">· 팀 안 모든 2인 조합의 과거 같은 팀 전적</span>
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
          {s.winRate != null ? <span className="font-bold">{s.winRate}%</span> : <span className="text-white/60">-</span>}
          <span className="ml-1 text-white/60">({s.games}판 · {s.pairs}쌍)</span>
        </span>
      </div>
      <div className="relative h-2 overflow-hidden rounded-full bg-white/[0.08]">
        {s.winRate != null && (
          <div className={`absolute inset-y-0 left-0 ${bar} transition-[width] duration-500`} style={{ width: `${pct}%` }} />
        )}
      </div>
      <div className={`mt-1 text-xs font-semibold ${label.tone}`}>{label.text}</div>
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
        <span className="text-xs text-white/60">두 사람이 같은 라인에서 만난 기록</span>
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
      <div className={`truncate text-sm font-bold ${lead && lead !== side ? 'text-white/50' : side === 'A' ? 'text-sky-200' : 'text-rose-200'}`}>
        {side === 'A' ? n.blue : n.red}
      </div>
      <div className="text-xs tabular-nums text-white/50">경기 {side === 'A' ? n.winBlue : n.winRed}승</div>
    </div>
  );
  return (
    <div className="group relative rounded-lg bg-white/[0.03] px-3 py-2 ring-1 ring-inset ring-white/[0.05] sm:px-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
        {name('A')}
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-white/60">
            <Icon className="h-3.5 w-3.5" /> {n.laneKr} <span className="text-white/60">· {n.games}판</span>
          </div>
          {n.laneGames > 0 ? (
            <div className="text-base font-bold leading-tight tabular-nums">
              <span className={lead === 'B' ? 'text-white/60' : 'text-sky-300'}>{fmt(n.laneBlue)}</span>
              <span className="px-1.5 text-white/25">:</span>
              <span className={lead === 'A' ? 'text-white/60' : 'text-rose-300'}>{fmt(n.laneRed)}</span>
            </div>
          ) : <div className="text-xs text-white/60">라인전 기록 없음</div>}
        </div>
        {name('B')}
      </div>
      {n.laneGames > 0 && (
        <>
          <div className="mt-1.5 flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
            <div className={lead === 'B' ? 'bg-sky-500/30' : 'bg-sky-500'} style={{ width: `${bluePct}%` }} />
            <div className={`flex-1 ${lead === 'A' ? 'bg-rose-500/30' : 'bg-rose-500'}`} />
          </div>
          <div className={`mt-1.5 text-xs font-semibold ${lead === 'A' ? 'text-sky-300' : lead === 'B' ? 'text-right text-rose-300' : 'text-center text-white/55'}`}>
            {lead ? `라인전 ${lead === 'A' ? n.blue : n.red} 우세` : '라인전 비슷함'}
          </div>
        </>
      )}
      {/* 호버 시 상세 근거 카드 — 어떻게 집계된 숫자인지 */}
      <div className="pointer-events-none absolute left-1/2 top-full z-30 mt-1.5 hidden w-72 -translate-x-1/2 rounded-xl bg-[#0b0d14] p-3 text-xs ring-1 ring-inset ring-white/15 shadow-xl group-hover:block">
        <div className="mb-2 text-center font-semibold text-white/90">{n.laneKr} · {n.blue} vs {n.red}</div>
        <ul className="space-y-1 text-white/70">
          <li className="flex justify-between"><span>같은 라인 만난 판수</span><b className="text-white/90 tabular-nums">{n.games}판</b></li>
          <li className="flex justify-between"><span>라인전 15분 점수 집계</span><b className="text-white/90 tabular-nums">{n.laneGames}판</b></li>
          <li className="flex justify-between"><span>경기 승 ({n.blue} / {n.red})</span><b className="text-white/90 tabular-nums">{n.winBlue} : {n.winRed}</b></li>
          {n.laneGames > 0 && (
            <li className="flex justify-between"><span>라인전 승 ({n.blue} / {n.red})</span><b className="text-white/90 tabular-nums">{fmt(n.laneBlue)} : {fmt(n.laneRed)}</b></li>
          )}
        </ul>
        <div className="mt-2 border-t border-white/[0.08] pt-2 text-[11px] leading-relaxed text-white/55">
          15분 라인 점수차 <b className="text-white/70">2점 미만</b>은 무승부(0.5씩).
          경기 승률과 라인전 승률이 다를 수 있어요 (라인은 이겼지만 한타에서 질 수 있음).
        </div>
      </div>
    </div>
  );
}

// 라인전 무승부는 0.5 로 세므로 소수 한 자리까지
function fmt(v: number) {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}
