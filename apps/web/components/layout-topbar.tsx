'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LogOut, MessageSquare, MoreHorizontal, SlidersHorizontal, Users } from 'lucide-react';
import { AreaTabs, forgetTabs } from '@/components/area-tabs';
import { BadgeDot, useFeedbackBadge } from '@/components/feedback-badge';
import { UserChip, useMe } from '@/components/user-chip';
import { opsItemsOf, usePendingCount } from '@/components/ops-dropdown';
import { PresenceButton, openPresence, usePresenceCount } from '@/components/presence-dock';
import { NotifyBell } from '@/components/notify-bell';
import type { MyMenus } from '@/lib/menus';

export type TopTab = { href: string; label: string; active: boolean };

// 구역마다 달랐던 머리말을 하나로 — 왼쪽 홈·구역 탭, 오른쪽 이름·관리·접속자·건의·설정·로그아웃 (2026-12-23 박태진)
// 구역 안 메뉴(tabs)는 넓은 화면(xl)에선 같은 줄, 그보다 좁으면 아랫줄. tabsOnMobile=false 면 휴대폰에선 아랫줄을 숨긴다(운영은 아래 고정 줄이 있음)
export function LayoutTopbar({ area, menus, tabs = [], tabsOnMobile = true, settingsHref = '/my', children }: {
  area?: 'scrim' | 'admin' | 'league';
  menus?: MyMenus;
  tabs?: TopTab[];
  tabsOnMobile?: boolean;
  settingsHref?: string;
  children?: ReactNode;
}) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const feedback = useFeedbackBadge();

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    forgetTabs();
    router.push('/login');
    router.refresh();
  };

  const ghost = (on: boolean) => `scrim-ghost relative hidden !px-2.5 !py-1.5 md:inline-flex ${on ? '!border-white/25 !text-white' : ''}`;

  return (
    <nav className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#07080d]/80 text-white backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2 sm:gap-3 sm:px-6 2xl:max-w-[1400px]">
        <AreaTabs area={area} menus={menus} />
        {tabs.length > 0 && <TabRow tabs={tabs} className="hidden min-w-0 flex-1 xl:flex" />}

        <div className="ml-auto flex min-w-0 items-center justify-end gap-1 sm:gap-1.5">
          <UserChip dark className="min-w-0" opsClassName="hidden md:block" />
          <PresenceButton className="hidden md:inline-flex" />
          {/* 알림함은 휴대폰에서도 바로 보이게 (2026-12-23 박태진) */}
          <NotifyBell className="[&>button]:text-white/70 [&>button:hover]:bg-white/10 [&>button:hover]:text-white" />
          <Link href="/feedback" className={ghost(pathname.startsWith('/feedback'))} title="건의사항" aria-label="건의사항">
            <MessageSquare className="h-3.5 w-3.5" />
            <BadgeDot n={feedback} />
          </Link>
          <Link href={settingsHref} className={ghost(pathname === settingsHref)} title="내 설정" aria-label="내 설정">
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </Link>
          <button type="button" onClick={logout} className={ghost(false)} title="로그아웃" aria-label="로그아웃">
            <LogOut className="h-3.5 w-3.5" />
          </button>
          <MoreMenu pathname={pathname} feedback={feedback} settingsHref={settingsHref} onLogout={logout} />
        </div>
      </div>

      {tabs.length > 0 && (
        <div className={`mx-auto max-w-6xl px-3 pb-2 sm:px-6 xl:hidden 2xl:max-w-[1400px] ${tabsOnMobile ? '' : 'hidden md:block'}`}>
          <TabRow tabs={tabs} className="flex" />
        </div>
      )}
      {children}
    </nav>
  );
}

/** 구역 안 메뉴 — 휴대폰에서 넘치면 옆으로 밀어 본다 */
function TabRow({ tabs, className }: { tabs: TopTab[]; className: string }) {
  return (
    <div className={`${className} items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}>
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? 'page' : undefined}
          className={`flex h-10 flex-1 shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-3 text-sm transition-colors md:h-9 md:flex-none ${
            t.active ? 'bg-white/10 font-semibold text-white' : 'text-white/65 hover:text-white'}`}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}

/** 휴대폰 — 관리·접속자·건의사항·내 설정·로그아웃을 「더보기」 하나로 */
function MoreMenu({ pathname, feedback, settingsHref, onLogout }: { pathname: string; feedback: number; settingsHref: string; onLogout: () => void }) {
  const me = useMe();
  const ops = opsItemsOf(me?.role);
  const pending = usePendingCount(ops.length > 0);
  const online = usePresenceCount();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const item = (on: boolean) => `flex w-full items-center gap-2 px-3 py-3 text-sm hover:bg-white/[0.06] ${on ? 'font-semibold text-white' : 'text-white/70 hover:text-white'}`;
  const num = (n: number, red = false) => n > 0 && (
    <span className={`rounded px-1.5 text-xs font-bold ${red ? 'bg-red-500 text-white' : 'bg-white text-black'}`}>{n}</span>
  );

  return (
    <div ref={box} className="relative md:hidden">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="더보기"
        className={`scrim-ghost relative !h-9 !w-9 !p-0 ${open ? '!text-white' : ''}`}>
        <MoreHorizontal className="h-5 w-5" />
        <BadgeDot n={feedback + pending} />
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-1.5 w-52 overflow-hidden rounded-lg border border-white/10 bg-[#111318] py-1 text-white shadow-xl">
          {ops.map((o) => (
            <Link key={o.href} href={o.href} className={item(pathname.startsWith(o.href))}>
              <o.Icon className="h-4 w-4" />
              <span className="flex-1">{o.label}</span>
              {o.href.endsWith('access-requests') && num(pending)}
            </Link>
          ))}
          {online != null && (
            <button type="button" onClick={() => { setOpen(false); openPresence(); }} className={item(false)}>
              <Users className="h-4 w-4" />
              <span className="flex-1 text-left">접속자</span>
              <span className="flex items-center gap-1 text-xs tabular-nums text-white/70"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />{online}</span>
            </button>
          )}
          <div className={ops.length || online != null ? 'border-t border-white/10' : ''}>
            <Link href="/feedback" className={item(pathname.startsWith('/feedback'))}>
              <MessageSquare className="h-4 w-4" />
              <span className="flex-1">건의사항</span>
              {num(feedback, true)}
            </Link>
            <Link href={settingsHref} className={item(pathname === settingsHref)}>
              <SlidersHorizontal className="h-4 w-4" />
              <span className="flex-1">내 설정</span>
            </Link>
          </div>
          <button type="button" onClick={onLogout} className={`${item(false)} border-t border-white/10`}>
            <LogOut className="h-4 w-4" /> 로그아웃
          </button>
        </div>
      )}
    </div>
  );
}
