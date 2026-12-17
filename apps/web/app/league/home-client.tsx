'use client';

import { useEffect, useMemo, useState } from 'react';
import { Trophy, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageHero, TierChip } from '../scrim/ui';
import SearchSelect from '../scrim/search-select';
import { tierRank } from '@/lib/lol';
import { captainIds, makeTeams, setCaptain, teamOf, uid, type LeagueData, type Player } from './model';
import { useLeague, type Member } from './store';
import { ConfirmButton, laneKr } from './ui';

// 리그 — 만들기 · 고르기 · 설정 · 참가 선수

// 리그에서는 내부티어 노출 X — 현재 티어(솔랭)만 사용
const tierOf = (m: Member) => m.currentTier ?? null;
const toPlayer = (m: Member): Player => ({ id: `m${m.id}`, memberId: m.id, name: m.name, lane: m.mainLane, tier: tierOf(m) });

export default function LeagueHome() {
  const { list, id, name, data, loading, create, rename, remove, update, members } = useLeague();
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);

  const doCreate = async () => {
    const n = newName.trim();
    if (!n) return;
    setBusy(true);
    try { await create(n); setNewName(''); toast.success('리그를 만들었습니다'); }
    catch (e) { toast.error('만들기 실패', { description: (e as Error).message }); }
    finally { setBusy(false); }
  };

  // 회원 정보(주 라인·티어)가 바뀌었으면 선수 정보도 맞춘다
  useEffect(() => {
    if (!data || !members.length) return;
    const byId = new Map(members.map((m) => [m.id, m]));
    const stale = data.players.some((p) => {
      const m = p.memberId != null ? byId.get(p.memberId) : undefined;
      return m && (m.name !== p.name || m.mainLane !== (p.lane ?? null) || tierOf(m) !== (p.tier ?? null));
    });
    if (stale) update((d) => ({ ...d, players: d.players.map((p) => { const m = p.memberId != null ? byId.get(p.memberId) : undefined; return m ? toPlayer(m) : p; }) }));
  }, [data, members, update]);

  const creator = (
    <div className="flex gap-2">
      <input
        value={newName}
        onChange={(e) => setNewName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') void doCreate(); }}
        placeholder="새 리그 이름 (예: 겨울 리그)"
        maxLength={60}
        className="scrim-input"
      />
      <button type="button" className="scrim-btn shrink-0" disabled={busy || !newName.trim()} onClick={doCreate}>
        <Plus className="h-4 w-4" /> 만들기
      </button>
    </div>
  );

  if (list === null || loading) return <div className="py-20 text-center text-sm text-white/45">불러오는 중…</div>;

  if (!list.length || !data) {
    return (
      <>
        <PageHero icon={<Trophy className="h-5 w-5" />} eyebrow="리그전 · 시험 중" title="리그 만들기" sub="리그를 만들고 참가 선수와 팀장을 정한 뒤, 경매나 드래프트로 팀을 짜고 대진표를 만듭니다." />
        <section className="scrim-panel mx-auto max-w-xl p-5">{creator}</section>
      </>
    );
  }

  return (
    <>
      <PageHero
        icon={<Trophy className="h-5 w-5" />}
        eyebrow="리그전 · 시험 중"
        title={name}
        sub={`선수 ${data.players.length}명 · ${data.teams.length}팀 · 팀당 ${data.teamSize}명`}
        right={
          <>
            <RenameButton name={name} onSave={(n) => rename(n).catch((e) => toast.error('이름 바꾸기 실패', { description: (e as Error).message }))} />
            <ConfirmButton label="리그 지우기" confirm="한 번 더 누르면 지웁니다" onConfirm={() => { remove().then(() => toast.success('지웠습니다')).catch((e) => toast.error('지우기 실패', { description: (e as Error).message })); }} />
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="space-y-4">
          <Settings d={data} />
          <Teams d={data} />
          <section className="scrim-panel p-4">
            <h2 className="mb-3 text-sm font-bold text-white">새 리그</h2>
            {creator}
          </section>
        </div>
        <Players d={data} members={members} key={id} />
      </div>
    </>
  );
}

/** 이름 바꾸기 — 창을 띄우지 않고 그 자리에서 고친다 */
function RenameButton({ name, onSave }: { name: string; onSave: (n: string) => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  if (edit === null) return <button type="button" className="scrim-ghost" onClick={() => setEdit(name)}>이름 바꾸기</button>;
  const done = () => { const n = edit.trim(); setEdit(null); if (n && n !== name) onSave(n); };
  return (
    <span className="flex gap-1.5">
      <input autoFocus value={edit} maxLength={60} onChange={(e) => setEdit(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') done(); if (e.key === 'Escape') setEdit(null); }} className="scrim-input !w-44" aria-label="리그 이름" />
      <button type="button" className="scrim-btn" onClick={done}>저장</button>
    </span>
  );
}

function NumberField({ label, value, min, max, onChange, hint }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; hint?: string }) {
  // 입력 중엔 자유롭게 (지우기·중간값 허용), 포커스 벗어나거나 Enter 때 commit + clamp
  const [text, setText] = useState(String(value));
  useEffect(() => { setText(String(value)); }, [value]);
  const commit = () => {
    const n = Number(text);
    if (!Number.isFinite(n)) { setText(String(value)); return; }
    const clamped = Math.max(min, Math.min(max, Math.round(n)));
    setText(String(clamped));
    if (clamped !== value) onChange(clamped);
  };
  return (
    <label className="flex items-center gap-3 text-sm text-white/80">
      <span className="w-28 shrink-0">{label}</span>
      <input
        type="number" min={min} max={max} value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.currentTarget.blur(); } }}
        className="scrim-input !w-28"
      />
      {hint && <span className="text-xs text-white/45">{hint}</span>}
    </label>
  );
}

