import { serverFetch } from '@/lib/api';
import { ErrorBox, PageHeader } from '@/components/ui/admin-kit';
import LedgerClient, { type Balance, type Tx } from './ledger-client';

async function get<T>(path: string): Promise<T> {
  const res = await serverFetch(path);
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

export default async function LedgerPage() {
  try {
    const [balance, txs, members, events] = await Promise.all([
      get<Balance>('/api/lolbugi/transactions/balance'),
      get<Tx[]>('/api/lolbugi/transactions/timeline'),
      get<{ id: number; name: string; status: string }[]>('/api/lolbugi/members'),
      get<{ id: number; name: string; heldAt: string }[]>('/api/lolbugi/events'),
    ]);
    return (
      <LedgerClient
        balance={balance}
        txs={txs}
        members={members.map(({ id, name, status }) => ({ id, name, left: status === 'LEFT' }))}
        events={events.map(({ id, name, heldAt }) => ({ id, name, heldAt }))}
      />
    );
  } catch (e) {
    return (
      <main className="mx-auto max-w-5xl">
        <PageHeader title="장부" />
        <ErrorBox>장부를 불러오지 못했습니다 ({(e as Error).message})</ErrorBox>
      </main>
    );
  }
}
