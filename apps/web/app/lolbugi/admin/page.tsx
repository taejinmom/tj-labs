import Link from 'next/link';
import {
  Users, Wallet, Trophy, Swords, BookOpen,
  ChevronRight, Calendar, Plus, Minus, Activity, BarChart3,
} from 'lucide-react';
import { serverFetch } from '@/lib/api';

type Menu = {
  key: string;
  href: string;
  title: string;
  description: string;
  Icon: typeof Users;
  accent: string;
};

const MENU: Menu[] = [
  { key: 'members', href: '/lolbugi/admin/members', title: '회원 관리',   description: '멤버 · 티어 · 라인',    Icon: Users,    accent: 'text-sky-400' },
  { key: 'fees',    href: '/lolbugi/admin/fees',    title: '회비 관리',   description: '분기별 회비 납부 현황',  Icon: Wallet,   accent: 'text-emerald-400' },
  { key: 'events',  href: '/lolbugi/admin/events',  title: '이벤트',      description: '토너먼트 · 리그전 참가비', Icon: Trophy,   accent: 'text-amber-400' },
  { key: 'scrim',   href: '/lolbugi/admin/scrim',   title: '내전 팀 짜기', description: '티어 · 전적 기반 밸런싱',  Icon: Swords,   accent: 'text-rose-400' },
  { key: 'stats',   href: '/lolbugi/admin/stats',   title: '내전 통계',   description: '추천 내부티어 · 맞라인 · 궁합 · 상대 전적', Icon: BarChart3, accent: 'text-violet-400' },
  { key: 'ledger',  href: '/lolbugi/admin/ledger',  title: '장부',        description: '수입 · 지출 · 잔액',    Icon: BookOpen, accent: 'text-purple-400' },
];

type BalanceData = {
  totalBalance: number;
  recent: Array<{
    id: number;
    type: string;
    category: string;
    amount: number;
    description: string | null;
    occurredAt: string;
    member: { id: number; name: string } | null;
    relatedTeam: string | null;
  }>;
};

type EventItem = {
  id: number;
  name: string;
  type: string;
  heldAt: string;
  _count: { participations: number };
};

type MenuStatus = 'PUBLIC' | 'PREVIEW' | 'HIDDEN';

async function getData() {
  const [balanceRes, membersRes, eventsRes, visRes, meRes] = await Promise.all([
    serverFetch('/api/lolbugi/transactions/balance'),
    serverFetch('/api/lolbugi/members'),
    serverFetch('/api/lolbugi/events'),
    serverFetch('/api/settings/menu-visibility'),
    serverFetch('/api/auth/me'),
  ]);
  const balance: BalanceData = balanceRes.ok ? await balanceRes.json() : { totalBalance: 0, recent: [] };
  const members: unknown[] = membersRes.ok ? await membersRes.json() : [];
  const events: EventItem[] = eventsRes.ok ? await eventsRes.json() : [];
  const visibility: Record<string, MenuStatus> = visRes.ok ? await visRes.json() : {};
  const meJson = meRes.ok ? await meRes.json() : null;
  const role: string = meJson?.user?.role ?? 'ADMIN';

  const now = Date.now();
  const upcoming = events
    .filter((e) => new Date(e.heldAt).getTime() >= now - 24 * 60 * 60 * 1000)
    .sort((a, b) => new Date(a.heldAt).getTime() - new Date(b.heldAt).getTime())
    .slice(0, 3);

  return {
    balance: balance.totalBalance,
    recent: balance.recent.slice(0, 8),
    memberCount: members.length,
    eventCount: events.length,
    upcoming,
    visibility,
    role,
  };
}

const TYPE_LABEL: Record<string, string> = {
  TOURNAMENT: '토너먼트',
  SCRIM_LEAGUE: '내전 리그',
  ETC: '기타',
};

const CATEGORY_LABEL: Record<string, string> = {
  FEE_INCOME: '회비 수금',
  EVENT_INCOME: '이벤트 수금',
  REFUND: '환급',
  EVENT_COST: '이벤트 운영비',
  MISC: '기타',
  OTHER_INCOME: '기타 수입',
};

