import Link from 'next/link';
import {
  Swords, Medal, Settings2, ArrowUpRight, BarChart3, Crown, CircleDot, GitBranch,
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

// 포스터 색 — 내전 하늘·남색, 운영 초록, 리그 금색 (2026-12-23 박태진: 예전 포스터가 밋밋해 벤토 카드로 바꿈)
const AURORA = {
  scrim: { a: 'bg-sky-500/45', b: 'bg-indigo-500/35', text: 'text-sky-300', chip: 'hover:ring-sky-300/50 hover:bg-sky-400/10' },
  admin: { a: 'bg-emerald-500/35', b: 'bg-teal-400/25', text: 'text-emerald-300', chip: 'hover:ring-emerald-300/50 hover:bg-emerald-400/10' },
  league: { a: 'bg-amber-400/40', b: 'bg-rose-500/25', text: 'text-amber-200', chip: 'hover:ring-amber-300/50 hover:bg-amber-300/10' },
} as const;
const MENU_DESC: Record<string, string> = {
  scrim: '티어로 밸런스 맞추기', stats: '전적 · 체감 티어', tiers: '내부 티어 정하기', captain: '번갈아 데려가기',
  pinball: '구슬 추첨', ladder: '사다리 타기', league_home: '리그 · 참가자 · 팀', league_auction: '포인트로 선수 사기',
  league_draft: '순서대로 뽑기', league_bracket: '리그 · 토너먼트', members: '명단 · 티어', fees: '분기 회비',
  events: '대회 · 참가비', ledger: '수입 · 지출',
};
const GRID_BG = {
  backgroundImage: 'linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)',
  backgroundSize: '32px 32px',
  maskImage: 'radial-gradient(ellipse at 85% 0%, black, transparent 65%)',
  WebkitMaskImage: 'radial-gradient(ellipse at 85% 0%, black, transparent 65%)',
} as const;

/** A. 포스터 — 벤토 카드. 첫 구역(내전)을 크게, 나머지를 옆에 쌓는다. 카드 전체가 구역으로, 안의 칩은 메뉴로 바로 */
export function PosterView({ sections }: { sections: HomeSection[] }) {
  const n = sections.length;
  const grid = n >= 3 ? 'lg:grid-cols-3 lg:grid-rows-2' : n === 2 ? 'md:grid-cols-5' : '';
  const span = (i: number) => (n >= 3 ? (i === 0 ? 'lg:col-span-2 lg:row-span-2' : '') : n === 2 ? (i === 0 ? 'md:col-span-3' : 'md:col-span-2') : '');
  return (
    <div className={`grid flex-1 auto-rows-fr gap-4 ${grid}`}>
      {sections.map((s, i) => {
        const Icon = SEC_ICON[s.id], t = AURORA[s.id];
        const big = i === 0;
        return (
          <section key={s.id}
            className={`group/card relative isolate flex flex-col overflow-hidden rounded-[28px] bg-[#0c0e16] p-6 ring-1 ring-inset ring-white/10 transition duration-300 hover:-translate-y-1 hover:ring-white/25 sm:p-7 ${big ? 'min-h-[340px] lg:min-h-[460px]' : 'min-h-[220px]'} ${span(i)}`}>
            {/* 빛 두 덩이 + 모눈 + 큰 아이콘 (장식) */}
            <div aria-hidden className={`absolute -right-20 -top-24 -z-10 h-80 w-80 rounded-full ${t.a} opacity-60 blur-3xl transition-opacity duration-500 group-hover/card:opacity-100`} />
            <div aria-hidden className={`absolute -bottom-28 -left-16 -z-10 h-64 w-64 rounded-full ${t.b} opacity-40 blur-3xl`} />
            <div aria-hidden className="absolute inset-0 -z-10 opacity-[0.08]" style={GRID_BG} />
            <Icon aria-hidden className={`absolute -bottom-8 -right-6 -z-10 ${big ? 'h-64 w-64' : 'h-40 w-40'} rotate-[-14deg] text-white/[0.045] transition-transform duration-500 group-hover/card:rotate-[-6deg] group-hover/card:scale-105`} strokeWidth={1} />

            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 rounded-full bg-white/[0.06] px-2.5 py-1 font-mono text-[11px] tracking-widest text-white/60 ring-1 ring-inset ring-white/10 backdrop-blur">
                <Icon className={`h-3.5 w-3.5 ${t.text}`} />0{i + 1}
              </span>
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.06] ring-1 ring-inset ring-white/15 backdrop-blur transition group-hover/card:bg-white group-hover/card:text-black">
                <ArrowUpRight className="h-5 w-5 transition-transform group-hover/card:rotate-45" />
              </span>
            </div>

            <Link href={s.href} className="mt-6 block after:absolute after:inset-0 after:content-['']">
              <h2 className={`bg-gradient-to-br from-white via-white to-white/50 bg-clip-text font-black tracking-tighter text-transparent ${big ? 'text-6xl sm:text-7xl' : 'text-5xl'}`}>{s.label}</h2>
              <p className="mt-2 max-w-sm text-sm text-white/55">{SEC_DESC[s.id]}</p>
            </Link>

            {/* 큰 카드는 메뉴를 타일로 (설명 한 줄), 작은 카드는 칩으로 */}
            {big && s.items.length > 0 && (
              <ul className={`relative z-10 mt-auto grid grid-cols-2 gap-2.5 pt-8 ${s.items.length >= 4 ? 'xl:grid-cols-4' : s.items.length === 3 ? 'xl:grid-cols-3' : ''}`}>
                {s.items.map((m) => {
                  const MI = MENU_ICON[m.key] ?? Icon;
                  return (
                    <li key={m.key}>
                      <Link href={m.href}
                        className={`group/tile flex h-full flex-col gap-3 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-inset ring-white/10 backdrop-blur transition hover:-translate-y-0.5 ${t.chip}`}>
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.06] ring-1 ring-inset ring-white/10">
                          <MI className={`h-[18px] w-[18px] ${t.text}`} strokeWidth={1.8} />
                        </span>
                        <span>
                          <span className="flex items-center gap-1 text-[15px] font-semibold text-white">{m.label}<ArrowUpRight className="h-3.5 w-3.5 text-white/0 transition group-hover/tile:text-white/60" /></span>
                          <span className="mt-0.5 block text-xs text-white/45">{MENU_DESC[m.key] ?? ''}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {!big && s.items.length > 0 && (
              <ul className="relative z-10 mt-auto flex flex-wrap gap-2 pt-6">
                {s.items.map((m) => {
                  const MI = MENU_ICON[m.key] ?? Icon;
                  return (
                    <li key={m.key}>
                      <Link href={m.href}
                        className={`flex items-center gap-1.5 rounded-full bg-white/[0.05] px-3.5 py-2 text-sm text-white/80 ring-1 ring-inset ring-white/10 backdrop-blur transition hover:text-white ${t.chip}`}>
                        <MI className={`h-4 w-4 ${t.text}`} strokeWidth={1.8} />{m.label}
                      </Link>
                    </li>
                  );
                })}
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
