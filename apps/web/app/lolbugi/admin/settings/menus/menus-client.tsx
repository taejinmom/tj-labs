'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Save, Undo2, Users, Wallet, Trophy, Swords, BookOpen, BarChart3, Eye, EyeClosed,
  Crown, CircleDot, GitBranch, Medal, Search, Plus, Trash2, Lock, X, ShieldCheck, LayoutList,
} from 'lucide-react';
import { useAsk } from '@/components/ui/ask-dialog';

// 그룹웨어처럼 「권한」을 만들고, 권한마다 메뉴별 읽기/쓰기를 준다 (2026-12-23 박태진)
// 같은 내용을 「권한별」·「메뉴별」 두 방향으로 보고 고친다 — 저장은 한 번에
type MenuStatus = 'PUBLIC' | 'HIDDEN';
type Level = 'READ' | 'WRITE';
export type MenuVisibility = Record<string, string>;
export type AdminLite = { id: number; username: string; name: string | null; role: string };
export type Group = { id: number; name: string; description: string | null; kind: 'ADMIN' | 'USER' | 'TIER' | 'CUSTOM'; memberIds: number[] };
export type Grants = Record<string, Record<string, Level>>;
type MenuItem = { key: string; group: 'admin' | 'scrim' | 'league'; tab?: boolean; label: string; description: string; Icon: typeof Users; write: string };

const MENUS: MenuItem[] = [
  { group: 'scrim', tab: true, key: 'area_scrim', label: '내전 탭 전체', description: '끄면 아래 메뉴도 모두 안 보임', Icon: Swords, write: '' },
  { group: 'scrim', key: 'scrim', label: '팀 짜기', description: '티어 기반 밸런싱', Icon: Swords, write: '' },
  { group: 'scrim', key: 'stats', label: '통계', description: '딥롤 수집 · 체감 티어', Icon: BarChart3, write: '수집 · 계정 연결 · 티어 반영' },
  { group: 'scrim', key: 'tiers', label: '티어 지정', description: '내부 티어 정하기', Icon: Medal, write: '내부 티어 저장' },
  { group: 'scrim', key: 'captain', label: '팀장 뽑기', description: '팀장이 번갈아 데려가기', Icon: Crown, write: '' },
  { group: 'scrim', key: 'pinball', label: '핀볼', description: '구슬 추첨', Icon: CircleDot, write: '티어 지정 권한 주기' },
  { group: 'scrim', key: 'ladder', label: '사다리', description: '사다리 타기', Icon: GitBranch, write: '' },
  { group: 'league', tab: true, key: 'area_league', label: '리그 탭 전체', description: '끄면 아래 메뉴도 모두 안 보임', Icon: Medal, write: '' },
  { group: 'league', key: 'league_home', label: '리그', description: '리그 만들기 · 참가자 · 팀', Icon: Medal, write: '리그 만들기 · 고치기' },
  { group: 'league', key: 'league_auction', label: '경매', description: '포인트로 선수 사기', Icon: Wallet, write: '' },
  { group: 'league', key: 'league_draft', label: '드래프트', description: '순서대로 선수 뽑기', Icon: Users, write: '' },
  { group: 'league', key: 'league_bracket', label: '대진표', description: '리그 · 승점 · 토너먼트', Icon: Trophy, write: '' },
  { group: 'admin', key: 'members', label: '회원', description: '명단 · 티어', Icon: Users, write: '회원 추가 · 고치기 · 삭제' },
  { group: 'admin', key: 'fees', label: '회비', description: '분기별 회비 납부', Icon: Wallet, write: '납부 기록 · 고치기' },
  { group: 'admin', key: 'events', label: '행사', description: '대회 · 참가비', Icon: Trophy, write: '행사 · 참가자 고치기' },
  { group: 'admin', key: 'ledger', label: '장부', description: '수입 · 지출 · 잔액', Icon: BookOpen, write: '수입 · 지출 적기' },
];
const SECTIONS: { id: MenuItem['group']; title: string }[] = [
  { id: 'scrim', title: '내전' }, { id: 'league', title: '리그' }, { id: 'admin', title: '운영' },
];
const KIND_NOTE: Record<Group['kind'], string> = {
  ADMIN: '운영자 등급 계정이 자동으로 들어갑니다 (계정 · 권한에서 등급을 바꾸면 따라 바뀜)',
  USER: '일반 사용자 등급 계정이 자동으로 들어갑니다',
  TIER: '핀볼에서 「권한 주기」로 뽑힌 사람이 권한 기간 동안 자동으로 들어갑니다',
  CUSTOM: '',
};
const ROLE_KR: Record<string, string> = { SUPER: '최고관리자', ADMIN: '운영자', USER: '일반 사용자' };
const LEVELS: { v: Level | null; label: string }[] = [{ v: null, label: '없음' }, { v: 'READ', label: '읽기' }, { v: 'WRITE', label: '쓰기' }];
const LEVEL_BADGE: Record<Level, string> = { READ: 'bg-sky-500/15 text-sky-600', WRITE: 'bg-emerald-500/15 text-emerald-600' };