function Settings({ d }: { d: LeagueData }) {
  const { update } = useLeague();
  return (
    <section className="scrim-panel space-y-3 p-4">
      <h2 className="text-sm font-bold text-white">설정</h2>
      <NumberField label="팀 수" value={d.teams.length} min={2} max={16} onChange={(n) => update((x) => ({ ...x, teams: makeTeams(x.teams, n) }))} />
      <NumberField label="팀 인원" value={d.teamSize} min={2} max={10} onChange={(n) => update((x) => ({ ...x, teamSize: n }))} hint="팀장 포함" />
      <NumberField label="경매 포인트" value={d.points} min={10} max={100000} onChange={(n) => update((x) => ({ ...x, points: n }))} hint="팀마다" />
      <NumberField label="최소 입찰 단위" value={d.step} min={1} max={1000} onChange={(n) => update((x) => ({ ...x, step: n }))} />
      <NumberField label="경매 시계(초)" value={d.timer} min={0} max={120} onChange={(n) => update((x) => ({ ...x, timer: n }))} hint="0이면 끔 · 표시만" />
    </section>
  );
}

function Teams({ d }: { d: LeagueData }) {
  const { update } = useLeague();
  const sorted = useMemo(() => [...d.players].sort((a, b) => tierRank(b.tier) - tierRank(a.tier)), [d.players]);
  return (
    <section className="scrim-panel space-y-2 p-4">
      <h2 className="text-sm font-bold text-white">팀 · 팀장</h2>
      {d.teams.map((t) => (
        <div key={t.id} className="flex items-center gap-2">
          <input
            value={t.name}
            maxLength={20}
            onChange={(e) => update((x) => ({ ...x, teams: x.teams.map((y) => (y.id === t.id ? { ...y, name: e.target.value } : y)) }))}
            className="scrim-input !w-32"
            aria-label="팀 이름"
          />
          <SearchSelect
            options={sorted.map((p) => ({ value: p.id, label: p.name, sub: p.tier ?? undefined }))}
            value={t.captain ?? ''}
            onChange={(v) => update((x) => setCaptain(x, t.id, v || null))}
            emptyLabel="팀장 없음"
            placeholder="팀장 검색"
            width="w-48"
          />
        </div>
      ))}
    </section>
  );
}

