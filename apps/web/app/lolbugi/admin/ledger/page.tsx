import { serverFetch } from '@/lib/api';
import LedgerClient from './ledger-client';

type Member = { id: number; name: string } | null;

type Tx = {
  id: string;             // "tx:1" | "fee:2" | "evt:3"
  source: 'transaction' | 'fee' | 'event';
  type: string;
  category: string;
  amount: number;
  description: string | null;
  occurredAt: string;
  member: Member;
  relatedTeam: string | null;
  txId: number | null;    // Transaction만 삭제 가능
};

type Balance = {
  totalBalance: number;
  breakdown: {
    feesTotal: number;
    feesCount: number;
    eventsTotal: number;
    eventsCount: number;
    miscIncome: number;
    miscIncomeCount: number;
    expenses: number;
    expensesCount: number;
  };
  recent: Tx[];
};

async function getBalance(): Promise<Balance> {
  const res = await serverFetch('/api/lolbugi/transactions/balance');
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

async function getTransactions(): Promise<Tx[]> {
  const res = await serverFetch('/api/lolbugi/transactions/timeline');
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

async function getMembersLite(): Promise<Array<{ id: number; name: string }>> {
  const res = await serverFetch('/api/lolbugi/members');
  if (!res.ok) return [];
  const list = await res.json();
  return list.map((m: any) => ({ id: m.id, name: m.name }));
}

export default async function LedgerPage() {
  let balance: Balance | null = null;
  let txs: Tx[] = [];
  let members: Array<{ id: number; name: string }> = [];
  let error: string | null = null;
  try {
    [balance, txs, members] = await Promise.all([
      getBalance(),
      getTransactions(),
      getMembersLite(),
    ]);
  } catch (e) {
    error = (e as Error).message;
  }

  if (!balance) {
    return (
      <main>
        <h1>장부</h1>
        <div className="card" style={{ borderColor: '#ef4444', color: '#fca5a5' }}>
          API 호출 실패: {error}
        </div>
      </main>
    );
  }

  return <LedgerClient balance={balance} txs={txs} members={members} />;
}
