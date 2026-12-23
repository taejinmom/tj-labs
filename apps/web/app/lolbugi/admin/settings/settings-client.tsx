'use client';

import { useEffect, useMemo, useState } from 'react';
import { SECTIONS, visible, type MyMenus } from '@/lib/menus';
import { IconsView, ListView, PosterView, type HomeSection } from '../../../home-views';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAsk } from '@/components/ui/ask-dialog';
import {
  Save, Users, Wallet, Trophy, Swords, BookOpen, BarChart3,
  Eye, EyeOff, EyeClosed, Undo2, KeyRound, LayoutGrid, Smartphone, Rows3, PanelLeft, Search, Crown, CircleDot, GitBranch, Medal, Swords as SwordsIcon,
} from 'lucide-react';

type MenuStatus = 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
type MenuVisibility = Record<string, MenuStatus>;

type MenuItem = {
  key: string;
  group: 'admin' | 'scrim' | 'league';
  tab?: boolean; // 구역(탭) 자체 — 끄면 그 안의 메뉴도 모두 안 보인다
  label: string;
  description: string;
  Icon: typeof Users;
  accent: string;
};

const A = 'text-muted-foreground';
const MENUS: MenuItem[] = [
  { group: 'admin', key: 'members', label: '회원', description: '명단 · 티어', Icon: Users, accent: A },
  { group: 'admin', key: 'fees', label: '회비', description: '분기별 회비 납부', Icon: Wallet, accent: A },
  { group: 'admin', key: 'events', label: '행사', description: '대회 · 참가비', Icon: Trophy, accent: A },
  { group: 'admin', key: 'ledger', label: '장부', description: '수입 · 지출 · 잔액', Icon: BookOpen, accent: A },
  { group: 'scrim', tab: true, key: 'area_scrim', label: '내전 탭 전체', description: '끄면 아래 메뉴도 모두 안 보임', Icon: SwordsIcon, accent: A },
  { group: 'scrim', key: 'scrim', label: '팀 짜기', description: '티어 기반 밸런싱', Icon: Swords, accent: A },
  { group: 'scrim', key: 'stats', label: '통계', description: '딥롤 수집 · 체감 티어', Icon: BarChart3, accent: A },
  { group: 'scrim', key: 'captain', label: '팀장 뽑기', description: '팀장이 번갈아 데려가기', Icon: Crown, accent: A },
  { group: 'scrim', key: 'pinball', label: '핀볼', description: '구슬 추첨', Icon: CircleDot, accent: A },
  { group: 'scrim', key: 'ladder', label: '사다리', description: '사다리 타기', Icon: GitBranch, accent: A },
  { group: 'league', tab: true, key: 'area_league', label: '리그 탭 전체', description: '끄면 아래 메뉴도 모두 안 보임', Icon: Medal, accent: A },
  { group: 'league', key: 'league_home', label: '리그', description: '리그 만들기 · 참가자 · 팀', Icon: Medal, accent: A },
  { group: 'league', key: 'league_auction', label: '경매', description: '포인트로 선수 사기', Icon: Wallet, accent: A },
  { group: 'league', key: 'league_draft', label: '드래프트', description: '순서대로 선수 뽑기', Icon: Users, accent: A },
  { group: 'league', key: 'league_bracket', label: '대진표', description: '리그 · 승점 · 토너먼트', Icon: Trophy, accent: A },
];
const GROUPS: { id: MenuItem['group']; title: string; note: string }[] = [
  { id: 'scrim', title: '내전', note: '내전 탭과 그 안의 메뉴' },
  { id: 'league', title: '리그', note: '리그 탭과 그 안의 메뉴' },
  { id: 'admin', title: '운영', note: '운영 탭은 이 설정 화면이 있어 늘 보입니다' },
];
export type AdminLite = { id: number; username: string; name: string | null; role: string };

const STATUS_META: Record<MenuStatus, { label: string; desc: string; Icon: typeof Eye; color: string; activeCls: string }> = {
  PUBLIC: {
    label: '활성화',
    desc: '모든 관리자가 봄',
    Icon: Eye,
    color: 'text-foreground',
    activeCls: 'bg-foreground text-background',
  },
  PREVIEW: {
    label: '미리보기',
    desc: '고른 계정만 봄',
    Icon: EyeOff,
    color: 'text-foreground',
    activeCls: 'bg-accent text-foreground',
  },
  HIDDEN: {
    label: '비활성화',
    desc: '아무도 못 봄',
    Icon: EyeClosed,
    color: 'text-muted-foreground',
    activeCls: 'bg-accent text-muted-foreground line-through',
  },
};

