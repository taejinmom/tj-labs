'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, MessageSquare } from 'lucide-react';
import { AreaTabs, forgetTabs } from '@/components/area-tabs';
import { FeedbackBadge } from '@/components/feedback-badge';
import { UserChip } from '@/components/user-chip';
import { useLeague } from './store';
import { LEAGUE_MENUS, visible, type MyMenus } from '@/lib/menus';

// 내전 머리말과 같은 모양 — 메뉴 · 탭 · 로그아웃 한 줄, 아래에 고른 리그와 저장 상태

const SAVE_TEXT = { saved: '저장됨', dirty: '저장 대기', saving: '저장 중…', error: '저장 실패 — 다음 조작 때 다시 저장' } as const;

export default function LeagueNav({ menus }: { menus: MyMenus }) {
  const TABS = LEAGUE_MENUS.filter((t) => visible(menus, t.key)); // 설정 → 메뉴에서 막힌 리그 메뉴는 뺀다
  const pathname = usePathname();
  const router = useRouter();
  const { list, id, select, save } = useLeague();

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    forgetTabs();
    router.push('/login');
    router.refresh();
  };

  return (
    <nav className="sticky top-0 z-20 border-b border-white/[0.06] bg-[#07080d]/70 backdrop-blur-xl">
      <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-6 2xl:max-w-[1400px]">
        <UserChip dark opsAlign="left" className="!px-0 text-[13px] md:!hidden" />
        <div className="order-last col-span-3 flex items-center md:order-none md:col-span-1">
          {TABS.map((t) => {
            const active = t.href === '/league' ? pathname === '/league' : pathname.startsWith(t.href);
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
        <AreaTabs area="league" menus={menus} />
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
      {list && list.length > 0 && (
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 pb-2 text-xs text-white/55 sm:px-6 2xl:max-w-[1400px]">
          <span>시험 중 · 관리자만 보임</span>
          <span className="text-white/20">|</span>
          <select
            value={id ?? ''}
            onChange={(e) => select(e.target.value ? Number(e.target.value) : null)}
            className="scrim-input !h-8 !w-auto !py-0 text-xs"
            aria-label="리그 고르기"
          >
            {list.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          {id != null && <span className={save === 'error' ? 'text-red-400' : ''}>{SAVE_TEXT[save]}</span>}
        </div>
      )}
    </nav>
  );
}
