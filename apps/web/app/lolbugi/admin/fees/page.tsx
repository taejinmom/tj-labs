import { serverFetch } from '@/lib/api';
import { ErrorBox, PageHeader } from '@/components/ui/admin-kit';
import FeesClient, { type FeesData } from './fees-client';

async function getByPeriod(year?: string, quarter?: string): Promise<FeesData> {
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
  let data: FeesData;
  try {
    data = await getByPeriod(searchParams.year, searchParams.quarter);
  } catch (e) {
    return (
      <main className="mx-auto max-w-5xl">
        <PageHeader title="회비" />
        <ErrorBox>회비를 불러오지 못했습니다 ({(e as Error).message})</ErrorBox>
      </main>
    );
  }
  // 분기를 옮기면 고른 사람·처리 표시를 새로 시작한다
  return <FeesClient key={`${data.period.year}Q${data.period.quarter}`} data={data} />;
}
