// 팀 짜기 화면을 브라우저에 저장·복원 — 깨진 값, 없어진 회원은 조용히 버린다
import { LANES, type Lane, type PairRule, type Rules, type Slots, type Teams, type Variant, playerIds } from './lineup';
import type { Reading } from './roster';

export const SAVE_KEY = 'lolbugi.scrim.v1';

export type Saved = {
  selected: number[]; // 온 순서 — 앞 10명이 뛰고 나머지가 대기
  recruitText: string;
  reading: Reading | null;
  variants: Variant[];
  rules: Rules;
  rounds: Teams[]; // 오늘 확정한 판
  confirmed: string | null; // 마지막 판으로 확정한 안의 id
  day: string; // rounds 의 날짜 (한국시간)
};

export const emptySaved = (): Saved => ({
  selected: [], recruitText: '', reading: null, variants: [], rules: { lanes: {}, pairs: [] }, rounds: [], confirmed: null, day: today(),
});

/** 한국시간 날짜 YYYY-MM-DD */
// 하루의 시작은 한국시간 새벽 6시 — 자정을 넘겨 이어지는 내전의 판 기록이 지워지지 않게
export const today = (now = Date.now()) => new Date(now + 3 * 3600_000).toISOString().slice(0, 10);

/** 날짜가 바뀌었으면 오늘의 판을 새로 시작한다 */
export function freshDay(s: Saved, day = today()): Saved {
  return s.day === day ? s : { ...s, rounds: [], confirmed: null, day };
}

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

export function restore(raw: string | null, members: Set<number>, day = today()): Saved {
  const out = { ...emptySaved(), day };
  let d: Record<string, unknown>;
  try { d = obj(JSON.parse(raw ?? '{}')); } catch { return out; }
  const ids = (v: unknown) => [...new Set(list(v).filter((x): x is number => typeof x === 'number' && members.has(x)))];
  const teams = (v: unknown): Teams | null => {
    const o = obj(v), used = new Set<number>();
    const slots = (x: unknown): Slots => Object.fromEntries(LANES.map((l) => {
      const id = obj(x)[l];
      const ok = typeof id === 'number' && members.has(id) && !used.has(id);
      if (ok) used.add(id);
      return [l, ok ? id : null];
    })) as Slots;
    const t = { A: slots(o.A), B: slots(o.B), bench: ids(o.bench).filter((id) => !used.has(id)) };
    return playerIds(t).length > 0 ? t : null;
  };

  out.selected = ids(d.selected);
  out.recruitText = typeof d.recruitText === 'string' ? d.recruitText : '';
  const rd = obj(d.reading);
  if (Array.isArray(rd.entries)) {
    out.reading = {
      lines: Number(rd.lines) || 0,
      skipped: list(rd.skipped).filter((x): x is string => typeof x === 'string'),
      entries: rd.entries.map(obj).filter((e) => typeof e.raw === 'string' && ['hit', 'check', 'missing', 'dup'].includes(e.status as string))
        .map((e) => ({ raw: e.raw as string, status: e.status as 'hit', id: ids([e.id])[0], candidates: ids(e.candidates) })),
    };
  }
  out.variants = list(d.variants).flatMap((v, i) => {
    const t = teams(v);
    const id = obj(v).id;
    return t ? [{ ...t, id: typeof id === 'string' ? id : `v${i}` }] : [];
  });
  const rules = obj(d.rules);
  for (const [id, lane] of Object.entries(obj(rules.lanes))) {
    if (members.has(Number(id)) && LANES.includes(lane as Lane)) out.rules.lanes[Number(id)] = lane as Lane;
  }
  out.rules.pairs = list(rules.pairs).map(obj).filter((p) =>
    members.has(p.a as number) && members.has(p.b as number) && p.a !== p.b && (p.kind === 'same' || p.kind === 'diff')) as PairRule[];
  if (d.day === day) {
    out.rounds = list(d.rounds).map(teams).filter((t): t is Teams => t !== null);
    if (out.rounds.length > 0 && out.variants.some((v) => v.id === d.confirmed)) out.confirmed = d.confirmed as string;
  }
  return out;
}

// 저장소를 못 쓰는 브라우저(비공개 창 등)에서도 화면은 그대로 돌아가야 한다
export function load(members: Set<number>): Saved {
  try { return restore(localStorage.getItem(SAVE_KEY), members); } catch { return emptySaved(); }
}
export function save(s: Saved) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch { /* 저장만 건너뛴다 */ }
}
