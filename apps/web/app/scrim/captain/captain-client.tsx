'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Copy, Send, Dices, RotateCcw, Undo2, UserPlus, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { Panel, PageHero, TierChip } from '../ui';
import { LANE_KR, toScored, type Lane, type ScrimMember, type Scored, type TeamRating } from '../lineup';
import { load as loadBoard } from '../store';
import { useDiscord, sendTeams } from '../discord';

// 팀장 뽑기 — 팀장 두 명이 번갈아 한 명씩 데려간다. 밸런스 짜기와 다른 재미용이라 점수로 팀을 고치지 않는다.
// 순서는 선픽 1명 → 후픽 2명 → 선픽 2명 → … (첫 픽 이득을 줄이는 흔한 방식)
const SAVE_KEY = 'lolbugi.captain.v1';
const MAX_POOL = 12;
type Saved = { pool: number[]; captains: [number | null, number | null]; first: 0 | 1 | null; picks: { team: 0 | 1; id: number }[] };
const EMPTY: Saved = { pool: [], captains: [null, null], first: null, picks: [] };

/** i 번째 픽이 선픽 팀(0)인지 후픽 팀(1)인지 — 0 / 1 1 / 0 0 / 1 1 … */
const turnOf = (i: number): 0 | 1 => (i === 0 ? 0 : Math.floor((i - 1) / 2) % 2 === 0 ? 1 : 0);

async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 아래 방식으로 */ }
  const el = document.createElement('textarea');
  el.value = text;
  el.style.position = 'fixed';
  el.style.opacity = '0';
  document.body.appendChild(el);
  el.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* 직접 복사 */ }
  el.remove();
  return ok;
}

