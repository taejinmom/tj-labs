'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  DndContext, MouseSensor, TouchSensor, useSensor, useSensors, DragOverlay, pointerWithin,
  type DragEndEvent,
} from '@dnd-kit/core';
import { useDiscord, sendTeams } from './discord';
import { Shuffle, RotateCcw, Users, Plus, Swords, ChevronDown, ChevronUp, History, ArrowRight, X, Check, Waypoints } from 'lucide-react';
import { toast } from 'sonner';
import { Panel, PageHeader } from './ui';
import { LineupBoard, DragCard, toPointer, probText, verdictOf, type Predicted } from './board';
import { RecruitBox, MemberPicker, RosterStrip, RulesBox } from './roster-panel';
import {
  LANES, TEAM_MAX, buildLineup, fillChanged, memberAt, nextOrder, playerIds, diffFrom, shareText, slotIds, splitKey, swapSpots, toScored,
  type ScrimMember, type Spot, type TeamRating, type Teams, type Variant,
} from './lineup';
import { readRoster } from './roster';
import { emptySaved, forgetPrev, freshDay, load, loadPrev, save, SAVE_KEY, type Saved } from './store';

export type { ScrimMember };

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const keyOf = (t: Teams) => splitKey(slotIds(t.A), slotIds(t.B));
const teamsOf = (v: Teams): Teams => ({ A: v.A, B: v.B, bench: v.bench });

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

