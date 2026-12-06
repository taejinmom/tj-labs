import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';
import AccessRequestsClient from './access-requests-client';

type AccessRequest = {
  id: number;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  status: string;
  note: string | null;
  requestedAt: string;
  respondedAt: string | null;
};

type Me = { id: number; username: string; name: string | null; role: string };

async function getMe(): Promise<Me | null> {
  const res = await serverFetch('/api/auth/me');
  if (!res.ok) return null;
  const data = await res.json();
  return data.user;
}

async function getRequests(): Promise<AccessRequest[]> {
  const res = await serverFetch('/api/access-requests');
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

export default async function AccessRequestsPage() {
  const me = await getMe();
  if (!me || me.role !== 'SUPER') {
    redirect('/lolbugi/admin');
  }

  let requests: AccessRequest[] = [];
  let error: string | null = null;
  try {
    requests = await getRequests();
  } catch (e) {
    error = (e as Error).message;
  }

  const pendingCount = requests.filter((r) => r.status === 'PENDING').length;

  return (
    <main>
      <h1>접근 요청 관리</h1>
      <p style={{ color: 'var(--legacy-muted)' }}>
        Google 로그인한 미등록 사용자의 접근 요청
        {' · '}
        <b>대기 {pendingCount}건</b>
      </p>

      {error && (
        <div className="card" style={{ borderColor: '#ef4444', color: '#fca5a5' }}>
          API 호출 실패: {error}
        </div>
      )}

      <AccessRequestsClient requests={requests} />
    </main>
  );
}
