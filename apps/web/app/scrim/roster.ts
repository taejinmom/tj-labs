// 구인글에서 사람 읽기 — 화면과 떼어 놓은 순수 함수. 팀 짜기와 사다리가 같이 쓴다.

export type RosterMember = { id: number; name: string; lolId?: string | null };
export type Entry = {
  raw: string; // 글에 적힌 이름
  status: 'hit' | 'check' | 'missing' | 'dup';
  id?: number;
  candidates: number[]; // check 일 때 고를 사람들
};
export type Reading = { lines: number; entries: Entry[]; skipped: string[] };

type Person = { name: string; hints: string[]; note?: boolean; loose?: boolean }; // loose: @·번호 없이 낱말로만 적힌 사람
type Line = { people: Person[]; strong: boolean };

const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();
const gameName = (lolId: string) => lolId.split('#')[0];

const KOREAN_NAME = /^[가-힣]{2,4}$/;
// 이름 옆에 흔히 붙는, 이름이 아닌 말
const NOISE = /^(탑|정글|미드|원딜|바텀|서폿|서포터|올|올라인|대기|예비|참가|참석|참여|참가자|명단|\d+|\d+년생|\d+[.)])$/;
const ABSENT = /불참|못\s?(와|가|해|옴|감)|빠질|빠져|빠집|취소|제외/;
const EVERYONE = /^(all|here|everyone|모두|전체)$/i;
const NUMBERING = /^(\(?\d{1,2}\s*[.)번]|[①-⑳]|[-*•·▶])\s*/;

