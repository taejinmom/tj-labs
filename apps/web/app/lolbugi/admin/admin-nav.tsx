'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Home, Shield, Inbox, LogOut, ScrollText, Settings as SettingsIcon, ClipboardList, Swords, ChevronDown, Wrench } from 'lucide-react';

type Me = { username: string; name: string | null; role: string } | null;

export default function AdminNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const isHome = pathname === '/lolbugi/admin';
  const isSuper = me?.role === 'SUPER';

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
    if (!isSuper) return;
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
  }, [isSuper, pathname]);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  return (
    <nav className="sticky top-0 z-10 border-b border-border/70 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2.5 text-sm">
        {/* 왼쪽: 홈 + breadcrumb */}
        <Link
          href="/lolbugi/admin"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border transition-colors hover:bg-accent hover:text-accent-foreground"
          title="홈"
        >
          <Home className="h-4 w-4" />
        </Link>
        {!isHome && (
          <span className="text-xs text-muted-foreground">
            <Link href="/lolbugi/admin" className="hover:text-foreground">
              롤부기
            </Link>
            <span className="mx-1 opacity-50">/</span>
            <Crumb pathname={pathname} />
          </span>
        )}

        {/* 오른쪽 */}
        <div className="ml-auto flex items-center gap-2">
          {/* 내전은 별도 화면(방송용) — 관리 메뉴와 섞지 않고 바로가기만 둔다 */}
          <Link
            href="/scrim"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            title="내전 화면으로"
          >
            <Swords className="h-3.5 w-3.5" />
            <span>내전</span>
          </Link>
          {/* SUPER 전용 메뉴 — 버튼 다섯 개 대신 「운영」 메뉴 하나로 */}
          {isSuper && (
            <>
              <OpsMenu pathname={pathname} pendingCount={pendingCount} />
              <div className="h-5 w-px bg-border" />
            </>
          )}

          {/* 사용자 */}
          {me && (
            <>
              <span className="text-xs text-muted-foreground">
                {me.name ?? me.username}
                {isSuper && (
                  <span className="ml-1.5 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    SUPER
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-xs text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                title="로그아웃"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}

function Crumb({ pathname }: { pathname: string }) {
  const parts = pathname.replace(/^\/lolbugi\/admin\/?/, '').split('/').filter(Boolean);
  if (parts.length === 0) return null;

  const section = parts[0];
  const sectionLabel = ({
    members: '회원 관리',
    fees: '회비 관리',
    events: '이벤트 회비',
    ledger: '장부',
    admins: '관리자',
    'access-requests': '접근 요청',
    logs: '실시간 로그',
    settings: '설정',
    audit: '활동 기록',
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
  { href: '/lolbugi/admin/admins', label: '관리자', Icon: Shield },
  { href: '/lolbugi/admin/access-requests', label: '접근 요청', Icon: Inbox },
  { href: '/lolbugi/admin/audit', label: '활동 기록', Icon: ClipboardList },
  { href: '/lolbugi/admin/logs', label: '실시간 로그', Icon: ScrollText },
  { href: '/lolbugi/admin/settings', label: '설정', Icon: SettingsIcon },
];

function OpsMenu({ pathname, pendingCount }: { pathname: string; pendingCount: number }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const active = OPS.some((o) => pathname.startsWith(o.href));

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
        className={`relative inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors hover:bg-accent hover:text-accent-foreground ${
          active || open ? 'border-foreground/30 text-foreground' : 'border-border text-muted-foreground'}`}
      >
        <Wrench className="h-3.5 w-3.5" />
        <span>운영</span>
        <ChevronDown className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} />
        {pendingCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-foreground px-1 text-[10px] font-semibold text-background">
            {pendingCount}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1.5 w-44 overflow-hidden rounded-lg border border-border bg-popover py-1 text-popover-foreground shadow-xl">
          {OPS.map((o) => (
            <Link
              key={o.href}
              href={o.href}
              className={`flex items-center gap-2 px-3 py-2 text-sm hover:bg-accent ${pathname.startsWith(o.href) ? 'font-semibold' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <o.Icon className="h-4 w-4" />
              <span className="flex-1">{o.label}</span>
              {o.href.endsWith('access-requests') && pendingCount > 0 && (
                <span className="rounded bg-foreground px-1.5 text-[10px] font-bold text-background">{pendingCount}</span>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
