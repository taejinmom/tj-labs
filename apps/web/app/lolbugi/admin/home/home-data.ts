import { serverFetch } from '@/lib/api';
import type { HomeSummary } from './home-layouts';

// 관리 홈에 쓰는 숫자 모음 (세 레이아웃 공통)

async function get<T>(path: string, fallback: T): Promise<T> {
  try {
    const res = await serverFetch(path);
    return res.ok ? ((await res.json()) as T) : fallback;
  } catch {
    return fallback;
  }
}

type Tx = { id: number; type: string; category: string; amount: number; description: string | null; occurredAt: string; member: { name: string } | null };

export async function getHomeSummary(): Promise<HomeSummary> {
  const [balance, members, events, pivot, pending, stats, accounts, me, visibility] = await Promise.all([
    get<{ totalBalance: number; recent: Tx[]; feesTotal?: number }>('/api/lolbugi/transactions/balance', { totalBalance: 0, recent: [] }),
    get<{ id: number; name: string; lolId: string | null; status: string }[]>('/api/lolbugi/members', []),
    get<{ id: number; name: string; heldAt: string; _count: { participations: number } }[]>('/api/lolbugi/events', []),
    get<{ rows: { memberId: number; status: string; byPeriod: Record<string, { status: string } | null> }[]; summary: { currentPeriod: { year: number; quarter: number } } } | null>('/api/lolbugi/fees/pivot?count=1', null),
    get<{ count: number } | null>('/api/access-requests/count-pending', null),
    get<{ totals: { matches: number; to: string | null }; lastSync: { finishedAt: string | null; startedAt: string } | null; players: { name: string; memberId: number | null; games30d: number; winRate: number; games: number }[] } | null>('/api/lolbugi/scrim-stats', null),
    get<{ memberId: number | null; groupGames: number | null; departed?: boolean }[]>('/api/lolbugi/scrim-stats/accounts', []),
    get<{ user?: { name: string | null; username: string; role: string } } | null>('/api/auth/me', null),
    get<HomeSummary['visibility']>('/api/settings/menu-visibility', {}),
  ]);

  const active = members.filter((m) => m.status !== 'LEFT');
  const cur = pivot ? `${pivot.summary.currentPeriod.year}Q${pivot.summary.currentPeriod.quarter}` : null;
  const unpaid = pivot && cur
    ? pivot.rows.filter((r) => r.status !== 'LEFT' && r.byPeriod[cur]?.status !== 'PAID').length
    : 0;
  const now = Date.now();

  const data: HomeSummary = {
    name: me?.user?.name ?? me?.user?.username ?? '운영진',
    isSuper: me?.user?.role === 'SUPER',
    period: pivot ? { year: pivot.summary.currentPeriod.year, quarter: pivot.summary.currentPeriod.quarter } : null,
    balance: balance.totalBalance,
    recent: balance.recent.slice(0, 6).map((t) => ({
      id: t.id, income: t.type === 'INCOME', amount: t.amount, title: t.description || t.category, who: t.member?.name ?? null, at: t.occurredAt,
    })),
    memberCount: active.length,
    members: active.map((m) => ({ id: m.id, name: m.name, lolId: m.lolId })),
    unpaid,
    pendingRequests: pending?.count ?? 0,
    unlinkedAccounts: accounts.filter((a) => !a.memberId && !a.departed && (a.groupGames ?? 0) >= 5).length,
    upcoming: events
      .filter((e) => new Date(e.heldAt).getTime() >= now - 86_400_000)
      .sort((a, b) => +new Date(a.heldAt) - +new Date(b.heldAt))
      .slice(0, 3)
      .map((e) => ({ id: e.id, name: e.name, at: e.heldAt, people: e._count.participations })),
    scrim: stats ? {
      matches: stats.totals.matches,
      lastMatch: stats.totals.to,
      lastSync: stats.lastSync?.finishedAt ?? stats.lastSync?.startedAt ?? null,
      hot: stats.players.filter((p) => p.memberId).sort((a, b) => b.games30d - a.games30d).slice(0, 3)
        .map((p) => ({ name: p.name, games: p.games30d, winRate: p.winRate })),
    } : null,
    visibility,
  };
  return data;
}
