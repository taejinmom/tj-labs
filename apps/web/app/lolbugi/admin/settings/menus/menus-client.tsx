'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Save, Undo2, Users, Wallet, Trophy, Swords, BookOpen, BarChart3, Eye, EyeOff, EyeClosed,
  Crown, CircleDot, GitBranch, Medal, Search, Check,
} from 'lucide-react';
import { useAsk } from '@/components/ui/ask-dialog';
import { SECTIONS, visible, type MyMenus } from '@/lib/menus';
import { IconsView, ListView, PosterView, type HomeSection } from '../../../../home-views';

// 메뉴가 늘고 사람이 많아져 설정 화면이 길어짐 → 그룹웨어 권한 화면처럼 「메뉴 목록 | 고른 메뉴의 권한」 으로 나눔 (2026-12-23 박태진)
type MenuStatus = 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
export type MenuVisibility = Record<string, MenuStatus>;
export type AdminLite = { id: number; username: string; name: string | null; role: string };
type MenuItem = { key: string; group: 'admin' | 'scrim' | 'league'; tab?: boolean; label: string; description: string; Icon: typeof Users };

const MENUS: MenuItem[] = [
  { group: 'scrim', tab: true, key: 'area_scrim', label: '내전 탭 전체', description: '끄면 아래 메뉴도 모두 안 보임', Icon: Swords },
  { group: 'scrim', key: 'scrim', label: '팀 짜기', description: '티어 기반 밸런싱', Icon: Swords },
  { group: 'scrim', key: 'stats', label: '통계', description: '딥롤 수집 · 체감 티어', Icon: BarChart3 },
  { group: 'scrim', key: 'tiers', label: '티어 지정', description: '최고관리자 · 운영진 + 핀볼로 뽑힌 사람 (권한 기간 안)', Icon: Medal },
  { group: 'scrim', key: 'captain', label: '팀장 뽑기', description: '팀장이 번갈아 데려가기', Icon: Crown },
  { group: 'scrim', key: 'pinball', label: '핀볼', description: '구슬 추첨', Icon: CircleDot },
  { group: 'scrim', key: 'ladder', label: '사다리', description: '사다리 타기', Icon: GitBranch },
  { group: 'league', tab: true, key: 'area_league', label: '리그 탭 전체', description: '끄면 아래 메뉴도 모두 안 보임', Icon: Medal },
  { group: 'league', key: 'league_home', label: '리그', description: '리그 만들기 · 참가자 · 팀', Icon: Medal },
  { group: 'league', key: 'league_auction', label: '경매', description: '포인트로 선수 사기', Icon: Wallet },
  { group: 'league', key: 'league_draft', label: '드래프트', description: '순서대로 선수 뽑기', Icon: Users },
  { group: 'league', key: 'league_bracket', label: '대진표', description: '리그 · 승점 · 토너먼트', Icon: Trophy },
  { group: 'admin', key: 'members', label: '회원', description: '명단 · 티어', Icon: Users },
  { group: 'admin', key: 'fees', label: '회비', description: '분기별 회비 납부', Icon: Wallet },
  { group: 'admin', key: 'events', label: '행사', description: '대회 · 참가비', Icon: Trophy },
  { group: 'admin', key: 'ledger', label: '장부', description: '수입 · 지출 · 잔액', Icon: BookOpen },
];
const GROUPS: { id: MenuItem['group']; title: string }[] = [
  { id: 'scrim', title: '내전' }, { id: 'league', title: '리그' }, { id: 'admin', title: '운영' },
];
const STATUS_META: Record<MenuStatus, { label: string; desc: string; Icon: typeof Eye; badge: string }> = {
  PUBLIC: { label: '활성화', desc: '고른 권한이 봄 (최고관리자는 늘)', Icon: Eye, badge: 'bg-emerald-500/15 text-emerald-600' },
  PREVIEW: { label: '미리보기', desc: '고른 계정만 봄', Icon: EyeOff, badge: 'bg-amber-500/15 text-amber-600' },
  HIDDEN: { label: '비활성화', desc: '아무도 못 봄 (최고관리자 포함)', Icon: EyeClosed, badge: 'bg-muted text-muted-foreground' },
};
const STATUSES: MenuStatus[] = ['PUBLIC', 'PREVIEW', 'HIDDEN'];
const ROLE_KR: Record<string, string> = { SUPER: '최고관리자', ADMIN: '운영자', USER: '일반 사용자' };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const chip = (on: boolean) => `min-h-8 rounded-full px-2.5 text-xs ring-1 ring-inset ${on ? 'bg-foreground font-semibold text-background ring-foreground' : 'text-muted-foreground ring-border hover:bg-accent hover:text-foreground'}`;

