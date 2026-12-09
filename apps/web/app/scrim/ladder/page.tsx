import { serverFetch } from '@/lib/api';
import LadderClient from './ladder-client';

export const dynamic = 'force-dynamic';

export default async function LadderPage() {
  // 「회원 무작위 넣기」용 이름만 — 못 불러와도 사다리는 쓸 수 있다
  let names: string[] = [];
  try {
    const res = await serverFetch('/api/lolbugi/members');
    if (res.ok) {
      const list: { name: string; status?: string }[] = await res.json();
      names = list.filter((m) => m.status !== 'LEFT').map((m) => m.name);
    }
  } catch {
    // 무시
  }
  return (
    <main>
      <LadderClient memberNames={names} />
    </main>
  );
}
