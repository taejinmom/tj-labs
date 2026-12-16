'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Network, Shuffle } from 'lucide-react';
import { Chip, PageHero } from '../../scrim/ui';
import {
  DRAW, advance, buildRounds, isBye, roundName, scoreWinner, setResult, shuffle, standings,
  type Bracket, type Format, type LeagueData, type Match,
} from '../model';
import { useLeague } from '../store';
import { ConfirmButton, NeedLeague, usePlayers } from '../ui';

// 대진표 — 왼쪽에서 방식·팀을 정하고, 오른쪽 대진표에서 결과를 적는다

const FORMATS: { id: Format; label: string; hint: string }[] = [
  { id: 'league', label: '풀리그', hint: '모든 팀이 한 번씩 붙고 승수로 순위' },
  { id: 'points', label: '승점제', hint: '풀리그 + 무승부 · 승점으로 순위' },
  { id: 'cup', label: '토너먼트', hint: '지면 바로 탈락 · 위 시드는 부전승' },
];

export default function BracketClient() {
  const { data } = useLeague();
  if (!data) return <NeedLeague />;
  return <BracketView d={data} />;
}

function BracketView({ d }: { d: LeagueData }) {
  const { update } = useLeague();
  const [open, setOpen] = useState(true);
  const b = d.bracket;
  const rounds = b.rounds[b.format];
  // 부전승은 토너먼트 첫 판에만 생긴다 — 뒤 판의 빈칸은 아직 안 정해진 것
  const real = (rounds ?? []).flatMap((ms, r) => (r === 0 ? ms.filter((m) => !isBye(m)) : ms));
  const done = real.filter((m) => m.winner).length;
  const setB = (fn: (b: Bracket) => Bracket) => update((x) => ({ ...x, bracket: fn(x.bracket) }));

  return (
    <>
      <PageHero
        icon={<Network className="h-5 w-5" />}
        eyebrow="리그전 · 시험 중"
        title="대진표"
        sub="방식과 팀을 고르고 대진을 만든 뒤, 판이 끝날 때마다 이긴 팀을 눌러 적습니다."
        tone="from-violet-500/15 via-sky-500/10 to-transparent"
      />
      <div className={`grid gap-4 ${open ? 'lg:grid-cols-[19rem_minmax(0,1fr)]' : ''}`}>
        {open && <SettingsPanel d={d} onClose={() => setOpen(false)} />}
        <section className="scrim-panel min-w-0 p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {!open && (
              <button type="button" className="scrim-ghost !px-2 !py-1" onClick={() => setOpen(true)} aria-label="설정 펼치기"><ChevronRight className="h-4 w-4" /></button>
            )}
            <input
              value={b.title}
              maxLength={40}
              onChange={(e) => setB((x) => ({ ...x, title: e.target.value }))}
              placeholder="대진표 이름"
              className="min-w-0 flex-1 bg-transparent text-xl font-black text-white placeholder:text-white/30 focus:outline-none"
              aria-label="대진표 이름"
            />
            <Chip>{FORMATS.find((f) => f.id === b.format)?.label}</Chip>
            {rounds && (
              <>
                <Chip>{b.teams.length}팀</Chip>
                <Chip>경기 {done}/{real.length}</Chip>
              </>
            )}
          </div>
          {!rounds ? (
            <p className="py-16 text-center text-sm text-white/50">왼쪽에서 팀을 고르고 「대진 만들기」를 누르세요.</p>
          ) : b.format === 'cup' ? (
            <Cup d={d} rounds={rounds} />
          ) : (
            <RoundRobin d={d} rounds={rounds} />
          )}
        </section>
      </div>
    </>
  );
}

