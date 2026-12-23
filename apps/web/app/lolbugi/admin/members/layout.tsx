import { requireMenu } from '@/lib/menus-server';
import { getAccess } from '@/lib/perm-access-server';
import { PermProvider } from '@/components/perm-context';

// 설정 → 메뉴에서 막힌 계정은 주소를 직접 쳐도 못 들어온다 (하위 화면 포함)
export const dynamic = 'force-dynamic';

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireMenu('admin', 'members');
  // 읽기 권한만 있으면 아래 화면들이 쓰기 버튼을 숨긴다 (2026-12-23 박태진)
  const level = await getAccess('members');
  return <PermProvider level={level}>{children}</PermProvider>;
}