function tidy(line: string): string {
  // 이모지·장식 기호는 지우고 글자·숫자와 구분에 쓰는 기호만 남긴다
  return line.replace(/[^\p{L}\p{N}\s#/@,.()\-:：、，·~!?*•]/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** 이름만 적힌 조각인지 (문장이면 null) */
function plainNames(text: string, numbered: boolean, known: Set<string>): { people: Person[]; sure: boolean } | null {
  const one = text.replace(/[.!?~]+$/, '').trim();
  if (!one) return null;
  const person = (name: string): Person => ({ name, hints: [name], loose: !numbered });
  if (known.has(norm(one))) return { people: [person(one)], sure: true };
  if (ABSENT.test(text)) return null;
  const body = one.replace(/^[^:：]{1,8}[:：]\s*/, '');
  const list = /[,，、·]/.test(body);
  const tokens = body.split(/[,，、·/\s()]+/).map((t) => t.replace(/[.!?~]+$/, '').replace(/(?<=.{2})님$/, '')).filter((t) => t && !NOISE.test(t));
  if (tokens.length === 0) return null;
  const exact = tokens.filter((t) => known.has(norm(t)));
  const named = tokens.every((t) => known.has(norm(t)) || KOREAN_NAME.test(t));
  if (exact.length === tokens.length || (named && (exact.length >= 2 || (list && exact.length >= 1)))) {
    return { people: tokens.map(person), sure: true };
  }
  if (numbered && known.has(norm(tokens[0]))) return { people: [person(tokens[0])], sure: true };
  // 이름처럼 보이는 낱말 하나 — 번호가 붙었으면 사람, 아니면 글 전체를 보고 정한다
  if (tokens.length === 1 && body === one && KOREAN_NAME.test(tokens[0])) return { people: [person(tokens[0])], sure: numbered };
  return null;
}

function readLine(raw: string, known: Set<string>): (Line & { sure: boolean }) | null {
  let line = tidy(raw);
  const num = line.match(NUMBERING);
  if (num) line = line.slice(num[0].length).trim();
  if (!line) return null;

  if (line.includes('@')) {
    const people: Person[] = [];
    for (const seg of line.split('@').slice(1)) {
      const pieces = seg.split(/[,，、]/);
      const parts = pieces[0].split('/').map((s) => s.trim());
      const name = parts[0].split(/\s+/)[0].split('#')[0].replace(/[.!?~)(:]+$/, '').replace(/(?<=.{2})님$/, '');
      if (name && !EVERYONE.test(name)) people.push({ name, hints: parts.filter((s) => s.length > 1), note: ABSENT.test(seg) });
      for (const p of pieces.slice(1)) people.push(...(plainNames(p, false, known)?.people ?? []));
    }
    return people.length > 0 ? { people, strong: true, sure: true } : null;
  }

  // 이름/년생/롤아이디
  if (line.includes('/')) {
    const parts = line.split('/').map((s) => s.trim()).filter(Boolean);
    const name = (parts.find((s) => !/^\d+(년생)?$/.test(s)) ?? '').split(/\s+/)[0];
    const form = parts.some((s) => /^\d{2,4}(년생)?$/.test(s)) || /\S#\S/.test(line);
    const isPerson = KOREAN_NAME.test(name) && !NOISE.test(name);
    if (form && (isPerson || parts.some((s) => known.has(norm(s))))) {
      return { people: [{ name, hints: parts, note: ABSENT.test(line) }], strong: true, sure: true };
    }
  }
  // 롤아이디#태그
  if (/\S#\S/.test(line) && known.has(norm(line))) return { people: [{ name: line, hints: [line] }], strong: true, sure: true };

  const plain = plainNames(line, !!num, known);
  return plain && { people: plain.people, strong: !!num && plain.sure, sure: plain.sure };
}

function knownOf(members: RosterMember[]): Set<string> {
  return new Set(members.flatMap((m) => [norm(m.name), ...(m.lolId ? [norm(m.lolId), norm(gameName(m.lolId))] : [])]));
}

function readPeople(text: string, members: RosterMember[]): { people: Person[]; lines: number; skipped: string[]; strong: boolean } {
  const known = knownOf(members);
  // 한 줄에 「1.이름 2.이름」으로 이어 쓴 것도 줄을 나눠 읽는다
  const rows = text.replace(/[ \t]+(?=\d{1,2}[.)]\s*@?[가-힣])/g, '\n').split(/\r?\n/).filter((l) => l.trim()).map((raw) => ({ raw: raw.trim(), read: readLine(raw, known) }));
  // 구인글 모양(@·번호·이름/년생)이 있는 글이면, 그 모양이 아닌 낯선 낱말 한 줄은 머리말로 본다
  const strong = rows.some((r) => r.read?.strong);
  const used = rows.filter((r) => r.read && (r.read.sure || !strong));
  return {
    people: used.flatMap((r) => r.read!.people),
    lines: used.length,
    skipped: rows.filter((r) => !used.includes(r)).map((r) => r.raw),
    strong,
  };
}

/** 한 글자까지 다른 이름인지 (세 글자 이상) */
function nearlySame(a: string, b: string): boolean {
  if (Math.min(a.length, b.length) < 3 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
}

/** 구인글 → 회원. 이름·롤 아이디가 정확히 같을 때만 자동 선택하고, 비슷하기만 하면 사람이 고르게 한다 */
export function readRoster(text: string, members: RosterMember[]): Reading {
  const { people, lines, skipped } = readPeople(text, members);
  const taken = new Set<number>();
  const entries: (Entry | null)[] = people.map((p) => {
    const hints = p.hints.map(norm);
    const byName = members.filter((m) => norm(m.name) === norm(p.name));
    const byId = members.filter((m) => m.lolId && (hints.includes(norm(m.lolId)) || hints.includes(norm(gameName(m.lolId)))));
    const both = byName.filter((m) => byId.includes(m));
    const found = both.length > 0 ? both : byName.length > 0 ? byName : byId;
    if (found.length === 0) return null;
    // 공지에 적힌 챔피언 이름 등이 롤 아이디와 겹칠 수 있다
    const guess = p.loose && byName.length === 0 && !p.name.includes('#');
    if (found.length > 1 || p.note || guess) return { raw: p.name, status: 'check', candidates: found.map((m) => m.id) };
    if (taken.has(found[0].id)) return { raw: p.name, status: 'dup', id: found[0].id, candidates: [] };
    taken.add(found[0].id);
    return { raw: p.name, status: 'hit', id: found[0].id, candidates: [] };
  });
  // 글에 이름이 있는데 빠뜨린 사람과, 못 온다고 적힌 사람은 묻는다
  const extra: Entry[] = [];
  const asked = new Set(entries.flatMap((e) => (e?.status === 'check' ? e.candidates : [])));
  for (const line of text.split(/\r?\n/)) {
    for (const m of members) {
      if (m.name.length < 2 || !new RegExp(`(^|[^가-힣])${m.name.replace(/[^가-힣\w]/g, '.')}님?(?![가-힣])`).test(line)) continue;
      if (ABSENT.test(line)) {
        const at = entries.findIndex((e) => e?.status === 'hit' && e.id === m.id);
        if (at >= 0) { entries[at] = { raw: `${m.name} (${line.trim().slice(0, 20)})`, status: 'check', candidates: [m.id] }; taken.delete(m.id); asked.add(m.id); }
      } else if (!taken.has(m.id) && !asked.has(m.id) && !people.some((p) => norm(p.name) === norm(m.name))) {
        asked.add(m.id);
        extra.push({ raw: line.trim().slice(0, 40), status: 'check', candidates: [m.id] });
      }
    }
  }
  // 정확히 맞은 사람을 뺀 나머지에서만 비슷한 사람을 찾는다
  const seen = new Set<string>();
  return {
    lines, skipped,
    entries: [...people.map((p, i): Entry => {
      const e = entries[i];
      const raw = p.name, n = norm(raw);
      if (e?.status === 'check') {
        // 같은 사람을 뒤에서 확실히 찾았으면 다시 묻지 않는다 (못 온다고 적힌 줄은 그대로 묻는다)
        const left = p.note ? e.candidates : e.candidates.filter((id) => !taken.has(id));
        if (left.length === 0 || seen.has(n)) return { raw, status: 'dup', id: e.candidates[0], candidates: [] };
        seen.add(n);
        return { ...e, candidates: left };
      }
      if (e) return e;
      if (seen.has(n)) return { raw, status: 'dup', candidates: [] };
      seen.add(n);
      const near = n.length < 2 ? [] : members.filter((m) => {
        if (taken.has(m.id)) return false;
        const mn = norm(m.name);
        return mn.includes(n) || n.includes(mn) || nearlySame(mn, n) || (!!m.lolId && norm(gameName(m.lolId)).includes(n));
      });
      return { raw, status: near.length > 0 ? 'check' : 'missing', candidates: near.map((m) => m.id) };
    }), ...extra],
  };
}

/** 사다리 참가자 이름. 회원이 아닌 이름도 되지만 구인글 문장은 참가자로 보지 않는다 */
export function readNames(text: string, members: RosterMember[]): { names: string[]; skipped: string[] } {
  const r = readPeople(text, members);
  const uniq = (xs: string[]) => [...new Set(xs)];
  if (r.strong) return { names: uniq(r.people.map((p) => p.name)), skipped: r.skipped };
  const known = knownOf(members);
  const names: string[] = [], skipped: string[] = [];
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const read = readLine(line, known);
    if (read?.sure) { names.push(...read.people.map((p) => p.name)); continue; }
    for (const piece of line.split(/[,，、]/).map((s) => s.replace(NUMBERING, '').trim()).filter(Boolean)) {
      const sentence = /[:：!?~]|\d\s*(시|분|명|판|월|일)/.test(piece) || piece.length > 12 || piece.split(/\s+/).length > 2 || /(니다|세요|어요|해요|아요|구함|모집)$/.test(piece);
      (sentence ? skipped : names).push(piece);
    }
  }
  return { names: uniq(names), skipped };
}
