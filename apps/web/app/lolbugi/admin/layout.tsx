import AdminNav from './admin-nav';
import { requireAdminArea } from '@/lib/menus-server';
import { PrefsProvider } from '@/lib/prefs';
import { loadPrefs } from '@/lib/prefs-server';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdminArea();
  return (
    <PrefsProvider initial={await loadPrefs()}>
      {/* 휴대폰 아래 고정 메뉴(3.5rem + 홈 표시줄)가 마지막 줄을 가리지 않게 (2026-12-23 박태진) */}
      <div className="admin-theme pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
        <AdminNav />
        {children}
      </div>
    </PrefsProvider>
  );
}
