import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Swords, Medal, Settings2, MessageSquare, ChevronRight } from 'lucide-react';
import { serverFetch } from '@/lib/api';
import { getMyMenus } from '@/lib/menus-server';
import { SECTIONS, visible } from '@/lib/menus';
import HomeLogout from './home-logout';

export const dynamic = 'force-dynamic';
export const metadata = { title: '롤부기' };

const ICON = { scrim: Swords, league: Medal, admin: Settings2 } as const;
const DESC = { scrim: '팀 짜기 · 통계 · 추첨', league: '경매 · 드래프트 · 대진표', admin: '회원 · 회비 · 행사 · 장부' } as const;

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

  return (
    <div className="scrim-theme min-h-screen">
      <div className="mx-auto flex min-h-screen max-w-3xl flex-col px-4 py-10 sm:px-6">
        <header className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-white">롤부기</h1>
            <p className="mt-1 text-sm text-white/55">{me.name || me.username} 님, 어디로 갈까요?</p>
          </div>
          <HomeLogout />
        </header>

        <ul className="grid gap-3 sm:grid-cols-2">
          {sections.map((sec) => {
            const Icon = ICON[sec.id];
            return (
              <li key={sec.id}>
                <Link
                  href={sec.href}
                  className="scrim-panel group flex h-full flex-col gap-3 p-5 transition-colors hover:bg-white/[0.06]"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.08] ring-1 ring-inset ring-white/10">
                      <Icon className="h-5 w-5 text-white" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-lg font-bold text-white">{sec.label}</div>
                      <div className="text-xs text-white/50">{DESC[sec.id]}</div>
                    </div>
                    <ChevronRight className="h-5 w-5 text-white/40 transition-transform group-hover:translate-x-0.5" />
                  </div>
                  {sec.items.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {sec.items.map((m) => (
                        <span key={m.key} className="rounded-full bg-white/[0.05] px-2.5 py-1 text-xs text-white/65 ring-1 ring-inset ring-white/10">
                          {m.label}
                        </span>
                      ))}
                    </div>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="mt-6">
          <Link href="/feedback" className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-white/60 hover:bg-white/[0.06] hover:text-white">
            <MessageSquare className="h-4 w-4" /> 건의사항
          </Link>
        </div>
      </div>
    </div>
  );
}
