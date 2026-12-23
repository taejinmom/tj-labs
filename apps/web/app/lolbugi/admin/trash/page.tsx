import { serverFetch } from '@/lib/api';
import { requireSuper } from '@/lib/require-super';
import { ErrorBox, PageHeader } from '@/components/ui/admin-kit';
import TrashClient, { type TrashGroup } from './trash-client';

export const metadata = { title: '삭제된 항목' };
export const dynamic = 'force-dynamic';

export default async function TrashPage() {
  await requireSuper();
  const res = await serverFetch('/api/trash').catch(() => null);
  const groups: TrashGroup[] | null = res?.ok ? await res.json() : null;
  return (
    <main className="mx-auto max-w-5xl">
      {groups ? <TrashClient groups={groups} /> : (
        <>
          <PageHeader title="삭제된 항목" />
          <ErrorBox>삭제된 항목을 불러오지 못했습니다</ErrorBox>
        </>
      )}
    </main>
  );
}
