'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, CircleDot, Copy, Maximize2, Minimize2, Play, Plus, RotateCcw, Trophy } from 'lucide-react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { PageHero, Panel } from '../ui';
import { readNames, type RosterMember } from '../roster';
import PinballBoard, { pickAt, type Kept, type Racer, type Rule } from './board';
import { pinballHeight } from './engine';
import { MAPS, colorOf, type MapId } from './engine';

// 핀볼 룰렛 — 내전에 많이 나올수록(이길수록) 구슬이 많아지는 참여 보상 추첨.
// 구슬 수는 기간 안 내전 기록으로 자동 계산하고, 굴리기 전에 사람별로 고칠 수 있다.
// 당첨은 구슬이 실제로 출구를 지난 순서로 정한다.
const MAX_MARBLES = 300; // 이보다 많으면 판이 막히고 느려진다 — 무작위로 300개만 뽑아 굴린다

export type PinballMember = RosterMember & { status?: string };
// 달력 기준 이번 달 · 10판 이상만 — 활발한 사람만 대상. Top 10 에겐 등급별 공 개수 우대.
type Period = 'month';
const PERIODS: { id: Period; label: string }[] = [
  { id: 'month', label: '이번 달' },
];
const MIN_GAMES = 10;
/** 이번 달 판수 순위별 구슬 — 1위 7, 2~5위 5, 6~10위 3, 그 외 1 (판수 같으면 이긴 판이 많은 쪽이 위) — 2026-12-23 박태진 */
const BALLS_BY_RANK = [7, 5, 5, 5, 5, 3, 3, 3, 3, 3];
const PICK_N = 10; // 티어 지정 권한을 줄 인원
type StatPlayer = { key: string; name: string; memberId: number | null; games: number; wins: number };
type Row = { key: string; name: string; games: number; wins: number; left: boolean; manual: boolean; base: number; memberId: number | null };

const fmtDay = (iso: string) => { const d = new Date(iso); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
/** 권한 기간 글자 — 시작이 미래면 「1월 1일~1월 31일」, 아니면 「12월 31일까지」 */
const rangeText = (from: string | null | undefined, until: string | null | undefined) =>
  !until ? '' : from && new Date(from).getTime() > Date.now() ? `${fmtDay(from)}~${fmtDay(until)}` : `${fmtDay(until)}까지`;

/** 글을 클립보드로 — http 로 열었거나 막혀 있으면 예전 방식으로 한 번 더 */
async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 아래 방식으로 */ }
  const el = document.createElement('textarea');
  el.value = text;
  el.style.position = 'fixed';
  el.style.opacity = '0';
  document.body.appendChild(el);
  el.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* 못 하면 직접 복사하게 */ }
  el.remove();
  return ok;
}

/** 구슬이 너무 많으면 전체 구슬 중에서 무작위로 cap 개만 (많이 가진 사람이 그만큼 많이 남는다) */
function sample(counts: number[], cap: number): number[] {
  const total = counts.reduce((s, c) => s + c, 0);
  if (total <= cap) return counts;
  const pool = counts.flatMap((c, i) => Array.from({ length: c }, () => i));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const out = counts.map(() => 0);
  for (const o of pool.slice(0, cap)) out[o]++;
  return out;
}

/** 대기 화면용 — 무작위 없이 비율대로 줄여 보여 준다 */
function shrink(counts: number[], cap: number): number[] {
  const total = counts.reduce((s, c) => s + c, 0);
  if (total <= cap) return counts;
  return counts.map((c) => Math.floor((c * cap) / total));
}

/** 크게 보기면 판을 페이지 맨 바깥(body)에 띄워 창 전체를 덮는다 — 페이지 안의 화면 효과에 갇히지 않게 */
function BigFrame({ big, children }: { big: boolean; children: React.ReactNode }) {
  if (!big) return <div className="order-1 lg:order-none">{children}</div>;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col items-center gap-2 overflow-hidden bg-[#05060a] p-2">{children}</div>,
    document.body,
  );
}

const seg = (on: boolean) =>
  `rounded-lg px-2 py-2 text-sm transition-all ${on
    ? 'bg-white/[0.12] font-semibold text-white ring-1 ring-inset ring-white/25'
    : 'bg-white/[0.03] text-white/60 ring-1 ring-inset ring-white/[0.06] hover:bg-white/[0.07]'}`;

