'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, MessageSquare } from 'lucide-react';
import { AreaTabs, forgetTabs } from '@/components/area-tabs';
import { FeedbackBadge } from '@/components/feedback-badge';
import { UserChip } from '@/components/user-chip';
import { SCRIM_MENUS, type MyMenus } from '@/lib/menus';

// 내전 전용 머리말 — 방송 화면에 그대로 나가므로 운영 메뉴(회비·장부·회원정보)는 펼쳐 두지 않고 탭으로만 잇는다
// 설정 → 메뉴에서 비활성화했거나 미리보기 대상이 아닌 메뉴는 뺀다
export default function ScrimNav({ menus }: { menus: MyMenus }) {
  const TABS = SCRIM_MENUS.filter((t) => (menus[t.key] ?? 'PUBLIC') !== 'HIDDEN');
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
        <UserChip dark opsAlign="left" className="!px-0 text-[13px] md:!hidden" />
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
        <AreaTabs area="scrim" menus={menus} />
        <div className="flex min-w-0 items-center justify-end gap-1.5">
          <UserChip dark className="!hidden md:!inline-flex" />
          <Link href="/feedback" className="scrim-ghost relative !px-2.5 !py-1.5" title="건의사항" aria-label="건의사항">
            <MessageSquare className="h-3.5 w-3.5" />
            <FeedbackBadge />
          </Link>
          <button type="button" onClick={handleLogout} className="scrim-ghost !px-2.5 !py-1.5" title="로그아웃" aria-label="로그아웃">
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </nav>
  );
}
