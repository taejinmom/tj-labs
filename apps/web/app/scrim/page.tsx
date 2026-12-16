import { requireScrimMenu } from '@/lib/menus-server';
import { serverFetch } from '@/lib/api';
import ScrimClient, { type ScrimMember } from './scrim-client';

async function getMembers(): Promise<ScrimMember[]> {
  const res = await serverFetch('/api/lolbugi/members');
  if (!res.ok) throw new Error(`Failed: ${res.status}`);
  const list: ScrimMember[] = await res.json();
  return list.filter((m) => m.status !== 'LEFT'); // 나간 사람은 뺀다
}

export default async function ScrimPage() {
  await requireScrimMenu('scrim');
  let members: ScrimMember[] = [];
  let error: string | null = null;
  try {
    members = await getMembers();
  } catch (e) {
    error = (e as Error).message;
  }

  return (
    <main>
      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          회원 목록 불러오기 실패 · {error}
        </div>
      ) : (
        <ScrimClient members={members} />
      )}
    </main>
  );
}
