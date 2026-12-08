import {
  Users, Wallet, Trophy, Swords, BookOpen, BarChart3,
} from 'lucide-react';
import { serverFetch } from '@/lib/api';
import type { HomeData, Menu } from './_previews/types';
import LayoutCurrent from './_previews/layout-current';
import LayoutDashboard from './_previews/layout-dashboard';
import LayoutChart from './_previews/layout-chart';
import LayoutHero from './_previews/layout-hero';

const MENU: Menu[] = [
  { key: 'members', href: '/lolbugi/admin/members', title: '회원 관리',   description: '멤버 · 티어 · 라인',    Icon: Users,    accent: 'text-sky-400' },
  { key: 'fees',    href: '/lolbugi/admin/fees',    title: '회비 관리',   description: '분기별 회비 납부 현황',  Icon: Wallet,   accent: 'text-emerald-400' },
  { key: 'events',  href: '/lolbugi/admin/events',  title: '이벤트',      description: '토너먼트 · 리그전 참가비', Icon: Trophy,   accent: 'text-amber-400' },
  { key: 'scrim',   href: '/lolbugi/admin/scrim',   title: '내전 팀 짜기', description: '티어 · 전적 기반 밸런싱',  Icon: Swords,   accent: 'text-rose-400' },
  { key: 'stats',   href: '/lolbugi/admin/stats',   title: '내전 통계',   description: '추천 내부티어 · 맞라인 · 궁합 · 상대 전적', Icon: BarChart3, accent: 'text-violet-400' },
  { key: 'ledger',  href: '/lolbugi/admin/ledger',  title: '장부',        description: '수입 · 지출 · 잔액',    Icon: BookOpen, accent: 'text-purple-400' },
];

type MenuStatus = 'PUBLIC' | 'PREVIEW' | 'HIDDEN';

async function getData(): Promise<HomeData> {
  const [balanceRes, membersRes, eventsRes, visRes, meRes, layoutRes] = await Promise.all([
    serverFetch('/api/lolbugi/transactions/balance'),
    serverFetch('/api/lolbugi/members'),
    serverFetch('/api/lolbugi/events'),
    serverFetch('/api/settings/menu-visibility'),
    serverFetch('/api/auth/me'),
    serverFetch('/api/settings/home-layout'),
  ]);
  const balance = balanceRes.ok ? await balanceRes.json() : { totalBalance: 0, recent: [] };
  const members: unknown[] = membersRes.ok ? await membersRes.json() : [];
  const events = eventsRes.ok ? await eventsRes.json() : [];
  const visibility: Record<string, MenuStatus> = visRes.ok ? await visRes.json() : {};
  const meJson = meRes.ok ? await meRes.json() : null;
  const role: string = meJson?.user?.role ?? 'ADMIN';
  const name: string | null = meJson?.user?.name ?? meJson?.user?.username ?? null;
  const layoutJson = layoutRes.ok ? await layoutRes.json() : null;
  const layout: string = layoutJson?.layout ?? 'current';

  const now = Date.now();
  const upcoming = events
    .filter((e: { heldAt: string }) => new Date(e.heldAt).getTime() >= now - 24 * 60 * 60 * 1000)
    .sort((a: { heldAt: string }, b: { heldAt: string }) => new Date(a.heldAt).getTime() - new Date(b.heldAt).getTime())
    .slice(0, 3);

  const isSuper = role === 'SUPER';
  const visibleMenus = MENU.filter((m) => {
    const status = visibility[m.key] ?? 'PUBLIC';
    if (status === 'PUBLIC') return true;
    if (status === 'PREVIEW') return isSuper;
    return false;
  });

  return {
    balance: balance.totalBalance,
    recent: balance.recent.slice(0, 8),
    memberCount: members.length,
    eventCount: events.length,
    upcoming,
    visibility,
    role,
    name,
    layout,
    visibleMenus,
  };
}

export default async function LolbugiAdminHome() {
  let data: HomeData;
  try {
    data = await getData();
  } catch {
    data = {
      balance: 0, recent: [], memberCount: 0, eventCount: 0, upcoming: [],
      visibility: {}, role: 'ADMIN', name: null, layout: 'current', visibleMenus: [],
    };
  }

  const v = data.layout;

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      {v === 'a' && <LayoutDashboard data={data} />}
      {v === 'b' && <LayoutChart data={data} />}
      {v === 'c' && <LayoutHero data={data} />}
      {(!v || !['a', 'b', 'c'].includes(v)) && <LayoutCurrent data={data} />}
    </main>
  );
}