const lanesText = (m: Scored) => {
  const kr = (raw: string | null) => (raw ?? '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => LANE_KR[x as Lane] ?? (x === 'ALL' ? '올' : x));
  const main = kr(m.mainLane), sub = kr(m.subLane);
  return [main.join('·'), sub.length ? `(${sub.join('·')})` : ''].filter(Boolean).join(' ') || '라인 미정';
};

export default function CaptainClient({ members }: { members: ScrimMember[] }) {
  const [s, setS] = useState<Saved>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const [rolling, setRolling] = useState<0 | 1 | null>(null); // 선픽 정하는 중 반짝이는 쪽
  const rollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [ratings, setRatings] = useState<Map<number, TeamRating> | null>(null);
  const [prob, setProb] = useState<number | null>(null);
  const discord = useDiscord();

  const ids = useMemo(() => new Set(members.map((m) => m.id)), [members]);
  // 새로고침해도 하던 뽑기가 이어지게. 그 사이 나간 회원은 뺀다
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Saved | null;
      if (raw && Array.isArray(raw.pool)) {
        const pool = raw.pool.filter((id) => ids.has(id));
        const captains = raw.captains.map((c) => (c != null && pool.includes(c) ? c : null)) as Saved['captains'];
        const picks = captains[0] != null && captains[1] != null ? raw.picks.filter((p) => pool.includes(p.id)) : [];
        setS({ pool, captains, first: captains[0] != null && captains[1] != null ? raw.first : null, picks });
      }
    } catch { /* 처음부터 */ }
    setLoaded(true);
  }, [ids]);
  useEffect(() => { if (loaded) try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch { /* 저장만 건너뜀 */ } }, [s, loaded]);
  useEffect(() => () => { if (rollTimer.current) clearInterval(rollTimer.current); }, []);

  useEffect(() => {
    fetch('/api/lolbugi/scrim-stats/team-ratings')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: TeamRating[] | null) => { if (d) setRatings(new Map(d.map((x) => [x.memberId, x]))); })
      .catch(() => {});
  }, []);
  const byId = useMemo(() => new Map(members.map((m) => [m.id, toScored(m, ratings?.get(m.id))])), [members, ratings]);
  const nameOf = (id: number | null) => (id == null ? '' : byId.get(id)?.name ?? '?');

  const { pool, captains, first, picks } = s;
  const ready = captains[0] != null && captains[1] != null && first != null;
  const picked = new Set(picks.map((p) => p.id));
  const left = pool.filter((id) => !captains.includes(id) && !picked.has(id));
  const done = ready && left.length === 0;
  // 선픽 팀 = 블루. team 0/1 은 '선픽/후픽' 순서다
  const capOf = (team: 0 | 1) => (first == null ? null : captains[team === 0 ? first : 1 - first]);
  const teamOf = (team: 0 | 1) => [capOf(team), ...picks.filter((p) => p.team === team).map((p) => p.id)].filter((x): x is number => x != null);
  const turn = turnOf(picks.length);
  const turnLeft = (() => { let n = 0; for (let i = picks.length; i < picks.length + left.length && turnOf(i) === turn; i++) n++; return n; })();

  // 다 뽑으면 예상 승률 (라인은 모르므로 종합 실력으로)
  const blue = done ? teamOf(0) : [], red = done ? teamOf(1) : [];
  const key = done ? `${blue.join(',')}|${red.join(',')}` : '';
  useEffect(() => {
    setProb(null);
    if (!key) return;
    const [a, b] = key.split('|').map((x) => x.split(',').map((id) => ({ memberId: Number(id) })));
    if (a.length !== b.length) return;
    const ac = new AbortController();
    fetch('/api/lolbugi/scrim-stats/predict', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ teamA: a, teamB: b }), signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { probA: number } | null) => { if (d) setProb(d.probA / 100); }) // API 는 % 로 준다
      .catch(() => {});
    return () => ac.abort();
  }, [key]);

  const update = (next: Partial<Saved>) => setS((cur) => ({ ...cur, ...next }));
  const togglePool = (id: number) => {
    if (picks.length) return;
    if (pool.includes(id)) update({ pool: pool.filter((x) => x !== id), captains: captains.map((c) => (c === id ? null : c)) as Saved['captains'], first: null });
    else if (pool.length >= MAX_POOL) toast.error(`${MAX_POOL}명까지 고를 수 있어요`);
    else update({ pool: [...pool, id] });
  };
  const toggleCaptain = (id: number) => {
    if (picks.length) return;
    if (captains.includes(id)) { update({ captains: captains.map((c) => (c === id ? null : c)) as Saved['captains'], first: null }); return; }
    const slot = captains[0] == null ? 0 : captains[1] == null ? 1 : null;
    if (slot == null) { toast.error('팀장은 두 명이에요. 한 명을 먼저 풀어 주세요'); return; }
    const next = [...captains] as Saved['captains'];
    next[slot] = id;
    update({ captains: next, first: null });
  };
  const randomCaptains = () => {
    if (pool.length < 2) return;
    const a = [...pool].sort(() => Math.random() - 0.5);
    update({ captains: [a[0], a[1]], first: null });
  };
  const loadToday = () => {
    const sel = loadBoard(ids).selected.slice(0, 10);
    if (sel.length === 0) { toast.error('팀 짜기에 오늘 참가자가 없어요'); return; }
    setS({ ...EMPTY, pool: sel });
    toast.success(`팀 짜기 참가자 ${sel.length}명을 불러왔어요`);
  };
  // 두 팀장 사이를 잠깐 번갈아 비추다가 멈춘 쪽이 선픽
  const rollFirst = () => {
    if (captains[0] == null || captains[1] == null || rolling != null) return;
    const end = Math.random() < 0.5 ? 0 : 1;
    let n = 0;
    const steps = 12 + end;
    setRolling(0);
    rollTimer.current = setInterval(() => {
      n++;
      setRolling((n % 2) as 0 | 1);
      if (n >= steps) {
        if (rollTimer.current) clearInterval(rollTimer.current);
        rollTimer.current = null;
        setRolling(null);
        update({ first: end as 0 | 1, picks: [] });
        toast.success(`${nameOf(captains[end])} 팀장이 먼저 뽑아요`);
      }
    }, 110);
  };
  const pick = (id: number) => { if (ready && !done) update({ picks: [...picks, { team: turn, id }] }); };
  const undo = () => { if (picks.length) update({ picks: picks.slice(0, -1) }); };
  const redo = () => update({ picks: [], first: null });
  const reset = () => setS(EMPTY);

  const share = async () => {
    const line = (team: 0 | 1) => teamOf(team).map((id, i) => (i === 0 ? `${nameOf(id)}(팀장)` : nameOf(id))).join(', ');
    const text = [`[롤부기 내전] 팀장 뽑기`, `\n🔵 블루\n${line(0)}`, `\n🔴 레드\n${line(1)}`].join('\n');
    if (await copy(text)) toast.success('복사했어요 · 카톡에 붙여 넣으세요');
    else toast.error('복사하지 못했어요');
  };

  const shown = members
    .filter((m) => !query.trim() || m.name.includes(query.trim()) || (m.lolId ?? '').toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));

  const Card = ({ id, onClick, dim = false }: { id: number; onClick?: () => void; dim?: boolean }) => {
    const m = byId.get(id);
    if (!m) return null;
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={!onClick}
        className={`flex w-full items-center justify-between gap-2 rounded-xl bg-white/[0.04] px-3 py-2.5 text-left ring-1 ring-inset ring-white/10 transition ${
          onClick ? 'hover:bg-white/[0.09] hover:ring-white/25 active:scale-[0.98]' : ''} ${dim ? 'opacity-40' : ''}`}
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-white">{m.name}</span>
          <span className="block truncate text-xs text-white/50">{lanesText(m)}</span>
        </span>
        <TierChip tier={m.tierDisplay} size="xs" />
      </button>
    );
  };

  const TeamBox = ({ team }: { team: 0 | 1 }) => {
    const on = ready && !done && turn === team;
    const list = teamOf(team);
    const blueSide = team === 0;
    return (
      <div className={`rounded-2xl p-3 ring-1 ring-inset transition ${blueSide ? 'bg-sky-500/[0.07] ring-sky-400/25' : 'bg-rose-500/[0.07] ring-rose-400/25'} ${on ? (blueSide ? 'ring-2 ring-sky-300/70' : 'ring-2 ring-rose-300/70') : ''}`}>
        <div className="mb-2 flex items-center justify-between">
          <span className={`text-sm font-bold ${blueSide ? 'text-sky-200' : 'text-rose-200'}`}>{blueSide ? '블루 · 선픽' : '레드 · 후픽'}</span>
          {on && <span className="animate-pulse text-xs font-semibold text-white">{turnLeft}명 고를 차례</span>}
        </div>
        <div className="space-y-1.5">
          {list.map((id, i) => (
            <div key={id} className="flex items-center gap-1.5">
              {i === 0 ? <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" /> : <span className="w-3.5 shrink-0 text-center text-[11px] text-white/35">{i}</span>}
              <div className="min-w-0 flex-1"><Card id={id} /></div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  if (!loaded) return null;

  // 1) 참가자·팀장 고르기
  if (!ready) {
    return (
      <>
        <PageHero
          icon={<Crown className="h-5 w-5 text-amber-300" />}
          title="팀장 뽑기"
          sub="팀장 둘이 번갈아 한 명씩 데려가요. 선픽은 블루, 순서는 1-2-2-2-1."
          tone="from-amber-400/15 via-rose-500/10 to-transparent"
          right={<button type="button" className="scrim-ghost" onClick={loadToday}><Users className="h-3.5 w-3.5" />팀 짜기 참가자 불러오기</button>}
        />
        <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
          <Panel title={`참가자 ${pool.length}명`} Icon={Users} right={pool.length > 0 && <button type="button" className="scrim-ghost !px-2 !py-1 text-xs" onClick={reset}>비우기</button>}>
            {pool.length === 0 ? (
              <p className="py-6 text-center text-sm text-white/50">오른쪽에서 참가자를 골라 주세요</p>
            ) : (
              <>
                <p className="mb-2 text-xs text-white/55">이름 옆 왕관을 눌러 팀장 두 명을 정하세요</p>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {pool.map((id) => {
                    const cap = captains.includes(id);
                    return (
                      <div key={id} className="flex items-center gap-1.5">
                        <button type="button" onClick={() => toggleCaptain(id)} aria-label={`${nameOf(id)} 팀장`} title="팀장"
                          className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ring-1 ring-inset ${cap ? 'bg-amber-300/20 text-amber-200 ring-amber-300/50' : 'text-white/35 ring-white/10 hover:text-white/70'}`}>
                          <Crown className="h-4 w-4" />
                        </button>
                        <div className="min-w-0 flex-1"><Card id={id} /></div>
                        <button type="button" onClick={() => togglePool(id)} aria-label={`${nameOf(id)} 빼기`} className="grid h-9 w-7 shrink-0 place-items-center text-white/35 hover:text-white"><X className="h-4 w-4" /></button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
              <button type="button" className="scrim-ghost" onClick={randomCaptains} disabled={pool.length < 2}><Dices className="h-3.5 w-3.5" />팀장 무작위</button>
              <div className="flex items-center gap-1.5 text-sm">
                {[0, 1].map((i) => (
                  <span key={i} className={`rounded-lg px-2.5 py-1.5 ring-1 ring-inset transition ${rolling === i ? 'scale-110 bg-white text-black ring-white' : 'text-white/80 ring-white/15'}`}>
                    {nameOf(captains[i]) || `팀장 ${i + 1}`}
                  </span>
                ))}
              </div>
              <button type="button" className="scrim-btn ml-auto" onClick={rollFirst} disabled={captains[0] == null || captains[1] == null || pool.length < 4 || rolling != null}>
                선픽 정하고 시작
              </button>
            </div>
            {pool.length > 0 && pool.length < 4 && <p className="mt-2 text-xs text-white/50">4명 이상 골라야 시작할 수 있어요</p>}
          </Panel>
          <Panel title="회원" Icon={UserPlus}>
            <input className="scrim-input mb-2 w-full" placeholder="이름·롤 아이디로 찾기" value={query} onChange={(e) => setQuery(e.target.value)} />
            <div className="grid max-h-[26rem] gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {shown.map((m) => {
                const on = pool.includes(m.id);
                return (
                  <button key={m.id} type="button" onClick={() => togglePool(m.id)}
                    className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ring-1 ring-inset transition ${on ? 'bg-white/15 text-white ring-white/30' : 'text-white/75 ring-white/10 hover:bg-white/[0.06]'}`}>
                    <span className="truncate">{m.name}</span>
                    <TierChip tier={byId.get(m.id)?.tierDisplay} size="xs" />
                  </button>
                );
              })}
            </div>
          </Panel>
        </div>
      </>
    );
  }

  // 2) 뽑기 · 3) 결과
  return (
    <>
      <PageHero
        icon={<Crown className="h-5 w-5 text-amber-300" />}
        title="팀장 뽑기"
        tone="from-amber-400/15 via-rose-500/10 to-transparent"
        sub={done ? '다 뽑았어요' : `${picks.length + 1}번째 픽 · ${turn === 0 ? '블루' : '레드'} ${nameOf(capOf(turn))} 팀장 차례 · 남은 ${left.length}명`}
        right={
          <>
            <button type="button" className="scrim-ghost" onClick={undo} disabled={!picks.length}><Undo2 className="h-3.5 w-3.5" />되돌리기</button>
            <button type="button" className="scrim-ghost" onClick={redo}><RotateCcw className="h-3.5 w-3.5" />다시 뽑기</button>
            <button type="button" className="scrim-ghost" onClick={reset}>처음으로</button>
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr_1fr]">
        <div className="lg:order-1"><TeamBox team={0} /></div>
        <div className="lg:order-3"><TeamBox team={1} /></div>
        <div className="lg:order-2">
          {done ? (
            <Panel title="결과">
              {prob != null ? (
                <div className="mb-4">
                  <div className="mb-1 flex justify-between text-sm font-semibold">
                    <span className="text-sky-200">블루 {Math.round(prob * 100)}%</span>
                    <span className="text-rose-200">{100 - Math.round(prob * 100)}% 레드</span>
                  </div>
                  <div className="flex h-2 overflow-hidden rounded-full bg-rose-400/60"><div className="bg-sky-400" style={{ width: `${prob * 100}%` }} /></div>
                  <p className="mt-1.5 text-xs text-white/45">예상 승률 · 라인은 빼고 종합 실력으로 계산</p>
                </div>
              ) : blue.length !== red.length ? (
                <p className="mb-3 text-xs text-white/50">두 팀 인원이 달라 예상 승률은 보여 주지 않아요</p>
              ) : null}
              <button type="button" className="scrim-btn w-full" onClick={share}><Copy className="h-3.5 w-3.5" />카톡용으로 복사</button>
              {discord && (
                <button type="button" className="scrim-ghost mt-2 w-full" onClick={() => void sendTeams({ title: '팀장 뽑기', blue: teamOf(0).map((id) => ({ name: nameOf(id) })), red: teamOf(1).map((id) => ({ name: nameOf(id) })) })}>
                  <Send className="h-3.5 w-3.5" />디스코드에 올리기
                </button>
              )}
            </Panel>
          ) : (
            <Panel title={<span>남은 사람 <span className="text-white/45">· 눌러서 {turn === 0 ? '블루' : '레드'}로</span></span>}>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {left.map((id) => <Card key={id} id={id} onClick={() => pick(id)} />)}
              </div>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
