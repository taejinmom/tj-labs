import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';
import TiersClient, { type MemberRow, type TopPlayer } from './tiers-client';
import { TierChangeLog } from '@/components/tier-change-log';

export const dynamic = 'force-dynamic';

export default async function TiersPage() {
  // 권한 체크 — 「티어 지정」 메뉴 권한 (읽기 이상이면 화면, 쓰기면 저장) (2026-12-23 박태진)
  const accRes = await serverFetch('/api/settings/my-access');
  if (accRes.status === 401) redirect('/login');
  const access = (accRes.ok ? await accRes.json() : {}) as Record<string, string>;
  const [topRes, desRes] = await Promise.all([
    serverFetch('/api/lolbugi/scrim-stats/top-players'),
    serverFetch('/api/lolbugi/scrim-stats/top-players/designated'),
  ]);
  const top: TopPlayer[] = topRes.ok ? await topRes.json() : [];
  const des = (desRes.ok ? await desRes.json() : { memberIds: [], members: [], from: null, until: null }) as { memberIds: number[]; members: { id: number; name: string }[]; from: string | null; until: string | null };
  if (!access.tiers || access.tiers === 'NONE') {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10 text-white/80">
        <h1 className="mb-3 text-xl font-bold">티어 지정</h1>
        <p>티어 지정 권한이 없습니다. 핀볼로 뽑히거나 최고관리자에게 권한을 받으면 들어올 수 있어요.</p>
      </main>
    );
  }
  const memRes = await serverFetch('/api/lolbugi/members');
  const members: MemberRow[] = memRes.ok ? await memRes.json() : [];
  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <TiersClient members={members} top={top} granted={des.members.map((m) => m.name)} from={des.from} until={des.until} canWrite={access.tiers === 'WRITE'} />
      <div className="mt-6 text-white/90 [&_section]:border-white/10 [&_section]:bg-white/[0.03]">
        <TierChangeLog />
      </div>
    </main>
  );
}
