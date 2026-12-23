import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';
import { LayoutTopbar } from '@/components/layout-topbar';
import MyClient from '../lolbugi/admin/my/my-client';

export const metadata = { title: '내 설정' };
export const dynamic = 'force-dynamic';

// 권한과 상관없이 누구나 쓰는 내 설정 — 일반 사용자는 운영 탭이 없어 여기서 쓴다 (2026-12-23 박태진)
// 머리말은 모든 구역 공통, 바탕은 운영 화면과 같게 (2026-12-23 박태진)
export default async function MyPage() {
  const res = await serverFetch('/api/auth/me');
  if (!res.ok) redirect('/login?next=/my');
  return (
    <div className="admin-theme">
      <LayoutTopbar />
      <div className="mx-auto max-w-3xl px-4 py-6">
        <h1 className="text-xl font-semibold tracking-tight">내 설정</h1>
        <p className="mt-1 text-sm text-muted-foreground">나에게만 적용됩니다.</p>
        <MyClient back="/my" />
      </div>
    </div>
  );
}
