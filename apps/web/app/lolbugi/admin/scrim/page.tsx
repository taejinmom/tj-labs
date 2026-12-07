import { serverFetch } from '@/lib/api';
import ScrimClient, { type ScrimMember } from './scrim-client';

async function getMembers(): Promise<ScrimMember[]> {
  const res = await serverFetch('/api/lolbugi/members');
  if (!res.ok) throw new Error(`Failed: ${res.status}`);
  return res.json();
}

export default async function ScrimPage() {
  let members: ScrimMember[] = [];
  let error: string | null = null;
  try {
    members = await getMembers();
  } catch (e) {
    error = (e as Error).message;
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          멤버 로드 실패: {error}
        </div>
      ) : (
        <ScrimClient members={members} />
      )}
    </main>
  );
}
