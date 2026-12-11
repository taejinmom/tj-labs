'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Shuffle, Play, Eye, RotateCcw, Users, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { Panel, PageHeader } from '../ui';
import { readNames, type RosterMember } from '../roster';

// 사다리 타기 — 벌칙자 정하기용. 아래 결과는 보이고, 가운데 사다리는 첫 출발 전까지 가려 둔다.
// 색은 쓰지 않는다: 지금 내려가는 길만 밝게, 이미 내려간 길은 흐리게.
const ROWS = 12;
const COL_W = 100;
const ROW_H = 34;
const TOP = 20;
const MAX_PLAYERS = 12;

type Preset = 'penalty' | 'order' | 'custom';
const PRESET_LABEL: Record<Preset, string> = { penalty: '벌칙자 뽑기', order: '순서 정하기', custom: '직접 입력' };
const PENALTY = '벌칙';

function presetOutcomes(p: Preset, n: number, custom: string, penalties: number): string[] {
  if (p === 'penalty') return Array.from({ length: n }, (_, i) => (i < Math.min(penalties, n - 1) ? PENALTY : '통과'));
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

export default function LadderClient({ members, initialNames }: { members: RosterMember[]; initialNames: string[] }) {
  const [input, setInput] = useState(initialNames.join('\n'));
  const [preset, setPreset] = useState<Preset>('penalty');
  const [penalties, setPenalties] = useState(1);
  const [custom, setCustom] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const [outcomes, setOutcomes] = useState<string[]>([]);
  const [rungs, setRungs] = useState<boolean[][]>([]);
  const [revealed, setRevealed] = useState<number[]>([]); // 출발한 순서
  const [landed, setLanded] = useState<number[]>([]); // 선이 다 내려온 사람 — 결과는 이때 보인다
  const [made, setMade] = useState<Preset>('penalty'); // 지금 사다리를 만든 종류
  const [running, setRunning] = useState(false);
  const [game, setGame] = useState(0); // 사다리를 새로 만들 때마다 선을 처음부터 다시 그린다
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const n = names.length;
  const typed = useMemo(() => readNames(input, members), [input, members]);
  const over = Math.max(0, typed.names.length - MAX_PLAYERS);
  const paths = useMemo(() => names.map((_, i) => trace(i, rungs)), [names, rungs]);
  const curtain = revealed.length === 0;

  // 전체 출발 도중에 새로 만들면, 남은 출발 예약이 새 사다리를 건드리지 않게 먼저 멈춘다
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setRunning(false);
  };

  const setup = () => {
    const list = typed.names;
    if (list.length < 2) { toast.error('참가자를 2명 이상 적어 주세요'); return; }
    if (over > 0) { toast.error(`사다리는 ${MAX_PLAYERS}명까지예요. ${over}명을 빼 주세요.`); return; }
    stop();
    setNames(list);
    setOutcomes(shuffle(presetOutcomes(preset, list.length, custom, penalties)));
    setRungs(makeRungs(list.length));
    setRevealed([]);
    setLanded([]);
    setMade(preset);
    setGame((g) => g + 1);
  };

  const reshuffle = () => {
    if (n < 2) return;
    stop();
    setOutcomes(shuffle(presetOutcomes(preset, n, custom, penalties)));
    setRungs(makeRungs(n));
    setRevealed([]);
    setLanded([]);
    setMade(preset);
    setGame((g) => g + 1);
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
  const done = n > 0 && landed.length === n;
  const started = n > 0 && revealed.length === n;

  return (
    <>
      <PageHeader
        title="사다리 타기"
      />

      <div className="mb-5 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel title="참가자" Icon={Users} delay={60}
          right={<span className={`text-xs ${over > 0 ? 'font-semibold text-amber-200' : 'text-white/65'}`}>{typed.names.length} / {MAX_PLAYERS}명</span>}>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={6}
            placeholder={'이름을 줄바꿈 · 쉼표로 구분\n구인글(@이름) 그대로 붙여넣기도 가능'}
            className="scrim-input text-sm leading-relaxed"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {members.length > 0 && (
              <button type="button" className="scrim-ghost !py-1 text-xs"
                onClick={() => setInput((v) => (v.trim() ? v.trim() + '\n' : '') + shuffle(members.map((m) => m.name)).slice(0, 10).join('\n'))}>
                회원 10명 무작위 넣기
              </button>
            )}
            <button type="button" className="scrim-ghost !py-1 text-xs" onClick={() => setInput('')}>비우기</button>
          </div>
          {over > 0 && (
            <p role="status" className="mt-2 text-sm text-amber-200">
              {MAX_PLAYERS}명까지만 탈 수 있어요 · {over}명을 빼 주세요 (넘친 사람: {typed.names.slice(MAX_PLAYERS).join(', ')})
            </p>
          )}
          {typed.skipped.length > 0 && (
            <p className="mt-2 text-xs text-white/65">참가자로 보지 않은 글: {typed.skipped.join(' / ')}</p>
          )}
        </Panel>

        <Panel title="결과 종류" Icon={Trophy} delay={120}>
          <div className="grid grid-cols-3 gap-1.5">
            {(Object.keys(PRESET_LABEL) as Preset[]).map((p) => (
              <button key={p} type="button" onClick={() => setPreset(p)}
                className={`rounded-xl px-3 py-2.5 text-sm transition-all ${
                  preset === p
                    ? 'bg-white/10 font-semibold text-white ring-1 ring-inset ring-white/25'
                    : 'bg-white/[0.03] text-white/60 ring-1 ring-inset ring-white/[0.06] hover:bg-white/[0.07]'}`}>
                {PRESET_LABEL[p]}
              </button>
            ))}
          </div>
          {preset === 'penalty' && (
            <div className="mt-3 flex items-center gap-2 text-sm text-white/60">
              벌칙 인원
              {[1, 2, 3].map((k) => (
                <button key={k} type="button" onClick={() => setPenalties(k)}
                  className={`h-8 w-10 rounded-lg text-sm ${penalties === k ? 'bg-white/15 font-semibold text-white ring-1 ring-inset ring-white/30' : 'bg-white/[0.03] text-white/70 ring-1 ring-inset ring-white/[0.06]'}`}>
                  {k}명
                </button>
              ))}
            </div>
          )}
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
            <span className="text-xs text-white/65">{revealed.length} / {n} 출발</span>
            <div className="flex gap-1.5">
              <button type="button" onClick={goAll} disabled={running || started} className="scrim-btn !py-1.5 text-xs">
                <Play className="h-3.5 w-3.5" /> 전체 출발
              </button>
              <button type="button" onClick={reshuffle} disabled={running} className="scrim-ghost !py-1.5 text-xs">
                <RotateCcw className="h-3.5 w-3.5" /> 다시 섞기
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="mx-auto" style={{ minWidth: n * 25, maxWidth: n * 130 }}>
              {/* 출발 이름 */}
              <div className="grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
                {names.map((nm, i) => {
                  const on = revealed.includes(i);
                  return (
                    <button key={i} type="button" onClick={() => go(i)} disabled={on || running}
                      className="mx-px min-w-0 rounded-xl px-0.5 py-2 text-xs font-bold leading-tight transition-all [word-break:break-all] disabled:cursor-default sm:mx-1 sm:px-1 sm:text-base"
                      style={{
                        color: on ? '#fff' : 'rgb(255 255 255 / 0.75)',
                        background: on ? 'rgb(255 255 255 / 0.12)' : 'rgb(255 255 255 / 0.04)',
                        boxShadow: `inset 0 0 0 1px rgb(255 255 255 / ${on ? 0.3 : 0.1})`,
                      }}>
                      {nm}
                    </button>
                  );
                })}
              </div>

              {/* 사다리 */}
              <div className="relative">
                <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="block h-80 w-full sm:h-[440px]">
                  {names.map((_, c) => (
                    <line key={c} x1={x(c)} y1={0} x2={x(c)} y2={height} stroke="rgb(255 255 255 / 0.18)" strokeWidth={3} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
                  ))}
                  {!curtain && rungs.map((row, r) => row.map((on, g) => on && (
                    <line key={`${r}-${g}`} x1={x(g)} y1={y(r)} x2={x(g + 1)} y2={y(r)} stroke="rgb(255 255 255 / 0.18)" strokeWidth={3} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
                  )))}
                  {revealed.map((i, k) => (
                    <Trail key={`${game}-${i}`} points={paths[i].points} active={k === revealed.length - 1} onEnd={() => setLanded((l) => (l.includes(i) ? l : [...l, i]))} />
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
                  const who = landed.find((i) => paths[i].end === c);
                  const hit = o === PENALTY;
                  return (
                    <div key={c} className="mx-px min-w-0 rounded-xl py-2 text-center text-xs font-bold leading-tight transition-all [word-break:break-all] sm:mx-1 sm:px-1 sm:text-base"
                      style={{
                        background: hit ? 'rgb(244 63 94 / 0.25)' : 'rgb(255 255 255 / 0.03)',
                        boxShadow: `inset 0 0 0 1px rgb(${hit ? '251 113 133 / 0.6' : `255 255 255 / ${who != null ? 0.35 : 0.08}`})`,
                        color: hit ? '#fff' : 'rgb(255 255 255 / 0.55)',
                      }}>
                      <div>{o}</div>
                      <div className="mt-1 min-h-8 text-xs font-semibold text-white/90 sm:min-h-5 sm:text-sm">{who != null ? names[who] : ''}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {done && made === 'penalty' && (
            <div className="scrim-pop mt-4 rounded-xl bg-white/[0.06] px-4 py-3 text-center ring-1 ring-inset ring-white/15">
              <span className="text-sm text-white/70">벌칙</span>
              <span className="ml-3 text-3xl font-black tracking-tight text-rose-300">
                {names.filter((_, i) => resultOf(i) === PENALTY).join(' · ')}
              </span>
            </div>
          )}
        </section>
      ) : (
        <div className="scrim-panel scrim-rise flex flex-col items-center justify-center gap-2 py-16 text-center" style={{ animationDelay: '180ms' }}>
          <div className="text-3xl font-black tracking-tight text-white/30">사다리</div>
          <p className="text-sm text-white/65">참가자 입력 → 사다리 만들기</p>
        </div>
      )}
    </>
  );
}


// 지나간 길을 선으로 그려 나간다
function Trail({ points, active, onEnd }: { points: [number, number][]; active: boolean; onEnd: () => void }) {
  const len = lengthOf(points);
  const [offset, setOffset] = useState(len);
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setOffset(0)));
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <polyline
      onTransitionEnd={(e) => { if (e.propertyName === 'stroke-dashoffset') onEnd(); }}
      points={points.map((p) => p.join(',')).join(' ')}
      fill="none"
      stroke="#ffffff"
      strokeWidth={active ? 4 : 3}
      strokeOpacity={active ? 0.9 : 0.25}
      strokeLinejoin="round"
      strokeLinecap="round"
      strokeDasharray={len}
      strokeDashoffset={offset}
      style={{ transition: 'stroke-dashoffset 1.3s ease-in-out, stroke-opacity 0.4s ease' }}
    />
  );
}
