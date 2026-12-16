import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';

export const dynamic = 'force-dynamic';

// 첫 화면 — 마지막에 쓰던 탭으로 바로 연다. 처음이면 내전.
export default async function RootPage() {
  const area = cookies().get('lolbugi_area')?.value;
  if (area === 'admin') redirect('/lolbugi/admin');
  if (area === 'league') {
    // 리그는 SUPER 만 — 권한이 없어졌으면 내전으로
    const res = await serverFetch('/api/auth/me');
    const me = res.ok ? (await res.json())?.user : null;
    redirect(me?.role === 'SUPER' ? '/league' : '/scrim');
  }
  redirect('/scrim');
}
