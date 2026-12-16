import { serverFetch } from '@/lib/api';
import { PageHeader } from '@/components/ui/admin-kit';
import SettingsClient, { type AdminLite } from './settings-client';
import { requireSuper } from '@/lib/require-super';

type MenuStatus = 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
type MenuVisibility = Record<string, MenuStatus>;

async function getData() {
  const [visRes, layoutRes, prevRes, adminRes, rolesRes] = await Promise.all([
    serverFetch('/api/settings/menu-visibility'),
    serverFetch('/api/settings/home-layout'),
    serverFetch('/api/settings/menu-previewers'),
    serverFetch('/api/admins'),
    serverFetch('/api/settings/menu-roles'),
  ]);
  const roles: Record<string, string[]> = rolesRes.ok ? await rolesRes.json() : {};
  const previewers: Record<string, number[]> = prevRes.ok ? await prevRes.json() : {};
  const admins: AdminLite[] = adminRes.ok ? ((await adminRes.json()) as AdminLite[]).map(({ id, username, name, role }) => ({ id, username, name, role })) : [];
  const visibility: MenuVisibility = visRes.ok
    ? await visRes.json()
    : { members: 'PUBLIC', fees: 'PUBLIC', events: 'PUBLIC', scrim: 'PUBLIC', stats: 'PREVIEW', ledger: 'PUBLIC' };
  const layoutJson = layoutRes.ok ? await layoutRes.json() : null;
  const layout: string = layoutJson?.layout ?? 'sidebar';
  return { visibility, layout, previewers, admins, roles };
}

export default async function SettingsPage() {
  await requireSuper();
  const { visibility, layout, previewers, admins, roles } = await getData();
  return (
    <main className="mx-auto max-w-3xl">
      <PageHeader title="설정" />
      <SettingsClient initial={visibility} initialLayout={layout} initialPreviewers={previewers} initialRoles={roles} admins={admins} />
    </main>
  );
}