const STATUSES: MenuStatus[] = ['PUBLIC', 'PREVIEW', 'HIDDEN'];

type HomeLayoutKey = 'sidebar' | 'cards' | 'launcher';
// 로그인 뒤 첫 화면(구역 고르기) 모양 — app/home-views.tsx
const START_OPTIONS = [
  { key: 'poster', label: '포스터', desc: '구역마다 색 있는 큰 카드 · 안에 메뉴 목록', Icon: LayoutGrid },
  { key: 'icons', label: '앱 아이콘', desc: '메뉴마다 아이콘 · 휴대폰 홈 화면처럼', Icon: Smartphone },
  { key: 'list', label: '큰 글씨 목록', desc: '구역 이름을 크게 한 줄씩', Icon: Rows3 },
] as const;
const LAYOUT_OPTIONS: { key: HomeLayoutKey; label: string; desc: string; Icon: typeof LayoutGrid }[] = [
  { key: 'sidebar',  label: '개요형', desc: '숫자와 확인할 것 한눈에 (기본)', Icon: PanelLeft },
  { key: 'cards',    label: '카드형',       desc: '큰 잔액 카드 · 할 일 목록 · 메뉴 아이콘',   Icon: LayoutGrid },
  { key: 'launcher', label: '검색형',       desc: '가운데 검색으로 회원·메뉴 바로 찾기',       Icon: Search },
];

export type DiscordConfig = {
  enabled: boolean;
  channelId: string;
  envChannelId: string;
  resolvedChannelId: string;
  opsChannelId?: string;
  hasToken: boolean;
  botReady: boolean;
};