function Segmented({ value, onChange }: { value: Level | null; onChange: (v: Level | null) => void }) {
  return (
    <div className="inline-flex shrink-0 rounded-md border border-border p-0.5" role="radiogroup">
      {LEVELS.map((l) => {
        const on = value === l.v;
        return (
          <button key={l.label} type="button" role="radio" aria-checked={on} onClick={() => onChange(l.v)}
            className={`min-h-8 rounded px-2.5 text-xs ${on ? (l.v === 'WRITE' ? 'bg-emerald-600 font-semibold text-white' : l.v === 'READ' ? 'bg-sky-600 font-semibold text-white' : 'bg-foreground font-semibold text-background') : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`}>
            {l.label}
          </button>
        );
      })}
    </div>
  );
}

type Draft = { vis: Record<string, MenuStatus>; groups: Group[]; grants: Grants };
const norm = (vis: MenuVisibility): Record<string, MenuStatus> =>
  Object.fromEntries(MENUS.map((m) => [m.key, vis[m.key] === 'HIDDEN' ? 'HIDDEN' : 'PUBLIC']));
const normGrants = (groups: Group[], grants: Grants): Grants =>
  Object.fromEntries(groups.map((g) => [String(g.id), grants[String(g.id)] ?? {}]));

export default function MenusClient({ initialVis, initialGroups, initialGrants, admins }: {
  initialVis: MenuVisibility; initialGroups: Group[]; initialGrants: Grants; admins: AdminLite[];
}) {
  const router = useRouter();
  const { ask, askUi } = useAsk();
  const makeBase = (): Draft => ({ vis: norm(initialVis), groups: initialGroups, grants: normGrants(initialGroups, initialGrants) });
  const [base, setBase] = useState<Draft>(makeBase);
  const [draft, setDraft] = useState<Draft>(makeBase);
  const [view, setView] = useState<'group' | 'menu'>('group');
  const [selGroup, setSelGroup] = useState<number>(initialGroups[0]?.id ?? 0);
  const [selMenu, setSelMenu] = useState<string>(MENUS[0].key);
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);
  const [nextTemp, setNextTemp] = useState(-1);

  const dirty = JSON.stringify(draft) !== JSON.stringify(base);

  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const onClick = async (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      if (a.pathname === window.location.pathname) return;
      e.preventDefault(); e.stopPropagation();
      const ok = await ask({ title: '저장하지 않은 변경이 있습니다', body: '저장하지 않고 나갈까요?', ok: '나가기', danger: true });
      if (ok !== null) router.push(a.pathname + a.search);
    };
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    return () => { window.removeEventListener('beforeunload', onUnload); document.removeEventListener('click', onClick, true); };
  }, [dirty, ask, router]);

  const levelOf = (gid: number, key: string): Level | null => draft.grants[String(gid)]?.[key] ?? null;
  const setLevel = (gid: number, key: string, v: Level | null) => setDraft((d) => {
    const cur = { ...(d.grants[String(gid)] ?? {}) };
    if (v) cur[key] = v; else delete cur[key];
    return { ...d, grants: { ...d.grants, [String(gid)]: cur } };
  });
  const setGroup = (gid: number, patch: Partial<Group>) => setDraft((d) => ({ ...d, groups: d.groups.map((g) => (g.id === gid ? { ...g, ...patch } : g)) }));
  const adminName = (id: number) => { const a = admins.find((x) => x.id === id); return a ? a.name || a.username : `#${id}`; };

  const addGroup = () => {
    const id = nextTemp;
    setNextTemp(id - 1);
    setDraft((d) => ({ ...d, groups: [...d.groups, { id, name: '새 권한', description: null, kind: 'CUSTOM', memberIds: [] }], grants: { ...d.grants, [String(id)]: {} } }));
    setSelGroup(id); setView('group');
  };
  const removeGroup = async (g: Group) => {
    const ok = await ask({ title: `「${g.name}」 권한을 지울까요?`, body: '저장하면 지워집니다. 지운 권한은 「삭제된 항목」에서 되살릴 수 있어요.', ok: '지우기', danger: true });
    if (ok === null) return;
    setDraft((d) => {
      const grants = { ...d.grants };
      delete grants[String(g.id)];
      return { ...d, groups: d.groups.filter((x) => x.id !== g.id), grants };
    });
    setSelGroup(draft.groups.find((x) => x.id !== g.id)?.id ?? 0);
  };

  const save = async () => {
    if (draft.groups.some((g) => !g.name.trim())) { toast.error('이름이 빈 권한이 있어요'); return; }
    setSaving(true);
    try {
      const r = await fetch('/api/settings/permissions', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ vis: draft.vis, groups: draft.groups, grants: draft.grants }),
      });
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { message?: string | string[] };
        throw new Error((Array.isArray(d.message) ? d.message.join(', ') : d.message) || r.statusText);
      }
      const d = (await r.json()) as { vis: MenuVisibility; groups: Group[]; grants: Grants };
      const next: Draft = { vis: norm(d.vis), groups: d.groups, grants: normGrants(d.groups, d.grants) };
      // 새로 만든 권한은 id 가 바뀌므로 고른 것을 다시 맞춘다 (새 권한은 목록 끝에 붙는다)
      if (selGroup < 0) {
        const newOnes = draft.groups.filter((g) => g.id < 0);
        const idx = newOnes.findIndex((g) => g.id === selGroup);
        const created = d.groups.filter((g) => g.kind === 'CUSTOM').slice(-newOnes.length);
        setSelGroup(created[idx]?.id ?? d.groups[0]?.id ?? 0);
      }
      setBase(next); setDraft(next);
      try { sessionStorage.removeItem('lolbugi.menus'); } catch { /* 상단 탭이 다시 확인하게 */ }
      toast.success('권한을 저장했습니다');
      router.refresh();
    } catch (err) {
      toast.error('저장하지 못했습니다', { description: (err as Error).message });
    } finally { setSaving(false); }
  };

  const g = draft.groups.find((x) => x.id === selGroup) ?? draft.groups[0];
  const m = MENUS.find((x) => x.key === selMenu)!;
  const menuCount = (gid: number) => Object.keys(draft.grants[String(gid)] ?? {}).length;
  const groupsOn = (key: string) => draft.groups.filter((x) => levelOf(x.id, key));

  const candidates = useMemo(() => {
    if (!g || g.kind !== 'CUSTOM') return [];
    const k = q.trim().toLowerCase();
    return admins
      .filter((a) => a.role !== 'SUPER' && !g.memberIds.includes(a.id))
      .filter((a) => !k || (a.name ?? '').toLowerCase().includes(k) || a.username.toLowerCase().includes(k))
      .sort((a, b) => (a.name ?? a.username).localeCompare(b.name ?? b.username, 'ko'));
  }, [q, admins, g]);

  const tabOf = (x: MenuItem) => MENUS.find((y) => y.group === x.group && y.tab);
  const hiddenNote = (x: MenuItem) => draft.vis[x.key] === 'HIDDEN' ? '숨김' : (!x.tab && tabOf(x) && draft.vis[tabOf(x)!.key] === 'HIDDEN' ? '탭 숨김' : '');

  return (
    <div className="pb-24">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md border border-border p-0.5">
          {([['group', '권한별', ShieldCheck], ['menu', '메뉴별', LayoutList]] as const).map(([v, label, Icon]) => (
            <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded px-3 text-sm ${view === v ? 'bg-foreground font-semibold text-background' : 'text-muted-foreground hover:text-foreground'}`}>
              <Icon className="h-4 w-4" />{label}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground">최고관리자는 늘 모든 메뉴를 쓸 수 있습니다 · 여러 권한에 들어 있으면 가장 높은 것을 따름</span>
      </div>

      {view === 'group' && g && (
        <div className="grid gap-4 md:grid-cols-[16rem_minmax(0,1fr)]">
          <nav className="rounded-md border border-border bg-card p-2" aria-label="권한 목록">
            {draft.groups.map((x) => (
              <button key={x.id} type="button" onClick={() => setSelGroup(x.id)} aria-current={x.id === g.id}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm ${x.id === g.id ? 'bg-accent font-semibold' : 'hover:bg-accent/60'}`}>
                {x.kind === 'CUSTOM' ? <ShieldCheck className="h-4 w-4 shrink-0 text-muted-foreground" /> : <Lock className="h-4 w-4 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 flex-1 truncate">{x.name || '(이름 없음)'}</span>
                <span className="shrink-0 text-[11px] text-muted-foreground">{x.memberIds.length}명 · 메뉴 {menuCount(x.id)}</span>
              </button>
            ))}
            <button type="button" onClick={addGroup} className="mt-1 flex w-full items-center gap-2 rounded-md border border-dashed border-border px-2 py-2 text-sm text-muted-foreground hover:bg-accent/60 hover:text-foreground">
              <Plus className="h-4 w-4" /> 새 권한
            </button>
          </nav>

          <section className="min-w-0 space-y-5 rounded-md border border-border bg-card p-4">
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <input value={g.name} onChange={(e) => setGroup(g.id, { name: e.target.value.slice(0, 40) })} aria-label="권한 이름"
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-base font-semibold" />
                <input value={g.description ?? ''} onChange={(e) => setGroup(g.id, { description: e.target.value.slice(0, 100) || null })} placeholder="설명 (선택)" aria-label="설명"
                  className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs" />
              </div>
              {g.kind === 'CUSTOM'
                ? <button type="button" onClick={() => void removeGroup(g)} className="btn-ghost min-h-9 text-red-600"><Trash2 className="h-3.5 w-3.5" /> 지우기</button>
                : <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-1 text-[11px] text-muted-foreground"><Lock className="h-3 w-3" /> 자동 권한</span>}
            </div>

            {/* 사람 */}
            <div>
              <h3 className="text-xs font-semibold text-muted-foreground">사람 <b className="text-foreground">{g.memberIds.length}명</b></h3>
              {g.kind !== 'CUSTOM' && <p className="mt-1 text-xs text-muted-foreground">{KIND_NOTE[g.kind]}</p>}
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {g.memberIds.length === 0 && <span className="text-xs text-muted-foreground">아직 없음</span>}
                {g.memberIds.map((id) => (
                  <span key={id} className="inline-flex items-center gap-1 rounded-full bg-accent py-1 pl-2.5 pr-1 text-xs font-medium">
                    {adminName(id)}
                    {g.kind === 'CUSTOM'
                      ? <button type="button" aria-label="빼기" onClick={() => setGroup(g.id, { memberIds: g.memberIds.filter((x) => x !== id) })} className="rounded-full p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"><X className="h-3 w-3" /></button>
                      : <span className="pr-1.5" />}
                  </span>
                ))}
              </div>
              {g.kind === 'CUSTOM' && (
                <div className="mt-2">
                  <label className="flex items-center gap-1.5 rounded-md border border-border px-2">
                    <Search className="h-3.5 w-3.5 text-muted-foreground" />
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="사람 더하기 — 이름 · 아이디" className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none" />
                  </label>
                  <ul className="mt-1 max-h-44 divide-y divide-border overflow-auto rounded-md border border-border">
                    {candidates.length === 0 && <li className="px-3 py-3 text-center text-xs text-muted-foreground">더할 사람이 없어요</li>}
                    {candidates.map((a) => (
                      <li key={a.id}>
                        <button type="button" onClick={() => setGroup(g.id, { memberIds: [...g.memberIds, a.id] })} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent/50">
                          <Plus className="h-3.5 w-3.5 text-emerald-600" />
                          <span className="min-w-0 flex-1 truncate">{a.name || a.username} <span className="text-xs text-muted-foreground">{a.username}</span></span>
                          <span className="shrink-0 text-[11px] text-muted-foreground">{ROLE_KR[a.role] ?? a.role}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* 메뉴별 읽기/쓰기 */}
            <div>
              <h3 className="text-xs font-semibold text-muted-foreground">메뉴 권한</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">읽기 = 메뉴가 보이고 볼 수 있음 · 쓰기 = 추가 · 고치기 · 삭제까지</p>
              {SECTIONS.map((sec) => (
                <div key={sec.id} className="mt-2">
                  <div className="px-1 pb-1 text-[11px] font-semibold text-muted-foreground">{sec.title}</div>
                  <ul className="divide-y divide-border rounded-md border border-border">
                    {MENUS.filter((x) => x.group === sec.id).map((x) => (
                      <li key={x.key} className={`flex flex-wrap items-center gap-2 px-3 py-2 ${!x.tab && tabOf(x) ? 'pl-6' : ''}`}>
                        <x.Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1">
                          <span className="text-sm font-medium">{x.label}</span>
                          {hiddenNote(x) && <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{hiddenNote(x)}</span>}
                          <span className="block text-[11px] text-muted-foreground">{x.write ? `쓰기: ${x.write}` : x.description}</span>
                        </span>
                        <Segmented value={levelOf(g.id, x.key)} onChange={(v) => setLevel(g.id, x.key, v)} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {view === 'menu' && (
        <div className="grid gap-4 md:grid-cols-[16rem_minmax(0,1fr)]">
          <nav className="rounded-md border border-border bg-card p-2" aria-label="메뉴 목록">
            {SECTIONS.map((sec) => (
              <div key={sec.id} className="mb-2 last:mb-0">
                <div className="px-2 pb-1 pt-1.5 text-xs font-semibold text-muted-foreground">{sec.title}</div>
                {MENUS.filter((x) => x.group === sec.id).map((x) => (
                  <button key={x.key} type="button" onClick={() => setSelMenu(x.key)} aria-current={selMenu === x.key}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm ${!x.tab && tabOf(x) ? 'pl-5' : ''} ${selMenu === x.key ? 'bg-accent font-semibold' : 'hover:bg-accent/60'}`}>
                    <x.Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{x.label}</span>
                    {draft.vis[x.key] === 'HIDDEN'
                      ? <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">숨김</span>
                      : <span className="shrink-0 text-[11px] text-muted-foreground">권한 {groupsOn(x.key).length}</span>}
                  </button>
                ))}
              </div>
            ))}
          </nav>

          <section className="min-w-0 rounded-md border border-border bg-card p-4">
            <div className="flex items-start gap-2">
              <m.Icon className="mt-0.5 h-5 w-5 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-semibold">{m.label}</h2>
                <p className="text-xs text-muted-foreground">{m.description}{m.write ? ` · 쓰기: ${m.write}` : ''}</p>
              </div>
            </div>
            {!m.tab && tabOf(m) && draft.vis[tabOf(m)!.key] === 'HIDDEN' && (
              <p className="mt-2 rounded bg-amber-500/10 px-2 py-1.5 text-xs text-amber-600">「{tabOf(m)!.label}」이 숨김이라 이 메뉴는 최고관리자 말고는 안 보입니다</p>
            )}

            <h3 className="mt-4 text-xs font-semibold text-muted-foreground">상태</h3>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
              {([['PUBLIC', '사용', '아래 권한대로 보임', Eye], ['HIDDEN', '숨김', '최고관리자 말고는 아무도 못 봄 (점검 중 등)', EyeClosed]] as const).map(([st, label, desc, Icon]) => {
                const on = draft.vis[m.key] === st;
                return (
                  <button key={st} type="button" onClick={() => setDraft((d) => ({ ...d, vis: { ...d.vis, [m.key]: st } }))} aria-pressed={on}
                    className={`flex items-start gap-2 rounded-md border p-2.5 text-left ${on ? 'border-foreground/60 bg-accent' : 'border-border hover:border-foreground/40'}`}>
                    <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                    <span><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-muted-foreground">{desc}</span></span>
                  </button>
                );
              })}
            </div>

            <h3 className="mt-5 text-xs font-semibold text-muted-foreground">권한별 읽기 · 쓰기</h3>
            <ul className="mt-1.5 divide-y divide-border rounded-md border border-border">
              {[...draft.groups].sort((a, b) => Number(!!levelOf(b.id, m.key)) - Number(!!levelOf(a.id, m.key))).map((x) => {
                const lv = levelOf(x.id, m.key);
                return (
                  <li key={x.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    {x.kind === 'CUSTOM' ? <ShieldCheck className="h-4 w-4 shrink-0 text-muted-foreground" /> : <Lock className="h-4 w-4 shrink-0 text-muted-foreground" />}
                    <button type="button" onClick={() => { setSelGroup(x.id); setView('group'); }} className="min-w-0 flex-1 text-left">
                      <span className="text-sm font-medium hover:underline">{x.name}</span>
                      {lv && <span className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] ${LEVEL_BADGE[lv]}`}>{lv === 'WRITE' ? '쓰기' : '읽기'}</span>}
                      <span className="block text-[11px] text-muted-foreground">{x.memberIds.length}명{x.description ? ` · ${x.description}` : ''}</span>
                    </button>
                    <Segmented value={lv} onChange={(v) => setLevel(x.id, m.key, v)} />
                  </li>
                );
              })}
            </ul>
            <button type="button" onClick={addGroup} className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><Plus className="h-3.5 w-3.5" /> 새 권한 만들기</button>
          </section>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-3">
          <span className={`flex-1 text-sm ${dirty ? 'font-medium text-amber-600' : 'text-muted-foreground'}`}>{dirty ? '저장 안 한 변경이 있어요' : '바뀐 것 없음'}</span>
          <button type="button" disabled={!dirty || saving} onClick={() => setDraft(base)} className="btn-ghost min-h-10 disabled:opacity-40"><Undo2 className="h-3.5 w-3.5" /> 되돌리기</button>
          <button type="button" disabled={!dirty || saving} onClick={() => void save()} className="btn-primary min-h-10 disabled:cursor-not-allowed disabled:opacity-40"><Save className="h-3.5 w-3.5" /> {saving ? '저장 중...' : '저장'}</button>
        </div>
      </div>
      {askUi}
    </div>
  );
}
