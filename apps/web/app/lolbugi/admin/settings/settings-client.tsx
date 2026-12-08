'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Save, Users, Wallet, Trophy, Swords, BookOpen, BarChart3,
  Eye, EyeOff, EyeClosed, LayoutGrid, LineChart, Sparkles, SquareDashed,
} from 'lucide-react';

type MenuStatus = 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
type MenuVisibility = Record<string, MenuStatus>;

type MenuItem = {
  key: string;
  label: string;
  description: string;
  Icon: typeof Users;
  accent: string;
};

const MENUS: MenuItem[] = [
  { key: 'members', label: '회원 관리',    description: '멤버 등록/수정/삭제',      Icon: Users,     accent: 'text-sky-400' },
  { key: 'fees',    label: '회비 관리',    description: '분기별 회비 납부',         Icon: Wallet,    accent: 'text-emerald-400' },
  { key: 'events',  label: '이벤트',       description: '토너먼트/리그전 참가비',   Icon: Trophy,    accent: 'text-amber-400' },
  { key: 'scrim',   label: '내전 팀 짜기', description: '티어 기반 밸런싱',         Icon: Swords,    accent: 'text-rose-400' },
  { key: 'stats',   label: '내전 통계',    description: '딥롤 수집 · 체감 티어',    Icon: BarChart3, accent: 'text-purple-400' },
  { key: 'ledger',  label: '장부',         description: '수입 · 지출 · 잔액',       Icon: BookOpen,  accent: 'text-purple-300' },
];

const STATUS_META: Record<MenuStatus, { label: string; desc: string; Icon: typeof Eye; color: string; activeCls: string }> = {
  PUBLIC: {
    label: '활성화',
    desc: '모든 Admin이 메뉴를 봄',
    Icon: Eye,
    color: 'text-emerald-400',
    activeCls: 'border-emerald-400 bg-emerald-400/15 text-emerald-400',
  },
  PREVIEW: {
    label: '미리보기',
    desc: 'SUPER만 메뉴를 봄 (개발 중/테스트)',
    Icon: EyeOff,
    color: 'text-amber-400',
    activeCls: 'border-amber-400 bg-amber-400/15 text-amber-400',
  },
  HIDDEN: {
    label: '비활성화',
    desc: '아무도 메뉴를 못 봄',
    Icon: EyeClosed,
    color: 'text-rose-400',
    activeCls: 'border-rose-400 bg-rose-400/15 text-rose-400',
  },
};

const STATUSES: MenuStatus[] = ['PUBLIC', 'PREVIEW', 'HIDDEN'];

type HomeLayoutKey = 'current' | 'a' | 'b' | 'c';
const LAYOUT_OPTIONS: { key: HomeLayoutKey; label: string; desc: string; Icon: typeof LayoutGrid }[] = [
  { key: 'current', label: '기본',       desc: '좌 메뉴 · 우 최근 활동', Icon: SquareDashed },
  { key: 'a',       label: '대시보드',    desc: '지표 + 2×2 요약 카드',   Icon: LayoutGrid },
  { key: 'b',       label: '차트 중심',   desc: '월별 수입/지출 bar',     Icon: LineChart },
  { key: 'c',       label: '히어로',      desc: '환영 + To-Do/대기/완료', Icon: Sparkles },
];

