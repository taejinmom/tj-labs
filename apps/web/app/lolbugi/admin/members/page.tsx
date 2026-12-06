type Member = {
  id: number;
  name: string;
  birthYear: number | null;
  lolId: string | null;
  mainLane: string | null;
  currentTier: string | null;
  internalTier: { internalTier: string } | null;
};

import { serverFetch } from '@/lib/api';

async function getMembers(): Promise<Member[]> {
  const res = await serverFetch('/api/lolbugi/members');
  if (!res.ok) {
    throw new Error(`Failed to fetch members: ${res.status}`);
  }
  return res.json();
}

export default async function MembersPage() {
  let members: Member[] = [];
  let error: string | null = null;

  try {
    members = await getMembers();
  } catch (e) {
    error = (e as Error).message;
  }

  return (
    <main>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <div>
          <h1>롤부기 회원 관리</h1>
          <p style={{ color: 'var(--legacy-muted)' }}>총 {members.length}명</p>
        </div>
        <a
          href="/lolbugi/admin/members/new"
          style={{
            padding: '0.5rem 1rem',
            background: 'var(--legacy-accent)',
            color: '#000',
            borderRadius: '6px',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          + 신규 추가
        </a>
      </div>

      {error && (
        <div
          className="card"
          style={{ borderColor: '#ef4444', color: '#fca5a5' }}
        >
          API 호출 실패: {error}
        </div>
      )}

      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>이름</th>
            <th>년생</th>
            <th>소환사명</th>
            <th>주라인</th>
            <th>현티어</th>
            <th>내부티어</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {members.map((m) => (
            <tr key={m.id}>
              <td>{m.id}</td>
              <td>{m.name}</td>
              <td>{m.birthYear ?? '-'}</td>
              <td>{m.lolId ?? '-'}</td>
              <td>{m.mainLane ?? '-'}</td>
              <td>{m.currentTier ?? '-'}</td>
              <td>{m.internalTier?.internalTier ?? '-'}</td>
              <td style={{ textAlign: 'right' }}>
                <a href={`/lolbugi/admin/members/${m.id}`} style={{ fontSize: '0.85rem' }}>수정 →</a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="card" style={{ marginTop: '2rem' }}>
        <p style={{ color: 'var(--legacy-muted)', fontSize: '0.85rem' }}>
          다음 단계: 신규 추가 폼 · 수정/삭제 · 회비 피벗 뷰 · 내부티어 관리
        </p>
      </div>
    </main>
  );
}
