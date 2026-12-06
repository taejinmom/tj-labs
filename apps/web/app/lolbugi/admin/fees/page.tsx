import { serverFetch } from '@/lib/api';
import FeesClient from './fees-client';
import type { Period } from '@/lib/periods';

type Cell = {
  id: number;
  amount: number;
  status: string;
  paidAt: string | null;
  note: string | null;
};

type Row = {
  memberId: number;
  name: string;
  joinedAt: string;
  memberStatus: string;
  cell: Cell | null;
};

type ByPeriodResponse = {
  period: Period;
  rows: Row[];
  summary: {
    quarterFee: number;
    totalMembers: number;
    paidCount: number;
    paidAmount: number;
    unpaidCount: number;
    leftCount: number;
  };
};

async function getByPeriod(year?: string, quarter?: string): Promise<ByPeriodResponse> {
  const params = new URLSearchParams();
  if (year) params.set('year', year);
  if (quarter) params.set('quarter', quarter);
  const qs = params.toString();
  const res = await serverFetch(`/api/lolbugi/fees/by-period${qs ? '?' + qs : ''}`);
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

export default async function FeesPage({
  searchParams,
}: {
  searchParams: { year?: string; quarter?: string };
}) {
  let data: ByPeriodResponse | null = null;
  let error: string | null = null;
  try {
    data = await getByPeriod(searchParams.year, searchParams.quarter);
  } catch (e) {
    error = (e as Error).message;
  }

  if (!data) {
    return (
      <main>
        <h1>회비 관리</h1>
        <div className="card" style={{ borderColor: '#ef4444', color: '#fca5a5' }}>
          API 호출 실패: {error}
        </div>
      </main>
    );
  }

  return <FeesClient data={data} />;
}
