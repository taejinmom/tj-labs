'use client';

import { usePathname } from 'next/navigation';
import { LayoutTopbar } from '@/components/layout-topbar';
import { useLeague } from './store';
import { LEAGUE_MENUS, visible, type MyMenus } from '@/lib/menus';

// 내전 머리말과 같은 모양 — 메뉴 · 탭 · 로그아웃 한 줄, 아래에 고른 리그와 저장 상태

const SAVE_TEXT = { saved: '저장됨', dirty: '저장 대기', saving: '저장 중…', error: '저장 실패 — 다음 조작 때 다시 저장' } as const;

export default function LeagueNav({ menus }: { menus: MyMenus }) {
  const pathname = usePathname() ?? '';
  const { list, id, select, save } = useLeague();
  const tabs = LEAGUE_MENUS.filter((t) => visible(menus, t.key)).map((t) => ({ // 설정 → 메뉴에서 막힌 리그 메뉴는 뺀다
    href: t.href,
    label: t.label,
    active: t.href === '/league' ? pathname === '/league' : pathname.startsWith(t.href),
  }));

  // 모양은 모든 구역 공통 머리말을 쓰고, 리그 고르기 줄만 아래에 붙인다 (2026-12-23 박태진)
  return (
    <LayoutTopbar area="league" menus={menus} tabs={tabs}>
      {list && list.length > 0 && (
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 pb-2 text-xs text-white/55 sm:px-6 2xl:max-w-[1400px]">
          <span className="shrink-0">시험 중 · 관리자만 보임</span>
          <span className="text-white/20">|</span>
          <select
            value={id ?? ''}
            onChange={(e) => select(e.target.value ? Number(e.target.value) : null)}
            className="scrim-input !h-8 !w-auto min-w-0 !py-0 text-xs"
            aria-label="리그 고르기"
          >
            {list.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          {id != null && <span className={`truncate ${save === 'error' ? 'text-red-400' : ''}`}>{SAVE_TEXT[save]}</span>}
        </div>
      )}
    </LayoutTopbar>
  );
}
