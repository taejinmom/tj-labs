import { Settings } from 'lucide-react';
import { serverFetch } from '@/lib/api';
import SettingsClient from './settings-client';

type MenuStatus = 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
type MenuVisibility = Record<string, MenuStatus>;

async function getMenuVisibility(): Promise<MenuVisibility> {
  try {
    const r = await serverFetch('/api/settings/menu-visibility');
    if (r.ok) return r.json();
  } catch {}
  return {
    members: 'PUBLIC', fees: 'PUBLIC', events: 'PUBLIC',
    scrim: 'PUBLIC', stats: 'PREVIEW', ledger: 'PUBLIC',
  };
}

export default async function SettingsPage() {
  const visibility = await getMenuVisibility();
  return (
    <main className="mx-auto max-w-3xl px-6 py-8">
      <div className="mb-6 flex items-center gap-3">
        <Settings className="h-6 w-6 text-slate-400" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">설정</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            SUPER 전용 · 메뉴 공개/비공개 토글
          </p>
        </div>
      </div>
      <SettingsClient initial={visibility} />
    </main>
  );
}
