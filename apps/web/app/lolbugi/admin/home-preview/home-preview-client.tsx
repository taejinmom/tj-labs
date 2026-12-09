'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  Users, Wallet, Trophy, BookOpen, Swords, Shield, Inbox, ClipboardList, Settings as SettingsIcon,
  ArrowUpRight, ArrowDownLeft, ChevronRight, Search, CalendarDays, Link2, CircleAlert, Sparkles,
} from 'lucide-react';
import { matches } from '@/app/scrim/search-select';

// 관리 홈 시안 3종 — 같은 실제 데이터, 모양만 다르다. 색은 회색 계열 + 포인트 하나.

export type HomeSummary = {
  name: string;
  isSuper: boolean;
  period: { year: number; quarter: number } | null;
  balance: number;
  recent: { id: number; income: boolean; amount: number; title: string; who: string | null; at: string }[];
  memberCount: number;
  members: { id: number; name: string; lolId: string | null }[];
  unpaid: number;
  pendingRequests: number;
  unlinkedAccounts: number;
  upcoming: { id: number; name: string; at: string; people: number }[];
  scrim: { matches: number; lastMatch: string | null; lastSync: string | null; hot: { name: string; games: number; winRate: number }[] } | null;
};

type Icon = React.ComponentType<{ className?: string }>;
const MENU: { href: string; title: string; sub: string; Icon: Icon; superOnly?: boolean }[] = [
  { href: '/lolbugi/admin/members', title: '회원', sub: '명단 · 티어 · 라인', Icon: Users },
  { href: '/lolbugi/admin/fees', title: '회비', sub: '분기별 납부', Icon: Wallet },
  { href: '/lolbugi/admin/events', title: '이벤트', sub: '대회 · 참가비', Icon: Trophy },
  { href: '/lolbugi/admin/ledger', title: '장부', sub: '수입 · 지출 · 잔액', Icon: BookOpen },
  { href: '/scrim', title: '내전', sub: '팀 짜기 · 통계', Icon: Swords },
  { href: '/lolbugi/admin/admins', title: '관리자', sub: '운영진 계정', Icon: Shield, superOnly: true },
  { href: '/lolbugi/admin/access-requests', title: '접근 요청', sub: '승인 대기', Icon: Inbox, superOnly: true },
  { href: '/lolbugi/admin/audit', title: '활동 기록', sub: '누가 무엇을', Icon: ClipboardList, superOnly: true },
  { href: '/lolbugi/admin/settings', title: '설정', sub: '메뉴 · 화면', Icon: SettingsIcon, superOnly: true },
];

const won = (n: number) => `₩${n.toLocaleString('ko-KR')}`;
const md = (s: string) => { const d = new Date(s); return `${d.getMonth() + 1}.${d.getDate()}`; };
const ago = (s: string | null) => {
  if (!s) return '-';
  const m = Math.round((Date.now() - +new Date(s)) / 60000);
  if (m < 60) return `${Math.max(m, 1)}분 전`;
  if (m < 1440) return `${Math.round(m / 60)}시간 전`;
  return `${Math.round(m / 1440)}일 전`;
};

function todos(d: HomeSummary) {
  return [
    { show: d.unpaid > 0, href: '/lolbugi/admin/fees', Icon: Wallet, text: `이번 분기 회비 미납 ${d.unpaid}명`, cta: '납부 확인' },
    { show: d.isSuper && d.pendingRequests > 0, href: '/lolbugi/admin/access-requests', Icon: Inbox, text: `접근 요청 ${d.pendingRequests}건 대기`, cta: '승인하기' },
    { show: d.unlinkedAccounts > 0, href: '/scrim/stats', Icon: Link2, text: `회원과 안 이어진 롤 계정 ${d.unlinkedAccounts}개`, cta: '연결하기' },
  ].filter((t) => t.show);
}

