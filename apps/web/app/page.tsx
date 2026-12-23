import Link from 'next/link';
import { UserChip } from '@/components/user-chip';
import { redirect } from 'next/navigation';
import { MessageSquare, SlidersHorizontal } from 'lucide-react';
import { IconsView, ListView, PosterView } from './home-views';
import { serverFetch } from '@/lib/api';
import { getMyMenus } from '@/lib/menus-server';
import { SECTIONS, visible } from '@/lib/menus';
import HomeLogout from './home-logout';
import { FeedbackBadge } from '@/components/feedback-badge';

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
  return (
    <div className="scrim-theme min-h-screen">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-10 sm:px-6">
        <header className="mb-10 flex items-center justify-between">
          <div>
            <p className="text-sm text-white/50">{me.name || me.username} 님</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white">어디로 갈까요?</h1>
          </div>
          <div className="flex items-center gap-1.5">
            <UserChip dark />
            <Link href="/feedback" className="scrim-ghost relative !px-2.5 !py-1.5" title="건의사항" aria-label="건의사항">
              <MessageSquare className="h-3.5 w-3.5" />
              <FeedbackBadge />
            </Link>
            <Link href="/my" className="scrim-ghost !px-2.5 !py-1.5" title="내 설정" aria-label="내 설정">
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </Link>
            <HomeLogout />
          </div>
        </header>
        <div className="md:hidden"><IconsView sections={sections} /></div>
        <div className="hidden flex-1 flex-col md:flex"><View sections={sections} /></div>
      </div>
    </div>
  );
}
