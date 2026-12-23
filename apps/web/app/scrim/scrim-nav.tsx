'use client';

import { usePathname } from 'next/navigation';
import { LayoutTopbar } from '@/components/layout-topbar';
import { SCRIM_MENUS, type MyMenus } from '@/lib/menus';

// 내전 전용 머리말 — 방송 화면에 그대로 나가므로 운영 메뉴(회비·장부·회원정보)는 펼쳐 두지 않고 탭으로만 잇는다
// 설정 → 메뉴에서 비활성화했거나 미리보기 대상이 아닌 메뉴는 뺀다
export default function ScrimNav({ menus }: { menus: MyMenus }) {
  const pathname = usePathname() ?? '';
  const tabs = SCRIM_MENUS.filter((t) => (menus[t.key] ?? 'PUBLIC') !== 'HIDDEN').map((t) => ({
    href: t.href,
    label: t.label,
    active: t.href === '/scrim' ? pathname === '/scrim' : pathname.startsWith(t.href),
  }));
  // 모양은 모든 구역 공통 머리말을 쓴다 (2026-12-23 박태진)
  return <LayoutTopbar area="scrim" menus={menus} tabs={tabs} />;
}
