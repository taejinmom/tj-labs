import { Settings } from 'lucide-react';
import { serverFetch } from '@/lib/api';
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
  const layout: string = layoutJson?.layout ?? 'current';
  return { visibility, layout };
}

export default async function SettingsPage() {
  await requireSuper();
  const { visibility, layout } = await getData();
  return (
    <main className="mx-auto max-w-3xl px-6 py-8">
      <div className="mb-6 flex items-center gap-3">
        <Settings className="h-6 w-6 text-slate-400" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">설정</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            SUPER 전용 · 메뉴 가시성 · 홈 레이아웃
          </p>
        </div>
      </div>
      <SettingsClient initial={visibility} initialLayout={layout} />
    </main>
  );
}
