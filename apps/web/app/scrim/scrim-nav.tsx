'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Swords, Settings2 } from 'lucide-react';

// 내전 전용 머리말 — 방송 화면에 그대로 나가므로 관리 메뉴(회비·장부·회원정보)는 두지 않는다
const TABS = [
  { href: '/scrim', label: '팀 짜기' },
  { href: '/scrim/stats', label: '통계' },
  { href: '/scrim/ladder', label: '사다리' },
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
    <nav className="sticky top-0 z-20 border-b border-white/[0.06] bg-[#07080d]/70 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center 2xl:max-w-[1400px] gap-2 px-3 py-2.5 sm:gap-5 sm:px-6 sm:py-3">
        <Link href="/scrim" className="group flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 ring-1 ring-inset ring-white/15 transition-transform group-hover:rotate-6">
            <Swords className="h-4 w-4 text-white" />
          </span>
          <span className="hidden whitespace-nowrap text-[15px] font-black sm:inline tracking-tight text-white">
            롤부기 <span className="text-white/50">내전</span>
          </span>
        </Link>

        <div className="flex min-w-0 items-center rounded-xl bg-white/[0.04] p-1 sm:gap-1 ring-1 ring-inset ring-white/[0.06]">
          {TABS.map((t) => {
            const active = t.href === '/scrim' ? pathname === '/scrim' : pathname.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                className={`whitespace-nowrap rounded-lg px-2.5 py-2 text-sm transition-all sm:px-3.5 sm:text-sm ${
                  active
                    ? 'bg-white/10 font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.1)]'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                {t.label}
              </Link>
            );
          })}
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <Link href="/lolbugi/admin" className="scrim-ghost !py-1.5 text-xs" title="운영 관리 페이지로">
            <Settings2 className="hidden h-3.5 w-3.5 sm:block" />
            관리
          </Link>
          <button type="button" onClick={handleLogout} className="scrim-ghost hidden !px-2 !py-1.5 sm:inline-flex" title="로그아웃" aria-label="로그아웃">
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </nav>
  );
}
