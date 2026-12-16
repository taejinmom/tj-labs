import { serverFetch } from '@/lib/api';
import { PageHeader, ErrorBox } from '@/components/ui/admin-kit';
import SetupClient, { type MemberCandidate, type MeInfo } from './setup-client';

export const dynamic = 'force-dynamic';

export default async function MyMemberSetupPage() {
  let me: MeInfo | null = null;
  let candidates: MemberCandidate[] = [];
  let error: string | null = null;
  try {
    const [meRes, cRes] = await Promise.all([
      serverFetch('/api/auth/me'),
      serverFetch('/api/auth/me/member/candidates'),
    ]);
    if (!meRes.ok) throw new Error(`로그인 상태를 확인하지 못했습니다 (${meRes.status})`);
    me = (await meRes.json()).user as MeInfo;
    if (cRes.ok) candidates = await cRes.json();
  } catch (e) {
    error = (e as Error).message;
  }
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <PageHeader title="내 회원 연결" sub="내 로그인 계정과 롤부기 회원 정보를 묶어 둡니다. 묶인 회원 기준으로 내 전적·궁합·내부티어를 보여 줍니다." />
      {error || !me ? (
        <ErrorBox>{error ?? '로그인이 필요합니다'}</ErrorBox>
      ) : (
        <SetupClient me={me} candidates={candidates} />
      )}
    </main>
  );
}
