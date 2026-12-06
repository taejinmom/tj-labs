type Event = {
  id: number;
  name: string;
  type: string;
  heldAt: string;
  feePerPerson: number | null;
  totalFee: number | null;
  description: string | null;
  _count: { participations: number };
  participations: Array<{ amount: number; status: string }>;
};

const TYPE_LABEL: Record<string, string> = {
  TOURNAMENT: '토너먼트',
  SCRIM_LEAGUE: '내전 리그',
  ETC: '기타',
};

import { serverFetch } from '@/lib/api';

async function getEvents(): Promise<Event[]> {
  const res = await serverFetch('/api/lolbugi/events');
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

export default async function EventsPage() {
  let events: Event[] = [];
  let error: string | null = null;
  try {
    events = await getEvents();
  } catch (e) {
    error = (e as Error).message;
  }

  return (
    <main>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <div>
          <h1>이벤트 회비</h1>
          <p style={{ color: 'var(--legacy-muted)' }}>리그전 · 토너먼트 · 이벤트 참가비 관리</p>
        </div>
        <a
          href="/lolbugi/admin/events/new"
          style={{
            padding: '0.5rem 1rem',
            background: 'var(--legacy-accent)',
            color: '#000',
            borderRadius: '6px',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          + 이벤트 생성
        </a>
      </div>

      {error && (
        <div className="card" style={{ borderColor: '#ef4444', color: '#fca5a5' }}>
          API 호출 실패: {error}
        </div>
      )}

      {events.length === 0 && !error && (
        <div className="card" style={{ color: 'var(--legacy-muted)', fontSize: '0.9rem' }}>
          아직 등록된 이벤트가 없어요. 오른쪽 상단의 <b>+ 이벤트 생성</b>으로 시작하세요.
        </div>
      )}

      {events.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>이름</th>
              <th>유형</th>
              <th>개최일</th>
              <th>참가비</th>
              <th>참가자</th>
              <th>납부율</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {events.map((e) => {
              const total = e.participations.length;
              const paid = e.participations.filter((p) => p.status === 'PAID').length;
              const totalAmount = e.participations.reduce((s, p) => (p.status === 'PAID' ? s + p.amount : s), 0);
              const feeDisplay =
                e.feePerPerson != null
                  ? `₩${e.feePerPerson.toLocaleString()}/인`
                  : e.totalFee != null
                    ? `₩${e.totalFee.toLocaleString()} (총액)`
                    : '-';
              return (
                <tr key={e.id}>
                  <td>{e.name}</td>
                  <td>{TYPE_LABEL[e.type] ?? e.type}</td>
                  <td>{new Date(e.heldAt).toLocaleDateString('ko-KR')}</td>
                  <td>{feeDisplay}</td>
                  <td>{e._count.participations}명</td>
                  <td>
                    {total > 0 ? (
                      <span>
                        {paid}/{total}
                        <span style={{ color: 'var(--legacy-muted)', fontSize: '0.75rem', marginLeft: '0.3rem' }}>
                          (₩{totalAmount.toLocaleString()})
                        </span>
                      </span>
                    ) : (
                      '-'
                    )}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <a href={`/lolbugi/admin/events/${e.id}`} style={{ fontSize: '0.85rem' }}>
                      상세 →
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </main>
  );
}