export default function ScrimClient({ members }: { members: ScrimMember[] }) {
  const router = useRouter();
  const [s, setS] = useState<Saved>(emptySaved);
  const [loaded, setLoaded] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(true);
  const [picked, setPicked] = useState<{ vid: string; spot: Spot } | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [predicts, setPredicts] = useState<Record<string, Predicted>>({});
  const [copyText, setCopyText] = useState<string | null>(null); // 자동 복사가 안 될 때 보여줄 글
  const result = useRef<HTMLElement>(null);
  // 다른 조작을 하면 앞 작업의 「되돌리기」는 닫는다 — 나중에 누르면 그 뒤에 한 일까지 지워진다
  const undo = useRef<string | number | null>(null);
  const [prev, setPrev] = useState<{ day: string; saved: Saved } | null>(null);
  const patch = (p: Partial<Saved>) => {
    if (undo.current != null) { toast.dismiss(undo.current); undo.current = null; }
    setS((prev) => ({ ...prev, ...p }));
  };

  // 저장해 둔 화면은 첫 그림이 끝난 뒤에 불러온다 (서버가 그린 화면과 어긋나지 않게)
  useEffect(() => {
    const ids = new Set(members.map((m) => m.id));
    const saved = load(ids);
    setS(saved);
    // 오늘 아직 아무것도 안 했으면 지난 내전을 불러올 수 있게
    setPrev(saved.selected.length === 0 && saved.variants.length === 0 ? loadPrev(ids) : null);
    setRosterOpen(saved.variants.length === 0);
    setLoaded(true);
  }, [members]);
  useEffect(() => { if (loaded) save(s); }, [s, loaded]);
  // 창을 두 개 열어 둬도 한쪽이 다른 쪽의 확정 기록을 덮어쓰지 않게
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key !== SAVE_KEY) return;
      setPicked(null);
      setS(load(new Set(members.map((m) => m.id))));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [members]);

  useEffect(() => {
    if (!picked) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setPicked(null); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [picked]);

  // 손가락은 잠깐 눌렀다 끌어야 잡힌다 — 그냥 밀면 화면 스크롤
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
  );

  const [ratings, setRatings] = useState<Map<number, TeamRating> | null>(null);
  useEffect(() => {
    fetch('/api/lolbugi/scrim-stats/team-ratings')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: TeamRating[] | null) => { if (d) setRatings(new Map(d.map((x) => [x.memberId, x]))); })
      .catch(() => {});
  }, []);
  const scored = useMemo(() => members.map((m) => toScored(m, ratings?.get(m.id))), [members, ratings]);
  const byId = useMemo(() => new Map(scored.map((m) => [m.id, m])), [scored]);
  const name = (id: number) => byId.get(id)?.name ?? '?';
  const names = (ids: number[]) => ids.map(name).join('·');
  const played = (id: number) => s.rounds.filter((r) => playerIds(r).includes(id)).length;

  const { selected, variants, rounds } = s;
  const canRun = selected.length >= 2;

  /** 바꾸고, 되돌리기를 보여준다 */
  const change = (msg: string, next: Saved) => {
    const prev = s;
    setPicked(null);
    setS(next);
    toast.dismiss();
    undo.current = toast(msg, { duration: 5000, action: { label: '되돌리기', onClick: () => { setS(prev); setPicked(null); } } });
  };

  // ---------------------------------------------------------------- 명단
  const toggle = (id: number) => patch({ selected: selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id] });

  // 이미 고른 사람은 그대로 두고 더하기만 한다 (비우려면 「처음부터」)
  const readRecruit = () => {
    const reading = readRoster(s.recruitText, members);
    const ids = reading.entries.flatMap((e) => (e.status === 'hit' ? [e.id!] : []));
    if (reading.entries.length === 0) { toast.error('글에서 이름을 못 찾았어요'); patch({ reading }); return; }
    const more = ids.filter((id) => !selected.includes(id));
    if (more.length === 0) { toast('새로 추가할 사람이 없어요'); patch({ reading }); return; }
    change(`${more.length}명 추가`, { ...s, reading, selected: [...selected, ...more] });
  };
  const choose = (i: number, id: number | null) => {
    const entries = [...s.reading!.entries];
    const dup = id != null && selected.includes(id);
    entries[i] = { ...entries[i], candidates: [], status: id == null ? 'missing' : dup ? 'dup' : 'hit', id: id ?? undefined };
    const next = [...selected];
    if (id != null && !dup) {
      // 글에 적힌 순서(=온 순서)를 지킨다: 바로 앞에 적힌 사람 다음 자리에
      const before = entries.slice(0, i).reverse().find((e) => e.status === 'hit' && next.includes(e.id!));
      next.splice(before ? next.indexOf(before.id!) + 1 : 0, 0, id);
    }
    patch({ reading: { ...s.reading!, entries }, selected: next });
  };
  const swapOrder = (a: number, b: number) => patch({ selected: selected.map((x) => (x === a ? b : x === b ? a : x)) });

  const reset = () => { change('명단과 팀을 비웠어요', { ...emptySaved(), rounds }); setRosterOpen(true); };

  // ---------------------------------------------------------------- 짜기
  /** 앞 10명으로 짜고 나머지는 대기 */
  const make = (order: number[], avoid: (Teams | undefined)[] = []): Variant | null => {
    const r = buildLineup(order.slice(0, TEAM_MAX).map((id) => byId.get(id)!), s.rules, avoid.flatMap((t) => (t ? [keyOf(t)] : [])));
    if ('problem' in r) { toast.error(r.problem, { duration: 8000 }); return null; }
    return { id: newId(), ...r, bench: order.slice(TEAM_MAX) };
  };
  // 직전 판과 똑같은 편성은 피한다 (이번 판을 이미 확정했으면 그 전 판)
  const lastRound = s.confirmed ? rounds[rounds.length - 2] : rounds[rounds.length - 1];
  const showBoard = () => {
    setRosterOpen(false);
    setTimeout(() => result.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  const generate = () => {
    const v = make(selected, [rounds[rounds.length - 1]]);
    if (!v) return;
    if (variants.length > 0) change('팀을 새로 짰어요', { ...s, variants: [v], confirmed: null });
    else patch({ variants: [v], confirmed: null });
    showBoard();
  };
  const nextRound = () => {
    const base = freshDay(s);
    const order = nextOrder(selected, base.rounds);
    const last = base.rounds[base.rounds.length - 1];
    if (!canRun) { toast.error('참가자를 2명 이상 골라 주세요'); return; }
    const v = make(order, [last]);
    if (!v) return;
    const rest = last ? v.bench.filter((id) => playerIds(last).includes(id)) : [];
    const back = last ? playerIds(v).filter((id) => last.bench.includes(id)) : [];
    change([`${base.rounds.length + 1}판 짰어요`, back.length > 0 && `들어옴 ${names(back)}`, rest.length > 0 && `쉼 ${names(rest)}`].filter(Boolean).join(' · '),
      { ...base, selected: order, variants: [v], confirmed: null });
    showBoard();
  };
  /** 안 하나를 바꾼다. 확정한 안이면 오늘의 판 기록도 같이 */
  const putVariant = (v: Variant) => patch({
    variants: variants.map((x) => (x.id === v.id ? v : x)),
    ...(s.confirmed === v.id ? { rounds: [...rounds.slice(0, -1), teamsOf(v)] } : {}),
  });
  const reshuffle = (v: Variant) => {
    const d = diffFrom(v, selected);
    // 보드에서 대기자를 바꿔 뒀으면 그 사람들로 다시 짠다
    const order = d.added.length + d.removed.length === 0 ? [...playerIds(v), ...v.bench] : selected;
    if (order.length < 2) { toast.error('참가자를 2명 이상 골라 주세요'); return; }
    const next = make(order, [lastRound, ...variants]);
    if (next) { setPicked(null); patch({ variants: variants.map((x) => (x.id === v.id ? next : x)) }); }
  };
  const addVariant = () => {
    const v = make(selected, [lastRound, ...variants]);
    if (v && variants.some((x) => keyOf(x) === keyOf(v))) { toast('더 나눌 방법이 없어요'); return; }
    if (v) patch({ variants: [...variants, v] });
  };

  // ---------------------------------------------------------------- 확정 · 오늘의 판
  const confirm = (v: Variant) => {
    if (slotIds(v.A).length === 0 || slotIds(v.B).length === 0) { toast.error('한쪽 팀이 비어 있어요'); return; }
    const base = freshDay(s);
    // 같은 판에서 다른 안으로 바꿔 확정하면 기록을 바꿔 적는다
    const done = base.confirmed ? base.rounds.slice(0, -1) : base.rounds;
    patch({ ...base, rounds: [...done, teamsOf(v)], confirmed: v.id });
    toast.success(`${done.length + 1}판 확정`);
  };
  const removeRound = (i: number) => change(`${i + 1}판 기록을 지웠어요`, {
    ...s, rounds: rounds.filter((_, k) => k !== i), confirmed: i === rounds.length - 1 ? null : s.confirmed,
  });

  // ---------------------------------------------------------------- 자리 바꾸기
  const swap = (v: Variant, a: Spot, b: Spot) => { setPicked(null); if (a !== b) putVariant(swapSpots(v, a, b)); };
  const press = (v: Variant, spot: Spot) => {
    const from = picked?.vid === v.id ? picked.spot : null;
    if (from === spot) { setPicked(null); return; }
    const bothBench = from?.startsWith('W-') && spot.startsWith('W-');
    if (!from || bothBench) { if (memberAt(v, spot) != null) setPicked({ vid: v.id, spot }); return; }
    swap(v, from, spot);
  };
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    if (!e.over) return;
    const [vid, from] = String(e.active.id).split('|');
    const [vid2, to] = String(e.over.id).split('|');
    const v = variants.find((x) => x.id === vid);
    if (!v || vid !== vid2 || (from.startsWith('W-') && to.startsWith('W-'))) return; // 다른 안끼리는 금지
    swap(v, from, to);
  };

  const copyVariant = async (v: Variant, i: number) => {
    const title = s.confirmed === v.id ? `${rounds.length}판` : variants.length > 1 ? `${i + 1}안` : '팀 편성';
    const text = shareText(v, title, name);
    if (await copy(text)) toast.success('복사했어요 · 카톡에 붙여 넣으세요');
    else setCopyText(text);
  };
  const discord = useDiscord();
  const sendVariant = (v: Variant, i: number) => {
    const title = s.confirmed === v.id ? `${rounds.length}판 팀 편성` : variants.length > 1 ? `${i + 1}안` : '팀 편성';
    const side = (sl: Variant['A']) => LANES.flatMap((lane) => (sl[lane] != null ? [{ name: name(sl[lane]!), lane }] : []));
    void sendTeams({ title, blue: side(v.A), red: side(v.B) });
  };
  const toLadder = () => router.push(`/scrim/ladder?names=${encodeURIComponent(selected.map(name).join(','))}`);

  const benchCount = Math.max(0, selected.length - TEAM_MAX);
  const countText = `참가자 ${selected.length}명${benchCount > 0 ? ` · 대기 ${benchCount}` : ''}`;

  return (
    <>
      <PageHeader title="내전 팀 짜기" />

      {prev && selected.length === 0 && variants.length === 0 && (
        <div className="scrim-rise mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-white/[0.04] px-4 py-3 text-sm ring-1 ring-inset ring-white/10">
          <History className="h-4 w-4 shrink-0 text-white/60" />
          <span className="text-white/80">
            지난 내전({Number(prev.day.slice(5, 7))}월 {Number(prev.day.slice(8, 10))}일) 명단 {prev.saved.selected.length}명
            {prev.saved.variants.length > 0 && ` · 팀 ${prev.saved.variants.length}안`}이 남아 있어요
          </span>
          <div className="ml-auto flex gap-1.5">
            <button type="button" className="scrim-btn !py-1.5 text-xs" onClick={() => {
              change('지난 내전 명단과 팀을 불러왔어요', prev.saved);
              setRosterOpen(prev.saved.variants.length === 0);
              forgetPrev(); setPrev(null);
            }}>불러오기</button>
            <button type="button" className="scrim-ghost !py-1.5 text-xs" onClick={() => { forgetPrev(); setPrev(null); }}>새로 시작</button>
          </div>
        </div>
      )}

      <section className="scrim-panel mb-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-white"><Users className="h-4 w-4 text-white/60" /> {countText}</h2>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={toLadder} disabled={selected.length < 2} className="scrim-ghost !py-1.5"><Waypoints className="h-3.5 w-3.5" /> 이 명단으로 사다리</button>
            <button type="button" onClick={reset} className="scrim-ghost !py-1.5"><RotateCcw className="h-3.5 w-3.5" /> 처음부터</button>
            {variants.length > 0 && (
              <button type="button" onClick={() => setRosterOpen((o) => !o)} aria-expanded={rosterOpen} className="scrim-ghost !py-1.5">
                {rosterOpen ? <><ChevronUp className="h-3.5 w-3.5" /> 명단 접기</> : <><ChevronDown className="h-3.5 w-3.5" /> 명단 고치기</>}
              </button>
            )}
          </div>
        </div>
        {rosterOpen && (
          <>
            <div className="mt-4 grid gap-5 lg:grid-cols-2">
              <RecruitBox
                text={s.recruitText} reading={s.reading} byId={byId}
                onText={(recruitText) => patch({ recruitText })}
                onRead={() => readRecruit()}
                onChoose={choose}
                onClear={() => patch({ recruitText: '', reading: null })}
              />
              <MemberPicker members={scored} selected={selected} onToggle={toggle} />
            </div>
            <RosterStrip selected={selected} byId={byId} played={played} onSwap={swapOrder} onRemove={toggle} />
            <RulesBox selected={selected} byId={byId} rules={s.rules} onChange={(rules) => patch({ rules })} />
            {/* 휴대폰: 아래 붙는 버튼이 명단 마지막 줄을 가리지 않게 바탕을 깔고 홈 표시줄만큼 띄운다 (2026-12-23 박태진) */}
            <div className="sticky bottom-0 z-10 -mx-4 mt-4 bg-gradient-to-t from-[#07080d] via-[#07080d]/90 to-transparent px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:static sm:mx-0 sm:bg-none sm:p-0">
              <button type="button" onClick={generate} disabled={!canRun} className="scrim-btn w-full !py-3 !text-base">
                <Shuffle className="h-4 w-4" /> {variants.length > 0 ? '팀 새로 짜기' : '팀 짜기'}
              </button>
            </div>
          </>
        )}
      </section>

      <section ref={result} className="scroll-mt-28 xl:scroll-mt-16">
        {variants.length === 0 ? (
          <div className="scrim-panel flex flex-col items-center justify-center gap-3 py-14 text-center">
            <div className="flex items-center gap-3 text-3xl font-black tracking-tight">
              <span className="text-sky-400/80">BLUE</span>
              <Swords className="h-7 w-7 text-white/40" />
              <span className="text-rose-400/80">RED</span>
            </div>
            <p className="text-sm text-white/65">참가자를 고르고 「팀 짜기」를 누르세요</p>
          </div>
        ) : (
          <DndContext
            id="scrim"
            sensors={sensors}
            collisionDetection={pointerWithin}
            onDragStart={(e) => {
              const [vid, spot] = String(e.active.id).split('|');
              const v = variants.find((x) => x.id === vid);
              setPicked(null);
              setDragging(v ? memberAt(v, spot) : null);
            }}
            onDragEnd={onDragEnd}
            onDragCancel={() => setDragging(null)}
          >
            <div className="space-y-5">
              {variants.length > 1 && (
                <div className="scrim-panel divide-y divide-white/[0.06] overflow-hidden">
                  {variants.map((v, i) => {
                    const p = predicts[v.id] ?? null;
                    return (
                      <button key={v.id} type="button" onClick={() => document.getElementById(`board-${v.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left text-sm hover:bg-white/[0.05]">
                        <b className="text-white">{i + 1}안</b>
                        <span className="tabular-nums text-white/85">{probText(p)}</span>
                        {p && typeof p !== 'string' && <span className={`rounded-full px-2 py-0.5 text-xs ring-1 ring-inset ${verdictOf(p).tone}`}>{verdictOf(p).label}</span>}
                        {v.bench.length > 0 && <span className="text-white/70">대기 {names(v.bench)}</span>}
                        {s.confirmed === v.id && <span className="flex items-center gap-1 text-emerald-300"><Check className="h-4 w-4" /> 확정</span>}
                      </button>
                    );
                  })}
                </div>
              )}
              {variants.map((v, i) => (
                <LineupBoard
                  key={v.id}
                  variant={v} no={i + 1} selected={selected} rules={s.rules} byId={byId}
                  confirmedRound={s.confirmed === v.id ? rounds.length : null}
                  picked={picked?.vid === v.id ? picked.spot : null}
                  canDelete={variants.length > 1 && s.confirmed !== v.id}
                  onSpot={(spot) => press(v, spot)}
                  onFill={() => { setPicked(null); putVariant(fillChanged(v, selected, byId, s.rules)); }}
                  onReshuffle={() => reshuffle(v)}
                  onRemove={() => change(`${i + 1}안을 지웠어요`, { ...s, variants: variants.filter((x) => x.id !== v.id) })}
                  onCopy={() => copyVariant(v, i)}
                  onDiscord={discord ? () => sendVariant(v, i) : undefined}
                  onConfirm={() => confirm(v)}
                  onUnconfirm={() => change('확정을 취소했어요', { ...s, rounds: rounds.slice(0, -1), confirmed: null })}
                  onNext={nextRound}
                  onPredict={(r) => setPredicts((prev) => ({ ...prev, [v.id]: r }))}
                />
              ))}
              <button type="button" onClick={addVariant} disabled={!canRun}
                className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-white/15 py-4 text-sm text-white/70 transition-colors hover:border-white/30 hover:bg-white/[0.03] hover:text-white disabled:opacity-30">
                <Plus className="h-4 w-4" /> 다른 안 하나 더 짜기
              </button>
            </div>
            <DragOverlay dropAnimation={null} modifiers={[toPointer]}>
              {dragging != null && byId.has(dragging) ? <DragCard member={byId.get(dragging)!} /> : null}
            </DragOverlay>
          </DndContext>
        )}
      </section>

      {rounds.length > 0 && (
        <Panel title={`오늘의 판 ${rounds.length}`} Icon={History} className="mt-5"
          right={<button type="button" onClick={nextRound} disabled={!canRun} className="scrim-ghost !py-1.5">{rounds.length + 1}판 짜기 <ArrowRight className="h-4 w-4" /></button>}>
          <ol className="divide-y divide-white/[0.06]">
            {rounds.map((r, i) => (
              <li key={i} className="flex items-start gap-3 py-2 text-sm">
                <b className="w-9 shrink-0 text-white">{i + 1}판</b>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-sky-200">{names(slotIds(r.A))}</div>
                  <div className="text-rose-200">{names(slotIds(r.B))}</div>
                  {r.bench.length > 0 && <div className="text-white/65">대기 {names(r.bench)}</div>}
                </div>
                <button type="button" onClick={() => removeRound(i)} aria-label={`${i + 1}판 기록 지우기`} className="p-1.5 text-white/55 hover:text-rose-300"><X className="h-4 w-4" /></button>
              </li>
            ))}
          </ol>
        </Panel>
      )}

      {copyText != null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setCopyText(null)}>
          <div className="scrim-panel w-full max-w-sm !bg-[#0d0f17] p-4" onClick={(e) => e.stopPropagation()}>
            <p className="mb-2 text-sm text-white/85">자동 복사가 막혀 있어요. 아래 글을 길게 눌러 복사하세요.</p>
            <textarea readOnly autoFocus rows={14} value={copyText} onFocus={(e) => e.currentTarget.select()} className="scrim-input" />
            <button type="button" onClick={() => setCopyText(null)} className="scrim-btn mt-3 w-full">닫기</button>
          </div>
        </div>
      )}
    </>
  );
}
