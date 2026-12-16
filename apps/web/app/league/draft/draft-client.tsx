'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ListOrdered, Shuffle, Undo2 } from 'lucide-react';
import { PageHero, TierChip } from '../../scrim/ui';
import { tierRank } from '@/lib/lol';
import { freePlayers, onClock, pick, shuffle, startDraft, undo, type LeagueData } from '../model';
import { useLeague } from '../store';
import { NeedLeague, ResetButton, SetupCard, TeamCard, laneKr, usePlayers } from '../ui';

// 드래프트 — 팀장이 차례대로 한 명씩 지명한다. 스네이크면 라운드마다 순서를 뒤집는다.

export default function DraftClient() {
  const { data } = useLeague();
  if (!data) return <NeedLeague />;
  return <Draft d={data} />;
}

function Draft({ d }: { d: LeagueData }) {
  const { update } = useLeague();
  const { teamName } = usePlayers(d);
  const anyAssigned = Object.keys(d.assign).length > 0;
  // 시작 전 지명 순서 — 저장된 순서가 팀과 안 맞으면 팀 순서로
  const teamIds = d.teams.map((t) => t.id);
  const valid = d.draft.order.length === teamIds.length && d.draft.order.every((x) => teamIds.includes(x));
  const [order, setOrder] = useState<string[]>(valid ? d.draft.order : teamIds);
  useEffect(() => { if (!order.every((x) => teamIds.includes(x)) || order.length !== teamIds.length) setOrder(teamIds); }, [teamIds.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const hero = (
    <PageHero
      icon={<ListOrdered className="h-5 w-5" />}
      eyebrow="리그전 · 시험 중"
      title="드래프트"
      sub={`차례가 온 팀이 한 명씩 데려갑니다${d.draft.snake ? ' (한 바퀴 돌면 순서 반대로)' : ''}. 팀마다 ${d.teamSize}명이 차면 끝.`}
      tone="from-emerald-500/15 via-sky-500/10 to-transparent"
      right={d.draft.started || anyAssigned ? (
        <>
          <button type="button" className="scrim-ghost" disabled={!d.undo.length} onClick={() => update(undo)}><Undo2 className="h-4 w-4" /> 되돌리기</button>
          <ResetButton />
        </>
      ) : undefined}
    />
  );

  if (!d.draft.started) {
    const move = (i: number, dir: -1 | 1) => setOrder((o) => {
      const j = i + dir;
      if (j < 0 || j >= o.length) return o;
      const n = [...o];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
    return (
      <>
        {hero}
        {anyAssigned && <p className="mb-3 text-center text-xs text-amber-300/90">이미 팀에 들어간 선수가 있습니다. 드래프트는 남은 선수로 이어서 합니다.</p>}
        <SetupCard d={d} title="드래프트 준비" startLabel="드래프트 시작" onStart={() => update((x) => startDraft(x, order))}>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-white/80">지명 순서</span>
              <button type="button" className="scrim-ghost !py-1 text-xs" onClick={() => setOrder(shuffle(teamIds))}><Shuffle className="h-3.5 w-3.5" /> 무작위</button>
              <label className="ml-auto flex items-center gap-2 text-xs text-white/70">
                <input type="checkbox" checked={d.draft.snake} onChange={(e) => update((x) => ({ ...x, draft: { ...x.draft, snake: e.target.checked } }))} />
                스네이크 (라운드마다 뒤집기)
              </label>
            </div>
            <ol className="space-y-1">
              {order.map((tid, i) => (
                <li key={tid} className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-3 py-1.5 text-sm ring-1 ring-inset ring-white/10">
                  <span className="w-5 tabular-nums text-white/45">{i + 1}</span>
                  <span className="text-white">{teamName(tid)}</span>
                  <span className="ml-auto flex gap-1">
                    <button type="button" className="rounded p-1 text-white/50 hover:text-white disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="위로"><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button type="button" className="rounded p-1 text-white/50 hover:text-white disabled:opacity-30" disabled={i === order.length - 1} onClick={() => move(i, 1)} aria-label="아래로"><ArrowDown className="h-3.5 w-3.5" /></button>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </SetupCard>
      </>
    );
  }

  return (
    <>
      {hero}
      <Board d={d} />
    </>
  );
}

function Board({ d }: { d: LeagueData }) {
  const { update } = useLeague();
  const { byId, teamName, playerName } = usePlayers(d);
  const turn = onClock(d);
  const [lane, setLane] = useState<string>('');
  const pool = useMemo(
    () => freePlayers(d).map((id) => byId.get(id)!).filter(Boolean).sort((a, b) => tierRank(b.tier) - tierRank(a.tier)),
    [d, byId],
  );
  const shown = lane ? pool.filter((p) => (p.lane ?? '').toUpperCase().includes(lane)) : pool;
  const round = Math.floor(d.draft.picks.length / Math.max(d.teams.length, 1)) + 1;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="space-y-4">
        <section className="scrim-panel p-5">
          {turn ? (
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <div className="text-xs font-bold text-white/50">{round}라운드 · {d.draft.picks.length + 1}번째 지명</div>
                <div className="scrim-title mt-1 text-3xl font-black sm:text-4xl">{teamName(turn)} 차례</div>
              </div>
              <span className="text-sm text-white/60">아래에서 선수를 누르면 이 팀으로 들어갑니다</span>
            </div>
          ) : (
            <div className="text-center">
              <div className="text-lg font-bold text-white">드래프트가 끝났습니다</div>
              <p className="mt-1 text-sm text-white/60">{pool.length ? `남은 선수 ${pool.length}명 — 팀이 다 찼습니다.` : '모든 선수가 팀에 들어갔습니다. 대진표로 넘어가세요.'}</p>
            </div>
          )}
          {turn && (
            <>
              <div className="mb-2 mt-4 flex flex-wrap gap-1.5 text-xs">
                {[['', '전체'], ['TOP', '탑'], ['JUNGLE', '정글'], ['MID', '미드'], ['BOT', '원딜'], ['SUPPORT', '서폿']].map(([v, l]) => (
                  <button key={v} type="button" aria-pressed={lane === v} onClick={() => setLane(v)} className={lane === v ? 'scrim-btn !px-2.5 !py-1' : 'scrim-ghost !px-2.5 !py-1'}>{l}</button>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {shown.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => update((x) => pick(x, p.id))}
                    className="scrim-pop flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2.5 text-left ring-1 ring-inset ring-white/10 transition hover:bg-white/[0.1] hover:ring-white/30"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-white">{p.name}</span>
                      {p.lane && <span className="text-xs text-white/45">{laneKr(p.lane)}</span>}
                    </span>
                    <span className="ml-auto">{p.tier && <TierChip tier={p.tier} size="sm" />}</span>
                  </button>
                ))}
                {!shown.length && <p className="text-sm text-white/45">이 라인 선수가 없습니다.</p>}
              </div>
            </>
          )}
        </section>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {d.teams.map((t) => <TeamCard key={t.id} d={d} teamId={t.id} highlight={turn === t.id} />)}
        </div>
      </div>
      <aside className="scrim-panel h-fit p-4">
        <h2 className="mb-2 text-sm font-bold text-white">지명 기록</h2>
        <ol className="max-h-[32rem] space-y-0.5 overflow-y-auto text-sm text-white/75">
          {d.draft.picks.map((pid, i) => (
            <li key={pid}><span className="mr-1.5 tabular-nums text-white/35">{i + 1}</span>{teamName(d.assign[pid])} · <b className="text-white">{playerName(pid)}</b></li>
          ))}
          {!d.draft.picks.length && <li className="text-white/40">아직 없음</li>}
        </ol>
      </aside>
    </div>
  );
}
