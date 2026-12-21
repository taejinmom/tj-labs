'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAsk } from '@/components/ui/ask-dialog';
import {
  Save, Users, Wallet, Trophy, Swords, BookOpen, BarChart3,
  Eye, EyeOff, EyeClosed, LayoutGrid, Smartphone, Rows3, PanelLeft, Search, Crown, CircleDot, GitBranch, Medal, Swords as SwordsIcon,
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
  hasToken: boolean;
  botReady: boolean;
};

export default function SettingsClient({
  initial,
  initialLayout,
  initialPreviewers,
  initialRoles,
  initialStartStyle,
  admins,
  initialDiscord,
}: {
  initial: MenuVisibility;
  initialLayout: string;
  initialPreviewers: Record<string, number[]>;
  initialRoles: Record<string, string[]>;
  initialStartStyle: string;
  admins: AdminLite[];
  initialDiscord: DiscordConfig | null;
}) {
  const router = useRouter();
  const [vis, setVis] = useState<MenuVisibility>(initial);
  const [prev, setPrev] = useState<Record<string, number[]>>(initialPreviewers);
  const togglePreviewer = (key: string, id: number) => {
    setPrev((p) => {
      const cur = p[key] ?? [];
      return { ...p, [key]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
    });
    setDirty(true);
  };
  // 활성화 메뉴를 볼 수 있는 권한 — SUPER 는 늘 본다
  const [roles, setRoles] = useState<Record<string, string[]>>(initialRoles);
  const toggleRole = (key: string, role: string) => {
    setRoles((r) => {
      const cur = r[key] ?? ['ADMIN'];
      return { ...r, [key]: cur.includes(role) ? cur.filter((x) => x !== role) : [...cur, role] };
    });
    setDirty(true);
  };
  const [layout, setLayout] = useState<HomeLayoutKey>(
    (LAYOUT_OPTIONS.find((o) => o.key === initialLayout)?.key ?? 'sidebar') as HomeLayoutKey,
  );
  const [layoutDirty, setLayoutDirty] = useState(false);
  const [layoutSaving, setLayoutSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // 디스코드 봇 설정 — 토큰은 .env, ON/OFF와 채널 ID 는 DB
  const [discord, setDiscord] = useState<DiscordConfig | null>(initialDiscord);
  const [discordChannel, setDiscordChannel] = useState(initialDiscord?.channelId ?? '');
  const [discordDirty, setDiscordDirty] = useState(false);
  const [discordSaving, setDiscordSaving] = useState(false);
  const saveDiscord = async (next: Partial<{ enabled: boolean; channelId: string }>) => {
    setDiscordSaving(true);
    try {
      const r = await fetch('/api/lolbugi/discord/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(next),
      });
      if (!r.ok) throw new Error(await r.text());
      const updated = (await r.json()) as DiscordConfig;
      setDiscord(updated);
      setDiscordChannel(updated.channelId);
      setDiscordDirty(false);
      toast.success('디스코드 설정 저장됨');
    } catch (err) {
      toast.error('저장하지 못했습니다', { description: (err as Error).message });
    } finally {
      setDiscordSaving(false);
    }
  };

  const { ask, askUi } = useAsk();

  // 저장하지 않고 나가려 할 때 — 새로 고침·닫기는 브라우저가, 화면 안 이동은 확인창이 막는다
  const unsaved = dirty || layoutDirty;
  useEffect(() => {
    if (!unsaved) return;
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
  }, [unsaved, ask, router]);

  const setStatus = (key: string, status: MenuStatus) => {
    setVis((prev) => ({ ...prev, [key]: status }));
    setDirty(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const r = await fetch('/api/settings/menu-visibility', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(vis),
      });
      if (!r.ok) {
        const data = await r.json().catch(() => ({}));
        throw new Error(data.message || r.statusText);
      }
      const r2 = await fetch('/api/settings/menu-previewers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(prev),
      });
      if (!r2.ok) {
        const data = await r2.json().catch(() => ({}));
        throw new Error(data.message || r2.statusText);
      }
      const r3 = await fetch('/api/settings/menu-roles', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(roles),
      });
      if (!r3.ok) {
        const data = await r3.json().catch(() => ({}));
        throw new Error(data.message || r3.statusText);
      }
      try { sessionStorage.removeItem('lolbugi.menus'); } catch { /* 상단 탭이 다시 확인하게 */ }
      toast.success('메뉴 상태를 저장했습니다');
      setDirty(false);
      router.refresh();
    } catch (err) {
      toast.error('저장하지 못했습니다', { description: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setVis(initial);
    setPrev(initialPreviewers);
    setRoles(initialRoles);
    setDirty(false);
  };

  const [startStyle, setStartStyle] = useState(initialStartStyle);
  const [startSaving, setStartSaving] = useState(false);
  const saveStart = async (style: string) => {
    if (style === startStyle) return;
    setStartSaving(true);
    try {
      const r = await fetch('/api/settings/start-style', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ style }),
      });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message || r.statusText);
      setStartStyle(style);
      toast.success('첫 화면 모양을 바꿨습니다');
    } catch (err) {
      toast.error('저장하지 못했습니다', { description: (err as Error).message });
    } finally {
      setStartSaving(false);
    }
  };

  const saveLayout = async () => {
    setLayoutSaving(true);
    try {
      const r = await fetch('/api/settings/home-layout', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ layout }),
      });
      if (!r.ok) {
        const data = await r.json().catch(() => ({}));
        throw new Error(data.message || r.statusText);
      }
      toast.success('홈 화면 모양을 저장했습니다');
      setLayoutDirty(false);
      router.refresh();
    } catch (err) {
      toast.error('저장하지 못했습니다', { description: (err as Error).message });
    } finally {
      setLayoutSaving(false);
    }
  };

  return (
    <>
      {/* 디스코드 봇 */}
      {discord && (
        <section className="mb-4 rounded-md border border-border bg-card p-4">
          <h2 className="mb-1 text-sm font-semibold">디스코드 봇</h2>
          <p className="mb-3 text-xs text-muted-foreground">
            봇 토큰은 서버 환경변수에서 읽습니다 (보안). 여기서는 ON/OFF와 채널을 바꿉니다.
          </p>
          {/* 상태 요약 */}
          <div className="mb-3 flex flex-wrap gap-1.5 text-xs">
            <span className={`rounded px-2 py-0.5 ring-1 ring-inset ${discord.hasToken ? 'ring-emerald-500/40 text-emerald-600' : 'ring-destructive/40 text-destructive'}`}>
              토큰 {discord.hasToken ? '있음' : '없음'}
            </span>
            <span className={`rounded px-2 py-0.5 ring-1 ring-inset ${discord.botReady ? 'ring-emerald-500/40 text-emerald-600' : 'ring-muted-foreground/30 text-muted-foreground'}`}>
              봇 {discord.botReady ? '켜짐' : '꺼짐'}
            </span>
            <span className={`rounded px-2 py-0.5 ring-1 ring-inset ${discord.resolvedChannelId ? 'ring-emerald-500/40 text-emerald-600' : 'ring-muted-foreground/30 text-muted-foreground'}`}>
              채널 {discord.resolvedChannelId ? '설정됨' : '없음'}
            </span>
          </div>

          {/* 토글 */}
          <div className="mb-3 flex items-center justify-between rounded border border-border p-3">
            <div>
              <div className="text-sm font-medium">알림 보내기</div>
              <div className="text-xs text-muted-foreground">OFF 시 팀 짜기·내전 결과를 디스코드에 보내지 않음 (봇은 계속 켜짐)</div>
            </div>
            <button
              type="button"
              disabled={discordSaving || !discord.hasToken}
              onClick={() => void saveDiscord({ enabled: !discord.enabled })}
              className={`inline-flex h-7 w-14 items-center rounded-full transition-colors ${discord.enabled ? 'bg-emerald-500' : 'bg-muted'} disabled:opacity-40`}
            >
              <span className={`h-5 w-5 rounded-full bg-background shadow transition-transform ${discord.enabled ? 'translate-x-8' : 'translate-x-1'}`} />
            </button>
          </div>

          {/* 채널 ID */}
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">
              채널 ID
              {discord.envChannelId && !discord.channelId && (
                <span className="ml-1 text-muted-foreground/60">· 비우면 env 값({discord.envChannelId}) 사용</span>
              )}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                placeholder="숫자 ID"
                value={discordChannel}
                onChange={(e) => { setDiscordChannel(e.target.value); setDiscordDirty(e.target.value !== discord.channelId); }}
                className="flex-1 rounded border border-border bg-background px-2 py-1 text-sm font-mono"
              />
              <button
                type="button"
                disabled={discordSaving || !discordDirty}
                onClick={() => void saveDiscord({ channelId: discordChannel })}
                className="btn-primary min-h-9 disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" />
                저장
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 첫 화면 모양 — 누르면 바로 저장 */}
      <section className="mb-4 rounded-md border border-border bg-card p-4">
        <h2 className="mb-1 text-sm font-semibold">첫 화면 모양</h2>
        <p className="mb-3 text-xs text-muted-foreground">로그인하면 나오는 구역 고르기 화면 · 모든 계정에 적용 · 누르면 바로 저장됩니다</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {START_OPTIONS.map((opt) => {
            const active = startStyle === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                disabled={startSaving}
                onClick={() => void saveStart(opt.key)}
                aria-pressed={active}
                className={
                  active
                    ? 'flex flex-col items-start gap-1.5 rounded-md border-2 border-foreground/60 bg-accent p-3 text-left'
                    : 'flex flex-col items-start gap-1.5 rounded-md border border-border p-3 text-left hover:border-foreground/40'
                }
              >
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
        <h2 className="mb-1 text-sm font-semibold">운영 홈 모양</h2>
        <p className="mb-3 text-xs text-muted-foreground">
          모든 관리자에게 적용됩니다
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          {LAYOUT_OPTIONS.map((opt) => {
            const active = layout === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => { setLayout(opt.key); setLayoutDirty(opt.key !== initialLayout); }}
                className={
                  active
                    ? 'flex flex-col items-start gap-1.5 rounded-md border-2 border-foreground/60 bg-accent p-3 text-left'
                    : 'flex flex-col items-start gap-1.5 rounded-md border border-border p-3 text-left hover:border-foreground/40'
                }
              >
                <div className="flex items-center gap-1.5">
                  <opt.Icon className={`h-4 w-4 ${active ? 'text-foreground' : 'text-muted-foreground'}`} />
                  <span className="text-sm font-semibold">{opt.label}</span>
                </div>
                <div className="text-xs text-muted-foreground">{opt.desc}</div>
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={saveLayout}
            disabled={!layoutDirty || layoutSaving}
            className="btn-primary min-h-10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" />
            {layoutSaving ? '저장 중...' : '저장'}
          </button>
          {layoutDirty && (
            <button
              type="button"
              onClick={() => { setLayout((LAYOUT_OPTIONS.find((o) => o.key === initialLayout)?.key ?? 'sidebar') as HomeLayoutKey); setLayoutDirty(false); }}
              className="btn-ghost min-h-10"
            >
              되돌리기
            </button>
          )}
          {layoutDirty && <span className="text-xs text-muted-foreground">변경사항 저장 안 됨</span>}
        </div>
      </section>

      <section className="rounded-md border border-border bg-card p-4">
        <h2 className="mb-1 text-sm font-semibold">메뉴 상태</h2>
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span><b className="text-foreground">활성화</b>: 고른 권한 (SUPER 는 늘)</span>
          <span><b className="text-foreground">미리보기</b>: 아래에서 고른 계정만</span>
          <span><b className="text-foreground">비활성화</b>: 아무도 못 봄 (SUPER 포함)</span>
        </div>

        {GROUPS.map((g) => (
        <div key={g.id} className="mt-4 first:mt-2">
        <h3 className="text-xs font-semibold text-foreground">{g.title} <span className="font-normal text-muted-foreground">· {g.note}</span></h3>
        <ul className="divide-y divide-border">
          {MENUS.filter((m) => m.group === g.id).map((m) => {
            const cur: MenuStatus = (vis[m.key] as MenuStatus) ?? 'PUBLIC';
            // 탭(구역) 아래 메뉴는 들여 쓰고, 탭이 꺼져 있으면 흐리게 — 탭이 꺼지면 안의 메뉴도 안 보인다
            const tab = MENUS.find((x) => x.group === m.group && x.tab);
            const under = !!tab && !m.tab;
            const off = under && (vis[tab.key] ?? 'PUBLIC') === 'HIDDEN';
            return (
              <li key={m.key} className={`flex flex-wrap items-center gap-3 py-3 ${under ? 'pl-6' : ''} ${off ? 'opacity-50' : ''}`}>
                <m.Icon className={`h-5 w-5 flex-shrink-0 ${m.accent}`} strokeWidth={1.75} />
                <div className="flex-1 min-w-0" style={{ minWidth: 160 }}>
                  <div className="text-sm font-medium">{m.label}</div>
                  <div className="truncate text-xs text-muted-foreground">{m.description}</div>
                </div>

                <div className="inline-flex overflow-hidden rounded-md border border-border">
                  {STATUSES.map((s) => {
                    const meta = STATUS_META[s];
                    const active = cur === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setStatus(m.key, s)}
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
                    <span className="min-h-8 rounded-full bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">SUPER</span>
                    {(['ADMIN', 'USER'] as const).map((role) => {
                      const on = (roles[m.key] ?? ['ADMIN']).includes(role);
                      return (
                        <button
                          key={role}
                          type="button"
                          onClick={() => toggleRole(m.key, role)}
                          aria-pressed={on}
                          className={`min-h-8 rounded-full px-2.5 text-xs ring-1 ring-inset ${on ? 'bg-foreground font-semibold text-background ring-foreground' : 'text-muted-foreground ring-border hover:bg-accent hover:text-foreground'}`}
                        >
                          {role === 'ADMIN' ? 'ADMIN 운영자' : 'USER 보기 전용'}
                        </button>
                      );
                    })}
                  </div>
                )}
                {cur === 'PREVIEW' && (
                  <div className="flex w-full flex-wrap items-center gap-1.5 pl-8">
                    <span className="mr-1 text-xs text-muted-foreground">미리보기할 계정</span>
                    {admins.map((a) => {
                      const on = (prev[m.key] ?? []).includes(a.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => togglePreviewer(m.key, a.id)}
                          aria-pressed={on}
                          className={`min-h-8 rounded-full px-2.5 text-xs ring-1 ring-inset ${on ? 'bg-foreground font-semibold text-background ring-foreground' : 'text-muted-foreground ring-border hover:bg-accent hover:text-foreground'}`}
                        >
                          {a.name || a.username}
                          <span className={`ml-1 text-[10px] ${on ? 'opacity-70' : 'opacity-60'}`}>{a.role}</span>
                        </button>
                      );
                    })}
                    {(prev[m.key] ?? []).length === 0 && <span className="text-xs text-amber-600">아무도 고르지 않으면 아무에게도 안 보입니다</span>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        </div>
        ))}
      </section>

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={!dirty || saving}
          className="btn-primary min-h-10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? '저장 중...' : '저장'}
        </button>
        {dirty && (
          <button type="button" onClick={handleReset} className="btn-ghost min-h-10">
            되돌리기
          </button>
        )}
        {dirty && (
          <span className="text-xs text-muted-foreground">변경사항 저장 안 됨</span>
        )}
      </div>
      {askUi}
    </>
  );
}
