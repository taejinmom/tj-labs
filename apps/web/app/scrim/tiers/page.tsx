import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';
import TiersClient, { type MemberRow, type TopPlayer } from './tiers-client';

export const dynamic = 'force-dynamic';

export default async function TiersPage() {
  // 권한 체크 — SUPER·ADMIN 은 항상, USER 는 이번 달 Top 10 만
  const meRes = await serverFetch('/api/auth/me');
  if (!meRes.ok) redirect('/login');
  const me = (await meRes.json()).user as { role: string; memberId: number | null };
  const topRes = await serverFetch('/api/lolbugi/scrim-stats/top-players');
  const top: TopPlayer[] = topRes.ok ? await topRes.json() : [];
  const privileged = me.role === 'SUPER' || me.role === 'ADMIN';
  const isTop10 = me.memberId != null && top.some((t) => t.memberId === me.memberId);
  if (!privileged && !isTop10) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10 text-white/80">
        <h1 className="mb-3 text-xl font-bold">티어 지정</h1>
        <p>이번 달 Top 10 플레이어만 접근할 수 있습니다. (내 회원이 연결되지 않았다면 먼저 <a href="/lolbugi/me/setup" className="underline">연결</a>해 주세요)</p>
      </main>
    );
  }
  const memRes = await serverFetch('/api/lolbugi/members');
  const members: MemberRow[] = memRes.ok ? await memRes.json() : [];
  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <TiersClient members={members} top={top} />
    </main>
  );
}
