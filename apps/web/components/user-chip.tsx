'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { OpsDropdown } from './ops-dropdown';

type Me = { name: string | null; username: string; role: string };
const ROLE_KR: Record<string, string> = { SUPER: '최고관리자', ADMIN: '운영자', USER: '일반' };
const KEY = 'lolbugi.me';

/** 오른쪽 위 내 이름 — 어느 탭에서든 누구로 로그인했는지 보이게, 누르면 내 설정 (2026-12-23 박태진) */
/** ops=false 면 「관리」 메뉴를 붙이지 않는다 (운영 탭은 자리가 따로 있음) */
export function UserChip({ dark = false, className = '', ops = true, opsAlign = 'right' }: { dark?: boolean; className?: string; ops?: boolean; opsAlign?: 'left' | 'right' }) {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    try { const c = sessionStorage.getItem(KEY); if (c) setMe(JSON.parse(c)); } catch { /* 없으면 새로 읽는다 */ }
    fetch('/api/auth/me').then((r) => (r.ok ? r.json() : null)).then((d) => {
      const u = d?.user as Me | undefined;
      if (!u) return;
      const v = { name: u.name, username: u.username, role: u.role };
      setMe(v);
      try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 저장 못 해도 화면은 된다 */ }
    }).catch(() => {});
  }, []);
  if (!me) return null;
  const showOps = ops && (me.role === 'SUPER' || me.role === 'ADMIN');
  return (
    <span className={`${className} inline-flex min-w-0 items-center gap-1`}>
    <Link
      href="/my"
      title={`${me.name ?? me.username} (${me.username}) · 내 설정`}
      className={`inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 py-1 text-xs ${dark ? 'text-white/75 hover:text-white' : 'text-muted-foreground hover:text-foreground'}`}
    >
      <span className="max-w-[4.5rem] shrink-0 truncate sm:max-w-[10rem]">{me.name ?? me.username}</span>
      {me.role !== 'USER' && (
        <span className={`hidden rounded px-1.5 py-0.5 text-[11px] font-semibold sm:inline ${dark ? 'bg-white/10 text-white/80' : 'bg-primary/15 text-primary'}`}>
          {ROLE_KR[me.role] ?? me.role}
        </span>
      )}
    </Link>
    {showOps && <OpsDropdown role={me.role} dark={dark} align={opsAlign} />}
    </span>
  );
}
