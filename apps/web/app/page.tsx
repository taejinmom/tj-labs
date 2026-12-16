import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getMyMenus, visible } from '@/lib/menus-server';

export const dynamic = 'force-dynamic';

// 첫 화면 — 마지막에 쓰던 탭으로 바로 연다. 처음이면 내전.
export default async function RootPage() {
  const area = cookies().get('lolbugi_area')?.value;
  if (area === 'admin') redirect('/lolbugi/admin');
  // 마지막 탭이 이제 안 보이면(설정 → 메뉴) 보이는 탭으로
  const menus = await getMyMenus();
  if (area === 'league' && visible(menus, 'area_league')) redirect('/league');
  redirect(visible(menus, 'area_scrim') ? '/scrim' : '/lolbugi/admin');
}
