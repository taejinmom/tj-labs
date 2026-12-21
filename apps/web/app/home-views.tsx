import Link from 'next/link';
import {
  Swords, Medal, Settings2, ChevronRight, ArrowUpRight, BarChart3, Crown, CircleDot, GitBranch,
  Gavel, ListOrdered, Trophy, Users, Wallet, CalendarDays, BookOpen, Shuffle,
} from 'lucide-react';
import type { MenuDef } from '@/lib/menus';

export type HomeSection = { id: 'scrim' | 'league' | 'admin'; label: string; href: string; items: readonly MenuDef[] };

const SEC_ICON = { scrim: Swords, league: Medal, admin: Settings2 } as const;
const SEC_DESC = { scrim: '오늘 내전 팀 짜고, 전적 보고, 추첨까지', league: '경매·드래프트로 팀 꾸리고 대진표 운영', admin: '회원·회비·행사·장부 관리' } as const;
// 구역 색 — 내전 파랑, 리그 금색, 운영 회색
const SEC_TONE = {
  scrim: { glow: 'from-sky-500/25', ring: 'ring-sky-400/30', text: 'text-sky-300', dot: 'bg-sky-400' },
  league: { glow: 'from-amber-400/25', ring: 'ring-amber-300/30', text: 'text-amber-200', dot: 'bg-amber-300' },
  admin: { glow: 'from-zinc-400/20', ring: 'ring-white/15', text: 'text-zinc-200', dot: 'bg-zinc-300' },
} as const;
const MENU_ICON: Record<string, typeof Swords> = {
  scrim: Shuffle, stats: BarChart3, captain: Crown, pinball: CircleDot, ladder: GitBranch,
  league_home: Medal, league_auction: Gavel, league_draft: ListOrdered, league_bracket: Trophy,
  members: Users, fees: Wallet, events: CalendarDays, ledger: BookOpen,
};

/** A. 포스터 — 구역마다 색 있는 큰 판, 안의 메뉴는 바로 들어가는 링크 */
export function PosterView({ sections }: { sections: HomeSection[] }) {
  return (
    <div className={`grid gap-4 ${sections.length >= 3 ? 'lg:grid-cols-3' : sections.length === 2 ? 'md:grid-cols-2' : ''}`}>
      {sections.map((s) => {
        const Icon = SEC_ICON[s.id], t = SEC_TONE[s.id];
        return (
          <section key={s.id} className={`relative overflow-hidden rounded-3xl bg-white/[0.03] p-6 ring-1 ring-inset ${t.ring}`}>
            <div className={`pointer-events-none absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-gradient-to-b ${t.glow} to-transparent blur-2xl`} />
            <Link href={s.href} className="group relative block">
              <Icon className={`h-8 w-8 ${t.text}`} strokeWidth={1.6} />
              <div className="mt-6 flex items-end justify-between">
                <h2 className="text-3xl font-black tracking-tight text-white">{s.label}</h2>
                <ArrowUpRight className="h-6 w-6 text-white/40 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-white" />
              </div>
              <p className="mt-1 text-sm text-white/50">{SEC_DESC[s.id]}</p>
            </Link>
            {s.items.length > 0 && (
              <ul className="relative mt-6 grid gap-1 border-t border-white/10 pt-4">
                {s.items.map((m) => (
                  <li key={m.key}>
                    <Link href={m.href} className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-white/75 hover:bg-white/[0.06] hover:text-white">
                      <span className={`h-1.5 w-1.5 rounded-full ${t.dot}`} />{m.label}
                      <ChevronRight className="ml-auto h-4 w-4 text-white/30" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** B. 앱 아이콘 — 메뉴 하나하나를 아이콘 타일로, 구역별로 묶어서 바로 들어감 */
export function IconsView({ sections }: { sections: HomeSection[] }) {
  return (
    <div className="grid gap-8">
      {sections.map((s) => {
        const t = SEC_TONE[s.id];
        const items = s.items.length ? s.items : [{ key: s.id, href: s.href, label: s.label }];
        return (
          <section key={s.id}>
            <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/45">
              <span className={`h-1.5 w-1.5 rounded-full ${t.dot}`} />{s.label}
            </h2>
            <ul className="grid grid-cols-4 gap-3 sm:grid-cols-6">
              {items.map((m) => {
                const Icon = MENU_ICON[m.key] ?? SEC_ICON[s.id];
                return (
                  <li key={m.key}>
                    <Link href={m.href} className="group flex flex-col items-center gap-2">
                      <span className={`flex aspect-square w-full max-w-[72px] items-center justify-center rounded-2xl bg-white/[0.05] ring-1 ring-inset ${t.ring} transition-transform group-hover:-translate-y-0.5 group-hover:bg-white/[0.09]`}>
                        <Icon className={`h-7 w-7 ${t.text}`} strokeWidth={1.6} />
                      </span>
                      <span className="text-center text-xs text-white/75 group-hover:text-white">{m.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** C. 큰 글씨 목록 — 구역 이름을 크게 한 줄씩, 옆에 메뉴 바로가기 */
export function ListView({ sections }: { sections: HomeSection[] }) {
  return (
    <ul className="divide-y divide-white/10 border-y border-white/10">
      {sections.map((s) => {
        const t = SEC_TONE[s.id];
        return (
          <li key={s.id} className="group py-6">
            <Link href={s.href} className="flex items-baseline gap-4">
              <span className={`font-mono text-xs ${t.text}`}>0{sections.indexOf(s) + 1}</span>
              <span className="text-4xl font-black tracking-tight text-white/85 transition-colors group-hover:text-white sm:text-5xl">{s.label}</span>
              <ArrowUpRight className="ml-auto h-7 w-7 self-center text-white/30 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-white" />
            </Link>
            {s.items.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 pl-9">
                {s.items.map((m) => (
                  <Link key={m.key} href={m.href} className="text-sm text-white/50 underline-offset-4 hover:text-white hover:underline">{m.label}</Link>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
