import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { serverFetch } from '@/lib/api';
import { requireSuper } from '@/lib/require-super';
import { PageHeader } from '@/components/ui/admin-kit';
import MenusClient, { type AdminLite, type Grants, type Group, type MenuVisibility } from './menus-client';

export const metadata = { title: '권한' };
export const dynamic = 'force-dynamic';

export default async function MenusPage() {
  await requireSuper();
  const [permRes, adminRes] = await Promise.all([
    serverFetch('/api/settings/permissions'),
    serverFetch('/api/admins'),
  ]);
  const perm = (permRes.ok ? await permRes.json() : { vis: {}, groups: [], grants: {} }) as { vis: MenuVisibility; groups: Group[]; grants: Grants };
  const admins: AdminLite[] = adminRes.ok ? ((await adminRes.json()) as AdminLite[]).map(({ id, username, name, role }) => ({ id, username, name, role })) : [];
  return (
    <main className="mx-auto max-w-5xl">
      <Link href="/lolbugi/admin/settings" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="h-4 w-4" /> 설정</Link>
      <PageHeader title="권한" sub="권한을 만들어 사람을 넣고, 권한마다 메뉴별 읽기 · 쓰기를 정합니다" />
      <MenusClient initialVis={perm.vis} initialGroups={perm.groups} initialGrants={perm.grants} admins={admins} />
    </main>
  );
}
