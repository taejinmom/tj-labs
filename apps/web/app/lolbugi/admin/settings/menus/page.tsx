import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { serverFetch } from '@/lib/api';
import { requireSuper } from '@/lib/require-super';
import { PageHeader } from '@/components/ui/admin-kit';
import MenusClient, { type AdminLite, type MenuVisibility } from './menus-client';

export const metadata = { title: '메뉴 권한' };
export const dynamic = 'force-dynamic';

export default async function MenusPage() {
  await requireSuper();
  const [visRes, prevRes, rolesRes, adminRes, startRes] = await Promise.all([
    serverFetch('/api/settings/menu-visibility'),
    serverFetch('/api/settings/menu-previewers'),
    serverFetch('/api/settings/menu-roles'),
    serverFetch('/api/admins'),
    serverFetch('/api/settings/start-style'),
  ]);
  const vis: MenuVisibility = visRes.ok ? await visRes.json() : {};
  const prev: Record<string, number[]> = prevRes.ok ? await prevRes.json() : {};
  const roles: Record<string, string[]> = rolesRes.ok ? await rolesRes.json() : {};
  const admins: AdminLite[] = adminRes.ok ? ((await adminRes.json()) as AdminLite[]).map(({ id, username, name, role }) => ({ id, username, name, role })) : [];
  const startStyle: string = startRes.ok ? ((await startRes.json()) as { style: string }).style : 'poster';
  return (
    <main className="mx-auto max-w-5xl">
      <Link href="/lolbugi/admin/settings" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="h-4 w-4" /> 설정</Link>
      <PageHeader title="메뉴 권한" sub="메뉴를 고르면 오른쪽에서 그 메뉴를 누가 볼지 정합니다" />
      <MenusClient initial={vis} initialPreviewers={prev} initialRoles={roles} admins={admins} startStyle={startStyle} />
    </main>
  );
}