export default async function LolbugiAdminHome() {
  let data;
  try {
    data = await getData();
  } catch {
    data = { balance: 0, recent: [], memberCount: 0, eventCount: 0, upcoming: [], visibility: {}, role: 'ADMIN' };
  }
  const isSuper = data.role === 'SUPER';
  const visibleMenus = MENU.filter((m) => {
    const status = data.visibility[m.key] ?? 'PUBLIC';
    if (status === 'PUBLIC') return true;
    if (status === 'PREVIEW') return isSuper;
    return false; // HIDDEN
  });

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      {/* 상단 지표 */}
      <section className="grid gap-3 sm:grid-cols-3">
        <MetricCard
          label="주머니"
          value={`₩${data.balance.toLocaleString()}`}
          Icon={Wallet}
          accent="text-emerald-400"
          href="/lolbugi/admin/ledger"
        />
        <MetricCard
          label="회원"
          value={`${data.memberCount}명`}
          Icon={Users}
          accent="text-sky-400"
          href="/lolbugi/admin/members"
        />
        <MetricCard
          label={data.upcoming[0] ? '다가올 이벤트' : '이벤트'}
          value={
            data.upcoming[0]
              ? data.upcoming[0].name
              : data.eventCount > 0
                ? `${data.eventCount}개 기록`
                : '없음'
          }
          sub={
            data.upcoming[0]
              ? new Date(data.upcoming[0].heldAt).toLocaleDateString('ko-KR')
              : undefined
          }
          Icon={Trophy}
          accent="text-amber-400"
          href="/lolbugi/admin/events"
        />
      </section>

      {/* 좌측: 메뉴, 우측: 최근 활동 */}
      <section className="mt-6 grid gap-4 lg:grid-cols-[1fr,1.1fr]">
        {/* 메뉴 */}
        <div className="rounded-md border border-border bg-card p-4">
          <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
            <ChevronRight className="h-4 w-4 text-muted-foreground" /> 바로가기
          </h2>
          <ul className="space-y-1">
            {visibleMenus.map((m) => {
              const status = data.visibility[m.key] ?? 'PUBLIC';
              return (
                <li key={m.href}>
                  <Link
                    href={m.href}
                    className="group flex items-center gap-3 rounded-md px-3 py-2.5 transition-colors hover:bg-muted/40"
                  >
                    <m.Icon className={`h-4 w-4 flex-shrink-0 ${m.accent}`} strokeWidth={1.75} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-medium">{m.title}</span>
                        {status === 'PREVIEW' && (
                          <span className="rounded border border-amber-400/60 bg-amber-400/10 px-1 py-0.5 text-[9px] font-semibold uppercase text-amber-400">
                            Preview
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">{m.description}</div>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        {/* 최근 활동 */}
        <div className="rounded-md border border-border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <Activity className="h-4 w-4 text-muted-foreground" /> 최근 활동
            </h2>
            <Link
              href="/lolbugi/admin/ledger"
              className="text-[11px] text-muted-foreground hover:text-foreground"
            >
              장부 전체 →
            </Link>
          </div>

          {/* 다가올 이벤트 (있으면) */}
          {data.upcoming.length > 0 && (
            <div className="mb-3 space-y-1.5">
              {data.upcoming.map((e) => (
                <Link
                  key={e.id}
                  href={`/lolbugi/admin/events/${e.id}`}
                  className="flex items-center gap-2 rounded-md border border-amber-400/30 bg-amber-400/5 px-2.5 py-2 text-xs hover:border-amber-400/60"
                >
                  <Calendar className="h-3.5 w-3.5 flex-shrink-0 text-amber-400" />
                  <div className="flex-1 min-w-0">
                    <div className="truncate font-medium">{e.name}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {TYPE_LABEL[e.type] ?? e.type} · {new Date(e.heldAt).toLocaleDateString('ko-KR')} · {e._count.participations}명
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}

          {data.recent.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              아직 거래가 없어요.
            </p>
          ) : (
            <ul className="divide-y divide-border/50">
              {data.recent.map((t) => {
                const isIncome = t.type === 'INCOME';
                const Icon = isIncome ? Plus : Minus;
                return (
                  <li key={t.id} className="flex items-center gap-2.5 py-2 text-xs">
                    <Icon
                      className={`h-3.5 w-3.5 flex-shrink-0 ${
                        isIncome ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="truncate">
                        <span className="font-medium">
                          {t.description || CATEGORY_LABEL[t.category] || t.category}
                        </span>
                        {t.member && (
                          <span className="ml-1 text-muted-foreground">· {t.member.name}</span>
                        )}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {new Date(t.occurredAt).toLocaleDateString('ko-KR')}
                      </div>
                    </div>
                    <div
                      className={`font-semibold tabular-nums ${
                        isIncome ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {isIncome ? '+' : '-'}₩{t.amount.toLocaleString()}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}

function MetricCard({
  label,
  value,
  sub,
  Icon,
  accent,
  href,
}: {
  label: string;
  value: string;
  sub?: string;
  Icon: typeof Users;
  accent: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-3 rounded-md border border-border bg-card p-4 transition-colors hover:border-primary/40"
    >
      <div className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-md bg-muted/40 ${accent}`}>
        <Icon className="h-5 w-5" strokeWidth={1.75} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-[11px] text-muted-foreground">{label}</div>
        <div className="truncate text-lg font-semibold tracking-tight">{value}</div>
        {sub && <div className="text-[10px] text-muted-foreground">{sub}</div>}
      </div>
    </Link>
  );
}
