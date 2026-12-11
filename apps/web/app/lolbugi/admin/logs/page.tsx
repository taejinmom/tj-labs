import LogsClient from './logs-client';
import { requireSuper } from '@/lib/require-super';

export default async function LogsPage() {
  await requireSuper();
  return (
    <main className="mx-auto max-w-5xl">
      <LogsClient />
    </main>
  );
}