export default function HomePreview({ data }: { data: HomeSummary }) {
  const [v, setV] = useState<1 | 2 | 3>(1);
  const tabs = [
    { k: 1 as const, t: '시안 1 · 카드형', s: '토스 식. 큰 잔액 카드와 할 일 목록' },
    { k: 2 as const, t: '시안 2 · 사이드 메뉴형', s: 'Linear·Vercel 식. 왼쪽 메뉴, 오른쪽 현황' },
    { k: 3 as const, t: '시안 3 · 검색형', s: 'Raycast 식. 가운데 검색으로 회원·메뉴 바로 찾기' },
  ];
  return (
    <div>
      <div className="mx-auto max-w-6xl px-6 pt-6">
        <div className="flex flex-wrap gap-2 rounded-xl border border-dashed border-border p-2">
          {tabs.map((x) => (
            <button key={x.k} type="button" onClick={() => setV(x.k)}
              className={`flex-1 rounded-lg px-3 py-2 text-left ${v === x.k ? 'bg-accent' : 'hover:bg-accent/50'}`}>
              <div className="text-sm font-semibold">{x.t}</div>
              <div className="text-xs text-muted-foreground">{x.s}</div>
            </button>
          ))}
        </div>
      </div>
      {v === 1 && <CardHome d={data} />}
      {v === 2 && <SidebarHome d={data} />}
      {v === 3 && <LauncherHome d={data} />}
    </div>
  );
}

