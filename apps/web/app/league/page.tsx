import { requireMenu } from '@/lib/menus-server';
import LeagueHome from './home-client';

export default async function LeaguePage() {
  await requireMenu('league', 'league_home');
  return (
    <main>
      <LeagueHome />
    </main>
  );
}
