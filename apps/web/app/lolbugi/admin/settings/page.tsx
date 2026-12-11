import { serverFetch } from '@/lib/api';
import { PageHeader } from '@/components/ui/admin-kit';
import SettingsClient from './settings-client';
import { requireSuper } from '@/lib/require-super';

type MenuStatus = 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
type MenuVisibility = Record<string, MenuStatus>;

async function getData() {
  const [visRes, layoutRes] = await Promise.all([
    serverFetch('/api/settings/menu-visibility'),
    serverFetch('/api/settings/home-layout'),
  ]);
  const visibility: MenuVisibility = visRes.ok
    ? await visRes.json()
    : { members: 'PUBLIC', fees: 'PUBLIC', events: 'PUBLIC', scrim: 'PUBLIC', stats: 'PREVIEW', ledger: 'PUBLIC' };
  const layoutJson = layoutRes.ok ? await layoutRes.json() : null;
  const layout: string = layoutJson?.layout ?? 'sidebar';
  return { visibility, layout };
}

export default async function SettingsPage() {
  await requireSuper();
  const { visibility, layout } = await getData();
  return (
    <main className="mx-auto max-w-3xl">
      <PageHeader title="설정" />
      <SettingsClient initial={visibility} initialLayout={layout} />
    </main>
  );
}
