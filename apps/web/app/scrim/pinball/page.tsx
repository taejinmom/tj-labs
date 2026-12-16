import { requireScrimMenu } from '@/lib/menus-server';
import { serverFetch } from '@/lib/api';
import PinballClient, { type PinballMember } from './pinball-client';

export const dynamic = 'force-dynamic';

export default async function PinballPage() {
  await requireScrimMenu('pinball');
  // 나간 회원 구분·이름 알아보기용 — 못 불러와도 이름만 모드는 쓸 수 있다
  let members: PinballMember[] = [];
  try {
    const res = await serverFetch('/api/lolbugi/members');
    if (res.ok) {
      const list: PinballMember[] = await res.json();
      members = list.map(({ id, name, lolId, status }) => ({ id, name, lolId, status }));
    }
  } catch {
    // 무시
  }
  return (
    <main>
      <PinballClient members={members} />
    </main>
  );
}
