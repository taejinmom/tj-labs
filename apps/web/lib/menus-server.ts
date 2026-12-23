import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';
import { homeOf, SECTIONS, visible, type MyMenus, type SectionId } from '@/lib/menus';

export { visible, homeOf };

/** 이 계정에게 보이는 메뉴 (설정 → 메뉴: 비활성화·미리보기 대상 아님 = HIDDEN) */
export async function getMyMenus(): Promise<MyMenus> {
  try {
    const res = await serverFetch('/api/settings/my-menus');
    return res.ok ? ((await res.json()) as MyMenus) : {};
  } catch {
    return {};
  }
}

/** 이 구역에서 처음 보이는 메뉴 주소 (구역 탭이 막혔거나 메뉴가 하나도 없으면 null) */
export function firstOf(m: MyMenus, id: SectionId): string | null {
  const sec = SECTIONS.find((x) => x.id === id)!;
  if (!visible(m, sec.area)) return null;
  return sec.menus.find((x) => visible(m, x.key))?.href ?? null;
}

/** 화면 진입 확인 — 막힌 메뉴면 같은 구역의 보이는 메뉴로, 구역이 막혔으면 운영 홈으로 */
export async function requireMenu(id: SectionId, key: string): Promise<MyMenus> {
  const m = await getMyMenus();
  const sec = SECTIONS.find((x) => x.id === id)!;
  if (visible(m, sec.area) && visible(m, key)) return m;
  // 왜 옮겨졌는지 알 수 있게 막힌 메뉴를 붙여 보낸다 — 안내는 PermDeniedToast (2026-12-23 박태진)
  redirect(withDenied(firstOf(m, id) ?? homeOf(m), visible(m, sec.area) ? key : sec.area));
}

const withDenied = (to: string, key: string) => `${to}${to.includes('?') ? '&' : '?'}denied=${encodeURIComponent(key)}`;

/** 예전 이름 — 내전 화면들이 쓴다 */
export async function requireScrimMenu(key: string): Promise<void> {
  await requireMenu('scrim', key);
}

/** 운영 구역 진입 확인 — USER 가 운영 메뉴를 하나도 못 받았으면 볼 수 있는 곳으로 */
export async function requireAdminArea(): Promise<MyMenus> {
  const m = await getMyMenus();
  if (!visible(m, 'area_admin')) redirect(withDenied(homeOf(m), 'admin'));
  return m;
}
