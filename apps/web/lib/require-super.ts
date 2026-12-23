import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';

// SUPER 전용 화면 진입 확인 — 아니면 홈으로 돌려보낸다. API 도 같은 제한을 건다.
export async function requireSuper(): Promise<void> {
  const res = await serverFetch('/api/auth/me');
  const me = res.ok ? (await res.json())?.user : null;
  if (!me || me.role !== 'SUPER') redirect('/lolbugi/admin?denied=super');
}
