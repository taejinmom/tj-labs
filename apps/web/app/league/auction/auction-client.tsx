'use client';

import { useEffect, useState } from 'react';
import { Gavel, Undo2, Timer } from 'lucide-react';
import { PageHero, TierChip } from '../../scrim/ui';
import {
  assignFree, assignRandom, bid, bidBlock, freePlayers, isFull, left, maxBid, pass, rerunUnsold, sell, startAuction, undo,
  type LeagueData,
} from '../model';
import { useLeague } from '../store';
import { NeedLeague, ResetButton, SetupCard, TeamCard, laneKr, usePlayers } from '../ui';

// 경매 — 방송 화면에서 진행자 한 명이 조작한다 (팀장들은 말로 부르고 진행자가 누른다)

export default function AuctionClient() {
  const { data, update } = useLeague();
  const [random, setRandom] = useState(true);
  if (!data) return <NeedLeague />;
  const d = data;
  const a = d.auction;
  const anyAssigned = Object.keys(d.assign).length > 0;

  const hero = (
    <PageHero
      icon={<Gavel className="h-5 w-5" />}
      eyebrow="리그전 · 시험 중"
      title="경매"
      sub={`팀장들이 포인트를 불러 선수를 데려갑니다. 팀마다 ${d.points}P, ${d.step}P씩 올려 부릅니다.`}
      tone="from-amber-500/15 via-rose-500/10 to-transparent"
      right={a.started || anyAssigned ? (
        <>
          <button type="button" className="scrim-ghost" disabled={!d.undo.length} onClick={() => update(undo)}><Undo2 className="h-4 w-4" /> 되돌리기</button>
          <ResetButton />
        </>
      ) : undefined}
    />
  );

  if (!a.started) {
    return (
      <>
        {hero}
        {anyAssigned && <p className="mb-3 text-center text-xs text-amber-300/90">이미 팀에 들어간 선수가 있습니다. 경매는 남은 선수만 올립니다.</p>}
        <SetupCard d={d} title="경매 준비" startLabel="경매 시작" onStart={() => update((x) => startAuction(x, random))}>
          <div className="flex gap-2 text-sm">
            <button type="button" aria-pressed={random} className={random ? 'scrim-btn' : 'scrim-ghost'} onClick={() => setRandom(true)}>무작위 순서</button>
            <button type="button" aria-pressed={!random} className={!random ? 'scrim-btn' : 'scrim-ghost'} onClick={() => setRandom(false)}>선수 목록 순서</button>
          </div>
        </SetupCard>
      </>
    );
  }

  return (
    <>
      {hero}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-4">
          {a.current ? <Stage d={d} /> : <AfterQueue d={d} />}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {d.teams.map((t) => (
              <TeamCard
                key={t.id}
                d={d}
                teamId={t.id}
                highlight={a.bid?.team === t.id}
                extra={<span className="text-xs tabular-nums text-white/70">남은 <b className="text-white">{left(d, t.id)}</b>P</span>}
              />
            ))}
          </div>
        </div>
        <Side d={d} />
      </div>
    </>
  );
}

