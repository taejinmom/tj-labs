import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';
import type { AccessRequest } from './access-requests-client';
import type { DiscordJoin, MemberApplication } from './member-applications-client';
import RequestsShell from './requests-shell';

const get = async <T,>(url: string): Promise<T | null> => {
  const res = await serverFetch(url).catch(() => null);
  return res?.ok ? ((await res.json()) as T) : null;
};

export default async function AccessRequestsPage() {
  const meRes = await serverFetch('/api/auth/me');
  const me: { role: string } | null = meRes.ok ? (await meRes.json()).user : null;
  if (!me || (me.role !== 'SUPER' && me.role !== 'ADMIN')) redirect('/lolbugi/admin?denied=super');

  const [requests, applications, joins] = await Promise.all([
    get<AccessRequest[]>('/api/access-requests'),
    get<MemberApplication[]>('/api/member-applications'),
    get<{ intent: boolean; rows: DiscordJoin[] }>('/api/member-applications/joins'),
  ]);
  return (
    <main className="mx-auto max-w-5xl">
      <RequestsShell requests={requests} applications={applications} joins={joins?.rows ?? null} intent={!!joins?.intent} isSuper={me.role === 'SUPER'} />
    </main>
  );
}
