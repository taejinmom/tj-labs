import { requireWrite } from '@/lib/perm-access-server';

export const dynamic = 'force-dynamic';

export default async function Layout({ children }: { children: React.ReactNode }) {
  // 읽기 권한만 있으면 추가 화면 대신 목록으로 돌려보내고 이유를 알린다 (2026-12-23 박태진)
  await requireWrite('members', '/lolbugi/admin/members');
  return <>{children}</>;
}