/** 지금 경매 중인 선수 + 팀별 입찰 */
function Stage({ d }: { d: LeagueData }) {
  const { update } = useLeague();
  const { byId, teamName } = usePlayers(d);
  const a = d.auction;
  const p = a.current ? byId.get(a.current) : undefined;
  const remain = useCountdown(d.timer, `${a.current}|${a.bid?.team}|${a.bid?.amount}`);

  return (
    <section className="scrim-panel p-5">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-white/50">지금 경매 중 · 남은 {a.queue.length}명</div>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <span className="scrim-title text-4xl font-black sm:text-5xl">{p?.name}</span>
            {p?.tier && <TierChip tier={p.tier} size="md" />}
          </div>
          {p?.lane && <div className="mt-1 text-sm text-white/60">주 라인 {laneKr(p.lane)}</div>}
        </div>
        <div className="text-right">
          <div className="text-xs text-white/50">최고가</div>
          <div className="text-4xl font-black tabular-nums text-amber-300">{a.bid ? `${a.bid.amount}P` : '-'}</div>
          <div className="text-sm text-white/70">{a.bid ? teamName(a.bid.team) : '아직 입찰 없음'}</div>
          {d.timer > 0 && (
            <div className={`mt-1 flex items-center justify-end gap-1 text-sm tabular-nums ${remain === 0 ? 'text-red-400' : 'text-white/70'}`}>
              <Timer className="h-3.5 w-3.5" />{remain === 0 ? '시간 끝' : `${remain}초`}
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {d.teams.map((t) => <BidRow key={t.id} d={d} teamId={t.id} />)}
      </div>

      <div className="mt-4 flex gap-2">
        <button type="button" className="scrim-btn flex-1" disabled={!a.bid} onClick={() => update(sell)}>
          {a.bid ? `${teamName(a.bid.team)}에 ${a.bid.amount}P 낙찰` : '낙찰'}
        </button>
        <button type="button" className="scrim-ghost" onClick={() => update(pass)}>유찰 (뒤로)</button>
      </div>
    </section>
  );
}

function BidRow({ d, teamId }: { d: LeagueData; teamId: string }) {
  const { update } = useLeague();
  const { teamName } = usePlayers(d);
  const [custom, setCustom] = useState('');
  const now = d.auction.bid?.amount ?? 0;
  const incs = [...new Set([d.step, 50, 100])].sort((x, y) => x - y);
  const full = isFull(d, teamId);
  const lead = d.auction.bid?.team === teamId;

  const go = (amount: number) => update((x) => bid(x, teamId, amount));
  const customAmount = Number(custom);
  const customBlock = custom ? bidBlock(d, teamId, customAmount) : '금액을 넣으세요';

  return (
    <div className={`rounded-xl px-3 py-2 ring-1 ring-inset ${lead ? 'bg-amber-400/10 ring-amber-300/50' : 'bg-white/[0.03] ring-white/10'} ${full ? 'opacity-45' : ''}`}>
      <div className="mb-1.5 flex items-center gap-2 text-sm">
        <b className="text-white">{teamName(teamId)}</b>
        <span className="text-xs tabular-nums text-white/55">남은 {left(d, teamId)}P · 최대 {maxBid(d, teamId)}P</span>
        {full && <span className="ml-auto text-xs text-white/55">팀 다 참</span>}
        {lead && <span className="ml-auto text-xs font-bold text-amber-300">최고가</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {incs.map((inc) => {
          const block = bidBlock(d, teamId, now + inc);
          return (
            <button key={inc} type="button" className="scrim-ghost !px-2.5 !py-1 text-xs tabular-nums" disabled={!!block} title={block ?? `${now + inc}P`} onClick={() => go(now + inc)}>
              +{inc}
            </button>
          );
        })}
        <input
          type="number" inputMode="numeric" value={custom} min={0} step={d.step}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !customBlock) { go(customAmount); setCustom(''); } }}
          placeholder="직접"
          className="scrim-input !h-8 !w-20 !py-0 text-xs"
          aria-label={`${teamName(teamId)} 직접 입찰`}
          disabled={full}
        />
        <button type="button" className="scrim-ghost !px-2.5 !py-1 text-xs" disabled={!!customBlock} title={customBlock ?? ''} onClick={() => { go(customAmount); setCustom(''); }}>부르기</button>
      </div>
    </div>
  );
}

