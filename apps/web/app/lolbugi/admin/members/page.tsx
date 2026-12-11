import { serverFetch } from '@/lib/api';
import { ErrorBox } from '@/components/ui/admin-kit';
import MembersTable, { type MemberRow } from './members-table';

export default async function MembersPage() {
  let members: MemberRow[] = [];
  let error: string | null = null;
  try {
    const res = await serverFetch('/api/lolbugi/members');
    if (!res.ok) throw new Error(`${res.status}`);
    members = await res.json();
  } catch (e) {
    error = (e as Error).message;
  }
  return (
    <main className="mx-auto max-w-5xl">
      {error ? <ErrorBox>회원을 불러오지 못했습니다 ({error})</ErrorBox> : <MembersTable members={members} />}
    </main>
  );
}
