import { serverFetch } from '@/lib/api';
import MembersTable, { type Member } from './members-table';
import NewMemberButton from './new-member-button';

async function getMembers(): Promise<Member[]> {
  const res = await serverFetch('/api/lolbugi/members');
  if (!res.ok) throw new Error(`Failed: ${res.status}`);
  return res.json();
}

function buildCurrentUrl(searchParams: Record<string, string | string[] | undefined>): string {
  const base = '/lolbugi/admin/members';
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(searchParams)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) v.forEach((x) => params.append(k, x));
    else params.set(k, v);
  }
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  let members: Member[] = [];
  let error: string | null = null;
  try {
    members = await getMembers();
  } catch (e) {
    error = (e as Error).message;
  }

  const currentUrl = buildCurrentUrl(searchParams);

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">회원 관리</h1>
          <p className="mt-1 text-xs text-muted-foreground">총 {members.length}명</p>
        </div>
        <NewMemberButton currentUrl={currentUrl} />
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          API 호출 실패: {error}
        </div>
      )}

      <MembersTable members={members} />
    </main>
  );
}