/** 저장 전 설정으로 그 권한 사람에게 첫 화면이 어떻게 보이는지 — 서버 getMyMenus 와 같은 규칙 */
function previewSections(vis: MenuVisibility, roles: Record<string, string[]>, role: 'USER' | 'ADMIN'): HomeSection[] {
  const my: MyMenus = {};
  for (const [k, v] of Object.entries(vis)) my[k] = v === 'PUBLIC' && (roles[k] ?? ['ADMIN']).includes(role) ? 'PUBLIC' : 'HIDDEN';
  my.tiers = vis.tiers !== 'HIDDEN' && role === 'ADMIN' ? 'PUBLIC' : 'HIDDEN'; // 일반 사용자는 핀볼로 뽑혀야 보인다
  my.area_admin = role !== 'USER' || ['members', 'fees', 'events', 'ledger'].some((k) => my[k] !== 'HIDDEN') ? 'PUBLIC' : 'HIDDEN';
  return SECTIONS.flatMap((sec) => {
    if (!visible(my, sec.area)) return [];
    const items = sec.menus.filter((m) => visible(my, m.key));
    if (sec.id !== 'admin' && items.length === 0) return [];
    return [{ ...sec, items, href: sec.id === 'admin' ? sec.home : items[0].href } as HomeSection];
  });
}

