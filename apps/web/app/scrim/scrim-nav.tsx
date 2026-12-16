'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { AreaTabs, forgetTabs } from '@/components/area-tabs';

// 내전 전용 머리말 — 방송 화면에 그대로 나가므로 운영 메뉴(회비·장부·회원정보)는 펼쳐 두지 않고 탭으로만 잇는다
const TABS = [
  { href: '/scrim', label: '팀 짜기' },
  { href: '/scrim/stats', label: '통계' },
  { href: '/scrim/captain', label: '팀장 뽑기' },
  { href: '/scrim/pinball', label: '핀볼' },
  { href: '/scrim/ladder', label: '사다리' },
];

export default function ScrimNav() {
  const pathname = usePathname();
  const router = useRouter();

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    forgetTabs();
    router.push('/login');
    router.refresh();
  };

  return (
    <nav className="sticky top-0 z-20 border-b border-white/[0.06] bg-[#07080d]/70 backdrop-blur-xl">
      {/* 넓은 화면: 메뉴 · 탭 · 로그아웃 한 줄 / 휴대폰: 탭 줄 아래에 메뉴 줄 */}
      <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-6 2xl:max-w-[1400px]">
        <span className="whitespace-nowrap text-[15px] font-black tracking-tight text-white md:hidden">롤부기</span>
        <div className="order-last col-span-3 flex items-center md:order-none md:col-span-1">
          {TABS.map((t) => {
            const active = t.href === '/scrim' ? pathname === '/scrim' : pathname.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active ? 'page' : undefined}
                className={`flex h-10 flex-1 items-center justify-center whitespace-nowrap rounded-lg px-3 text-sm transition-colors md:h-9 md:flex-none ${
                  active ? 'bg-white/10 font-semibold text-white' : 'text-white/65 hover:text-white'
                }`}
              >
                {t.label}
              </Link>
            );
          })}
        </div>
        <AreaTabs area="scrim" />
        <div className="flex justify-end">
          <button type="button" onClick={handleLogout} className="scrim-ghost !px-2.5 !py-1.5" title="로그아웃" aria-label="로그아웃">
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </nav>
  );
}