export default function SettingsClient({
  initial,
  initialLayout,
}: {
  initial: MenuVisibility;
  initialLayout: string;
}) {
  const router = useRouter();
  const [vis, setVis] = useState<MenuVisibility>(initial);
  const [layout, setLayout] = useState<HomeLayoutKey>(
    (LAYOUT_OPTIONS.find((o) => o.key === initialLayout)?.key ?? 'current') as HomeLayoutKey,
  );
  const [layoutDirty, setLayoutDirty] = useState(false);
  const [layoutSaving, setLayoutSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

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
      toast.success('저장 완료');
      setDirty(false);
      router.refresh();
    } catch (err) {
      toast.error('저장 실패', { description: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setVis(initial);
    setDirty(false);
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
      toast.success('홈 레이아웃 저장됨');
      setLayoutDirty(false);
      router.refresh();
    } catch (err) {
      toast.error('저장 실패', { description: (err as Error).message });
    } finally {
      setLayoutSaving(false);
    }
  };

  return (
    <>
      {/* 홈 레이아웃 (테마) */}
      <section className="mb-4 rounded-md border border-border bg-card p-4">
        <h2 className="mb-1 text-sm font-semibold">홈 레이아웃 (테마)</h2>
        <p className="mb-3 text-[11px] text-muted-foreground">
          /lolbugi/admin 첫 화면에 표시될 레이아웃 · 모든 Admin에게 적용
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {LAYOUT_OPTIONS.map((opt) => {
            const active = layout === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => { setLayout(opt.key); setLayoutDirty(opt.key !== initialLayout); }}
                className={
                  active
                    ? 'flex flex-col items-start gap-1.5 rounded-md border-2 border-[var(--legacy-accent)] bg-[var(--legacy-accent)]/10 p-3 text-left'
                    : 'flex flex-col items-start gap-1.5 rounded-md border border-border p-3 text-left hover:border-foreground/40'
                }
              >
                <div className="flex items-center gap-1.5">
                  <opt.Icon className={`h-4 w-4 ${active ? 'text-[var(--legacy-accent)]' : 'text-muted-foreground'}`} />
                  <span className="text-sm font-semibold">{opt.label}</span>
                </div>
                <div className="text-[11px] text-muted-foreground">{opt.desc}</div>
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={saveLayout}
            disabled={!layoutDirty || layoutSaving}
            className="btn-primary disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" />
            {layoutSaving ? '저장 중...' : '레이아웃 저장'}
          </button>
          {layoutDirty && (
            <button
              type="button"
              onClick={() => { setLayout((LAYOUT_OPTIONS.find((o) => o.key === initialLayout)?.key ?? 'current') as HomeLayoutKey); setLayoutDirty(false); }}
              className="btn-ghost"
            >
              되돌리기
            </button>
          )}
          {layoutDirty && <span className="text-xs text-amber-400">변경사항 저장 안 됨</span>}
        </div>
      </section>

      <section className="rounded-md border border-border bg-card p-4">
        <h2 className="mb-1 text-sm font-semibold">메뉴 상태</h2>
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
          <span><b className="text-emerald-400">활성화</b>: 모든 Admin</span>
          <span><b className="text-amber-400">미리보기</b>: SUPER만</span>
          <span><b className="text-rose-400">비활성화</b>: 아무도 못 봄</span>
        </div>

        <ul className="divide-y divide-border">
          {MENUS.map((m) => {
            const cur: MenuStatus = (vis[m.key] as MenuStatus) ?? 'PUBLIC';
            return (
              <li key={m.key} className="flex flex-wrap items-center gap-3 py-3">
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
                            ? `inline-flex items-center gap-1 border-r border-border px-2.5 py-1.5 text-xs font-semibold last:border-r-0 ${meta.activeCls.replace('border-', 'border-')}`
                            : `inline-flex items-center gap-1 border-r border-border px-2.5 py-1.5 text-xs text-muted-foreground last:border-r-0 hover:bg-accent hover:text-foreground`
                        }
                        title={meta.desc}
                      >
                        <meta.Icon className="h-3.5 w-3.5" />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={!dirty || saving}
          className="btn-primary disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? '저장 중...' : '저장'}
        </button>
        {dirty && (
          <button type="button" onClick={handleReset} className="btn-ghost">
            되돌리기
          </button>
        )}
        {dirty && (
          <span className="text-xs text-amber-400">변경사항 저장 안 됨</span>
        )}
      </div>
    </>
  );
}