function SettingsPanel({ d, onClose }: { d: LeagueData; onClose: () => void }) {
  const { update } = useLeague();
  const { teamName } = usePlayers(d);
  const b = d.bracket;
  const setB = (fn: (b: Bracket) => Bracket) => update((x) => ({ ...x, bracket: fn(x.bracket) }));
  // 참가 팀 — 고른 순서가 토너먼트 시드
  const chosen = b.teams.filter((t) => d.teams.some((x) => x.id === t));
  const rest = d.teams.filter((t) => !chosen.includes(t.id)).map((t) => t.id);
  const exists = !!b.rounds[b.format];
  // 리그 순위로 시드 — 풀리그·승점제에 결과가 있을 때
  const ranked = (['points', 'league'] as const).map((f) => ({ f, r: b.rounds[f] })).find((x) => x.r?.flat().some((m) => m.winner));

  const make = () => setB((x) => {
    const teams = x.teams.filter((t) => d.teams.some((y) => y.id === t));
    return { ...x, teams, rounds: { ...x.rounds, [x.format]: buildRounds({ ...x, teams }) } };
  });
  const move = (i: number, dir: -1 | 1) => setB((x) => {
    const t = [...chosen];
    const j = i + dir;
    if (j < 0 || j >= t.length) return x;
    [t[i], t[j]] = [t[j], t[i]];
    return { ...x, teams: t };
  });

  return (
    <aside className="scrim-panel h-fit space-y-4 p-4">
      <div className="flex items-center">
        <h2 className="text-sm font-bold text-white">대진 설정</h2>
        <button type="button" className="ml-auto rounded p-1 text-white/50 hover:text-white" onClick={onClose} aria-label="설정 접기"><ChevronLeft className="h-4 w-4" /></button>
      </div>

      <div>
        <div className="mb-1.5 text-xs text-white/55">방식</div>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/[0.04] p-1 ring-1 ring-inset ring-white/10">
          {FORMATS.map((f) => (
            <button key={f.id} type="button" aria-pressed={b.format === f.id} onClick={() => setB((x) => ({ ...x, format: f.id }))}
              className={`rounded-lg py-1.5 text-sm font-semibold transition-colors ${b.format === f.id ? 'bg-white text-black' : 'text-white/65 hover:text-white'}`}>
              {f.label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-white/45">{FORMATS.find((f) => f.id === b.format)?.hint}</p>
      </div>

      {b.format !== 'cup' && (
        <label className="flex items-center gap-2 text-sm text-white/80">
          <input type="checkbox" checked={b.double} onChange={(e) => setB((x) => ({ ...x, double: e.target.checked }))} />
          두 번씩 붙기 (2회전)
        </label>
      )}
      {b.format === 'points' && (
        <div className="grid grid-cols-3 gap-2 text-xs text-white/60">
          {(['win', 'draw', 'loss'] as const).map((k) => (
            <label key={k} className="space-y-1">
              <span>{k === 'win' ? '승' : k === 'draw' ? '무' : '패'} 승점</span>
              <input type="number" min={-10} max={10} value={b.points[k]}
                onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) setB((x) => ({ ...x, points: { ...x.points, [k]: Math.round(n) } })); }}
                className="scrim-input" />
            </label>
          ))}
        </div>
      )}

      <div>
        <div className="mb-1.5 flex items-center gap-2 text-xs text-white/55">
          <span>참가 팀 {chosen.length}{b.format === 'cup' && ' · 위가 높은 시드'}</span>
          <button type="button" className="ml-auto rounded px-1.5 py-0.5 hover:text-white" onClick={() => setB((x) => ({ ...x, teams: shuffle(chosen) }))}><Shuffle className="inline h-3 w-3" /> 섞기</button>
          {b.format === 'cup' && ranked && (
            <button type="button" className="rounded px-1.5 py-0.5 hover:text-white" onClick={() => setB((x) => ({ ...x, teams: standings(chosen, ranked.r!, ranked.f === 'points' ? x.points : null).map((s) => s.team) }))}>
              리그 순위대로
            </button>
          )}
        </div>
        <ol className="space-y-1">
          {chosen.map((tid, i) => (
            <li key={tid} className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-sm ring-1 ring-inset ring-white/10">
              <span className="w-4 tabular-nums text-white/40">{i + 1}</span>
              <span className="truncate text-white">{teamName(tid)}</span>
              <span className="ml-auto flex">
                <button type="button" className="rounded p-0.5 text-white/45 hover:text-white disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="위로"><ArrowUp className="h-3.5 w-3.5" /></button>
                <button type="button" className="rounded p-0.5 text-white/45 hover:text-white disabled:opacity-30" disabled={i === chosen.length - 1} onClick={() => move(i, 1)} aria-label="아래로"><ArrowDown className="h-3.5 w-3.5" /></button>
                <button type="button" className="ml-1 rounded px-1 text-xs text-white/45 hover:text-white" onClick={() => setB((x) => ({ ...x, teams: chosen.filter((t) => t !== tid) }))}>빼기</button>
              </span>
            </li>
          ))}
        </ol>
        {rest.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {rest.map((tid) => (
              <button key={tid} type="button" className="scrim-ghost !px-2 !py-1 text-xs" onClick={() => setB((x) => ({ ...x, teams: [...chosen, tid] }))}>+ {teamName(tid)}</button>
            ))}
            {rest.length > 1 && <button type="button" className="scrim-ghost !px-2 !py-1 text-xs" onClick={() => setB((x) => ({ ...x, teams: [...chosen, ...rest] }))}>모두 넣기</button>}
          </div>
        )}
      </div>

      {exists ? (
        <ConfirmButton className="scrim-btn w-full" label="대진 다시 만들기" confirm="한 번 더 누르면 결과가 지워집니다" onConfirm={make} />
      ) : (
        <button type="button" className="scrim-btn w-full" disabled={chosen.length < 2} onClick={make}>대진 만들기</button>
      )}
      {chosen.length < 2 && <p className="text-xs text-amber-300/90">팀을 2개 이상 넣어 주세요.</p>}
    </aside>
  );
}

