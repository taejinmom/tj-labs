'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAsk } from '@/components/ui/ask-dialog';
import {
  Save, Undo2, KeyRound, LayoutGrid, Smartphone, Rows3, PanelLeft, Search, ShieldCheck, ChevronRight, Medal,
} from 'lucide-react';

type HomeLayoutKey = 'sidebar' | 'cards' | 'launcher';
// 로그인 뒤 첫 화면(구역 고르기) 모양 — app/home-views.tsx
const START_OPTIONS = [
  { key: 'poster', label: '포스터', desc: '첫 구역을 크게 · 빛나는 카드 · 메뉴는 칩', Icon: LayoutGrid },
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
  welcomeChannelId?: string;
  memberIntent?: boolean;
  welcomeEnabled?: boolean;
  applyEnabled?: boolean;
  joinRoleEnabled?: boolean;
  hasToken: boolean;
  botReady: boolean;
};

const toggleBtn = (on: boolean) => `min-h-8 rounded-full px-2.5 text-xs ring-1 ring-inset ${on ? 'bg-foreground font-semibold text-background ring-foreground' : 'text-muted-foreground ring-border hover:bg-accent hover:text-foreground'}`;
const choiceBtn = (on: boolean) => (on
  ? 'flex flex-col items-start gap-1.5 rounded-md border-2 border-foreground/60 bg-accent p-3 text-left'
  : 'flex flex-col items-start gap-1.5 rounded-md border border-border p-3 text-left hover:border-foreground/40');

