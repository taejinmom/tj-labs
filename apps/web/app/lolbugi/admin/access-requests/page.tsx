import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';
import { ErrorBox, PageHeader } from '@/components/ui/admin-kit';
import AccessRequestsClient, { type AccessRequest } from './access-requests-client';

export default async function AccessRequestsPage() {
  const meRes = await serverFetch('/api/auth/me');
  const me: { role: string } | null = meRes.ok ? (await meRes.json()).user : null;
  if (!me || (me.role !== 'SUPER' && me.role !== 'ADMIN')) redirect('/lolbugi/admin?denied=super');

  const res = await serverFetch('/api/access-requests').catch(() => null);
  const requests: AccessRequest[] | null = res?.ok ? await res.json() : null;
  return (
    <main className="mx-auto max-w-5xl">
      {requests ? <AccessRequestsClient requests={requests} isSuper={me.role === 'SUPER'} /> : (
        <>
          <PageHeader title="가입 요청" />
          <ErrorBox>가입 요청을 불러오지 못했습니다</ErrorBox>
        </>
      )}
    </main>
  );
}
