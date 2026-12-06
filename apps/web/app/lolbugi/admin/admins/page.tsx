import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';
import AdminsClient from './admins-client';

type Admin = {
  id: number;
  username: string;
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
  role: string;
  createdAt: string;
  lastLoginAt: string | null;
};

type Me = { id: number; username: string; name: string | null; role: string };

async function getAdmins(): Promise<Admin[]> {
  const res = await serverFetch('/api/admins');
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

async function getMe(): Promise<Me | null> {
  const res = await serverFetch('/api/auth/me');
  if (!res.ok) return null;
  const data = await res.json();
  return data.user;
}

export default async function AdminsPage() {
  // SUPER 아니면 홈으로 리다이렉트
  const me = await getMe();
  if (!me || me.role !== 'SUPER') {
    redirect('/lolbugi/admin');
  }

  let admins: Admin[] = [];
  let error: string | null = null;

  try {
    admins = await getAdmins();
  } catch (e) {
    error = (e as Error).message;
  }

  return (
    <main>
      <h1>관리자</h1>
      <p style={{ color: 'var(--legacy-muted)' }}>
        시스템에 접근 가능한 관리자 계정 · 총 {admins.length}명
      </p>

      {error && (
        <div className="card" style={{ borderColor: '#ef4444', color: '#fca5a5' }}>
          API 호출 실패: {error}
        </div>
      )}

      <AdminsClient admins={admins} meId={me?.id ?? null} meRole={me?.role ?? null} />
    </main>
  );
}