/** 줄이 끝났을 때 — 유찰 선수를 다시 경매하거나 배정한다 */
function AfterQueue({ d }: { d: LeagueData }) {
  const { update } = useLeague();
  const { byId } = usePlayers(d);
  const [chosen, setChosen] = useState<string | null>(null);
  const unsold = d.auction.unsold.filter((p) => byId.has(p));
  const leftover = freePlayers(d).filter((p) => !unsold.includes(p));
  const open = d.teams.filter((t) => !isFull(d, t.id));

  if (!unsold.length) {
    return (
      <section className="scrim-panel p-6 text-center">
        <div className="text-lg font-bold text-white">경매가 끝났습니다</div>
        <p className="mt-1 text-sm text-white/60">
          {leftover.length ? `경매에 안 올라간 선수 ${leftover.length}명이 있습니다 — 「팀 구성 처음으로」 후 다시 시작하거나 드래프트로 채우세요.` : '모든 선수가 팀에 들어갔습니다. 대진표로 넘어가세요.'}
        </p>
      </section>
    );
  }
  return (
    <section className="scrim-panel p-5">
      <div className="mb-1 text-lg font-bold text-white">유찰 {unsold.length}명</div>
      <p className="mb-3 text-sm text-white/60">한 바퀴 더 경매하거나, 선수를 고른 뒤 아래 팀을 눌러 0P로 넣으세요.</p>
      <div className="mb-3 flex flex-wrap gap-2">
        <button type="button" className="scrim-btn" onClick={() => update((x) => rerunUnsold(x, true))}>유찰 선수 다시 경매</button>
        <button type="button" className="scrim-ghost" disabled={!open.length} onClick={() => update(assignRandom)}>빈자리에 무작위로</button>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {unsold.map((pid) => {
          const p = byId.get(pid);
          return (
            <button key={pid} type="button" aria-pressed={chosen === pid} onClick={() => setChosen(chosen === pid ? null : pid)}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm ring-1 ring-inset ${chosen === pid ? 'bg-white text-black ring-white' : 'bg-white/[0.04] text-white ring-white/10 hover:bg-white/[0.08]'}`}>
              {p?.name}{p?.tier && <span className="text-xs opacity-60">{p.tier}</span>}
            </button>
          );
        })}
      </div>
      {chosen && (
        <div className="flex flex-wrap gap-2">
          {d.teams.map((t) => (
            <button key={t.id} type="button" className="scrim-ghost" disabled={isFull(d, t.id)} onClick={() => { update((x) => assignFree(x, chosen, t.id)); setChosen(null); }}>
              {t.name}에 넣기
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** 오른쪽: 남은 순서 · 유찰 · 기록 */
function Side({ d }: { d: LeagueData }) {
  const { playerName, teamName } = usePlayers(d);
  const a = d.auction;
  return (
    <aside className="space-y-4">
      <section className="scrim-panel p-4">
        <h2 className="mb-2 text-sm font-bold text-white">다음 순서 <span className="font-normal text-white/45">{a.queue.length}명</span></h2>
        <ol className="max-h-64 space-y-0.5 overflow-y-auto text-sm text-white/75">
          {a.queue.map((pid, i) => <li key={pid}><span className="mr-1.5 tabular-nums text-white/35">{i + 1}</span>{playerName(pid)}</li>)}
          {!a.queue.length && <li className="text-white/40">없음</li>}
        </ol>
        {a.unsold.length > 0 && <p className="mt-2 text-xs text-white/50">유찰: {a.unsold.map(playerName).join(', ')}</p>}
      </section>
      <section className="scrim-panel p-4">
        <h2 className="mb-2 text-sm font-bold text-white">기록</h2>
        <ul className="max-h-80 space-y-1 overflow-y-auto text-xs text-white/70">
          {[...a.log].reverse().map((l, i) => (
            <li key={`${l.at}-${i}`}>
              {l.kind === 'pass'
                ? <><b className="text-white">{playerName(l.player)}</b> 유찰</>
                : <><b className="text-white">{playerName(l.player)}</b> → {teamName(l.team)} <span className="tabular-nums">{l.price}P</span>{l.kind === 'assign' && ' (배정)'}</>}
            </li>
          ))}
          {!a.log.length && <li className="text-white/40">아직 없음</li>}
        </ul>
      </section>
    </aside>
  );
}

/** 경매 시계 — 선수나 최고가가 바뀌면 다시 센다 (표시만, 자동 낙찰은 안 함) */
function useCountdown(seconds: number, resetKey: string): number {
  const [remain, setRemain] = useState(seconds);
  useEffect(() => {
    if (seconds <= 0) return;
    const end = Date.now() + seconds * 1000;
    setRemain(seconds);
    const t = setInterval(() => setRemain(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 250);
    return () => clearInterval(t);
  }, [seconds, resetKey]);
  return remain;
}
