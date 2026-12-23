'use client';

import { useEffect, useMemo, useState } from 'react';
import { ClipboardPaste, Check, Users, X, Armchair, Lock, AlertTriangle } from 'lucide-react';
import { SearchBox } from '@/components/search-box';
import { matches } from '@/lib/search';
import SearchSelect from './search-select';
import { LANE_ICONS } from './board';
import { LANES, LANE_KR, TEAM_MAX, type Lane, type Rules, type Scored } from './lineup';
import type { Reading } from './roster';

// ---------------------------------------------------------------- 구인글

export function RecruitBox({ text, reading, byId, onText, onRead, onChoose, onClear }: {
  text: string; reading: Reading | null; byId: Map<number, Scored>;
  onText: (v: string) => void;
  onRead: () => void;
  onChoose: (entry: number, id: number | null) => void;
  onClear: () => void;
}) {
  const count = (s: string) => reading?.entries.filter((e) => e.status === s).length ?? 0;
  const missing = reading?.entries.filter((e) => e.status === 'missing') ?? [];
  return (
    <div className="flex min-w-0 flex-col">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white/80">
          <ClipboardPaste className="h-4 w-4 text-white/60" /> 구인글 붙여넣기
        </h3>
        {text && <button type="button" onClick={onClear} className="text-xs text-white/65 underline-offset-2 hover:text-white hover:underline">글 지우기</button>}
      </div>
      <textarea
        value={text}
        onChange={(e) => onText(e.target.value)}
        rows={12}
        aria-label="구인글"
        placeholder={'카톡 구인글을 그대로 붙여 넣으세요\n1. @김건아/92/고멘나사나이#kr1\n2. @문경록/99/...'}
        className="scrim-input min-h-[18rem] flex-1 resize-y leading-relaxed"
      />
      <button type="button" onClick={onRead} disabled={!text.trim()} className="scrim-ghost mt-2 !text-white">참가자에 추가</button>

      {reading && (
        <div className="mt-3 space-y-2 rounded-xl bg-black/25 p-3 text-sm ring-1 ring-inset ring-white/[0.08]" role="status">
          <div className="text-white/85">
            {[`읽은 줄 ${reading.lines}`, `선택 ${count('hit')}`, ...([['확인 필요', 'check'], ['못 찾음', 'missing'], ['중복', 'dup']].flatMap(([l, k]) => (count(k) ? [`${l} ${count(k)}`] : [])))].join(' · ')}
          </div>
          {reading.entries.map((e, i) => e.status === 'check' && (
            <div key={i} className="rounded-lg bg-amber-400/10 p-2.5 ring-1 ring-inset ring-amber-300/30">
              <div className="mb-1.5 text-amber-100"><AlertTriangle className="mr-1 inline h-4 w-4" />글에는 「{e.raw}」 — 이 사람 맞나요?</div>
              <div className="flex flex-wrap gap-1.5">
                {e.candidates.map((id) => (
                  <button key={id} type="button" onClick={() => onChoose(i, id)} className="scrim-ghost !text-white">
                    {byId.get(id)?.name} <span className="text-xs text-white/60">{byId.get(id)?.lolId}</span>
                  </button>
                ))}
                <button type="button" onClick={() => onChoose(i, null)} className="scrim-ghost">아니에요</button>
              </div>
            </div>
          ))}
          {missing.length > 0 && <div className="text-amber-200">못 찾은 이름: {missing.map((e) => e.raw).join(', ')}</div>}
          {reading.skipped.length > 0 && (
            <details className="text-xs text-white/65">
              <summary className="cursor-pointer">사람으로 보지 않은 줄 {reading.skipped.length}</summary>
              <ul className="mt-1 space-y-0.5">{reading.skipped.map((s, i) => <li key={i} className="truncate">{s}</li>)}</ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- 회원 고르기

export function MemberPicker({ members, selected, onToggle }: { members: Scored[]; selected: number[]; onToggle: (id: number) => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const base = [...members].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return base.filter((m) => matches(`${m.name} ${m.lolId ?? ''}`, q));
  }, [members, q]);
  return (
    <div className="flex min-w-0 flex-col">
      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-white/80">
        <Users className="h-4 w-4 text-white/60" /> 회원에서 고르기
      </h3>
      <SearchBox variant="dark" value={q} onChange={setQ} placeholder="이름·롤 아이디 검색 · 초성도 됨" count={list.length} className="mb-2" />
      {/* 휴대폰: 아래 붙는 「팀 짜기」 버튼 높이만큼 끝에 여백 — 마지막 줄까지 올려 볼 수 있게 (2026-12-23 박태진) */}
      <div className="-mx-1 max-h-[320px] overflow-y-auto p-1 pb-20 sm:pb-1">
        {list.length === 0 ? (
          <div className="py-10 text-center text-sm text-white/60">검색 결과 없음</div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
            {list.map((m) => {
              const on = selected.includes(m.id);
              const first = m.laneFirst as Lane;
              const Icon = LANE_ICONS[first];
              return (
                <button key={m.id} type="button" onClick={() => onToggle(m.id)} aria-pressed={on}
                  className={`flex min-w-0 items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ring-1 ring-inset ${
                    on ? 'bg-white/10 ring-white/40' : 'bg-white/[0.03] ring-white/[0.08] hover:bg-white/[0.07]'}`}>
                  <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${on ? 'bg-white/85 text-black' : 'bg-white/5 text-white/60'}`}>
                    {on ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : Icon ? <Icon className="h-3 w-3" /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-white">{m.name}</span>
                    <span className="block truncate text-xs text-white/65">{LANE_KR[first] ?? '라인 미정'} · {m.tierDisplay}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 이번 판 명단 (선수 10 + 대기)

export function RosterStrip({ selected, byId, played, onSwap, onRemove }: {
  selected: number[]; byId: Map<number, Scored>;
  played: (id: number) => number; // 오늘 뛴 판 수
  onSwap: (a: number, b: number) => void;
  onRemove: (id: number) => void;
}) {
  const [pick, setPick] = useState<number | null>(null);
  const over = selected.length > TEAM_MAX;
  useEffect(() => { if (pick != null && (!over || !selected.includes(pick))) setPick(null); }, [pick, over, selected]);
  if (selected.length === 0) return null;
  const bench = selected.slice(TEAM_MAX);
  const press = (id: number) => {
    if (!over) return;
    // 선수끼리·대기자끼리는 바꿀 것이 없으니 고른 사람만 옮긴다
    if (pick == null || bench.includes(pick) === bench.includes(id)) { setPick(pick === id ? null : id); return; }
    onSwap(pick, id);
    setPick(null);
  };
  const chip = (id: number, no?: number) => (
    <span key={id} className={`inline-flex items-center rounded-lg text-sm ring-inset ${pick === id ? 'bg-amber-300/15 ring-2 ring-amber-300' : 'bg-white/[0.06] ring-1 ring-white/12'}`}>
      <button type="button" onClick={() => press(id)} aria-pressed={pick === id} className={`py-1.5 pl-2.5 pr-1 font-semibold text-white ${over ? '' : 'cursor-default'}`}>
        {no != null && <span className="mr-1 text-xs font-normal tabular-nums text-white/55">{no}</span>}
        {byId.get(id)?.name}
        {played(id) > 0 && <span className="ml-1 text-xs font-normal text-white/65">{played(id)}판</span>}
      </button>
      <button type="button" onClick={() => onRemove(id)} aria-label={`${byId.get(id)?.name} 빼기`} className="p-1.5 text-white/55 hover:text-white">
        <X className="h-3.5 w-3.5" />
      </button>
    </span>
  );
  return (
    <div className="mt-5 space-y-3 rounded-xl bg-black/25 p-3 ring-1 ring-inset ring-white/[0.08]">
      <div>
        <div className="mb-1.5 text-sm font-semibold text-white/85">선수 {Math.min(selected.length, TEAM_MAX)}명 <span className="text-xs font-normal text-white/60">· 온 순서</span></div>
        <div className="flex flex-wrap gap-1.5">{selected.slice(0, TEAM_MAX).map((id, i) => chip(id, i + 1))}</div>
      </div>
      {bench.length > 0 && (
        <div>
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-sm font-semibold text-amber-200">
            <Armchair className="h-4 w-4" /> 대기 {bench.length}명
            <span className="text-xs font-normal text-white/65">· {pick != null ? `${byId.get(pick)?.name} 선택됨 — 바꿀 사람을 누르세요` : '나중에 온 사람부터 · 대기자와 선수를 차례로 누르면 바뀌어요'}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">{bench.map((id) => chip(id))}</div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- 고정 조건

export function RulesBox({ selected, byId, rules, onChange }: { selected: number[]; byId: Map<number, Scored>; rules: Rules; onChange: (r: Rules) => void }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  // 선택에서 빠진 사람의 조건도 남아 있다(다시 넣으면 그대로) — 화면에는 지금 고른 사람 것만
  const lanes = selected.filter((id) => rules.lanes[id]);
  const pairs = rules.pairs.filter((p) => selected.includes(p.a) && selected.includes(p.b));
  const total = lanes.length + pairs.length;
  const options = selected.map((id) => ({ value: String(id), label: byId.get(id)?.name ?? '?' }));
  const setLane = (id: number, lane: Lane | '') => {
    const next = { ...rules.lanes };
    if (lane) next[id] = lane; else delete next[id];
    onChange({ ...rules, lanes: next });
  };
  const x = Number(a), y = Number(b);
  const addPair = (kind: 'same' | 'diff') => {
    const rest = rules.pairs.filter((p) => !((p.a === x && p.b === y) || (p.a === y && p.b === x)));
    onChange({ ...rules, pairs: [...rest, { a: x, b: y, kind }] });
    setA(''); setB('');
  };
  if (selected.length < 2) return null;
  return (
    <details className="mt-3 rounded-xl bg-black/25 px-3 ring-1 ring-inset ring-white/[0.08]">
      <summary className="cursor-pointer py-2.5 text-sm text-white/80">
        <Lock className="mr-1.5 inline h-4 w-4" />고정 조건 {total > 0 ? <b className="text-amber-200">{total}개</b> : <span className="text-white/60">(라인 고정 · 같은 팀 · 다른 팀)</span>}
      </summary>
      <div className="space-y-4 pb-3">
        <div>
          <div className="mb-1.5 text-xs text-white/65">라인 고정</div>
          <div className="flex flex-wrap gap-2">
            {selected.map((id) => (
              <label key={id} className={`inline-flex cursor-pointer items-center overflow-hidden rounded-lg border text-sm ${rules.lanes[id] ? 'border-amber-300/60 bg-amber-300/10' : 'border-white/15 bg-white/[0.05]'}`}>
                <span className="px-2.5 font-semibold text-white">{byId.get(id)?.name}</span>
                <select value={rules.lanes[id] ?? ''} onChange={(e) => setLane(id, e.target.value as Lane | '')}
                  className={`h-10 cursor-pointer border-l border-white/15 bg-[#11131b] px-2 text-sm sm:h-9 ${rules.lanes[id] ? 'font-semibold text-amber-200' : 'text-white/75'}`}>
                  <option value="">자동</option>
                  {LANES.map((l) => <option key={l} value={l}>{LANE_KR[l]}</option>)}
                </select>
              </label>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-xs text-white/65">두 사람 묶기</div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchSelect options={options.filter((o) => o.value !== b)} value={a} onChange={setA} placeholder="첫 번째 사람" width="w-36" />
            <SearchSelect options={options.filter((o) => o.value !== a)} value={b} onChange={setB} placeholder="두 번째 사람" width="w-36" />
            <button type="button" disabled={!a || !b} onClick={() => addPair('same')} className="scrim-ghost">같은 팀</button>
            <button type="button" disabled={!a || !b} onClick={() => addPair('diff')} className="scrim-ghost">다른 팀</button>
          </div>
          {pairs.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {pairs.map((p) => (
                <li key={`${p.a}-${p.b}`} className="inline-flex items-center rounded-lg bg-white/[0.06] pl-2.5 text-sm text-white ring-1 ring-inset ring-white/12">
                  {byId.get(p.a)?.name} · {byId.get(p.b)?.name} <b className={`ml-1.5 ${p.kind === 'same' ? 'text-emerald-300' : 'text-rose-300'}`}>{p.kind === 'same' ? '같은 팀' : '다른 팀'}</b>
                  {[p.a, p.b].some((id) => selected.indexOf(id) >= TEAM_MAX) && <span className="ml-1.5 text-xs text-white/65">대기 중 · 이번 판 제외</span>}
                  <button type="button" aria-label="조건 빼기" onClick={() => onChange({ ...rules, pairs: rules.pairs.filter((q) => q !== p) })} className="p-2 text-white/55 hover:text-white"><X className="h-3.5 w-3.5" /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </details>
  );
}
