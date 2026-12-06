import { notFound } from 'next/navigation';
import EditForm from './edit-form';

type Member = {
  id: number;
  name: string;
  birthYear: number | null;
  lolId: string | null;
  mainLane: string | null;
  subLane: string | null;
  peakTier: string | null;
  currentTier: string | null;
  address: string | null;
  mbti: string | null;
  intro: string | null;
  noticeChat: boolean;
  recruitChat: boolean;
  mainChat: boolean;
  status: string;
  joinedAt: string;
  leftAt: string | null;
  internalTier: { internalTier: string } | null;
};

import { serverFetch } from '@/lib/api';

async function getMember(id: string): Promise<Member | null> {
  const res = await serverFetch(`/api/lolbugi/members/${id}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed: ${res.status}`);
  return res.json();
}

export default async function MemberDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const member = await getMember(params.id);
  if (!member) notFound();

  return (
    <main>
      <p style={{ marginBottom: '0.5rem' }}>
        <a href="/lolbugi/admin/members">← 목록으로</a>
      </p>
      <h1>회원 수정 · {member.name}</h1>
      <p style={{ color: 'var(--legacy-muted)', fontSize: '0.85rem' }}>
        ID {member.id} · 가입 {new Date(member.joinedAt).toLocaleDateString('ko-KR')}
        {member.leftAt && ` · 탈퇴 ${new Date(member.leftAt).toLocaleDateString('ko-KR')}`}
      </p>

      <EditForm member={member} />
    </main>
  );
}
