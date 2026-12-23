import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';
import TiersClient, { type MemberRow, type TopPlayer } from './tiers-client';

export const dynamic = 'force-dynamic';

export default async function TiersPage() {
  // 권한 체크 — SUPER·ADMIN 은 항상, 그 외는 핀볼로 뽑혀 권한 기간 안인 사람만 (2026-12-23 박태진)
  const meRes = await serverFetch('/api/auth/me');
  if (!meRes.ok) redirect('/login');
  const me = (await meRes.json()).user as { role: string; memberId: number | null };
  const [topRes, desRes] = await Promise.all([
    serverFetch('/api/lolbugi/scrim-stats/top-players'),
    serverFetch('/api/lolbugi/scrim-stats/top-players/designated'),
  ]);
  const top: TopPlayer[] = topRes.ok ? await topRes.json() : [];
  const des = (desRes.ok ? await desRes.json() : { memberIds: [], members: [], from: null, until: null }) as { memberIds: number[]; members: { id: number; name: string }[]; from: string | null; until: string | null };
  const privileged = me.role === 'SUPER' || me.role === 'ADMIN';
  const isTop10 = me.memberId != null && des.memberIds.includes(me.memberId);
  if (!privileged && !isTop10) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10 text-white/80">
        <h1 className="mb-3 text-xl font-bold">티어 지정</h1>
        <p>핀볼로 뽑힌 사람만 (권한 기간 안에) 티어를 지정할 수 있습니다.</p>
      </main>
    );
  }
  const memRes = await serverFetch('/api/lolbugi/members');
  const members: MemberRow[] = memRes.ok ? await memRes.json() : [];
  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <TiersClient members={members} top={top} granted={des.members.map((m) => m.name)} from={des.from} until={des.until} />
    </main>
  );
}
