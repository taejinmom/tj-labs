import { requireMenu } from '@/lib/menus-server';
import BracketClient from './bracket-client';

export default async function BracketPage() {
  await requireMenu('league', 'league_bracket');
  return (
    <main>
      <BracketClient />
    </main>
  );
}
