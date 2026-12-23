import Link from 'next/link';
import { UserChip } from '@/components/user-chip';
import { redirect } from 'next/navigation';
import { Home } from 'lucide-react';
import { serverFetch } from '@/lib/api';
import MyClient from '../lolbugi/admin/my/my-client';

export const metadata = { title: '내 설정' };
export const dynamic = 'force-dynamic';

// 권한과 상관없이 누구나 쓰는 내 설정 — 일반 사용자는 운영 탭이 없어 여기서 쓴다 (2026-12-23 박태진)
export default async function MyPage() {
  const res = await serverFetch('/api/auth/me');
  if (!res.ok) redirect('/login?next=/my');
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <div className="flex items-center justify-between gap-2">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><Home className="h-4 w-4" /> 홈으로</Link>
        <UserChip />
      </div>
      <h1 className="mt-4 text-xl font-semibold tracking-tight">내 설정</h1>
      <p className="mt-1 text-sm text-muted-foreground">나에게만 적용됩니다.</p>
      <MyClient back="/my" />
    </main>
  );
}