export default function MenusClient({ initial, initialPreviewers, initialRoles, admins, startStyle }: {
  initial: MenuVisibility; initialPreviewers: Record<string, number[]>; initialRoles: Record<string, string[]>; admins: AdminLite[]; startStyle: string;
}) {
  const router = useRouter();
  const { ask, askUi } = useAsk();
  const makeBase = () => ({ vis: initial, prev: initialPreviewers, roles: initialRoles });
  const [base, setBase] = useState(makeBase);
  const [draft, setDraft] = useState(makeBase);
  const [sel, setSel] = useState<string>(MENUS[0].key);
  const [q, setQ] = useState('');
  const [onlyPicked, setOnlyPicked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewRole, setPreviewRole] = useState<'USER' | 'ADMIN' | null>(null);

  const statusOf = (k: string): MenuStatus => (draft.vis[k] as MenuStatus) ?? 'PUBLIC';
  const rolesOf = (k: string) => draft.roles[k] ?? ['ADMIN'];
  const prevOf = (k: string) => draft.prev[k] ?? [];
  const changedKeys = MENUS.filter((m) => statusOf(m.key) !== ((base.vis[m.key] as MenuStatus) ?? 'PUBLIC')
    || !same(rolesOf(m.key), base.roles[m.key] ?? ['ADMIN']) || !same(prevOf(m.key), base.prev[m.key] ?? [])).map((m) => m.key);
  const dirty = changedKeys.length;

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

  const patch = async (url: string, body: unknown) => {
    const r = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(body) });
    if (!r.ok) {
      const d = (await r.json().catch(() => ({}))) as { message?: string | string[] };
      throw new Error((Array.isArray(d.message) ? d.message.join(', ') : d.message) || r.statusText);
    }
  };
  const save = async () => {
    setSaving(true);
    try {
      await patch('/api/settings/menu-visibility', draft.vis);
      await patch('/api/settings/menu-previewers', draft.prev);
      await patch('/api/settings/menu-roles', draft.roles);
      try { sessionStorage.removeItem('lolbugi.menus'); } catch { /* 상단 탭이 다시 확인하게 */ }
      setBase(draft);
      toast.success('메뉴 권한을 저장했습니다');
      router.refresh();
    } catch (err) {
      toast.error('저장하지 못했습니다', { description: (err as Error).message });
    } finally { setSaving(false); }
  };

  const m = MENUS.find((x) => x.key === sel)!;
  const cur = statusOf(m.key);
  const tab = MENUS.find((x) => x.group === m.group && x.tab);
  const tabOff = !!tab && !m.tab && statusOf(tab.key) === 'HIDDEN';
  const setStatus = (st: MenuStatus) => setDraft((d) => ({ ...d, vis: { ...d.vis, [m.key]: st } }));
  const toggleRole = (role: string) => setDraft((d) => {
    const c = d.roles[m.key] ?? ['ADMIN'];
    return { ...d, roles: { ...d.roles, [m.key]: c.includes(role) ? c.filter((x) => x !== role) : [...c, role] } };
  });
  const togglePrev = (id: number) => setDraft((d) => {
    const c = d.prev[m.key] ?? [];
    return { ...d, prev: { ...d.prev, [m.key]: c.includes(id) ? c.filter((x) => x !== id) : [...c, id] } };
  });
  const setPrevAll = (ids: number[]) => setDraft((d) => ({ ...d, prev: { ...d.prev, [m.key]: ids } }));

  const shownAdmins = useMemo(() => {
    const k = q.trim().toLowerCase();
    const picked = prevOf(m.key);
    return admins
      .filter((a) => !k || (a.name ?? '').toLowerCase().includes(k) || a.username.toLowerCase().includes(k))
      .filter((a) => !onlyPicked || picked.includes(a.id))
      .sort((a, b) => Number(picked.includes(b.id)) - Number(picked.includes(a.id)) || (a.name ?? a.username).localeCompare(b.name ?? b.username, 'ko'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, onlyPicked, admins, draft.prev, m.key]);

  const summary = (k: string) => {
    const st = statusOf(k);
    if (k === 'tiers') return st === 'HIDDEN' ? '' : '운영진 + 뽑힌 사람';
    if (st === 'PUBLIC') return ['최고관리자', ...rolesOf(k).map((r) => (r === 'ADMIN' ? '운영자' : '일반'))].join(' · ');
    if (st === 'PREVIEW') return `${prevOf(k).length}명`;
    return '';
  };

  const preview = useMemo(() => (previewRole ? previewSections(draft.vis, draft.roles, previewRole) : []), [previewRole, draft.vis, draft.roles]);
  const PreviewView = startStyle === 'icons' ? IconsView : startStyle === 'list' ? ListView : PosterView;

  return (
    <div className="pb-24">
      <div className="grid gap-4 md:grid-cols-[17rem_minmax(0,1fr)]">
        {/* 왼쪽 — 메뉴 목록 */}
        <nav className="rounded-md border border-border bg-card p-2" aria-label="메뉴 목록">
          {GROUPS.map((g) => (
            <div key={g.id} className="mb-2 last:mb-0">
              <div className="px-2 pb-1 pt-1.5 text-xs font-semibold text-muted-foreground">{g.title}</div>
              {MENUS.filter((x) => x.group === g.id).map((x) => {
                const st = statusOf(x.key);
                const meta = STATUS_META[st];
                const under = !x.tab && MENUS.some((y) => y.group === x.group && y.tab);
                return (
                  <button key={x.key} type="button" onClick={() => setSel(x.key)} aria-current={sel === x.key}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm ${under ? 'pl-5' : ''} ${sel === x.key ? 'bg-accent font-semibold' : 'hover:bg-accent/60'}`}>
                    <x.Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{x.label}{changedKeys.includes(x.key) && <span className="ml-1 text-amber-600">•</span>}</span>
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${meta.badge}`}>{meta.label}{st === 'PREVIEW' ? ` ${prevOf(x.key).length}` : ''}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* 오른쪽 — 고른 메뉴의 권한 */}
        <section className="min-w-0 rounded-md border border-border bg-card p-4">
          <div className="flex items-start gap-2">
            <m.Icon className="mt-0.5 h-5 w-5 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold">{m.label}</h2>
              <p className="text-xs text-muted-foreground">{m.description}{summary(m.key) ? ` · 지금: ${summary(m.key)}` : ''}</p>
            </div>
          </div>
          {tabOff && <p className="mt-2 rounded bg-amber-500/10 px-2 py-1.5 text-xs text-amber-600">「{tab!.label}」이 비활성화라 이 메뉴는 누구에게도 안 보입니다</p>}

          <h3 className="mt-4 text-xs font-semibold text-muted-foreground">상태</h3>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
            {STATUSES.filter((st) => m.key !== 'tiers' || st !== 'PREVIEW').map((st) => {
              const meta = STATUS_META[st];
              const on = cur === st;
              return (
                <button key={st} type="button" onClick={() => setStatus(st)} aria-pressed={on}
                  className={`flex items-start gap-2 rounded-md border p-2.5 text-left ${on ? 'border-foreground/60 bg-accent' : 'border-border hover:border-foreground/40'}`}>
                  <meta.Icon className="mt-0.5 h-4 w-4 shrink-0" />
                  <span><span className="block text-sm font-semibold">{meta.label}</span><span className="block text-xs text-muted-foreground">{meta.desc}</span></span>
                </button>
              );
            })}
          </div>

          {m.key === 'tiers' && cur !== 'HIDDEN' && (
            <p className="mt-5 rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              이 메뉴는 권한을 따로 고르지 않습니다 — 최고관리자 · 운영진은 늘 보고, 일반 사용자는 핀볼에서 「권한 주기」로 뽑힌 사람만 기간 동안 봅니다. 기간은 설정의 「티어 지정 권한 기간」.
            </p>
          )}
          {cur === 'PUBLIC' && m.key !== 'tiers' && (
            <>
              <h3 className="mt-5 text-xs font-semibold text-muted-foreground">볼 수 있는 권한</h3>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <span className="min-h-8 rounded-full bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">최고관리자 (늘)</span>
                {(['ADMIN', 'USER'] as const).map((r) => (
                  <button key={r} type="button" onClick={() => toggleRole(r)} aria-pressed={rolesOf(m.key).includes(r)} className={chip(rolesOf(m.key).includes(r))}>{ROLE_KR[r]}</button>
                ))}
              </div>
            </>
          )}

          {cur === 'PREVIEW' && (
            <>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <h3 className="flex-1 text-xs font-semibold text-muted-foreground">미리보기할 계정 <b className="text-foreground">{prevOf(m.key).length}명</b></h3>
                <button type="button" onClick={() => setPrevAll([])} disabled={!prevOf(m.key).length} className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-40">모두 빼기</button>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <label className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md border border-border px-2">
                  <Search className="h-3.5 w-3.5 text-muted-foreground" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름 · 아이디" className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none" />
                </label>
                <label className="flex items-center gap-1 text-xs text-muted-foreground"><input type="checkbox" checked={onlyPicked} onChange={(e) => setOnlyPicked(e.target.checked)} /> 고른 사람만</label>
              </div>
              <ul className="mt-2 max-h-80 divide-y divide-border overflow-auto rounded-md border border-border">
                {shownAdmins.length === 0 && <li className="px-3 py-4 text-center text-xs text-muted-foreground">없음</li>}
                {shownAdmins.map((a) => {
                  const on = prevOf(m.key).includes(a.id);
                  return (
                    <li key={a.id}>
                      <button type="button" onClick={() => togglePrev(a.id)} aria-pressed={on} className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${on ? 'bg-accent/70' : 'hover:bg-accent/40'}`}>
                        <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? 'border-foreground bg-foreground text-background' : 'border-border'}`}>{on && <Check className="h-3 w-3" />}</span>
                        <span className="min-w-0 flex-1 truncate">{a.name || a.username} <span className="text-xs text-muted-foreground">{a.username}</span></span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">{ROLE_KR[a.role] ?? a.role}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {prevOf(m.key).length === 0 && <p className="mt-1.5 text-xs text-amber-600">아무도 고르지 않으면 아무에게도 안 보입니다</p>}
            </>
          )}
        </section>
      </div>

      {/* 권한별 미리보기 */}
      <section className="mt-4 rounded-md border border-dashed border-border p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium">첫 화면 미리보기</span>
          {(['USER', 'ADMIN'] as const).map((r) => (
            <button key={r} type="button" onClick={() => setPreviewRole(previewRole === r ? null : r)} aria-pressed={previewRole === r} className={chip(previewRole === r)}>
              {r === 'USER' ? '일반 사용자로 보기' : '운영자로 보기'}
            </button>
          ))}
          <span className="text-xs text-muted-foreground">· 저장하기 전 설정 기준</span>
        </div>
        {previewRole && (
          <div className="scrim-theme mt-3 max-h-[28rem] !min-h-0 overflow-auto rounded-md p-4 [&_a]:pointer-events-none">
            {preview.length ? <PreviewView sections={preview} /> : <p className="py-8 text-center text-sm text-white/70">볼 수 있는 메뉴가 없어요</p>}
          </div>
        )}
      </section>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-3">
          <span className={`flex-1 text-sm ${dirty ? 'font-medium text-amber-600' : 'text-muted-foreground'}`}>{dirty ? `저장 안 한 메뉴 ${dirty}개` : '바뀐 것 없음'}</span>
          <button type="button" disabled={!dirty || saving} onClick={() => setDraft(base)} className="btn-ghost min-h-10 disabled:opacity-40"><Undo2 className="h-3.5 w-3.5" /> 되돌리기</button>
          <button type="button" disabled={!dirty || saving} onClick={() => void save()} className="btn-primary min-h-10 disabled:cursor-not-allowed disabled:opacity-40"><Save className="h-3.5 w-3.5" /> {saving ? '저장 중...' : '저장'}</button>
        </div>
      </div>
      {askUi}
    </div>
  );
}
