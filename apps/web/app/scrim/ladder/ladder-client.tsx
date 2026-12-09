'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Shuffle, Play, Eye, RotateCcw, Users, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { Panel, PageHeader, Chip } from '../ui';

// 사다리 타기 — 방송용. 아래 결과는 보이고, 가운데 사다리는 첫 출발 전까지 가려 둔다.

const COLORS = ['#38bdf8', '#f472b6', '#a78bfa', '#34d399', '#fbbf24', '#fb7185', '#22d3ee', '#c084fc', '#4ade80', '#f97316', '#60a5fa', '#e879f9'];
const ROWS = 12;
const COL_W = 100;
const ROW_H = 34;
const TOP = 20;
const MAX_PLAYERS = 12;

type Preset = 'team' | 'one' | 'order' | 'custom';
const PRESET_LABEL: Record<Preset, string> = { team: '블루 / 레드', one: '당첨 1명', order: '순서 정하기', custom: '직접 입력' };

function parseNames(text: string): string[] {
  const at = [...text.matchAll(/@([^\s/#]+)/g)].map((m) => m[1].trim());
  const list = at.length > 0 ? at : text.split(/[\n,]/).map((s) => s.replace(/^\s*\d+[.)]\s*/, '').trim());
  return [...new Set(list.filter(Boolean))].slice(0, MAX_PLAYERS);
}

function presetOutcomes(p: Preset, n: number, custom: string): string[] {
  if (p === 'team') return Array.from({ length: n }, (_, i) => (i < Math.ceil(n / 2) ? '블루' : '레드'));
  if (p === 'one') return Array.from({ length: n }, (_, i) => (i === 0 ? '당첨' : '통과'));
  if (p === 'order') return Array.from({ length: n }, (_, i) => `${i + 1}번`);
  const list = custom.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
  return Array.from({ length: n }, (_, i) => list[i] ?? '꽝');
}

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// rungs[row][gap] = gap 번째 세로줄과 그 오른쪽 세로줄 사이 가로줄. 같은 높이에 붙은 가로줄은 만들지 않는다.
function makeRungs(n: number): boolean[][] {
  const rungs = Array.from({ length: ROWS }, () => Array(Math.max(n - 1, 0)).fill(false) as boolean[]);
  for (let r = 0; r < ROWS; r++) {
    for (let g = 0; g < n - 1; g++) {
      if (g > 0 && rungs[r][g - 1]) continue;
      rungs[r][g] = Math.random() < 0.42;
    }
  }
  // 모든 칸 사이에 가로줄이 하나는 있게 (아무 일도 안 일어나는 줄 방지)
  for (let g = 0; g < n - 1; g++) {
    if (rungs.some((row) => row[g])) continue;
    const free = rungs.map((row, r) => r).filter((r) => !rungs[r][g - 1] && !rungs[r][g + 1]);
    rungs[free[Math.floor(Math.random() * free.length)] ?? 0][g] = true;
  }
  return rungs;
}

const x = (c: number) => c * COL_W + COL_W / 2;
const y = (r: number) => TOP + (r + 1) * ROW_H;

function trace(start: number, rungs: boolean[][]): { end: number; points: [number, number][] } {
  let c = start;
  const pts: [number, number][] = [[x(c), 0]];
  for (let r = 0; r < ROWS; r++) {
    if (rungs[r][c]) { pts.push([x(c), y(r)], [x(c + 1), y(r)]); c++; }
    else if (c > 0 && rungs[r][c - 1]) { pts.push([x(c), y(r)], [x(c - 1), y(r)]); c--; }
  }
  pts.push([x(c), TOP + (ROWS + 1) * ROW_H + 20]);
  return { end: c, points: pts };
}

const lengthOf = (pts: [number, number][]) =>
  pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);

export default function LadderClient({ memberNames }: { memberNames: string[] }) {
  const [input, setInput] = useState('');
  const [preset, setPreset] = useState<Preset>('team');
  const [custom, setCustom] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const [outcomes, setOutcomes] = useState<string[]>([]);
  const [rungs, setRungs] = useState<boolean[][]>([]);
  const [revealed, setRevealed] = useState<number[]>([]); // 출발한 순서
  const [running, setRunning] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const n = names.length;
  const paths = useMemo(() => names.map((_, i) => trace(i, rungs)), [names, rungs]);
  const curtain = revealed.length === 0;

  const setup = () => {
    const list = parseNames(input);
    if (list.length < 2) { toast.error('참가자 2명 이상 필요'); return; }
    setNames(list);
    setOutcomes(shuffle(presetOutcomes(preset, list.length, custom)));
    setRungs(makeRungs(list.length));
    setRevealed([]);
  };

  const reshuffle = () => {
    if (n < 2) return;
    if (timer.current) clearTimeout(timer.current);
    setRunning(false);
    setOutcomes(shuffle(presetOutcomes(preset, n, custom)));
    setRungs(makeRungs(n));
    setRevealed([]);
  };

  const go = (i: number) => {
    if (revealed.includes(i)) return;
    setRevealed((r) => [...r, i]);
  };

  const goAll = () => {
    const rest = names.map((_, i) => i).filter((i) => !revealed.includes(i));
    if (rest.length === 0) return;
    setRunning(true);
    let k = 0;
    const step = () => {
      go(rest[k]);
      k++;
      if (k < rest.length) timer.current = setTimeout(step, 1100);
      else timer.current = setTimeout(() => setRunning(false), 1400);
    };
    step();
  };

  const width = Math.max(n, 2) * COL_W;
  const height = TOP + (ROWS + 1) * ROW_H + 20;
  const resultOf = (i: number) => outcomes[paths[i]?.end ?? 0];
  const done = n > 0 && revealed.length === n;

  return (
    <>
      <PageHeader
        kicker="Scrim · Ladder"
        title="사다리 타기"
        sub={<><Chip>팀 나누기 · 당첨 · 순서 정하기</Chip><Chip>이름 누르면 출발</Chip></>}
      />

      <div className="mb-5 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel title="참가자" Icon={Users} accent="text-sky-300" delay={60}
          right={<span className="text-[11px] text-white/40">최대 {MAX_PLAYERS}명</span>}>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={6}
            placeholder={'이름을 줄바꿈 · 쉼표로 구분\n구인글(@이름) 그대로 붙여넣기도 가능'}
            className="scrim-input text-sm leading-relaxed"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {memberNames.length > 0 && (
              <button type="button" className="scrim-ghost !py-1 text-[11px]"
                onClick={() => setInput((v) => (v.trim() ? v.trim() + '\n' : '') + shuffle(memberNames).slice(0, 10).join('\n'))}>
                회원 10명 무작위 넣기
              </button>
            )}
            <button type="button" className="scrim-ghost !py-1 text-[11px]" onClick={() => setInput('')}>비우기</button>
          </div>
        </Panel>

        <Panel title="결과 종류" Icon={Trophy} accent="text-amber-300" delay={120}>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {(Object.keys(PRESET_LABEL) as Preset[]).map((p) => (
              <button key={p} type="button" onClick={() => setPreset(p)}
                className={`rounded-xl px-3 py-2.5 text-sm transition-all ${
                  preset === p
                    ? 'bg-gradient-to-r from-violet-500/30 to-sky-500/20 font-semibold text-white ring-1 ring-inset ring-violet-300/50'
                    : 'bg-white/[0.03] text-white/60 ring-1 ring-inset ring-white/[0.06] hover:bg-white/[0.07]'}`}>
                {PRESET_LABEL[p]}
              </button>
            ))}
          </div>
          {preset === 'custom' && (
            <textarea
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              rows={3}
              placeholder={'결과를 줄바꿈 · 쉼표로 (모자라면 꽝)\n예: 커피, 꽝, 꽝, 치킨'}
              className="scrim-input mt-2 text-sm"
            />
          )}
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={setup} className="scrim-btn flex-1 !py-3 text-base">
              <Shuffle className="h-4 w-4" /> 사다리 만들기
            </button>
          </div>
        </Panel>
      </div>

      {n >= 2 ? (
        <section className="scrim-panel scrim-rise overflow-hidden p-4 sm:p-6" style={{ animationDelay: '160ms' }}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-white/45">{revealed.length} / {n} 출발</span>
            <div className="flex gap-1.5">
              <button type="button" onClick={goAll} disabled={running || done} className="scrim-btn !py-1.5 text-xs">
                <Play className="h-3.5 w-3.5" /> 전체 출발
              </button>
              <button type="button" onClick={reshuffle} disabled={running} className="scrim-ghost !py-1.5 text-xs">
                <RotateCcw className="h-3.5 w-3.5" /> 다시 섞기
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="mx-auto" style={{ minWidth: Math.min(n * 72, 900), maxWidth: n * 130 }}>
              {/* 출발 이름 */}
              <div className="grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
                {names.map((nm, i) => {
                  const on = revealed.includes(i);
                  return (
                    <button key={i} type="button" onClick={() => go(i)} disabled={on || running}
                      className="mx-1 truncate rounded-xl px-1 py-2 text-sm font-bold transition-all disabled:cursor-default"
                      style={{
                        color: on ? '#0b0c12' : COLORS[i % COLORS.length],
                        background: on ? COLORS[i % COLORS.length] : 'rgb(255 255 255 / 0.04)',
                        boxShadow: on ? `0 0 24px -6px ${COLORS[i % COLORS.length]}` : `inset 0 0 0 1px ${COLORS[i % COLORS.length]}55`,
                      }}>
                      {nm}
                    </button>
                  );
                })}
              </div>

              {/* 사다리 */}
              <div className="relative">
                <svg viewBox={`0 0 ${width} ${height}`} className="block w-full">
                  {names.map((_, c) => (
                    <line key={c} x1={x(c)} y1={0} x2={x(c)} y2={height} stroke="rgb(255 255 255 / 0.18)" strokeWidth={3} strokeLinecap="round" />
                  ))}
                  {!curtain && rungs.map((row, r) => row.map((on, g) => on && (
                    <line key={`${r}-${g}`} x1={x(g)} y1={y(r)} x2={x(g + 1)} y2={y(r)} stroke="rgb(255 255 255 / 0.18)" strokeWidth={3} strokeLinecap="round" />
                  )))}
                  {revealed.map((i) => (
                    <Trail key={`${i}-${rungs.length}-${names.join()}`} points={paths[i].points} color={COLORS[i % COLORS.length]} />
                  ))}
                </svg>
                {curtain && (
                  <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-white/[0.02] via-white/[0.05] to-white/[0.02] backdrop-blur-[2px]">
                    <span className="rounded-full bg-black/40 px-4 py-2 text-sm text-white/60 ring-1 ring-white/10">
                      <Eye className="mr-1.5 inline h-4 w-4" /> 이름 누르면 사다리 공개
                    </span>
                  </div>
                )}
              </div>

              {/* 도착 결과 */}
              <div className="grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
                {outcomes.map((o, c) => {
                  const who = revealed.find((i) => paths[i].end === c);
                  const color = who != null ? COLORS[who % COLORS.length] : undefined;
                  return (
                    <div key={c} className="mx-1 rounded-xl px-1 py-2 text-center text-sm font-bold transition-all"
                      style={{
                        background: color ? `${color}22` : outcomeBg(o),
                        boxShadow: color ? `inset 0 0 0 2px ${color}` : 'inset 0 0 0 1px rgb(255 255 255 / 0.08)',
                        color: color ?? outcomeColor(o),
                      }}>
                      <div className="truncate">{o}</div>
                      <div className="h-4 truncate text-[11px] font-semibold text-white/80">{who != null ? names[who] : ''}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {revealed.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-1.5">
              {revealed.map((i) => (
                <span key={i} className="scrim-pop rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset"
                  style={{ color: COLORS[i % COLORS.length], boxShadow: `inset 0 0 0 1px ${COLORS[i % COLORS.length]}66` }}>
                  {names[i]} → {resultOf(i)}
                </span>
              ))}
            </div>
          )}
          {done && preset === 'team' && (
            <div className="scrim-pop mt-4 grid gap-2 sm:grid-cols-2">
              {(['블루', '레드'] as const).map((side) => (
                <div key={side} className={`rounded-xl p-3 ring-1 ring-inset ${side === '블루' ? 'bg-sky-500/10 ring-sky-300/30' : 'bg-rose-500/10 ring-rose-300/30'}`}>
                  <div className={`mb-1 text-lg font-black ${side === '블루' ? 'text-sky-300' : 'text-rose-300'}`}>{side === '블루' ? 'BLUE' : 'RED'}</div>
                  <div className="text-sm text-white/85">{names.filter((_, i) => resultOf(i) === side).join(' · ')}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className="scrim-panel scrim-rise flex flex-col items-center justify-center gap-2 py-16 text-center" style={{ animationDelay: '180ms' }}>
          <div className="text-3xl font-black tracking-tight text-white/30">LADDER</div>
          <p className="text-sm text-white/40">참가자 입력 → 사다리 만들기</p>
        </div>
      )}
    </>
  );
}

function outcomeBg(o: string) {
  if (o === '블루') return 'rgb(56 189 248 / 0.1)';
  if (o === '레드') return 'rgb(244 63 94 / 0.1)';
  if (o === '당첨') return 'rgb(251 191 36 / 0.12)';
  return 'rgb(255 255 255 / 0.04)';
}
function outcomeColor(o: string) {
  if (o === '블루') return '#7dd3fc';
  if (o === '레드') return '#fda4af';
  if (o === '당첨') return '#fcd34d';
  return 'rgb(255 255 255 / 0.7)';
}

// 지나간 길을 선으로 그려 나간다
function Trail({ points, color }: { points: [number, number][]; color: string }) {
  const len = lengthOf(points);
  const [offset, setOffset] = useState(len);
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setOffset(0)));
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <polyline
      points={points.map((p) => p.join(',')).join(' ')}
      fill="none"
      stroke={color}
      strokeWidth={6}
      strokeLinejoin="round"
      strokeLinecap="round"
      strokeDasharray={len}
      strokeDashoffset={offset}
      style={{ transition: 'stroke-dashoffset 1.3s ease-in-out', filter: `drop-shadow(0 0 6px ${color})` }}
    />
  );
}
