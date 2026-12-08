import { serverFetch } from '@/lib/api';
import StatsClient, { type Summary, type Champions, type Account, type MemberLite } from './stats-client';

export const dynamic = 'force-dynamic';

async function getJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const res = await serverFetch(path);
    return res.ok ? ((await res.json()) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default async function StatsPage() {
  const [summary, champions, accounts, members] = await Promise.all([
    getJson<Summary | null>('/api/lolbugi/scrim-stats', null),
    getJson<Champions>('/api/lolbugi/scrim-stats/champions', { version: '', champions: {} }),
    getJson<Account[]>('/api/lolbugi/scrim-stats/accounts', []),
    getJson<MemberLite[]>('/api/lolbugi/members', []),
  ]);

  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      {summary ? (
        <StatsClient summary={summary} champions={champions} accounts={accounts} members={members} />
      ) : (
        <p className="text-sm text-muted-foreground">통계를 불러오지 못했습니다.</p>
      )}
    </main>
  );
}
