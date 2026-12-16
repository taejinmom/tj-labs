import { requireMenu } from '@/lib/menus-server';
import AuctionClient from './auction-client';

export default async function AuctionPage() {
  await requireMenu('league', 'league_auction');
  return (
    <main>
      <AuctionClient />
    </main>
  );
}
