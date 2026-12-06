import Link from 'next/link';
import { serverFetch } from '@/lib/api';

type Card = {
  href: string;
  title: string;
  desc: string;
  superOnly?: boolean;
  badge?: string;
};

async function getMyRole(): Promise<string | null> {
  const res = await serverFetch('/api/auth/me');
  if (!res.ok) return null;
  const data = await res.json();
  return data.user?.role ?? null;
}

async function getPendingCount(): Promise<number> {
  const res = await serverFetch('/api/access-requests/count-pending');
  if (!res.ok) return 0;
  const data = await res.json();
  return data.count ?? 0;
}

export default async function LolbugiAdminHome() {
  const role = await getMyRole();
  const isSuper = role === 'SUPER';
  const pendingCount = isSuper ? await getPendingCount() : 0;

  const cards: Card[] = [
    {
      href: '/lolbugi/admin/members',
      title: '회원 관리',
      desc: '회원 명단 CRUD · 소모임 템플릿 파싱 · 내부티어 관리',
    },
    {
      href: '/lolbugi/admin/fees',
      title: '회비 관리',
      desc: '분기별 회비 납부 관리 (커스텀 분기: 12월 시작)',
    },
    {
      href: '/lolbugi/admin/events',
      title: '이벤트 회비',
      desc: '리그전 · 이벤트전 · 토너먼트 참가비 관리',
    },
    {
      href: '/lolbugi/admin/ledger',
      title: '장부 · 주머니',
      desc: '수입/지출 통합 집계 · 총 잔액 실시간 조회',
    },
    {
      href: '/lolbugi/admin/admins',
      title: '관리자',
      desc: '관리자 계정 추가 / 제거 (SUPER 전용)',
      superOnly: true,
    },
    {
      href: '/lolbugi/admin/access-requests',
      title: '접근 요청',
      desc: 'Google 로그인한 미등록 사용자의 접근 승인 (SUPER 전용)',
      superOnly: true,
      badge: pendingCount > 0 ? `${pendingCount}` : undefined,
    },
  ];

  const visibleCards = cards.filter((c) => !c.superOnly || isSuper);

  return (
    <main>
      <h1>롤부기 관리자</h1>
      <p style={{ color: 'var(--legacy-muted)' }}>LoL 소모임 회비/티어/이벤트 관리</p>

      <div
        style={{
          display: 'grid',
          gap: '0.75rem',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          marginTop: '1.25rem',
        }}
      >
        {visibleCards.map((c) => (
          <Link key={c.href} href={c.href} className="service-card" style={{ position: 'relative' }}>
            {c.badge && (
              <span
                style={{
                  position: 'absolute',
                  top: '0.75rem',
                  right: '0.75rem',
                  minWidth: 22,
                  height: 22,
                  padding: '0 7px',
                  background: '#ef4444',
                  color: '#fff',
                  borderRadius: 999,
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {c.badge}
              </span>
            )}
            <div style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--legacy-accent)' }}>
              {c.title}
            </div>
            <div style={{ color: 'var(--legacy-muted)', fontSize: '0.85rem', marginTop: '0.4rem' }}>
              {c.desc}
            </div>
          </Link>
        ))}
      </div>
    </main>
  );
}
