import { serverFetch } from '@/lib/api';
import { PageHeader } from '@/components/ui/admin-kit';
import SettingsClient, { type AdminLite } from './settings-client';
import { requireSuper } from '@/lib/require-super';

type MenuStatus = 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
type MenuVisibility = Record<string, MenuStatus>;

export type DiscordConfig = {
  enabled: boolean;
  channelId: string;
  envChannelId: string;
  resolvedChannelId: string;
  hasToken: boolean;
  botReady: boolean;
};

async function getData() {
  const [visRes, layoutRes, prevRes, adminRes, rolesRes, discordRes, startRes, sessionRes] = await Promise.all([
    serverFetch('/api/settings/menu-visibility'),
    serverFetch('/api/settings/home-layout'),
    serverFetch('/api/settings/menu-previewers'),
    serverFetch('/api/admins'),
    serverFetch('/api/settings/menu-roles'),
    serverFetch('/api/lolbugi/discord/config'),
    serverFetch('/api/settings/start-style'),
    serverFetch('/api/settings/session-days'),
  ]);
  const sessionDays: number = sessionRes.ok ? ((await sessionRes.json()) as { days: number }).days : 7;
  const startStyle: string = startRes.ok ? ((await startRes.json()) as { style: string }).style : 'poster';
  const roles: Record<string, string[]> = rolesRes.ok ? await rolesRes.json() : {};
  const previewers: Record<string, number[]> = prevRes.ok ? await prevRes.json() : {};
  const admins: AdminLite[] = adminRes.ok ? ((await adminRes.json()) as AdminLite[]).map(({ id, username, name, role }) => ({ id, username, name, role })) : [];
  const visibility: MenuVisibility = visRes.ok
    ? await visRes.json()
    : { members: 'PUBLIC', fees: 'PUBLIC', events: 'PUBLIC', scrim: 'PUBLIC', stats: 'PREVIEW', ledger: 'PUBLIC' };
  const layoutJson = layoutRes.ok ? await layoutRes.json() : null;
  const layout: string = layoutJson?.layout ?? 'sidebar';
  const discord: DiscordConfig | null = discordRes.ok ? await discordRes.json() : null;
  return { visibility, layout, previewers, admins, roles, discord, startStyle, sessionDays };
}

export default async function SettingsPage() {
  await requireSuper();
  const { visibility, layout, previewers, admins, roles, discord, startStyle, sessionDays } = await getData();
  return (
    <main className="mx-auto max-w-3xl">
      <PageHeader title="설정" />
      <SettingsClient initial={visibility} initialLayout={layout} initialPreviewers={previewers} initialRoles={roles} initialStartStyle={startStyle} initialSessionDays={sessionDays} admins={admins} initialDiscord={discord} />
    </main>
  );
}
