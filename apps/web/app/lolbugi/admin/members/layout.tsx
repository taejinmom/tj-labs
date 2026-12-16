import { requireMenu } from '@/lib/menus-server';

// 설정 → 메뉴에서 막힌 계정은 주소를 직접 쳐도 못 들어온다 (하위 화면 포함)
export const dynamic = 'force-dynamic';

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireMenu('admin', 'members');
  return <>{children}</>;
}
