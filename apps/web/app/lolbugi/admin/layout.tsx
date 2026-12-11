import AdminNav from './admin-nav';
import { PrefsProvider } from '@/lib/prefs';
import { loadPrefs } from '@/lib/prefs-server';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <PrefsProvider initial={await loadPrefs()}>
      <div className="admin-theme pb-20 md:pb-0">
        <AdminNav />
        {children}
      </div>
    </PrefsProvider>
  );
}
