'use client';

import Link from 'next/link';
import { FeedbackBadge } from '@/components/feedback-badge';
import { AreaTabs, forgetTabs } from '@/components/area-tabs';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { LayoutDashboard, Shield, Inbox, LogOut, ScrollText, Settings as SettingsIcon, ClipboardList, Trash2, ChevronDown, Wrench, MoreHorizontal, Users, Wallet, CalendarDays, BookOpen, SlidersHorizontal, MessageSquare } from 'lucide-react';

type Me = { username: string; name: string | null; role: string } | null;

export default function AdminNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const isHome = pathname === '/lolbugi/admin';
  const isSuper = me?.role === 'SUPER';
  // 운영자도 가입 요청은 처리한다 — 관리 메뉴에 「가입 요청」만 (2026-12-23 박태진)
  const isOps = isSuper || me?.role === 'ADMIN';

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.user) setMe(data.user);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  useEffect(() => {
    if (!isOps) return;
    let cancelled = false;
    fetch('/api/access-requests/count-pending')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (typeof data?.count === 'number') setPendingCount(data.count);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOps, pathname]);

  // 설정에서 비활성화했거나 미리보기 대상이 아닌 메뉴는 여기서도 숨긴다
  const [vis, setVis] = useState<Record<string, string>>({});
  useEffect(() => {
    fetch('/api/settings/my-menus').then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setVis(d); }).catch(() => {});
  }, []);
  const menus = MENUS.filter((m) => vis[m.key] !== 'HIDDEN');

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    forgetTabs();
    router.push('/login');
    router.refresh();
  };

  return (
    <>
    <nav className="sticky top-0 z-10 border-b border-border/70 bg-background/80 backdrop-blur-md">
      <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-x-3 px-3 py-2 text-sm sm:px-6 2xl:max-w-[1400px]">
        {/* 왼쪽: 메뉴 — 홈은 가운데 탭의 홈 아이콘 하나만 (2026-12-22 박태진) */}
        <div className="flex min-w-0 items-center gap-2">
        {/* 관리 메뉴 — 넓은 화면은 위, 휴대폰은 아래 고정 줄 */}
        <div className="hidden items-center gap-0.5 md:flex">
          {menus.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              aria-current={pathname.startsWith(m.href) ? 'page' : undefined}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors ${
                pathname.startsWith(m.href) ? 'bg-accent font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {m.label}
            </Link>
          ))}
        </div>
        <span className="min-w-0 truncate text-base font-semibold md:hidden">
          {isHome ? '롤부기' : <Crumb pathname={pathname} />}
        </span>

        </div>

        {/* 가운데: 내전 | 운영 */}
        <AreaTabs area="admin" />

        {/* 오른쪽 */}
        <div className="flex items-center justify-end gap-2">
          {/* SUPER 전용 메뉴 — 버튼 다섯 개 대신 「관리」 메뉴 하나로 */}
          {isOps && (
            <>
              <div className="hidden md:block"><OpsMenu superOnly={isSuper} pathname={pathname} pendingCount={pendingCount} /></div>
              <div className="hidden h-5 w-px bg-border md:block" />
            </>
          )}

          {/* 사용자 */}
          {me && (
            <>
              <span className="hidden whitespace-nowrap text-xs text-muted-foreground lg:inline">
                {me.name ?? me.username}
                {isSuper && (
                  <span className="ml-1.5 rounded bg-primary/15 px-1.5 py-0.5 text-xs font-semibold text-primary">
                    SUPER
                  </span>
                )}
              </span>
              <Link
                href="/feedback"
                className={`relative hidden h-8 items-center rounded-md border px-2.5 transition-colors md:inline-flex hover:bg-accent ${
                  pathname.startsWith('/feedback') ? 'border-foreground/30 text-foreground' : 'border-border text-muted-foreground'}`}
                title="건의사항"
                aria-label="건의사항"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <FeedbackBadge />
              </Link>
              <Link
                href="/lolbugi/admin/my"
                className={`hidden h-8 items-center rounded-md border px-2.5 transition-colors md:inline-flex hover:bg-accent ${
                  pathname.startsWith('/lolbugi/admin/my') ? 'border-foreground/30 text-foreground' : 'border-border text-muted-foreground'}`}
                title="내 설정"
                aria-label="내 설정"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="hidden h-8 items-center gap-1 rounded-md border border-border px-2.5 text-xs text-muted-foreground transition-colors hover:bg-destructive/10 md:inline-flex hover:text-destructive"
                title="로그아웃"
                aria-label="로그아웃"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
              {/* 휴대폰: 나머지는 「더보기」 하나로 */}
              <div className="md:hidden"><OpsMenu more ops={isOps} superOnly={isSuper} pathname={pathname} pendingCount={pendingCount} onLogout={handleLogout} /></div>
            </>
          )}
        </div>
      </div>
    </nav>

    <nav
      aria-label="관리 메뉴"
      className="fixed inset-x-0 bottom-0 z-20 flex border-t border-border bg-background/95 backdrop-blur-md md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {[{ key: 'home', href: '/lolbugi/admin', label: '요약', Icon: LayoutDashboard }, ...menus].map((m) => {
        const active = m.key === 'home' ? isHome : pathname.startsWith(m.href);
        return (
          <Link
            key={m.href}
            href={m.href}
            aria-current={active ? 'page' : undefined}
            className={`flex min-h-[3.5rem] flex-1 flex-col items-center justify-center gap-1 text-xs ${active ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}
          >
            <m.Icon className="h-5 w-5" />
            {m.label}
          </Link>
        );
      })}
    </nav>
    </>
  );
}

const MENUS = [
  { key: 'members', href: '/lolbugi/admin/members', label: '회원', Icon: Users },
  { key: 'fees', href: '/lolbugi/admin/fees', label: '회비', Icon: Wallet },
  { key: 'events', href: '/lolbugi/admin/events', label: '행사', Icon: CalendarDays },
  { key: 'ledger', href: '/lolbugi/admin/ledger', label: '장부', Icon: BookOpen },
];

function Crumb({ pathname }: { pathname: string }) {
  const parts = pathname.replace(/^\/lolbugi\/admin\/?/, '').split('/').filter(Boolean);
  if (parts.length === 0) return null;

  const section = parts[0];
  const sectionLabel = ({
    members: '회원',
    fees: '회비',
    events: '행사',
    ledger: '장부',
    admins: '계정',
    'access-requests': '가입 요청',
    trash: '삭제된 항목',
    logs: '실시간 로그',
    settings: '설정',
    audit: '활동 기록',
    my: '내 설정',
  } as Record<string, string>)[section] ?? section;

  const sub = parts[1];
  const subLabel = sub === 'new' ? '신규' : sub ? (section === 'events' ? '상세' : '수정') : null;

  return (
    <>
      <Link href={`/lolbugi/admin/${section}`} className="hover:text-foreground">
        {sectionLabel}
      </Link>
      {subLabel && (
        <>
          <span className="mx-1 opacity-50">/</span>
          <span>{subLabel}</span>
        </>
      )}
    </>
  );
}

const OPS = [
  { href: '/lolbugi/admin/access-requests', label: '가입 요청', Icon: Inbox },
  { href: '/lolbugi/admin/admins', label: '계정 · 권한', Icon: Shield }, // 관리자뿐 아니라 일반 사용자(USER)까지 — 2026-12-22 박태진
  { href: '/lolbugi/admin/audit', label: '활동 기록', Icon: ClipboardList },
  { href: '/lolbugi/admin/trash', label: '삭제된 항목', Icon: Trash2 },
  { href: '/lolbugi/admin/logs', label: '실시간 로그', Icon: ScrollText },
  { href: '/lolbugi/admin/settings', label: '설정', Icon: SettingsIcon },
];

function OpsMenu({ pathname, pendingCount, more = false, ops = true, superOnly = true, onLogout }: { pathname: string; pendingCount: number; more?: boolean; ops?: boolean; superOnly?: boolean; onLogout?: () => void }) {
  const items = superOnly ? OPS : OPS.filter((o) => o.href.endsWith('access-requests'));
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const active = items.some((o) => pathname.startsWith(o.href));

  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={more ? '더보기' : undefined}
        className={`relative inline-flex ${more ? 'h-10 w-10 justify-center' : 'h-8'} items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors hover:bg-accent hover:text-accent-foreground ${
          active || open ? 'border-foreground/30 text-foreground' : 'border-border text-muted-foreground'}`}
      >
        {more ? <MoreHorizontal className="h-5 w-5 shrink-0" /> : (
          <>
            <Wrench className="h-3.5 w-3.5" />
            <span className="whitespace-nowrap">관리</span>
            <ChevronDown className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} />
          </>
        )}
        {pendingCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-foreground px-1 text-xs font-semibold text-background">
            {pendingCount}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1.5 w-44 overflow-hidden rounded-lg border border-border bg-popover py-1 text-popover-foreground shadow-xl">
          {[...(ops ? items : []), ...(more ? [{ href: '/feedback', label: '건의사항', Icon: MessageSquare }, { href: '/lolbugi/admin/my', label: '내 설정', Icon: SlidersHorizontal }] : [])].map((o) => (
            <Link
              key={o.href}
              href={o.href}
              className={`flex items-center gap-2 px-3 ${more ? 'py-3' : 'py-2'} text-sm hover:bg-accent ${pathname.startsWith(o.href) ? 'font-semibold' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <o.Icon className="h-4 w-4" />
              <span className="flex-1">{o.label}</span>
              {o.href.endsWith('access-requests') && pendingCount > 0 && (
                <span className="rounded bg-foreground px-1.5 text-xs font-bold text-background">{pendingCount}</span>
              )}
            </Link>
          ))}
          {onLogout && (
            <button type="button" onClick={onLogout} className="flex w-full items-center gap-2 border-t border-border px-3 py-3 text-sm text-muted-foreground hover:bg-accent">
              <LogOut className="h-4 w-4" /> 로그아웃
            </button>
          )}
        </div>
      )}
    </div>
  );
}