/** 한 경기 — 팀을 누르면 승자, 한 번 더 누르면 취소. 세트 점수는 적고 싶을 때만 */
function MatchBox({ d, m, allowDraw, onChange, compact, bye = false }: {
  d: LeagueData; m: Match; allowDraw: boolean; compact?: boolean; bye?: boolean;
  onChange: (winner: string | null, sa: number | null, sb: number | null) => void;
}) {
  const { teamName } = usePlayers(d);
  const ready = !!m.a && !!m.b; // 두 팀이 다 정해져야 결과를 적는다
  const row = (side: 'a' | 'b') => {
    const tid = m[side];
    const win = !!tid && m.winner === tid;
    const lose = !!m.winner && m.winner !== DRAW && !win && !!tid;
    const score = side === 'a' ? m.sa : m.sb;
    return (
      <div className={`flex items-center gap-1.5 ${lose ? 'opacity-45' : ''}`}>
        <button
          type="button"
          disabled={!tid || bye || !ready}
          onClick={() => onChange(win ? null : tid, m.sa ?? null, m.sb ?? null)}
          className={`min-w-0 flex-1 truncate rounded-md px-2 py-1 text-left text-sm transition-colors ${win ? 'bg-white font-bold text-black' : tid ? 'text-white hover:bg-white/10' : 'text-white/30'}`}
        >
          {tid ? teamName(tid) : bye ? '부전승' : '미정'}
        </button>
        {ready && !compact && (
          <input
            type="number" min={0} max={9} value={score ?? ''} placeholder="-"
            onChange={(e) => {
              const v = e.target.value === '' ? null : Math.max(0, Math.min(9, Number(e.target.value)));
              const sa = side === 'a' ? v : m.sa ?? null, sb = side === 'b' ? v : m.sb ?? null;
              onChange(scoreWinner(m, sa, sb, allowDraw), sa, sb);
            }}
            className="scrim-input !h-7 !w-11 !px-1.5 !py-0 text-center text-xs tabular-nums"
            aria-label="세트 점수"
          />
        )}
      </div>
    );
  };
  return (
    <div className="w-full rounded-xl bg-black/30 p-1.5 ring-1 ring-inset ring-white/10">
      {row('a')}
      <div className="my-1 h-px bg-white/10" />
      {row('b')}
      {allowDraw && ready && (
        <button type="button" onClick={() => onChange(m.winner === DRAW ? null : DRAW, m.sa ?? null, m.sb ?? null)}
          className={`mt-1 w-full rounded-md py-0.5 text-xs ${m.winner === DRAW ? 'bg-white/80 font-bold text-black' : 'text-white/45 hover:bg-white/10'}`}>
          무승부
        </button>
      )}
    </div>
  );
}

