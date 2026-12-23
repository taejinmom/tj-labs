import { redirect } from 'next/navigation';
import { IconsView, ListView, PosterView } from './home-views';
import { serverFetch } from '@/lib/api';
import { getMyMenus } from '@/lib/menus-server';
import { SECTIONS, visible } from '@/lib/menus';
import { LayoutTopbar } from '@/components/layout-topbar';
import { HomeMyScrim, type MyScrim } from '@/components/home-my-scrim';

export const dynamic = 'force-dynamic';
export const metadata = { title: '롤부기' };


// 첫 화면 — 바로 들어가지 않고, 볼 수 있는 구역(탭)만 띄워 골라서 들어간다 (2026-12-22 박태진)
export default async function RootPage() {
  const res = await serverFetch('/api/auth/me');
  const me = res.ok ? (await res.json())?.user : null;
  if (!me) redirect('/login');
  const menus = await getMyMenus();

  const sections = SECTIONS.flatMap((sec) => {
    if (!visible(menus, sec.area)) return [];
    const items = sec.menus.filter((m) => visible(menus, m.key));
    if (sec.id !== 'admin' && items.length === 0) return [];
    return [{ ...sec, items, href: sec.id === 'admin' ? sec.home : items[0].href }];
  });
  if (sections.length === 0) redirect('/no-menu');

  // 휴대폰은 늘 앱 아이콘, 큰 화면은 SUPER 가 설정 → 「첫 화면 모양」에서 고른 모양 (2026-12-23 박태진)
  const st = await serverFetch('/api/settings/start-style');
  const style = st.ok ? ((await st.json()) as { style?: string }).style : 'poster';
  const View = style === 'icons' ? IconsView : style === 'list' ? ListView : PosterView;
  // 내전 구역을 볼 수 있는 사람에게만 「내 내전」 요약 (2026-12-23 박태진)
  const scrimSec = sections.find((s) => s.id === 'scrim');
  const mine = scrimSec ? await serverFetch('/api/lolbugi/scrim-stats/me').then((r) => (r.ok ? (r.json() as Promise<MyScrim>) : null)).catch(() => null) : null;
  const statsHref = scrimSec?.items.find((m) => m.key === 'stats')?.href ?? null;
  return (
    <div className="scrim-theme flex min-h-screen flex-col">
      {/* 머리말은 모든 구역 공통 (2026-12-23 박태진) */}
      <LayoutTopbar menus={menus} />
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 pb-10 pt-6 sm:px-6 sm:pt-8">
        <header className="mb-8">
          <p className="text-sm text-white/50">{me.name || me.username} 님</p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-white">어디로 갈까요?</h1>
        </header>
        {mine && <HomeMyScrim data={mine} statsHref={statsHref} />}
        <div className="md:hidden"><IconsView sections={sections} /></div>
        <div className="hidden flex-1 flex-col md:flex"><View sections={sections} /></div>
      </div>
    </div>
  );
}
