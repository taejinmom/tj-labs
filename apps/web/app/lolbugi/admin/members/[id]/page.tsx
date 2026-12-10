import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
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
  internalTier: { internalTier: string; locked: boolean; updatedAt: string; updatedBy: string | null } | null;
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
  searchParams,
}: {
  params: { id: string };
  searchParams: { return?: string };
}) {
  const member = await getMember(params.id);
  if (!member) notFound();

  const returnUrl = searchParams.return || '/lolbugi/admin/members';

  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <a
        href={returnUrl}
        className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3 w-3" /> 목록으로
      </a>
      <h1 className="text-2xl font-semibold tracking-tight">
        회원 수정 <span className="text-muted-foreground">· {member.name}</span>
      </h1>
      <p className="mt-1 text-xs text-muted-foreground">
        ID {member.id} · 가입 {new Date(member.joinedAt).toLocaleDateString('ko-KR')}
        {member.leftAt && ` · 탈퇴 ${new Date(member.leftAt).toLocaleDateString('ko-KR')}`}
      </p>

      <EditForm member={member} returnUrl={returnUrl} />
    </main>
  );
}