export default function PinballClient({ members }: { members: PinballMember[] }) {
  // 크게 보기 — 판만 화면 가득. 브라우저 전체화면도 되면 같이 (아이폰은 안 돼서 화면 덮기만)
  const [big, setBig] = useState(false);
  const kept = useRef<Kept | null>(null);
  const toggleBig = (on: boolean) => {
    setBig(on);
    if (on) document.documentElement.requestFullscreen?.().catch(() => undefined);
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
  };
  useEffect(() => {
    if (!big) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setBig(false); };
    const onFs = () => { if (!document.fullscreenElement) setBig(false); };
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFs);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', onFs); document.body.style.overflow = ''; };
  }, [big]);
  const [mode, setMode] = useState<'record' | 'names'>('names');
  const [period, setPeriod] = useState<Period>('month');
  // Top 10 수동 지정 (ADMIN+ 만 수정 가능)
  const [canAdmin, setCanAdmin] = useState(false);
  const [designated, setDesignated] = useState<number[]>([]);
  const [until, setUntil] = useState<string | null>(null);
  const [from, setFrom] = useState<string | null>(null);
  const [desigNames, setDesigNames] = useState<Record<number, string>>({});
  const [grantRange, setGrantRange] = useState<{ from: string; until: string; period: string } | null>(null);
  const applyDesignated = (d: { savedIds?: number[]; members?: { id: number; name: string }[]; from?: string | null; until?: string | null } | null) => {
    if (!d) return;
    setDesignated(d.savedIds ?? []);
    setDesigNames((m) => ({ ...m, ...Object.fromEntries((d.members ?? []).map((x) => [x.id, x.name])) }));
    setFrom(d.from ?? null);
    setUntil(d.until ?? null);
  };
  const [autoTop, setAutoTop] = useState<{ memberId: number; name: string; games: number }[]>([]);
  const [desigSaving, setDesigSaving] = useState(false);
  useEffect(() => {
    fetch('/api/auth/me').then((r) => (r.ok ? r.json() : null)).then((d) => {
      const role = d?.user?.role;
      if (role === 'SUPER' || role === 'ADMIN') setCanAdmin(true);
    }).catch(() => {});
    fetch('/api/lolbugi/scrim-stats/top-players/designated').then((r) => (r.ok ? r.json() : null)).then(applyDesignated).catch(() => {});
    fetch('/api/settings/tier-grant-period').then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.until) setGrantRange(d); }).catch(() => {});
    fetch('/api/lolbugi/scrim-stats/top-players').then((r) => (r.ok ? r.json() : null)).then((d) => { if (Array.isArray(d)) setAutoTop(d); }).catch(() => {});
  }, []);
  const toggleDesignated = (id: number) => {
    setDesignated((xs) => xs.includes(id) ? xs.filter((x) => x !== id) : xs.length < 10 ? [...xs, id] : xs);
  };
  const saveDesignated = async () => {
    setDesigSaving(true);
    try {
      const r = await fetch('/api/lolbugi/scrim-stats/top-players/designated', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ memberIds: designated }),
      });
      if (!r.ok) throw new Error(`${r.status}`);
      const d = await r.json();
      applyDesignated(d);
      toast.success(`티어 지정 권한 저장 · ${d.savedIds?.length ?? 0}명`, { description: rangeText(d.from, d.until) || undefined });
    } catch (e) {
      toast.error('저장 실패', { description: (e as Error).message });
    } finally { setDesigSaving(false); }
  };
  const [stats, setStats] = useState<StatPlayer[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [withLeft, setWithLeft] = useState(false);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [edits, setEdits] = useState<Record<string, number>>({});
  const [extra, setExtra] = useState<Row[]>([]);
  const [addName, setAddName] = useState('');
  const [addCount, setAddCount] = useState(1);
  const [text, setText] = useState('');
  const [rule, setRule] = useState<Rule>({ kind: 'first', n: 3 });
  // 내전 기록으로 바꾸면 기본은 「10명 뽑기」
  useEffect(() => { if (mode === 'record') setRule({ kind: 'top', n: PICK_N }); }, [mode]);

  // 굴리기 상태
  const [run, setRun] = useState<{ id: number; racers: Racer[]; capped: boolean; target: number } | null>(null);
  const [arrivals, setArrivals] = useState<number[]>([]);
  const [winner, setWinner] = useState<number | null>(null);
  const [showWin, setShowWin] = useState(false);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [map, setMap] = useState<MapId>('windmill');
  const runCount = useRef(0);

  // 기간을 바꾸면 그 기간 내전 기록을 다시 받는다 (통계 화면과 같은 계산)
  useEffect(() => {
    if (mode !== 'record') return;
    const ac = new AbortController();
    setLoading(true);
    fetch(`/api/lolbugi/scrim-stats?period=${period}`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((s: { players: StatPlayer[] }) => { setStats(s.players ?? []); setEdits({}); })
      .catch((e) => { if ((e as Error).name !== 'AbortError') { setStats([]); toast.error('내전 기록을 못 불러왔어요'); } })
      .finally(() => { if (!ac.signal.aborted) setLoading(false); });
    return () => ac.abort();
  }, [mode, period]);

  const statusOf = useMemo(() => new Map(members.map((m) => [m.id, m.status])), [members]);

  const rows: Row[] = useMemo(() => {
    if (mode === 'names') {
      return readNames(text, members).names.map((name) => ({ key: `n:${name}`, name, games: 0, wins: 0, left: false, manual: true, base: 1, memberId: members.find((m) => m.name === name)?.id ?? null }));
    }
    // 이번 달 10판+ 뛴 사람만. 판수 순위별 구슬: 1위 7 · 2~5위 5 · 6~10위 3 · 그 외 1
    const fromStats = (stats ?? [])
      .filter((p) => p.memberId != null && p.games >= MIN_GAMES)
      .sort((a, b) => b.games - a.games || b.wins - a.wins)
      .map((p, idx) => ({
        key: p.key, name: p.name, games: p.games, wins: p.wins, manual: false, memberId: p.memberId,
        left: statusOf.get(p.memberId!) === 'LEFT',
        base: BALLS_BY_RANK[idx] ?? 1,
      }))
      .filter((r) => withLeft || !r.left);
    return [...fromStats, ...extra];
  }, [mode, text, members, stats, statusOf, withLeft, extra]);

  const countOf = (r: Row) => Math.max(0, Math.round(edits[r.key] ?? r.base));
  const picked = rows.filter((r) => !off.has(r.key) && countOf(r) > 0);
  const counts = picked.map(countOf);
  const total = counts.reduce((s, c) => s + c, 0);
  const rolled = Math.min(total, MAX_MARBLES);
  const ruleOk = rule.kind === 'top' ? rule.n >= 1 : rule.kind !== 'nth' || (rule.n >= 1 && rule.n <= rolled);
  const listKey = picked.map((r, i) => `${r.name}:${counts[i]}`).join('|');

  // 대기 화면 — 지금 명단 그대로 위쪽에 구슬을 줄 세운다
  const preview: Racer[] = useMemo(() => {
    const c = shrink(counts, MAX_MARBLES);
    return picked.map((r, i) => ({ name: r.name, color: colorOf(i), count: c[i] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey]);

  // 굴린 뒤 명단·기준을 바꾸면 대기로 돌아간다 (다른 명단의 결과가 남아 있지 않게)
  const runKey = `${listKey}#${rule.kind}${rule.n}#${map}`;
  const lastKey = useRef(runKey);
  useEffect(() => {
    if (lastKey.current !== runKey) { lastKey.current = runKey; reset(); }
  }, [runKey]);

  function reset() {
    setRun(null); setArrivals([]); setWinner(null); setShowWin(false); setPaused(false);
  }

  const roll = () => {
    if (!total) { toast.error('구슬이 있는 사람이 없어요'); return; }
    const c = sample(counts, MAX_MARBLES);
    const racers = picked.map((r, i) => ({ name: r.name, color: colorOf(i), count: c[i] }));
    const sum = c.reduce((s, x) => s + x, 0);
    runCount.current += 1;
    setRun({ id: runCount.current, racers, capped: total > MAX_MARBLES, target: pickAt(rule, sum) });
    setArrivals([]); setWinner(null); setShowWin(false); setPaused(false);
  };

  const addPerson = () => {
    const name = addName.trim();
    if (!name) return;
    if (rows.some((r) => r.name === name)) { toast.error('이미 있는 이름이에요'); return; }
    setExtra((xs) => [...xs, { key: `x:${name}`, name, games: 0, wins: 0, left: false, manual: true, base: Math.max(1, addCount), memberId: members.find((m) => m.name === name)?.id ?? null }]);
    setAddName('');
  };

  const copyList = async () => {
    const lines = picked.map((r, i) => `${r.name} ${counts[i]}개`).join('\n');
    if (await copy(lines)) toast.success('명단을 복사했어요');
    else toast.error('복사하지 못했어요');
  };

  const racers = run?.racers ?? preview;
  const runTotal = run ? run.racers.reduce((s, r) => s + r.count, 0) : 0;
  // 사람별 등수 — 그 사람 구슬 중 처음 들어온 순서
  const ranking = useMemo(() => [...new Set(arrivals)], [arrivals]);
  // N명 뽑기: 서로 다른 사람 N명이 들어오면 끝 (명단이 N명보다 적으면 그 인원)
  const topN = run ? Math.min(rule.n, run.racers.filter((r) => r.count > 0).length) : rule.n;
  const topDone = rule.kind === 'top' && run != null && ranking.length >= topN;
  const finished = run != null && (rule.kind === 'top' ? topDone : arrivals.length >= runTotal);
  useEffect(() => {
    if (topDone && winner == null) { setWinner(ranking[0]); setPaused(true); }
  }, [topDone, winner, ranking]);
  // 다 들어오면 결과 창
  useEffect(() => { if (finished && winner != null) setShowWin(true); }, [finished, winner]);
  const status = !run ? '대기 중' : finished ? '끝' : paused ? '멈춤' : '굴리는 중';
  const ruleText = (r: Rule) => (r.kind === 'top' ? `먼저 들어온 ${r.n}명` : r.kind === 'first' ? '첫 번째 도착' : r.kind === 'last' ? '마지막 도착' : `${r.n}번째 도착`);

  return (
    <>
      <PageHero
        icon={<CircleDot className="h-5 w-5" />}
        eyebrow="롤부기 내전"
        title="핀볼"
        sub={mode === 'record' ? `이번 달 ${MIN_GAMES}판 이상 · 판수 1위 7개 · 2~5위 5개 · 6~10위 3개 · 그 외 1개` : '명단 한 줄당 구슬 1개'}
        tone="from-pink-500/15 via-violet-500/10 to-transparent"
      />

      {canAdmin && (
        <details className="scrim-rise group mb-3 rounded-xl bg-amber-500/[0.05] px-4 py-2.5 text-sm ring-1 ring-inset ring-amber-400/20">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-amber-200 [&::-webkit-details-marker]:hidden">
            <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" />
            <b className="shrink-0 whitespace-nowrap">티어 지정 권한 (운영진)</b>
            <span className="truncate text-amber-200/70">· {designated.length}명{designated.length ? ` · ${rangeText(from, until)}` : ''}</span>
          </summary>
          <div className="mt-3 space-y-2 text-xs text-white/80">
            <div className="text-white/60">핀볼로 뽑은 뒤 「권한 주기」를 누르면 여기에 그 명단이 들어옵니다. 손으로 빼거나 더할 수도 있어요 (최대 10명 · 저장하면 설정의 기간으로 새로 시작)</div>
            {designated.length === 0 ? (
              <div className="rounded-md bg-white/[0.03] py-3 text-center text-white/40">권한 받은 사람이 없어요</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {designated.map((id) => (
                  <span key={id} className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 py-1 pl-2.5 pr-1 font-semibold text-emerald-100 ring-1 ring-inset ring-emerald-400/30">
                    {desigNames[id] ?? autoTop.find((p) => p.memberId === id)?.name ?? `#${id}`}
                    <button type="button" aria-label="빼기" onClick={() => toggleDesignated(id)} className="rounded-full px-1 text-emerald-200/70 hover:bg-white/10 hover:text-white">✕</button>
                  </span>
                ))}
              </div>
            )}
            <details className="rounded-md bg-white/[0.02] px-2 py-1">
              <summary className="cursor-pointer py-1 text-white/60">다른 사람 더하기 (이번 달 판수 순)</summary>
              <div className="max-h-48 overflow-y-auto divide-y divide-white/[0.06]">
                {autoTop.filter((p) => !designated.includes(p.memberId)).length === 0 ? (
                  <div className="py-3 text-center text-white/40">더할 사람이 없어요</div>
                ) : autoTop.filter((p) => !designated.includes(p.memberId)).map((p) => (
                  <button key={p.memberId} type="button" disabled={designated.length >= 10}
                    onClick={() => { setDesigNames((m) => ({ ...m, [p.memberId]: p.name })); toggleDesignated(p.memberId); }}
                    className="flex w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-white/[0.04] disabled:opacity-40">
                    <span className="text-emerald-300">＋</span>
                    <span className="flex-1 font-semibold">{p.name}</span>
                    <span className="text-white/50 tabular-nums">{p.games}판</span>
                  </button>
                ))}
              </div>
            </details>
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-white/40">현재 지정: {designated.length}/10</span>
              <button type="button" onClick={() => void saveDesignated()} disabled={desigSaving}
                className="rounded-md bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 ring-1 ring-inset ring-emerald-400/40 disabled:opacity-40">
                {desigSaving ? '저장 중...' : '권한 저장'}
              </button>
            </div>
          </div>
        </details>
      )}

      <details className="scrim-rise group mb-4 rounded-xl bg-white/[0.03] px-4 py-2.5 text-sm ring-1 ring-inset ring-white/10">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-white/80 [&::-webkit-details-marker]:hidden">
          <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" />
          <b className="shrink-0 whitespace-nowrap text-white">어떻게 뽑나요</b>
          <span className="truncate text-white/60">· 정한 순서로 출구를 지난 구슬의 주인이 당첨</span>
        </summary>
        <ul className="mt-2 list-disc space-y-1 pl-9 text-white/70">
          <li>내전 기록: 이번 달 {MIN_GAMES}판 이상 뛴 사람 모두. 판수 순위 1위 7개 · 2~5위 5개 · 6~10위 3개 · 그 아래 1개 (판수 같으면 이긴 판이 많은 쪽이 위). 사람별로 고칠 수 있어요.</li>
          <li>「{PICK_N}명」 기준은 서로 다른 사람 {PICK_N}명이 들어오면 끝나고, 운영진은 그 {PICK_N}명에게 티어 지정 권한을 줄 수 있어요.</li>
          <li>구슬이 많을수록 당첨 확률이 높아요 (첫 번째 도착 기준 = 내 구슬 / 전체 구슬).</li>
          <li>한 판에 {MAX_MARBLES}개까지 굴려요. 넘으면 전체 구슬 중에서 무작위로 {MAX_MARBLES}개만 뽑아요.</li>
          <li>당첨 기준은 첫 번째 · 마지막 · N번째 도착 중에서 골라요. 당첨이 나와도 멈추지 않고 끝까지 굴려 전체 순위를 보여 줘요.</li>
          <li>맵은 풍차 · 지그재그 · 핀 숲 중에서 골라요. 굴리는 중에 바꾸면 처음부터 다시 굴려요.</li>
        </ul>
      </details>

      <Panel
        title="추첨판"
        Icon={CircleDot}
        delay={80}
        className="!p-3 sm:!p-4"
        right={
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 text-xs text-white/70">
              <span className={`h-2 w-2 rounded-full ${status === '굴리는 중' ? 'animate-pulse bg-emerald-400' : status === '대기 중' ? 'bg-white/40' : status === '멈춤' ? 'bg-amber-300' : 'bg-sky-300'}`} />
              {status}
            </span>
            <div className="flex rounded-lg bg-white/[0.04] p-0.5 ring-1 ring-inset ring-white/10" role="group" aria-label="속도">
              {[1, 2, 3].map((v) => (
                <button key={v} type="button" onClick={() => setSpeed(v)} aria-pressed={speed === v}
                  className={`h-7 w-9 rounded-md text-xs tabular-nums ${speed === v ? 'bg-white/15 font-semibold text-white' : 'text-white/60 hover:text-white'}`}>
                  ×{v}
                </button>
              ))}
            </div>
          </div>
        }
      >

        <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)_20rem]">
          {/* 왼쪽 — 당첨·도착 순서 (휴대폰에선 맨 아래) */}
          <div className="order-3 grid content-start gap-3 lg:order-none">
            <div className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.08]">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white/70">
                <Trophy className="h-3.5 w-3.5 text-amber-300" /> 당첨 <span className="font-normal text-white/50">({ruleText(rule)})</span>
              </h3>
              {rule.kind === 'top' && run ? (
                <p className="mt-2 text-sm text-white/80">{ranking.length === 0 ? '구슬이 내려가는 중…' : ranking.slice(0, topN).map((o) => run.racers[o].name).join(', ')} <span className="text-white/45">({Math.min(ranking.length, topN)}/{topN})</span></p>
              ) : winner != null && run ? (
                <p className="mt-2 truncate text-2xl font-black" style={{ color: run.racers[winner].color }}>{run.racers[winner].name}</p>
              ) : (
                <p className="mt-2 text-sm text-white/50">{run ? '구슬이 내려가는 중…' : '구슬을 굴리면 여기에 나와요'}</p>
              )}
            </div>
            <div className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.08]">
              <h3 className="mb-2 flex items-center justify-between text-xs font-semibold text-white/70">
                도착 순서 <span className="tabular-nums text-white/50">{arrivals.length} / {run ? runTotal : Math.min(total, MAX_MARBLES)}</span>
              </h3>
              {arrivals.length === 0 ? (
                <p className="text-xs text-white/45">아직 없음</p>
              ) : (
                <ol className="max-h-72 space-y-1 overflow-y-auto pr-1 text-sm">
                  {arrivals.map((o, i) => {
                    const hit = run && i + 1 === run.target;
                    return (
                      <li key={i} className={`flex items-center gap-2 ${hit ? 'font-bold text-white' : 'text-white/75'}`}>
                        <span className="w-7 shrink-0 text-right text-xs tabular-nums text-white/45">{i + 1}</span>
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: run!.racers[o].color }} />
                        <span className="truncate">{run!.racers[o].name}</span>
                        {hit && <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-300" />}
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
            {racers.length > 0 && (
              <div className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.08]">
                <h3 className="mb-2 text-xs font-semibold text-white/70">구슬 색</h3>
                <ul className="grid max-h-60 grid-cols-2 gap-x-3 gap-y-1 overflow-y-auto text-xs text-white/75 lg:grid-cols-1">
                  {racers.map((r, i) => (
                    <li key={i} className="flex min-w-0 items-center gap-1.5">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.color }} />
                      <span className="truncate">{r.name}</span>
                      <span className="ml-auto shrink-0 tabular-nums text-white/45">
                        {run ? `${arrivals.filter((o) => o === i).length}/` : ''}{r.count}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* 가운데 — 판 (휴대폰에선 맨 위) */}
          <BigFrame big={big}>
            <div className="flex w-full max-w-[460px] items-center justify-end gap-2" style={big ? { maxWidth: 'none' } : undefined}>
              {big && run && <span className="mr-auto text-xs text-white/60">{ruleText(rule)} · 도착 {arrivals.length}/{run.racers.reduce((a, r) => a + r.count, 0)}</span>}
              {big && <button type="button" onClick={roll} disabled={!total || !ruleOk} className="scrim-btn !py-1.5 text-xs"><Play className="h-3.5 w-3.5" /> {run ? '다시 굴리기' : '굴리기'}</button>}
              <button type="button" onClick={() => toggleBig(!big)} className="scrim-ghost !py-1.5 text-xs">
                {big ? <><Minimize2 className="h-3.5 w-3.5" /> 닫기</> : <><Maximize2 className="h-3.5 w-3.5" /> 크게 보기</>}
              </button>
            </div>
            <PinballBoard
              big={big}
              keep={kept}
              racers={racers}
              height={pinballHeight(racers.reduce((a, r) => a + r.count, 0), mode === 'record')}
              runId={run?.id ?? 0}
              speed={speed}
              paused={paused}
              target={run?.target ?? 1}
              onArrive={setArrivals}
              map={map}
              onDecide={(o) => setWinner(o)}
              overlay={winner != null && run ? (
                finished ? (showWin && (
                  // 다 들어오면 — 당첨과 전체 순위 (사람마다 처음 들어온 구슬 기준)
                  <div className="absolute inset-0 flex items-center justify-center p-4">
                    <div className="scrim-pop flex max-h-[85%] w-full max-w-xs flex-col rounded-2xl bg-[#0b0d14]/95 p-5 text-center ring-1 ring-white/20 backdrop-blur">
                      <Trophy className="mx-auto h-8 w-8 shrink-0 text-amber-300" />
                      <p className="mt-2 text-xs text-white/65">{ruleText(rule)}</p>
                      {rule.kind === 'top'
                        ? <p className="mt-1 text-2xl font-black text-white">{topN}명 뽑힘</p>
                        : <p className="mt-1 break-all text-3xl font-black" style={{ color: run.racers[winner].color }}>{run.racers[winner].name}</p>}
                      <ol className="mt-3 min-h-0 flex-1 space-y-0.5 overflow-y-auto border-t border-white/10 pt-2 text-left text-sm">
                        {(rule.kind === 'top' ? ranking.slice(0, topN) : ranking).map((o, i) => (
                          <li key={o} className={`flex items-center gap-2 rounded px-1.5 py-0.5 ${rule.kind === 'top' || o === winner ? 'bg-amber-300/15 font-bold text-white' : 'text-white/75'}`}>
                            <span className="w-8 shrink-0 text-right text-xs tabular-nums text-white/50">{i + 1}등</span>
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: run.racers[o].color }} />
                            <span className="truncate">{run.racers[o].name}</span>
                          </li>
                        ))}
                      </ol>
                      {canAdmin && mode === 'record' && rule.kind === 'top' && (
                        <button type="button" onClick={() => {
                          const ids = ranking.slice(0, topN).map((o) => picked[o]?.memberId).filter((x): x is number => typeof x === 'number');
                          if (ids.length === 0) { toast.error('지정할 회원이 없어요 (일반 명단은 불가)'); return; }
                          fetch('/api/lolbugi/scrim-stats/top-players/designated', {
                            method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
                            body: JSON.stringify({ memberIds: ids }),
                          }).then((r) => r.ok ? r.json() : Promise.reject(new Error(`${r.status}`)))
                            .then((d) => { applyDesignated(d); toast.success(`티어 지정 권한 ${d.savedIds?.length ?? 0}명`, { description: `${rangeText(d.from, d.until)} · 이전 권한은 없어짐` }); })
                            .catch((e) => toast.error('권한을 주지 못했어요', { description: (e as Error).message }));
                        }} className="scrim-btn mt-3 shrink-0 !py-1.5 text-xs">
                          <Trophy className="h-3.5 w-3.5" /> {topN}명에게 티어 지정 권한 주기{grantRange ? ` (${rangeText(grantRange.period === 'nextMonth' ? grantRange.from : null, grantRange.until)})` : ''}
                        </button>
                      )}
                      <button type="button" onClick={() => setShowWin(false)} className="scrim-ghost mt-2 shrink-0 !py-1.5 text-xs">닫기</button>
                    </div>
                  </div>
                )) : (
                  // 당첨이 나와도 멈추지 않는다 — 위에 작게 알리고 나머지 순위를 마저 굴린다
                  <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3">
                    <div className="scrim-pop rounded-full bg-[#0b0d14]/90 px-4 py-1.5 text-sm ring-1 ring-amber-300/40 backdrop-blur">
                      <Trophy className="mr-1 inline h-4 w-4 text-amber-300" />
                      <b style={{ color: run.racers[winner].color }}>{run.racers[winner].name}</b> 당첨 · 나머지 순위 보는 중…
                    </div>
                  </div>
                )
              ) : null}
            />
          </BigFrame>

          {/* 오른쪽 — 설정 (휴대폰에선 판 바로 아래) */}
          <div className="order-2 grid content-start gap-3 lg:order-none">
            <div className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.08]">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white/70">명단</h3>
                <span className={`text-xs tabular-nums ${total > MAX_MARBLES ? 'font-semibold text-amber-200' : 'text-white/55'}`}>{picked.length}명 · 구슬 {total}개</span>
              </div>
              <div className="mb-2 grid grid-cols-2 gap-1.5">
                <button type="button" className={seg(mode === 'names')} onClick={() => setMode('names')}>이름만 (1개씩)</button>
                <button type="button" className={seg(mode === 'record')} onClick={() => setMode('record')}>내전 기록</button>
              </div>

              {mode === 'record' ? (
                <>
                  <div className="mb-2 text-xs text-white/60">이번 달 · {MIN_GAMES}판 이상만</div>
                  <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-white/70">
                    <label className="flex items-center gap-1">
                      <input type="checkbox" checked={withLeft} onChange={(e) => setWithLeft(e.target.checked)} /> 나간 회원도
                    </label>
                  </div>
                </>
              ) : (
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={5}
                  placeholder={'이름을 줄바꿈 · 쉼표로 구분\n구인글(@이름) 그대로 붙여넣기도 가능'}
                  className="scrim-input mb-2 text-sm leading-relaxed"
                />
              )}

              {loading && mode === 'record' ? (
                <p className="py-4 text-center text-xs text-white/50">불러오는 중…</p>
              ) : rows.length === 0 ? (
                <p className="py-4 text-center text-xs text-white/50">{mode === 'record' ? '이 기간에 내전 기록이 없어요' : '이름을 넣어 주세요'}</p>
              ) : (
                <ul className="max-h-72 divide-y divide-white/[0.06] overflow-y-auto pr-1">
                  {rows.map((r) => {
                    const on = !off.has(r.key);
                    const n = countOf(r);
                    return (
                      <li key={r.key} className={`flex items-center gap-1.5 py-1 text-sm ${on ? '' : 'opacity-40'}`}>
                        <input type="checkbox" checked={on} aria-label={`${r.name} 넣기`}
                          onChange={() => setOff((s) => { const t = new Set(s); if (t.has(r.key)) t.delete(r.key); else t.add(r.key); return t; })} />
                        <span className="min-w-0 flex-1 truncate text-white" title={r.manual ? r.name : `${r.name} · ${r.games}판 ${r.wins}승`}>
                          {r.name}
                          {r.left && <span className="ml-1 text-xs text-white/50">(나감)</span>}
                          {!r.manual && <span className="ml-1 text-[11px] tabular-nums text-white/45">{r.games}판 {r.wins}승</span>}
                        </span>
                        {mode === 'record' ? (
                          <input type="number" min={0} max={300} value={n} aria-label={`${r.name} 구슬 수`}
                            onChange={(e) => setEdits((x) => ({ ...x, [r.key]: Math.max(0, Math.min(300, +e.target.value || 0)) }))}
                            className="scrim-input !w-14 shrink-0 !px-1.5 !py-0.5 text-center" />
                        ) : (
                          <span className="w-14 shrink-0 text-center text-xs text-white/60">1개</span>
                        )}
                        <span className="w-11 shrink-0 text-right text-[11px] tabular-nums text-white/55">
                          {on && total ? `${((n / total) * 100).toFixed(1)}%` : '–'}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}

              {mode === 'record' && (
                <div className="mt-2 flex items-center gap-1">
                  <input value={addName} onChange={(e) => setAddName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addPerson(); }}
                    placeholder="사람 추가 (이름)" className="scrim-input min-w-0 flex-1 !py-1 text-sm" />
                  <input type="number" min={1} max={300} value={addCount} onChange={(e) => setAddCount(Math.max(1, +e.target.value || 1))}
                    aria-label="추가할 사람 구슬 수" className="scrim-input !w-14 !px-1.5 !py-1 text-center text-sm" />
                  <button type="button" onClick={addPerson} className="scrim-ghost !px-2 !py-1 text-xs" aria-label="사람 추가"><Plus className="h-3.5 w-3.5" /></button>
                </div>
              )}
              <p className="mt-2 text-[11px] leading-relaxed text-white/50">
                % 는 첫 번째 도착 기준 당첨 확률이에요.
                {total > MAX_MARBLES && ` ${MAX_MARBLES}개를 넘어 무작위로 ${MAX_MARBLES}개만 굴려요.`}
              </p>
            </div>

            <div className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.08]">
              <h3 className="mb-2 text-xs font-semibold text-white/70">맵</h3>
              <div className="grid grid-cols-3 gap-1">
                {MAPS.map((m) => (
                  <button key={m.id} type="button" className={seg(map === m.id)} onClick={() => setMap(m.id)}>{m.label}</button>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.08]">
              <h3 className="mb-2 text-xs font-semibold text-white/70">당첨 기준</h3>
              <div className="grid grid-cols-4 gap-1">
                <button type="button" className={seg(rule.kind === 'top')} onClick={() => setRule({ kind: 'top', n: PICK_N })}>{PICK_N}명</button>
                <button type="button" className={seg(rule.kind === 'first')} onClick={() => setRule((r) => ({ ...r, kind: 'first' }))}>첫 번째</button>
                <button type="button" className={seg(rule.kind === 'last')} onClick={() => setRule((r) => ({ ...r, kind: 'last' }))}>마지막</button>
                <button type="button" className={seg(rule.kind === 'nth')} onClick={() => setRule((r) => ({ ...r, kind: 'nth' }))}>N번째</button>
              </div>
              {rule.kind === 'nth' && (
                <label className="mt-2 flex items-center gap-2 text-sm text-white/70">
                  <input type="number" min={1} value={rule.n} onChange={(e) => setRule((r) => ({ ...r, n: Math.max(1, +e.target.value || 1) }))}
                    className="scrim-input !w-20 !px-2 !py-1 text-center" />
                  번째로 도착한 구슬
                </label>
              )}
              {!ruleOk && <p className="mt-2 text-xs text-amber-200">굴릴 구슬 수({rolled}개)보다 클 수 없어요</p>}
              {rule.kind === 'last' && <p className="mt-2 text-[11px] text-white/50">구슬이 다 나와야 정해져요.</p>}
            </div>

            <button type="button" onClick={roll} disabled={!total || !ruleOk} className="scrim-btn w-full !py-3.5 text-base">
              {run ? <><RotateCcw className="h-4 w-4" /> 다시 굴리기</> : <><Play className="h-4 w-4" /> 구슬 굴리기</>}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={copyList} disabled={!total} className="scrim-ghost !py-2 text-xs">
                <Copy className="h-3.5 w-3.5" /> 명단 복사
              </button>
              <button type="button" onClick={reset} disabled={!run} className="scrim-ghost !py-2 text-xs">처음으로</button>
            </div>
            {paused && !showWin && run && !finished && (
              <button type="button" onClick={() => setPaused(false)} className="scrim-ghost !py-2 text-xs">
                <Play className="h-3.5 w-3.5" /> {winner != null ? '계속 보기' : '이어서'}
              </button>
            )}
            {run?.capped && <p className="text-[11px] text-amber-200">구슬이 {total}개라 무작위로 {MAX_MARBLES}개만 굴렸어요.</p>}
          </div>
        </div>
      </Panel>
    </>
  );
}
