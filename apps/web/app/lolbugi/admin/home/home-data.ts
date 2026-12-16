import { serverFetch } from '@/lib/api';
import type { HomeSummary } from './home-layouts';

// 관리 홈에 쓰는 숫자 모음 (세 레이아웃 공통)

async function get<T>(path: string, fallback: T): Promise<T> {
  try {
    const res = await serverFetch(path);
    return res.ok ? ((await res.json()) as T) : fallback;
  } catch (e) {
    if (isRedirect(e)) throw e;
    return fallback;
  }
}
const isRedirect = (e: unknown) => typeof (e as { digest?: unknown })?.digest === 'string';

/** 잔액·명단은 못 읽었을 때 0 으로 보이면 안 되므로 오류 화면으로 보낸다 */
async function must<T>(path: string): Promise<T> {
  const res = await serverFetch(path);
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return res.json() as Promise<T>;
}

const CATEGORY_LABELS: Record<string, string> = { REFUND: '환급', EVENT_COST: '행사 운영비', MISC: '기타', OTHER_INCOME: '기타 수입' };

type Tx = { id: number; type: string; category: string; amount: number; description: string | null; occurredAt: string; member: { name: string } | null };

export async function getHomeSummary(): Promise<HomeSummary> {
  const [balance, members, events, fees, pending, stats, accounts, ratings, me, visibility] = await Promise.all([
    must<{ totalBalance: number; recent: Tx[] }>('/api/lolbugi/transactions/balance'),
    must<{ id: number; name: string; lolId: string | null; status: string }[]>('/api/lolbugi/members'),
    get<{ id: number; name: string; heldAt: string; _count: { participations: number } }[]>('/api/lolbugi/events', []),
    must<{ period: { year: number; quarter: number }; summary: { unpaidCount: number } }>('/api/lolbugi/fees/by-period'),
    get<{ count: number } | null>('/api/access-requests/count-pending', null),
    get<{ totals: { matches: number; matches7d?: number; to: string | null }; lastSync: { finishedAt: string | null; startedAt: string } | null; players: { name: string; memberId: number | null; games30d: number; winRate: number; games: number }[] } | null>('/api/lolbugi/scrim-stats', null),
    get<{ memberId: number | null; groupGames: number | null; departed?: boolean }[]>('/api/lolbugi/scrim-stats/accounts', []),
    get<{ memberId: number; lanes: Record<string, { games: number; fit: 'main' | 'sub' | 'off' }> }[]>('/api/lolbugi/scrim-stats/team-ratings', []),
    get<{ user?: { name: string | null; username: string; role: string; memberId?: number | null } } | null>('/api/auth/me', null),
    get<HomeSummary['visibility']>('/api/settings/my-menus', {}),
  ]);

  const active = members.filter((m) => m.status !== 'LEFT');
  const unpaid = fees?.summary.unpaidCount ?? 0; // 회비 화면과 같은 값
  const now = Date.now();
  // 실제로 가장 많이 선 라인이 선언 주라인과 다른 회원 수 (5판+)
  const laneMismatchCount = ratings.filter((r) => {
    const top = Object.entries(r.lanes).filter(([, v]) => v.games >= 5).sort((a, b) => b[1].games - a[1].games)[0];
    return top && top[1].fit !== 'main';
  }).length;

  const data: HomeSummary = {
    name: me?.user?.name ?? me?.user?.username ?? '운영진',
    isSuper: me?.user?.role === 'SUPER',
    period: fees?.period ?? null,
    balance: balance.totalBalance,
    recent: balance.recent.slice(0, 6).map((t) => ({
      id: t.id, income: t.type === 'INCOME', amount: t.amount, title: t.description || CATEGORY_LABELS[t.category] || t.category, who: t.member?.name ?? null, at: t.occurredAt,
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
      matches7d: stats.totals.matches7d ?? 0,
      lastMatch: stats.totals.to,
      lastSync: stats.lastSync?.finishedAt ?? stats.lastSync?.startedAt ?? null,
      hot: stats.players.filter((p) => p.memberId).sort((a, b) => b.games30d - a.games30d).slice(0, 3)
        .map((p) => ({ name: p.name, games: p.games30d, winRate: p.winRate })),
    } : null,
    laneMismatchCount,
    myMemberId: me?.user?.memberId ?? null,
    visibility,
  };
  return data;
}