function Players({ d, members }: { d: LeagueData; members: Member[] }) {
  const { update } = useLeague();
  const [q, setQ] = useState('');
  const [guest, setGuest] = useState('');
  const inLeague = new Set(d.players.map((p) => p.memberId).filter((x) => x != null));
  const caps = captainIds(d);
  const found = members
    .filter((m) => !q.trim() || m.name.includes(q.trim()))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));

  const toggle = (m: Member) => update((x) => {
    const pid = `m${m.id}`;
    if (x.players.some((p) => p.id === pid)) return dropPlayer(x, pid);
    return { ...x, players: [...x.players, toPlayer(m)] };
  });
  const addGuest = () => {
    // 쉼표·세미콜론·공백·줄바꿈 중 어느 걸로 구분해도 전부 분리해 추가
    // 회원 이름과 일치하면 회원으로, 아니면 비회원으로
    const names = guest.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean).slice(0, 50);
    if (names.length === 0) return;
    const memberByName = new Map(members.map((m) => [m.name, m]));
    update((x) => {
      const pids = new Set(x.players.map((p) => p.id));
      const pnames = new Set(x.players.map((p) => p.name));
      const fresh: Player[] = [];
      for (const n of names) {
        if (pnames.has(n)) continue;
        const m = memberByName.get(n);
        if (m) {
          const pid = `m${m.id}`;
          if (pids.has(pid)) continue;
          fresh.push(toPlayer(m)); pids.add(pid); pnames.add(n);
        } else {
          fresh.push({ id: `g${uid()}`, name: n }); pnames.add(n);
        }
      }
      if (fresh.length === 0) return x;
      return { ...x, players: [...x.players, ...fresh] };
    });
    setGuest('');
  };

  return (
    <section className="scrim-panel space-y-4 p-4">
      {/* 섹션 1: 참가 선수 (고정 높이 스크롤 — 추가해도 아래 섹션은 밀리지 않음) */}
      <div>
        <div className="mb-2 flex items-center gap-2">
          <h2 className="text-sm font-bold text-white">참가 선수</h2>
          <span className="text-xs text-white/45">{d.players.length}명 · 필요 {d.teams.length * d.teamSize}명</span>
          {d.players.length > 0 && (
            <span className="ml-auto">
              <ConfirmButton label="모두 빼기" confirm="한 번 더 누르면 모두 뺍니다" onConfirm={() => update((x) => ({ ...x, players: [], teams: x.teams.map((t) => ({ ...t, captain: null })), assign: {}, prices: {} }))} />
            </span>
          )}
        </div>
        <div className="max-h-64 overflow-y-auto overscroll-contain rounded-lg bg-white/[0.02] p-2 ring-1 ring-inset ring-white/5">
          <div className="grid gap-1.5 sm:grid-cols-2">
            {d.players.map((p) => (
              <div key={p.id} className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-sm ring-1 ring-inset ring-white/10">
                {caps.has(p.id) && <span className="rounded bg-amber-400/15 px-1.5 text-[11px] font-bold text-amber-300">팀장</span>}
                <span className="truncate font-semibold text-white">{p.name}</span>
                {!p.memberId && <span className="text-[11px] text-white/40">비회원</span>}
                {p.lane && <span className="text-xs text-white/45">{laneKr(p.lane)}</span>}
                <span className="ml-auto flex items-center gap-1">
                  {p.tier && <TierChip tier={p.tier} size="xs" />}
                  {teamOf(d, p.id) && <span className="text-[11px] text-white/40">팀 있음</span>}
                  <button type="button" className="rounded p-0.5 text-white/40 hover:text-white" aria-label={`${p.name} 빼기`} onClick={() => update((x) => dropPlayer(x, p.id))}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            ))}
            {!d.players.length && <p className="col-span-full py-4 text-center text-xs text-white/40">아래에서 회원을 고르거나 비회원 이름을 넣으세요</p>}
          </div>
        </div>
      </div>

      {/* 섹션 2: 비회원 추가 — 한 명 or 여러 명 */}
      <div className="border-t border-white/[0.06] pt-4">
        <h3 className="mb-2 text-sm font-semibold text-white/85">비회원 추가</h3>
        <div className="mb-2 flex gap-2">
          <input value={guest} onChange={(e) => setGuest(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addGuest(); } }} placeholder="이름 한 명 (여러 명은 아래 '한꺼번에 넣기' 사용)" maxLength={40} className="scrim-input" />
          <button type="button" className="scrim-ghost shrink-0" onClick={addGuest} disabled={!guest.trim()}>넣기</button>
        </div>
        <details className="rounded-lg bg-white/[0.03] px-3 py-2 text-sm ring-1 ring-inset ring-white/10">
          <summary className="cursor-pointer text-white/70">여러 명 한꺼번에 넣기</summary>
          <div className="mt-2 space-y-2">
            <textarea
              value={guest}
              onChange={(e) => setGuest(e.target.value)}
              placeholder={'한 줄에 한 명씩 or 쉼표·공백으로 구분\n예:\n홍길동\n김철수\n박영희'}
              rows={6}
              className="scrim-input text-sm"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-white/40">이름이 회원과 같으면 회원으로, 아니면 비회원으로</span>
              <button type="button" className="scrim-ghost shrink-0" onClick={addGuest} disabled={!guest.trim()}>일괄 추가</button>
            </div>
          </div>
        </details>
      </div>

      {/* 섹션 3: 회원 찾기 (고정 높이 스크롤) */}
      <div className="border-t border-white/[0.06] pt-4">
        <h3 className="mb-2 text-sm font-semibold text-white/85">회원에서 고르기</h3>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름·초성 검색" className="scrim-input mb-2" />
        <div className="grid max-h-[26rem] gap-1 overflow-y-auto overscroll-contain pr-1 sm:grid-cols-2">
        {found.map((m) => {
          const on = inLeague.has(m.id);
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => toggle(m)}
              aria-pressed={on}
              className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm ring-1 ring-inset transition ${on ? 'bg-white/15 ring-white/30' : 'bg-white/[0.02] ring-white/10 hover:bg-white/[0.06]'}`}
            >
              <span className={`grid h-4 w-4 shrink-0 place-items-center rounded border text-[10px] ${on ? 'border-white bg-white text-black' : 'border-white/30'}`}>{on ? '✓' : ''}</span>
              <span className="truncate text-white">{m.name}</span>
              {m.mainLane && <span className="text-xs text-white/40">{laneKr(m.mainLane)}</span>}
              <span className="ml-auto">{tierOf(m) && <TierChip tier={tierOf(m)} size="xs" />}</span>
            </button>
          );
        })}
        </div>
      </div>
    </section>
  );
}

/** 선수를 빼면 팀장·배정·경매 줄·드래프트 기록에서도 뺀다 */
function dropPlayer(d: LeagueData, pid: string): LeagueData {
  const assign = { ...d.assign }, prices = { ...d.prices };
  delete assign[pid]; delete prices[pid];
  const a = d.auction;
  return {
    ...d,
    players: d.players.filter((p) => p.id !== pid),
    teams: d.teams.map((t) => (t.captain === pid ? { ...t, captain: null } : t)),
    assign, prices,
    auction: { ...a, queue: a.queue.filter((x) => x !== pid), unsold: a.unsold.filter((x) => x !== pid), current: a.current === pid ? null : a.current, bid: a.current === pid ? null : a.bid },
    draft: { ...d.draft, picks: d.draft.picks.filter((x) => x !== pid) },
  };
}
