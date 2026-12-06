'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

type Me = { username: string; name: string | null; role: string } | null;

export default function AdminNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me>(null);
  const isHome = pathname === '/lolbugi/admin';

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.user) setMe(data.user);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  return (
    <nav
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 10,
        background: 'rgba(11, 12, 16, 0.85)',
        backdropFilter: 'blur(8px)',
        borderBottom: '1px solid var(--legacy-border)',
        padding: '0.5rem 1rem',
      }}
    >
      <div
        style={{
          maxWidth: 960,
          margin: '0 auto',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          fontSize: '0.9rem',
        }}
      >
        <Link
          href="/lolbugi/admin"
          style={{ ...navBtnStyle, textDecoration: 'none' }}
          title="홈"
        >
          🏠
        </Link>
        <span style={{ color: 'var(--legacy-muted)', fontSize: '0.85rem' }}>
          <Link href="/lolbugi/admin" style={{ color: 'var(--legacy-muted)' }}>
            롤부기 관리자
          </Link>
          {!isHome && (
            <>
              {' · '}
              <Crumb pathname={pathname} />
            </>
          )}
        </span>

        {me && (
          <div
            style={{
              marginLeft: 'auto',
              display: 'flex',
              gap: '0.6rem',
              alignItems: 'center',
              fontSize: '0.8rem',
              color: 'var(--legacy-muted)',
            }}
          >
            <span>
              {me.name ?? me.username}
              {me.role === 'SUPER' && (
                <span
                  style={{
                    marginLeft: '0.3rem',
                    padding: '0.05rem 0.3rem',
                    background: 'rgba(94, 234, 212, 0.15)',
                    color: 'var(--legacy-accent)',
                    borderRadius: '4px',
                    fontSize: '0.7rem',
                  }}
                >
                  SUPER
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              style={{
                padding: '0.25rem 0.6rem',
                background: 'transparent',
                border: '1px solid var(--legacy-border)',
                borderRadius: '6px',
                color: 'var(--legacy-muted)',
                cursor: 'pointer',
                fontSize: '0.8rem',
              }}
            >
              로그아웃
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}

function Crumb({ pathname }: { pathname: string }) {
  const parts = pathname.replace(/^\/lolbugi\/admin\/?/, '').split('/').filter(Boolean);
  if (parts.length === 0) return null;

  const section = parts[0];
  const sectionLabel = ({
    members: '회원 관리',
    fees: '회비 관리',
    events: '이벤트 회비',
    ledger: '장부',
    admins: '관리자',
    'access-requests': '접근 요청',
  } as Record<string, string>)[section] ?? section;

  const sub = parts[1];
  const subLabel = sub === 'new' ? '신규' : sub ? (section === 'events' ? '상세' : '수정') : null;

  return (
    <>
      <Link href={`/lolbugi/admin/${section}`} style={{ color: 'var(--legacy-muted)' }}>
        {sectionLabel}
      </Link>
      {subLabel && <> · {subLabel}</>}
    </>
  );
}

const navBtnStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 32,
  height: 32,
  background: 'transparent',
  border: '1px solid var(--legacy-border)',
  borderRadius: 8,
  color: 'var(--legacy-fg)',
  cursor: 'pointer',
  fontSize: '1rem',
};
