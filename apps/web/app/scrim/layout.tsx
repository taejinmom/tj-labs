import ScrimNav from './scrim-nav';
import { PrefsProvider } from '@/lib/prefs';
import { loadPrefs } from '@/lib/prefs-server';

export const metadata = { title: '롤부기 내전' };

export default async function ScrimLayout({ children }: { children: React.ReactNode }) {
  return (
    <PrefsProvider initial={await loadPrefs()}>
      <div className="scrim-theme">
        <ScrimNav />
        <div className="mx-auto max-w-6xl px-4 2xl:max-w-[1400px] pb-16 pt-6 sm:px-6">{children}</div>
      </div>
    </PrefsProvider>
  );
}