/** 저장 전 설정으로 그 권한 사람에게 첫 화면이 어떻게 보이는지 — 서버의 getMyMenus 와 같은 규칙 (미리보기 메뉴는 고른 계정만이라 뺀다) */
function previewSections(vis: MenuVisibility, roles: Record<string, string[]>, role: 'USER' | 'ADMIN'): HomeSection[] {
  const my: MyMenus = {};
  for (const [k, v] of Object.entries(vis)) {
    my[k] = v === 'PUBLIC' && (roles[k] ?? ['ADMIN']).includes(role) ? 'PUBLIC' : 'HIDDEN';
  }
  my.tiers = 'HIDDEN';
  const adminOpen = role !== 'USER' || ['members', 'fees', 'events', 'ledger'].some((k) => my[k] !== 'HIDDEN');
  my.area_admin = adminOpen ? 'PUBLIC' : 'HIDDEN';
  return SECTIONS.flatMap((sec) => {
    if (!visible(my, sec.area)) return [];
    const items = sec.menus.filter((m) => visible(my, m.key));
    if (sec.id !== 'admin' && items.length === 0) return [];
    return [{ ...sec, items, href: sec.id === 'admin' ? sec.home : items[0].href } as HomeSection];
  });
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const toggleBtn = (on: boolean) => `min-h-8 rounded-full px-2.5 text-xs ring-1 ring-inset ${on ? 'bg-foreground font-semibold text-background ring-foreground' : 'text-muted-foreground ring-border hover:bg-accent hover:text-foreground'}`;
const choiceBtn = (on: boolean) => (on
  ? 'flex flex-col items-start gap-1.5 rounded-md border-2 border-foreground/60 bg-accent p-3 text-left'
  : 'flex flex-col items-start gap-1.5 rounded-md border border-border p-3 text-left hover:border-foreground/40');

// 설정 화면은 모두 「바꾸고 → 아래 [저장]」 한 가지 방식 (2026-12-23 박태진 — 바로 저장되는 칸과 섞여 헷갈림)
export default function SettingsClient({
  initial,
  initialLayout,
  initialPreviewers,
  initialRoles,
  initialStartStyle,
  initialSessionDays,
  admins,
  initialDiscord,
}: {
  initial: MenuVisibility;
  initialLayout: string;
  initialPreviewers: Record<string, number[]>;
  initialRoles: Record<string, string[]>;
  initialStartStyle: string;
  initialSessionDays: number;
  admins: AdminLite[];
  initialDiscord: DiscordConfig | null;
}) {
  const router = useRouter();
  const { ask, askUi } = useAsk();

  // 저장된 값(base)과 고치는 중인 값(draft)
  const baseLayout = (LAYOUT_OPTIONS.find((o) => o.key === initialLayout)?.key ?? 'sidebar') as HomeLayoutKey;
  const makeBase = () => ({
    vis: initial,
    prev: initialPreviewers,
    roles: initialRoles,
    layout: baseLayout,
    start: initialStartStyle,
    sessionDays: initialSessionDays,
    discordEnabled: initialDiscord?.enabled ?? true,
    discordChannel: initialDiscord?.channelId ?? '',
    opsChannel: initialDiscord?.opsChannelId ?? '',
  });
  const [base, setBase] = useState(makeBase);
  const [draft, setDraft] = useState(makeBase);
  const set = <K extends keyof typeof draft>(k: K, v: (typeof draft)[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const [discord, setDiscord] = useState<DiscordConfig | null>(initialDiscord);
  const [saving, setSaving] = useState(false);

  const changed = {
    menus: !same(draft.vis, base.vis) || !same(draft.prev, base.prev) || !same(draft.roles, base.roles),
    layout: draft.layout !== base.layout,
    start: draft.start !== base.start,
    session: draft.sessionDays !== base.sessionDays,
    discord: draft.discordEnabled !== base.discordEnabled || draft.discordChannel !== base.discordChannel || draft.opsChannel !== base.opsChannel,
  };
  const dirtyCount = Object.values(changed).filter(Boolean).length;

  // 저장하지 않고 나가려 할 때 — 새로 고침·닫기는 브라우저가, 화면 안 이동은 확인창이 막는다
  useEffect(() => {
    if (!dirtyCount) return;
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const onClick = async (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      if (a.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      const ok = await ask({ title: '저장하지 않은 변경이 있습니다', body: '저장하지 않고 나갈까요?', ok: '나가기', danger: true });
      if (ok !== null) router.push(a.pathname + a.search);
    };
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirtyCount, ask, router]);

  const patch = async (url: string, body: unknown) => {
    const r = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(body) });
    if (!r.ok) {
      const data = (await r.json().catch(() => ({}))) as { message?: string | string[] };
      throw new Error((Array.isArray(data.message) ? data.message.join(', ') : data.message) || r.statusText);
    }
    return r.json().catch(() => null);
  };

  const saveAll = async () => {
    setSaving(true);
    try {
      if (changed.menus) {
        await patch('/api/settings/menu-visibility', draft.vis);
        await patch('/api/settings/menu-previewers', draft.prev);
        await patch('/api/settings/menu-roles', draft.roles);
        try { sessionStorage.removeItem('lolbugi.menus'); } catch { /* 상단 탭이 다시 확인하게 */ }
      }
      if (changed.layout) await patch('/api/settings/home-layout', { layout: draft.layout });
      if (changed.start) await patch('/api/settings/start-style', { style: draft.start });
      if (changed.session) await patch('/api/settings/session-days', { days: draft.sessionDays });
      if (changed.discord) {
        const updated = (await patch('/api/lolbugi/discord/config', {
          enabled: draft.discordEnabled, channelId: draft.discordChannel, opsChannelId: draft.opsChannel,
        })) as DiscordConfig | null;
        if (updated) setDiscord(updated);
      }
      setBase(draft);
      toast.success('설정을 저장했습니다');
      router.refresh();
    } catch (err) {
      toast.error('저장하지 못했습니다', { description: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const togglePreviewer = (key: string, id: number) => {
    const cur = draft.prev[key] ?? [];
    set('prev', { ...draft.prev, [key]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
  };
  const toggleRole = (key: string, role: string) => {
    const cur = draft.roles[key] ?? ['ADMIN'];
    set('roles', { ...draft.roles, [key]: cur.includes(role) ? cur.filter((x) => x !== role) : [...cur, role] });
  };

  // 권한별 미리보기
  const [previewRole, setPreviewRole] = useState<'USER' | 'ADMIN' | null>(null);
  const preview = useMemo(() => (previewRole ? previewSections(draft.vis, draft.roles, previewRole) : []), [previewRole, draft.vis, draft.roles]);
  const PreviewView = draft.start === 'icons' ? IconsView : draft.start === 'list' ? ListView : PosterView;

  const Changed = ({ on }: { on: boolean }) => (on ? <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-600">저장 안 함</span> : null);

  return (
    <div className="pb-24">
      {/* 로그인 */}
      <section className="mb-4 rounded-md border border-border bg-card p-4">
        <h2 className="mb-1 flex items-center text-sm font-semibold"><KeyRound className="mr-1.5 h-4 w-4" />로그인 유지 기간<Changed on={changed.session} /></h2>
        <p className="mb-3 text-xs text-muted-foreground">마지막으로 사이트를 쓴 때부터 이 기간 동안 안 쓰면 자동으로 로그아웃됩니다. 쓰는 동안은 계속 연장됩니다.</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {[1, 3, 7, 14, 30].map((d) => (
            <button key={d} type="button" onClick={() => set('sessionDays', d)} aria-pressed={draft.sessionDays === d} className={toggleBtn(draft.sessionDays === d)}>{d}일</button>
          ))}
          <label className="ml-2 inline-flex items-center gap-1 text-xs text-muted-foreground">
            직접
            <input type="number" min={1} max={90} value={draft.sessionDays}
              onChange={(e) => { const n = Math.round(Number(e.target.value)); if (n >= 1 && n <= 90) set('sessionDays', n); }}
              className="w-16 rounded border border-border bg-background px-2 py-1 text-sm" />
            일 (1~90)
          </label>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">바꾸면 다음에 로그인하거나 자동 연장될 때부터 적용됩니다.</p>
      </section>

      {/* 디스코드 봇 */}
      {discord && (
        <section className="mb-4 rounded-md border border-border bg-card p-4">
          <h2 className="mb-1 flex items-center text-sm font-semibold">디스코드 봇<Changed on={changed.discord} /></h2>
          <p className="mb-3 text-xs text-muted-foreground">봇 토큰은 서버 환경변수에서 읽습니다 (보안). 여기서는 알림 켜기와 채널을 바꿉니다.</p>
          <div className="mb-3 flex flex-wrap gap-1.5 text-xs">
            <span className={`rounded px-2 py-0.5 ring-1 ring-inset ${discord.hasToken ? 'ring-emerald-500/40 text-emerald-600' : 'ring-destructive/40 text-destructive'}`}>토큰 {discord.hasToken ? '있음' : '없음'}</span>
            <span className={`rounded px-2 py-0.5 ring-1 ring-inset ${discord.botReady ? 'ring-emerald-500/40 text-emerald-600' : 'ring-muted-foreground/30 text-muted-foreground'}`}>봇 {discord.botReady ? '켜짐' : '꺼짐'}</span>
          </div>
          <div className="mb-3 flex items-center justify-between rounded border border-border p-3">
            <div>
              <div className="text-sm font-medium">내전 알림 보내기</div>
              <div className="text-xs text-muted-foreground">끄면 팀 짜기·내전 결과를 디스코드에 보내지 않음 (봇은 계속 켜짐)</div>
            </div>
            <button
              type="button"
              disabled={!discord.hasToken}
              onClick={() => set('discordEnabled', !draft.discordEnabled)}
              aria-pressed={draft.discordEnabled}
              className={`inline-flex h-7 w-14 items-center rounded-full transition-colors ${draft.discordEnabled ? 'bg-emerald-500' : 'bg-muted'} disabled:opacity-40`}
            >
              <span className={`h-5 w-5 rounded-full bg-background shadow transition-transform ${draft.discordEnabled ? 'translate-x-8' : 'translate-x-1'}`} />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs text-muted-foreground">내전 알림 채널 ID{discord.envChannelId && !draft.discordChannel ? ` · 비우면 ${discord.envChannelId}` : ''}</span>
              <input type="text" inputMode="numeric" placeholder="숫자 ID" value={draft.discordChannel}
                onChange={(e) => set('discordChannel', e.target.value.trim())}
                className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-muted-foreground">운영진 채널 ID · 가입 신청과 처리 결과</span>
              <input type="text" inputMode="numeric" placeholder="숫자 ID" value={draft.opsChannel}
                onChange={(e) => set('opsChannel', e.target.value.trim())}
                className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-sm" />
            </label>
          </div>
        </section>
      )}

      {/* 첫 화면 모양 */}
      <section className="mb-4 rounded-md border border-border bg-card p-4">
        <h2 className="mb-1 flex items-center text-sm font-semibold">첫 화면 모양<Changed on={changed.start} /></h2>
        <p className="mb-3 text-xs text-muted-foreground">로그인하면 나오는 구역 고르기 화면 · 모든 계정에 적용</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {START_OPTIONS.map((opt) => {
            const active = draft.start === opt.key;
            return (
              <button key={opt.key} type="button" onClick={() => set('start', opt.key)} aria-pressed={active} className={choiceBtn(active)}>
                <div className="flex items-center gap-1.5">
                  <opt.Icon className={`h-4 w-4 ${active ? 'text-foreground' : 'text-muted-foreground'}`} />
                  <span className="text-sm font-semibold">{opt.label}</span>
                </div>
                <div className="text-xs text-muted-foreground">{opt.desc}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 운영 홈 모양 */}
      <section className="mb-4 rounded-md border border-border bg-card p-4">
        <h2 className="mb-1 flex items-center text-sm font-semibold">운영 홈 모양<Changed on={changed.layout} /></h2>
        <p className="mb-3 text-xs text-muted-foreground">운영 탭의 요약 화면 · 모든 관리자에게 적용</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {LAYOUT_OPTIONS.map((opt) => {
            const active = draft.layout === opt.key;
            return (
              <button key={opt.key} type="button" onClick={() => set('layout', opt.key)} aria-pressed={active} className={choiceBtn(active)}>
                <div className="flex items-center gap-1.5">
                  <opt.Icon className={`h-4 w-4 ${active ? 'text-foreground' : 'text-muted-foreground'}`} />
                  <span className="text-sm font-semibold">{opt.label}</span>
                </div>
                <div className="text-xs text-muted-foreground">{opt.desc}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 메뉴 상태 */}
      <section className="rounded-md border border-border bg-card p-4">
        <h2 className="mb-1 flex items-center text-sm font-semibold">메뉴 상태<Changed on={changed.menus} /></h2>
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span><b className="text-foreground">활성화</b>: 고른 권한 (최고관리자는 늘)</span>
          <span><b className="text-foreground">미리보기</b>: 아래에서 고른 계정만</span>
          <span><b className="text-foreground">비활성화</b>: 아무도 못 봄 (최고관리자 포함)</span>
        </div>

        {/* 권한별 미리보기 — 저장 전 설정 기준 */}
        <div className="mb-2 rounded-md border border-dashed border-border p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium">미리보기</span>
            {(['USER', 'ADMIN'] as const).map((r) => (
              <button key={r} type="button" onClick={() => setPreviewRole(previewRole === r ? null : r)} aria-pressed={previewRole === r} className={toggleBtn(previewRole === r)}>
                {r === 'USER' ? '일반 사용자로 보기' : '운영자로 보기'}
              </button>
            ))}
            <span className="text-xs text-muted-foreground">· 저장하기 전 설정으로 첫 화면을 보여 줍니다</span>
          </div>
          {previewRole && (
            <div className="scrim-theme mt-3 max-h-[28rem] overflow-auto rounded-md p-4 [&_a]:pointer-events-none">
              <p className="mb-3 text-xs text-white/60">{previewRole === 'USER' ? '일반 사용자' : '운영자'}에게 보이는 첫 화면{dirtyCount ? ' (저장 전)' : ''}</p>
              {preview.length ? <PreviewView sections={preview} /> : <p className="py-8 text-center text-sm text-white/70">볼 수 있는 메뉴가 없어요 — 「아직 볼 수 있는 메뉴가 없어요」 화면이 나옵니다</p>}
            </div>
          )}
        </div>

        {GROUPS.map((g) => (
        <div key={g.id} className="mt-4 first:mt-2">
        <h3 className="text-xs font-semibold text-foreground">{g.title} <span className="font-normal text-muted-foreground">· {g.note}</span></h3>
        <ul className="divide-y divide-border">
          {MENUS.filter((m) => m.group === g.id).map((m) => {
            const cur: MenuStatus = (draft.vis[m.key] as MenuStatus) ?? 'PUBLIC';
            const tab = MENUS.find((x) => x.group === m.group && x.tab);
            const under = !!tab && !m.tab;
            const off = under && (draft.vis[tab.key] ?? 'PUBLIC') === 'HIDDEN';
            return (
              <li key={m.key} className={`flex flex-wrap items-center gap-3 py-3 ${under ? 'pl-6' : ''} ${off ? 'opacity-50' : ''}`}>
                <m.Icon className={`h-5 w-5 flex-shrink-0 ${m.accent}`} strokeWidth={1.75} />
                <div className="flex-1 min-w-0" style={{ minWidth: 160 }}>
                  <div className="text-sm font-medium">{m.label}</div>
                  <div className="truncate text-xs text-muted-foreground">{m.description}</div>
                </div>
                <div className="inline-flex overflow-hidden rounded-md border border-border">
                  {STATUSES.map((st) => {
                    const meta = STATUS_META[st];
                    const active = cur === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => set('vis', { ...draft.vis, [m.key]: st })}
                        className={
                          active
                            ? `inline-flex items-center gap-1 border-r border-border min-h-10 px-2.5 text-xs md:min-h-8 font-semibold last:border-r-0 ${meta.activeCls}`
                            : `inline-flex items-center gap-1 border-r border-border min-h-10 px-2.5 text-xs md:min-h-8 text-muted-foreground last:border-r-0 hover:bg-accent hover:text-foreground`
                        }
                        title={meta.desc}
                      >
                        <meta.Icon className="h-3.5 w-3.5" />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
                {cur === 'PUBLIC' && (
                  <div className="flex w-full flex-wrap items-center gap-1.5 pl-8">
                    <span className="mr-1 text-xs text-muted-foreground">볼 수 있는 권한</span>
                    <span className="min-h-8 rounded-full bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">최고관리자</span>
                    {(['ADMIN', 'USER'] as const).map((role) => {
                      const on = (draft.roles[m.key] ?? ['ADMIN']).includes(role);
                      return (
                        <button key={role} type="button" onClick={() => toggleRole(m.key, role)} aria-pressed={on} className={toggleBtn(on)}>
                          {role === 'ADMIN' ? '운영자' : '일반 사용자'}
                        </button>
                      );
                    })}
                  </div>
                )}
                {cur === 'PREVIEW' && (
                  <div className="flex w-full flex-wrap items-center gap-1.5 pl-8">
                    <span className="mr-1 text-xs text-muted-foreground">미리보기할 계정</span>
                    {admins.map((a) => {
                      const on = (draft.prev[m.key] ?? []).includes(a.id);
                      return (
                        <button key={a.id} type="button" onClick={() => togglePreviewer(m.key, a.id)} aria-pressed={on} className={toggleBtn(on)}>
                          {a.name || a.username}
                          <span className={`ml-1 text-[10px] ${on ? 'opacity-70' : 'opacity-60'}`}>{ROLE_KR[a.role] ?? a.role}</span>
                        </button>
                      );
                    })}
                    {(draft.prev[m.key] ?? []).length === 0 && <span className="text-xs text-amber-600">아무도 고르지 않으면 아무에게도 안 보입니다</span>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        </div>
        ))}
      </section>

      {/* 저장 — 화면 아래에 늘 붙어 있다 */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-3">
          <span className={`flex-1 text-sm ${dirtyCount ? 'font-medium text-amber-600' : 'text-muted-foreground'}`}>
            {dirtyCount ? `저장 안 한 변경 ${dirtyCount}곳` : '바뀐 것 없음'}
          </span>
          <button type="button" disabled={!dirtyCount || saving} onClick={() => setDraft(base)} className="btn-ghost min-h-10 disabled:opacity-40">
            <Undo2 className="h-3.5 w-3.5" /> 되돌리기
          </button>
          <button type="button" disabled={!dirtyCount || saving} onClick={() => void saveAll()} className="btn-primary min-h-10 disabled:cursor-not-allowed disabled:opacity-40">
            <Save className="h-3.5 w-3.5" /> {saving ? '저장 중...' : '저장'}
          </button>
        </div>
      </div>
      {askUi}
    </div>
  );
}

const ROLE_KR: Record<string, string> = { SUPER: '최고관리자', ADMIN: '운영자', USER: '일반 사용자' };