/* ───────── 시안 1: 카드형 ───────── */
function CardHome({ d }: { d: HomeSummary }) {
  const list = todos(d);
  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <p className="scrim-rise text-sm text-muted-foreground">{d.period ? `${d.period.year}년 ${d.period.quarter}분기` : ''}</p>
      <h1 className="scrim-rise mt-1 text-2xl font-bold tracking-tight">{d.name}님, 오늘 확인할 게 {list.length ? `${list.length}개 있어요` : '없어요'}</h1>

      <Link href="/lolbugi/admin/ledger" className="scrim-rise group mt-6 block rounded-3xl bg-card p-6 ring-1 ring-border transition-shadow hover:shadow-lg" style={{ animationDelay: '60ms' }}>
        <div className="flex items-center justify-between text-sm text-muted-foreground">모임 통장 잔액<ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></div>
        <div className="mt-2 text-4xl font-bold tracking-tight tabular-nums">{won(d.balance)}</div>
        <div className="mt-4 flex gap-2 text-xs">
          <span className="rounded-full bg-muted px-2.5 py-1">회원 {d.memberCount}명</span>
          <span className="rounded-full bg-muted px-2.5 py-1">미납 {d.unpaid}명</span>
          {d.scrim && <span className="rounded-full bg-muted px-2.5 py-1">내전 {d.scrim.matches}판</span>}
        </div>
      </Link>

      <section className="scrim-rise mt-6" style={{ animationDelay: '120ms' }}>
        <h2 className="mb-2 text-sm font-semibold">할 일</h2>
        <div className="overflow-hidden rounded-2xl ring-1 ring-border">
          {list.length === 0 && <div className="bg-card px-5 py-6 text-center text-sm text-muted-foreground">밀린 일 없음</div>}
          {list.map((t) => (
            <Link key={t.href} href={t.href} className="flex items-center gap-3 border-b border-border bg-card px-5 py-4 last:border-0 hover:bg-accent/50">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted"><t.Icon className="h-4 w-4" /></span>
              <span className="flex-1 text-sm font-medium">{t.text}</span>
              <span className="text-xs text-muted-foreground">{t.cta}</span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          ))}
        </div>
      </section>

      <section className="scrim-rise mt-6 grid grid-cols-3 gap-2 sm:grid-cols-5" style={{ animationDelay: '180ms' }}>
        {MENU.filter((m) => !m.superOnly).map((m) => (
          <Link key={m.href} href={m.href} className="flex flex-col items-center gap-2 rounded-2xl bg-card py-4 ring-1 ring-border transition-transform hover:-translate-y-0.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted"><m.Icon className="h-5 w-5" /></span>
            <span className="text-xs font-medium">{m.title}</span>
          </Link>
        ))}
      </section>

      <section className="scrim-rise mt-6" style={{ animationDelay: '240ms' }}>
        <h2 className="mb-2 flex items-center justify-between text-sm font-semibold">최근 거래<Link href="/lolbugi/admin/ledger" className="text-xs font-normal text-muted-foreground hover:text-foreground">전체 보기</Link></h2>
        <TxList d={d} />
      </section>

      {d.isSuper && (
        <div className="mt-6 flex flex-wrap gap-2 text-xs">
          {MENU.filter((m) => m.superOnly).map((m) => (
            <Link key={m.href} href={m.href} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-muted-foreground ring-1 ring-border hover:bg-accent hover:text-foreground">
              <m.Icon className="h-3.5 w-3.5" />{m.title}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function TxList({ d, dense = false }: { d: HomeSummary; dense?: boolean }) {
  if (d.recent.length === 0) return <div className="rounded-2xl px-5 py-6 text-center text-sm text-muted-foreground ring-1 ring-border">거래 없음</div>;
  return (
    <div className={`overflow-hidden ring-1 ring-border ${dense ? 'rounded-lg' : 'rounded-2xl'}`}>
      {d.recent.map((t) => (
        <div key={t.id} className={`flex items-center gap-3 border-b border-border bg-card last:border-0 ${dense ? 'px-3 py-2' : 'px-5 py-3'}`}>
          <span className={`flex flex-shrink-0 items-center justify-center rounded-full bg-muted ${dense ? 'h-7 w-7' : 'h-9 w-9'}`}>
            {t.income ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4 text-muted-foreground" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm">{t.title}</div>
            <div className="text-xs text-muted-foreground">{md(t.at)}{t.who ? ` · ${t.who}` : ''}</div>
          </div>
          <span className={`text-sm font-semibold tabular-nums ${t.income ? '' : 'text-muted-foreground'}`}>{t.income ? '+' : '-'}{won(t.amount)}</span>
        </div>
      ))}
    </div>
  );
}

/* ───────── 시안 2: 사이드 메뉴형 ───────── */
function SidebarHome({ d }: { d: HomeSummary }) {
  const list = todos(d);
  const kpi = [
    { k: '잔액', v: won(d.balance), href: '/lolbugi/admin/ledger' },
    { k: '활동 회원', v: `${d.memberCount}명`, href: '/lolbugi/admin/members' },
    { k: '이번 분기 미납', v: `${d.unpaid}명`, href: '/lolbugi/admin/fees' },
    { k: '내전 기록', v: d.scrim ? `${d.scrim.matches}판` : '-', href: '/scrim/stats' },
  ];
  return (
    <div className="mx-auto flex max-w-6xl gap-8 px-6 py-8">
      <aside className="hidden w-52 flex-shrink-0 md:block">
        <div className="sticky top-20 space-y-0.5">
          <div className="mb-3 px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">롤부기</div>
          {MENU.filter((m) => !m.superOnly || d.isSuper).map((m, i) => (
            <div key={m.href}>
              {m.superOnly && !MENU[i - 1]?.superOnly && <div className="mb-1 mt-4 px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">운영</div>}
              <Link href={m.href} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
                <m.Icon className="h-4 w-4" />{m.title}
                {m.href.endsWith('access-requests') && d.pendingRequests > 0 && <span className="ml-auto rounded bg-foreground px-1.5 text-[10px] font-bold text-background">{d.pendingRequests}</span>}
              </Link>
            </div>
          ))}
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="flex items-end justify-between border-b border-border pb-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">개요</h1>
            <p className="text-sm text-muted-foreground">{d.period ? `${d.period.year}년 ${d.period.quarter}분기` : ''} · {d.name}</p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-border ring-1 ring-border lg:grid-cols-4">
          {kpi.map((x) => (
            <Link key={x.k} href={x.href} className="group bg-background p-4 hover:bg-accent/40">
              <div className="flex items-center justify-between text-xs text-muted-foreground">{x.k}<ArrowUpRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" /></div>
              <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{x.v}</div>
            </Link>
          ))}
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
          <section>
            <h2 className="mb-2 text-sm font-medium">최근 거래</h2>
            <TxList d={d} dense />
          </section>
          <div className="space-y-6">
            <section>
              <h2 className="mb-2 text-sm font-medium">확인할 것</h2>
              <div className="rounded-lg ring-1 ring-border">
                {list.length === 0 && <p className="px-3 py-3 text-sm text-muted-foreground">없음</p>}
                {list.map((t) => (
                  <Link key={t.href} href={t.href} className="flex items-center gap-2 border-b border-border px-3 py-2.5 text-sm last:border-0 hover:bg-accent/40">
                    <CircleAlert className="h-4 w-4 text-muted-foreground" /><span className="flex-1">{t.text}</span><ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </Link>
                ))}
              </div>
            </section>
            <section>
              <h2 className="mb-2 text-sm font-medium">다가오는 이벤트</h2>
              <div className="rounded-lg ring-1 ring-border">
                {d.upcoming.length === 0 && <p className="px-3 py-3 text-sm text-muted-foreground">예정 없음</p>}
                {d.upcoming.map((e) => (
                  <Link key={e.id} href={`/lolbugi/admin/events/${e.id}`} className="flex items-center gap-2 border-b border-border px-3 py-2.5 text-sm last:border-0 hover:bg-accent/40">
                    <CalendarDays className="h-4 w-4 text-muted-foreground" /><span className="flex-1 truncate">{e.name}</span><span className="text-xs text-muted-foreground">{md(e.at)} · {e.people}명</span>
                  </Link>
                ))}
              </div>
            </section>
            {d.scrim && (
              <section>
                <h2 className="mb-2 text-sm font-medium">최근 30일 내전 많이 한 사람</h2>
                <div className="rounded-lg ring-1 ring-border">
                  {d.scrim.hot.map((p, i) => (
                    <div key={p.name} className="flex items-center gap-2 border-b border-border px-3 py-2 text-sm last:border-0">
                      <span className="w-4 text-xs text-muted-foreground">{i + 1}</span><span className="flex-1">{p.name}</span>
                      <span className="text-xs tabular-nums text-muted-foreground">{p.games}판 · {p.winRate}%</span>
                    </div>
                  ))}
                  <div className="px-3 py-2 text-[11px] text-muted-foreground">마지막 수집 {ago(d.scrim.lastSync)}</div>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────── 시안 3: 검색형 ───────── */
function LauncherHome({ d }: { d: HomeSummary }) {
  const [q, setQ] = useState('');
  const menus = MENU.filter((m) => !m.superOnly || d.isSuper);
  const results = useMemo(() => {
    if (!q.trim()) return [];
    const ms = menus.filter((m) => matches(m.title, q) || matches(m.sub, q))
      .map((m) => ({ href: m.href, label: m.title, sub: '메뉴', Icon: m.Icon }));
    const ps = d.members.filter((m) => matches(m.name, q) || (m.lolId ? matches(m.lolId, q) : false)).slice(0, 8)
      .map((m) => ({ href: `/lolbugi/admin/members/${m.id}`, label: m.name, sub: m.lolId ?? '회원', Icon: Users }));
    return [...ms, ...ps];
  }, [q, d.members, menus]);
  const list = todos(d);

  return (
    <div className="mx-auto max-w-2xl px-6 py-14">
      <div className="text-center">
        <Sparkles className="mx-auto h-6 w-6 text-muted-foreground" />
        <h1 className="mt-3 text-2xl font-bold tracking-tight">무엇을 찾으세요?</h1>
        <p className="mt-1 text-sm text-muted-foreground">회원 이름 · 롤 아이디 · 초성 · 메뉴 이름</p>
      </div>
      <div className="relative mt-6">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="예: ㅂㅌㅈ, 회비, 고멘나사나이"
          className="w-full rounded-2xl border border-border bg-card py-4 pl-12 pr-4 text-base shadow-sm outline-none focus:border-foreground/30" />
        {q && (
          <div className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-2xl border border-border bg-popover shadow-xl">
            {results.length === 0 && <div className="px-4 py-4 text-sm text-muted-foreground">결과 없음</div>}
            {results.map((r) => (
              <Link key={r.href} href={r.href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-accent">
                <r.Icon className="h-4 w-4 text-muted-foreground" /><span className="text-sm font-medium">{r.label}</span>
                <span className="ml-auto truncate text-xs text-muted-foreground">{r.sub}</span>
              </Link>
            ))}
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap justify-center gap-2 text-xs">
        <span className="rounded-full bg-muted px-3 py-1">잔액 {won(d.balance)}</span>
        <span className="rounded-full bg-muted px-3 py-1">회원 {d.memberCount}명</span>
        {list.map((t) => (
          <Link key={t.href} href={t.href} className="rounded-full px-3 py-1 font-medium ring-1 ring-foreground/25 hover:bg-accent">{t.text}</Link>
        ))}
      </div>

      <div className="mt-10 grid grid-cols-3 gap-3">
        {menus.map((m) => (
          <Link key={m.href} href={m.href} className="group rounded-2xl p-4 ring-1 ring-border transition-all hover:-translate-y-0.5 hover:bg-accent/40">
            <m.Icon className="h-5 w-5 text-muted-foreground group-hover:text-foreground" />
            <div className="mt-3 text-sm font-semibold">{m.title}</div>
            <div className="text-xs text-muted-foreground">{m.sub}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
