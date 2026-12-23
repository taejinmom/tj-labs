'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { OpsDropdown } from './ops-dropdown';

export type Me = { name: string | null; username: string; role: string };
const ROLE_KR: Record<string, string> = { SUPER: '최고관리자', ADMIN: '운영자', USER: '일반' };
const KEY = 'lolbugi.me';

// 머리말과 이름 칸이 같은 화면에서 /api/auth/me 를 따로 부르지 않게 잠깐 같이 쓴다 (2026-12-23 박태진)
let inflight: { at: number; p: Promise<Me | null> } | null = null;
function loadMe(): Promise<Me | null> {
  if (inflight && Date.now() - inflight.at < 3000) return inflight.p;
  const p = fetch('/api/auth/me').then((r) => (r.ok ? r.json() : null)).then((d) => {
    const u = d?.user as Me | undefined;
    if (!u) return null;
    const v = { name: u.name, username: u.username, role: u.role };
    try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 저장 못 해도 화면은 된다 */ }
    return v;
  }).catch(() => null);
  inflight = { at: Date.now(), p };
  return p;
}

/** 지금 로그인한 사람 — 같은 창에 기억해 둔 값을 먼저 보이고 서버 값으로 바꾼다 */
export function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    let alive = true;
    try { const c = sessionStorage.getItem(KEY); if (c) setMe(JSON.parse(c)); } catch { /* 없으면 새로 읽는다 */ }
    loadMe().then((v) => { if (alive && v) setMe(v); });
    return () => { alive = false; };
  }, []);
  return me;
}

/** 오른쪽 위 내 이름 — 어느 탭에서든 누구로 로그인했는지 보이게, 누르면 내 설정 (2026-12-23 박태진) */
/** ops=false 면 「관리」 메뉴를 붙이지 않는다 · opsClassName 으로 좁은 화면에서만 숨길 수 있다 */
export function UserChip({ dark = false, className = '', ops = true, opsAlign = 'right', opsClassName = '' }: { dark?: boolean; className?: string; ops?: boolean; opsAlign?: 'left' | 'right'; opsClassName?: string }) {
  const me = useMe();
  if (!me) return null;
  const showOps = ops && (me.role === 'SUPER' || me.role === 'ADMIN');
  return (
    <span className={`${className} inline-flex min-w-0 items-center gap-1`}>
    <Link
      href="/my"
      title={`${me.name ?? me.username} (${me.username}) · 내 설정`}
      className={`inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 py-1 text-xs ${dark ? 'text-white/75 hover:text-white' : 'text-muted-foreground hover:text-foreground'}`}
    >
      {/* 휴대폰에서 이름이 길면 줄여 탭과 겹치지 않게 (2026-12-23 박태진) */}
      <span className="min-w-0 max-w-[4.5rem] truncate sm:max-w-[10rem]">{me.name ?? me.username}</span>
      {me.role !== 'USER' && (
        <span className={`hidden shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold lg:inline ${dark ? 'bg-white/10 text-white/80' : 'bg-primary/15 text-primary'}`}>
          {ROLE_KR[me.role] ?? me.role}
        </span>
      )}
    </Link>
    {showOps && <OpsDropdown role={me.role} dark={dark} align={opsAlign} className={opsClassName} />}
    </span>
  );
}
