import { requireScrimMenu } from '@/lib/menus-server';
import { serverFetch } from '@/lib/api';
import LadderClient from './ladder-client';
import type { RosterMember } from '../roster';

export const dynamic = 'force-dynamic';

export default async function LadderPage({ searchParams }: { searchParams: { names?: string | string[] } }) {
  await requireScrimMenu('ladder');
  // 이름 알아보기·「회원 무작위 넣기」용 — 못 불러와도 사다리는 쓸 수 있다
  let members: RosterMember[] = [];
  try {
    const res = await serverFetch('/api/lolbugi/members');
    if (res.ok) {
      const list: (RosterMember & { status?: string })[] = await res.json();
      members = list.filter((m) => m.status !== 'LEFT').map(({ id, name, lolId }) => ({ id, name, lolId }));
    }
  } catch {
    // 무시
  }
  // 팀 짜기의 「이 명단으로 사다리」에서 넘어온 이름
  const names = typeof searchParams.names === 'string' ? searchParams.names.split(',').filter(Boolean) : [];
  return (
    <main>
      <LadderClient key={names.join()} members={members} initialNames={names} />
    </main>
  );
}
