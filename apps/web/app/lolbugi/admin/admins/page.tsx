import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';
import { ErrorBox, PageHeader } from '@/components/ui/admin-kit';
import AdminsClient, { type Admin } from './admins-client';

export default async function AdminsPage() {
  // SUPER 아니면 홈으로 리다이렉트
  const meRes = await serverFetch('/api/auth/me');
  const me: { id: number; role: string } | null = meRes.ok ? (await meRes.json()).user : null;
  if (!me || me.role !== 'SUPER') redirect('/lolbugi/admin?denied=super');

  const res = await serverFetch('/api/admins').catch(() => null);
  const admins: Admin[] | null = res?.ok ? await res.json() : null;
  return (
    <main className="mx-auto max-w-5xl">
      {admins ? <AdminsClient admins={admins} meId={me.id} /> : (
        <>
          <PageHeader title="계정 · 권한" />
          <ErrorBox>관리자 목록을 불러오지 못했습니다</ErrorBox>
        </>
      )}
    </main>
  );
}
