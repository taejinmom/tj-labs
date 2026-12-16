import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';

import { SCRIM_MENUS, visible, type MyMenus } from '@/lib/menus';

export { visible };

/** 이 계정에게 보이는 메뉴 (설정 → 메뉴: 비활성화·미리보기 대상 아님 = HIDDEN) */
export async function getMyMenus(): Promise<MyMenus> {
  try {
    const res = await serverFetch('/api/settings/my-menus');
    return res.ok ? ((await res.json()) as MyMenus) : {};
  } catch {
    return {};
  }
}


/** 내전 화면 진입 확인 — 막힌 메뉴면 보이는 다른 내전 메뉴로, 내전 탭 자체가 막혔으면 운영으로 */
export async function requireScrimMenu(key: string): Promise<void> {
  const m = await getMyMenus();
  if (visible(m, 'area_scrim') && visible(m, key)) return;
  const next = visible(m, 'area_scrim') ? SCRIM_MENUS.find((x) => visible(m, x.key)) : undefined;
  redirect(next?.href ?? '/lolbugi/admin');
}
