'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Swords, Settings2 } from 'lucide-react';

// 내전 전용 머리말 — 방송 화면에 그대로 나가므로 관리 메뉴(회비·장부·회원정보)는 두지 않는다
const TABS = [
  { href: '/scrim', label: '팀 짜기' },
  { href: '/scrim/stats', label: '랭킹 · 통계' },
];

export default function ScrimNav() {
  const pathname = usePathname();
  const router = useRouter();

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  return (
    <nav className="sticky top-0 z-10 border-b border-border/70 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-2.5">
        <Link href="/scrim" className="flex items-center gap-2 font-semibold tracking-tight">
          <Swords className="h-5 w-5 text-rose-400" />
          <span>롤부기 내전</span>
        </Link>

        <div className="flex items-center gap-1">
          {TABS.map((t) => {
            const active = t.href === '/scrim' ? pathname === '/scrim' : pathname.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                  active ? 'bg-accent font-medium text-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t.label}
              </Link>
            );
          })}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <Link
            href="/lolbugi/admin"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            title="운영 관리 페이지로"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>관리</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex h-8 items-center rounded-md border border-border px-2.5 text-xs text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
            title="로그아웃"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </nav>
  );
}
