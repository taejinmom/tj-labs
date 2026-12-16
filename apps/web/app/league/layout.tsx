import { requireSuper } from '@/lib/require-super';
import LeagueNav from './league-nav';
import { LeagueProvider } from './store';

export const metadata = { title: '롤부기 리그' };
export const dynamic = 'force-dynamic';

// 리그전 — 시험 중이라 SUPER 만 들어온다 (API 도 SUPER 만)
export default async function LeagueLayout({ children }: { children: React.ReactNode }) {
  await requireSuper();
  return (
    <div className="scrim-theme">
      <LeagueProvider>
        <LeagueNav />
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6 2xl:max-w-[1400px]">{children}</div>
      </LeagueProvider>
    </div>
  );
}
