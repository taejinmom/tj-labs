'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LayoutDashboard, Users, Wallet, CalendarDays, BookOpen } from 'lucide-react';
import { LayoutTopbar } from '@/components/layout-topbar';

// 머리말은 모든 구역 공통 — 관리 메뉴는 이름 옆 「관리」, 휴대폰은 「더보기」 안에 (2026-12-23 박태진)
// 휴대폰은 구역 안 메뉴가 아래 고정 줄과 겹쳐 위 줄은 숨기고 아래 고정 줄만 쓴다
export default function AdminNav() {
  const pathname = usePathname() ?? '';
  const isHome = pathname === '/lolbugi/admin';

  // 설정에서 비활성화했거나 미리보기 대상이 아닌 메뉴는 여기서도 숨긴다
  const [vis, setVis] = useState<Record<string, string>>({});
  useEffect(() => {
    fetch('/api/settings/my-menus').then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setVis(d); }).catch(() => {});
  }, []);
  const menus = MENUS.filter((m) => vis[m.key] !== 'HIDDEN');

  return (
    <>
    <LayoutTopbar
      area="admin"
      tabs={menus.map((m) => ({ href: m.href, label: m.label, active: pathname.startsWith(m.href) }))}
      tabsOnMobile={false}
      settingsHref="/lolbugi/admin/my"
    />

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
