import { requireScrimMenu } from '@/lib/menus-server';
import { serverFetch } from '@/lib/api';
import CaptainClient from './captain-client';
import type { ScrimMember } from '../lineup';

export const dynamic = 'force-dynamic';

export default async function CaptainPage() {
  await requireScrimMenu('captain');
  let members: ScrimMember[] = [];
  let error: string | null = null;
  try {
    const res = await serverFetch('/api/lolbugi/members');
    if (!res.ok) throw new Error(`${res.status}`);
    members = ((await res.json()) as ScrimMember[]).filter((m) => m.status !== 'LEFT');
  } catch (e) {
    error = (e as Error).message;
  }
  return (
    <main>
      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">회원 목록 불러오기 실패 · {error}</div>
      ) : (
        <CaptainClient members={members} />
      )}
    </main>
  );
}