// 설정 화면은 모두 「바꾸고 → 아래 [저장]」 한 가지 방식 (2026-12-23 박태진 — 바로 저장되는 칸과 섞여 헷갈림)
export default function SettingsClient({
  initialLayout,
  initialStartStyle,
  initialSessionDays,
  initialTierPeriod,
  menuSummary,
  initialDiscord,
}: {
  initialLayout: string;
  initialStartStyle: string;
  initialSessionDays: number;
  initialTierPeriod: string;
  menuSummary: { groups: number; custom: number; hidden: number };
  initialDiscord: DiscordConfig | null;
}) {
  const router = useRouter();
  const { ask, askUi } = useAsk();

  // 저장된 값(base)과 고치는 중인 값(draft)
  const baseLayout = (LAYOUT_OPTIONS.find((o) => o.key === initialLayout)?.key ?? 'sidebar') as HomeLayoutKey;
  const makeBase = () => ({
    layout: baseLayout,
    tierPeriod: initialTierPeriod,
    start: initialStartStyle,
    sessionDays: initialSessionDays,
    discordEnabled: initialDiscord?.enabled ?? true,
    discordChannel: initialDiscord?.channelId ?? '',
    opsChannel: initialDiscord?.opsChannelId ?? '',
    welcomeChannel: initialDiscord?.welcomeChannelId ?? '',
    welcomeEnabled: initialDiscord?.welcomeEnabled ?? false,
    applyEnabled: initialDiscord?.applyEnabled ?? false,
    joinRoleEnabled: initialDiscord?.joinRoleEnabled ?? true,
  });
  const [base, setBase] = useState(makeBase);
  const [draft, setDraft] = useState(makeBase);
  const set = <K extends keyof typeof draft>(k: K, v: (typeof draft)[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const [discord, setDiscord] = useState<DiscordConfig | null>(initialDiscord);
  const [saving, setSaving] = useState(false);

  const changed = {
    tier: draft.tierPeriod !== base.tierPeriod,
    layout: draft.layout !== base.layout,
    start: draft.start !== base.start,
    session: draft.sessionDays !== base.sessionDays,
    discord: draft.discordEnabled !== base.discordEnabled || draft.discordChannel !== base.discordChannel || draft.opsChannel !== base.opsChannel || draft.welcomeChannel !== base.welcomeChannel || draft.welcomeEnabled !== base.welcomeEnabled || draft.applyEnabled !== base.applyEnabled || draft.joinRoleEnabled !== base.joinRoleEnabled,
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
      if (changed.tier) await patch('/api/settings/tier-grant-period', { period: draft.tierPeriod });
      if (changed.layout) await patch('/api/settings/home-layout', { layout: draft.layout });
      if (changed.start) await patch('/api/settings/start-style', { style: draft.start });
      if (changed.session) await patch('/api/settings/session-days', { days: draft.sessionDays });
      if (changed.discord) {
        const updated = (await patch('/api/lolbugi/discord/config', {
          enabled: draft.discordEnabled, channelId: draft.discordChannel, opsChannelId: draft.opsChannel, welcomeChannelId: draft.welcomeChannel, welcomeEnabled: draft.welcomeEnabled, applyEnabled: draft.applyEnabled, joinRoleEnabled: draft.joinRoleEnabled,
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
          {([
            ['applyEnabled', '회원 등록 신청 받기', '켜면 /join 링크와 디스코드 /회원등록 · 환영 버튼으로 신청을 받아요', false],
            ['joinRoleEnabled', '입장하면 모임원 역할 주기', '서버에 들어오는 순간 「모임원」 역할을 줘요 (봇 역할이 모임원보다 위에 있어야 해요)', !discord.hasToken],
            ['welcomeEnabled', '신규 입장 환영 글', '켜면 서버에 새로 들어온 사람에게 환영 채널에서 회원 등록 버튼을 띄워요 (입장 기록은 꺼도 남아요)', !discord.hasToken],
          ] as const).map(([key, title, desc, off]) => (
            <div key={key} className="mb-3 flex items-center justify-between gap-3 rounded border border-border p-3">
              <div>
                <div className="text-sm font-medium">{title}</div>
                <div className="text-xs text-muted-foreground">{desc}</div>
              </div>
              <button type="button" disabled={off} onClick={() => set(key, !draft[key])} aria-pressed={draft[key]} aria-label={title}
                className={`inline-flex h-7 w-14 shrink-0 items-center rounded-full transition-colors ${draft[key] ? 'bg-emerald-500' : 'bg-muted'} disabled:opacity-40`}>
                <span className={`h-5 w-5 rounded-full bg-background shadow transition-transform ${draft[key] ? 'translate-x-8' : 'translate-x-1'}`} />
              </button>
            </div>
          ))}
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
            <label className="block">
              <span className="mb-1 block text-xs text-muted-foreground">
                환영 채널 ID · 새로 들어온 사람에게 회원 등록 버튼
                {discord.memberIntent === false && <span className="text-amber-500"> · 입장 알림 꺼짐 (포털에서 Server Members Intent 를 켜 주세요)</span>}
              </span>
              <input type="text" inputMode="numeric" placeholder="숫자 ID" value={draft.welcomeChannel}
                onChange={(e) => set('welcomeChannel', e.target.value.trim())}
                className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-sm" />
            </label>
          </div>
        </section>
      )}

      {/* 첫 화면 모양 */}
      <section className="mb-4 rounded-md border border-border bg-card p-4">
        <h2 className="mb-1 flex items-center text-sm font-semibold">첫 화면 모양<Changed on={changed.start} /></h2>
        <p className="mb-3 text-xs text-muted-foreground">로그인하면 나오는 구역 고르기 화면 · PC 등 큰 화면에 적용 (휴대폰은 늘 앱 아이콘)</p>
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

      {/* 메뉴 권한 — 따로 화면 (메뉴·사람이 많아져 여기선 요약만) */}
      <Link href="/lolbugi/admin/settings/menus" className="mb-4 flex items-center gap-3 rounded-md border border-border bg-card p-4 hover:border-foreground/40">
        <ShieldCheck className="h-5 w-5 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">권한</span>
          <span className="block text-xs text-muted-foreground">권한을 만들어 사람을 넣고 메뉴별 읽기 · 쓰기 · 권한 {menuSummary.groups}개 (직접 만든 것 {menuSummary.custom}) · 숨긴 메뉴 {menuSummary.hidden}</span>
        </span>
        <ChevronRight className="h-4 w-4 text-muted-foreground" />
      </Link>

      {/* 티어 지정 권한 기간 */}
      <section className="mb-4 rounded-md border border-border bg-card p-4">
        <h2 className="mb-1 flex items-center text-sm font-semibold"><Medal className="mr-1.5 h-4 w-4" />티어 지정 권한 기간<Changed on={changed.tier} /></h2>
        <p className="mb-3 text-xs text-muted-foreground">핀볼로 뽑힌 10명이 내부 티어를 정할 수 있는 기간 · 달력 기준 (한국시간)</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {([['thisMonth', '이번 달', '권한 준 날 ~ 그달 말일'], ['nextMonth', '다음 달', '다음 달 1일 ~ 말일']] as const).map(([v, label, hint]) => (
            <button key={v} type="button" onClick={() => set('tierPeriod', v)} aria-pressed={draft.tierPeriod === v} className={toggleBtn(draft.tierPeriod === v)}>
              {label} <span className="ml-1 text-[11px] opacity-70">{hint}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">예: 12월에 권한을 주면 「이번 달」은 12월 31일까지, 「다음 달」은 1월 1일부터 1월 31일까지. 바꾸면 다음에 권한을 줄 때부터 적용됩니다.</p>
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