function RoundRobin({ d, rounds }: { d: LeagueData; rounds: Match[][] }) {
  const { update } = useLeague();
  const { teamName } = usePlayers(d);
  const b = d.bracket;
  const isPoints = b.format === 'points';
  const table = standings(b.teams, rounds, isPoints ? b.points : null);
  const set = (id: string, w: string | null, sa: number | null, sb: number | null) =>
    update((x) => ({ ...x, bracket: { ...x.bracket, rounds: { ...x.bracket.rounds, [x.bracket.format]: setResult(rounds, id, w, sa, sb) } } }));

  return (
    <div className="space-y-5">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] text-sm">
          <thead>
            <tr className="text-xs text-white/50">
              <th className="py-1.5 text-left font-medium">순위</th>
              <th className="text-left font-medium">팀</th>
              <th className="font-medium">경기</th>
              <th className="font-medium">승</th>
              {isPoints && <th className="font-medium">무</th>}
              <th className="font-medium">패</th>
              <th className="font-medium">세트</th>
              {isPoints && <th className="font-medium">승점</th>}
            </tr>
          </thead>
          <tbody>
            {table.map((s, i) => (
              <tr key={s.team} className="border-t border-white/[0.06] text-center tabular-nums text-white/80">
                <td className="py-1.5 text-left font-bold text-white">{i + 1}</td>
                <td className="text-left font-semibold text-white">{teamName(s.team)}</td>
                <td>{s.played}</td>
                <td>{s.win}</td>
                {isPoints && <td>{s.draw}</td>}
                <td>{s.loss}</td>
                <td>{s.setFor}:{s.setAgainst}</td>
                {isPoints && <td className="font-bold text-white">{s.points}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rounds.map((ms, r) => (
          <div key={r} className="rounded-xl bg-white/[0.02] p-3 ring-1 ring-inset ring-white/[0.06]">
            <div className="mb-2 text-xs font-bold text-white/55">{r + 1}라운드{ms.length < b.teams.length / 2 && ' · 한 팀 쉼'}</div>
            <div className="space-y-2">
              {ms.map((m) => <MatchBox key={m.id} d={d} m={m} allowDraw={isPoints} onChange={(w, sa, sb) => set(m.id, w, sa, sb)} />)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 토너먼트 — 라운드를 열로 늘어놓고 선으로 잇는다 (두 경기의 승자가 다음 열의 한 경기로) */
function Cup({ d, rounds }: { d: LeagueData; rounds: Match[][] }) {
  const { update } = useLeague();
  const { teamName } = usePlayers(d);
  const set = (id: string, w: string | null, sa: number | null, sb: number | null) =>
    update((x) => ({ ...x, bracket: { ...x.bracket, rounds: { ...x.bracket.rounds, cup: advance(setResult(rounds, id, w, sa, sb)) } } }));
  const final = rounds[rounds.length - 1]?.[0];
  const SLOT = 92; // 첫 열 한 경기 높이(px) — 모든 열이 같은 높이를 나눠 가져 가운데가 맞는다
  const height = rounds[0].length * SLOT;

  return (
    <div className="overflow-x-auto pb-2">
      {final?.winner && (
        <div className="mb-4 rounded-xl bg-amber-400/10 px-4 py-3 text-center ring-1 ring-inset ring-amber-300/40">
          <span className="text-sm text-amber-200">우승</span> <b className="text-xl text-white">{teamName(final.winner)}</b>
        </div>
      )}
      <div className="flex gap-6" style={{ minWidth: rounds.length * 200 }}>
        {rounds.map((ms, r) => {
          const last = r === rounds.length - 1;
          // 마지막 열이 아니면 두 경기씩 묶어 오른쪽에 ㄷ자 선을 긋는다
          const groups = last ? ms.map((m) => [m]) : Array.from({ length: ms.length / 2 }, (_, i) => [ms[2 * i], ms[2 * i + 1]]);
          return (
            <div key={r} className="flex w-[13rem] shrink-0 flex-col">
              <div className="mb-2 text-center text-xs font-bold text-white/55">{roundName(r, rounds.length)}</div>
              <div className="flex flex-col" style={{ height }}>
                {groups.map((g, gi) => (
                  <div key={gi} className="relative flex flex-1 flex-col">
                    {g.map((m) => (
                      <div key={m.id} className="relative flex flex-1 items-center">
                        <MatchBox d={d} m={m} bye={r === 0 && isBye(m)} allowDraw={false} onChange={(w, sa, sb) => set(m.id, w, sa, sb)} />
                        {!last && <span className="absolute -right-3 top-1/2 h-px w-3 bg-white/25" />}
                        {r > 0 && <span className="absolute -left-3 top-1/2 h-px w-3 bg-white/25" />}
                      </div>
                    ))}
                    {!last && g.length === 2 && (
                      <span className="absolute -right-3 bottom-1/4 top-1/4 w-px bg-white/25" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
