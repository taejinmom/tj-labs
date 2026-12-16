import { requireMenu } from '@/lib/menus-server';
import DraftClient from './draft-client';

export default async function DraftPage() {
  await requireMenu('league', 'league_draft');
  return (
    <main>
      <DraftClient />
    </main>
  );
}
