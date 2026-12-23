import { serverFetch } from '@/lib/api';
import { PageHeader } from '@/components/ui/admin-kit';
import SettingsClient from './settings-client';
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
  const [visRes, layoutRes, discordRes, startRes, sessionRes, tierRes] = await Promise.all([
    serverFetch('/api/settings/menu-visibility'),
    serverFetch('/api/settings/home-layout'),
    serverFetch('/api/lolbugi/discord/config'),
    serverFetch('/api/settings/start-style'),
    serverFetch('/api/settings/session-days'),
    serverFetch('/api/settings/tier-grant-period'),
  ]);
  const tierPeriod: string = tierRes.ok ? ((await tierRes.json()) as { period: string }).period : 'thisMonth';
  const sessionDays: number = sessionRes.ok ? ((await sessionRes.json()) as { days: number }).days : 7;
  const startStyle: string = startRes.ok ? ((await startRes.json()) as { style: string }).style : 'poster';
  const visibility: MenuVisibility = visRes.ok
    ? await visRes.json()
    : { members: 'PUBLIC', fees: 'PUBLIC', events: 'PUBLIC', scrim: 'PUBLIC', stats: 'PREVIEW', ledger: 'PUBLIC' };
  const layoutJson = layoutRes.ok ? await layoutRes.json() : null;
  const layout: string = layoutJson?.layout ?? 'sidebar';
  const discord: DiscordConfig | null = discordRes.ok ? await discordRes.json() : null;
  const keys = ['area_scrim', 'scrim', 'stats', 'tiers', 'captain', 'pinball', 'ladder', 'area_league', 'league_home', 'league_auction', 'league_draft', 'league_bracket', 'members', 'fees', 'events', 'ledger'];
  const st = (k: string) => (visibility as Record<string, string>)[k] ?? 'PUBLIC';
  const menuSummary = { pub: keys.filter((k) => st(k) === 'PUBLIC').length, preview: keys.filter((k) => st(k) === 'PREVIEW').length, hidden: keys.filter((k) => st(k) === 'HIDDEN').length };
  return { layout, discord, startStyle, sessionDays, tierPeriod, menuSummary };
}

export default async function SettingsPage() {
  await requireSuper();
  const { layout, discord, startStyle, sessionDays, tierPeriod, menuSummary } = await getData();
  return (
    <main className="mx-auto max-w-3xl">
      <PageHeader title="설정" />
      <SettingsClient initialLayout={layout} initialStartStyle={startStyle} initialSessionDays={sessionDays} initialTierPeriod={tierPeriod} menuSummary={menuSummary} initialDiscord={discord} />
    </main>
  );
}
