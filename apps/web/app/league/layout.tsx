import { redirect } from 'next/navigation';
import { getMyMenus, visible } from '@/lib/menus-server';
import LeagueNav from './league-nav';
import { LeagueProvider } from './store';

export const metadata = { title: '롤부기 리그' };
export const dynamic = 'force-dynamic';

// 리그전 — 설정 → 메뉴에서 리그 탭이 이 계정에게 보일 때만 (API 도 같은 확인)
export default async function LeagueLayout({ children }: { children: React.ReactNode }) {
  const menus = await getMyMenus();
  if (!visible(menus, 'area_league')) redirect('/lolbugi/admin');
  return (
    <div className="scrim-theme">
      <LeagueProvider>
        <LeagueNav menus={menus} />
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6 2xl:max-w-[1400px]">{children}</div>
      </LeagueProvider>
    </div>
  );
}
