'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ClipboardList, Inbox, ScrollText, Settings as SettingsIcon, Shield, Trash2, Wrench } from 'lucide-react';

// 「관리」 메뉴 — 운영 탭뿐 아니라 어느 화면에서든 이름 옆에 (2026-12-23 박태진)
export const OPS = [
  { href: '/lolbugi/admin/access-requests', label: '가입 요청', Icon: Inbox },
  { href: '/lolbugi/admin/admins', label: '계정 · 권한', Icon: Shield }, // 관리자뿐 아니라 일반 사용자(USER)까지 — 2026-12-22 박태진
  { href: '/lolbugi/admin/audit', label: '활동 기록', Icon: ClipboardList },
  { href: '/lolbugi/admin/trash', label: '삭제된 항목', Icon: Trash2 },
  { href: '/lolbugi/admin/logs', label: '실시간 로그', Icon: ScrollText },
  { href: '/lolbugi/admin/settings', label: '설정', Icon: SettingsIcon },
];

/** 그 계정이 볼 관리 메뉴 — 운영자는 가입 요청만 */
export const opsItemsOf = (role: string | null | undefined) =>
  role === 'SUPER' ? OPS : role === 'ADMIN' ? OPS.filter((o) => o.href.endsWith('access-requests')) : [];

// 관리 메뉴와 휴대폰 「더보기」가 같은 화면에서 가입 요청 수를 한 번만 묻게 (2026-12-23 박태진)
let pendingReq: { key: string; at: number; p: Promise<number | null> } | null = null;
export function usePendingCount(enabled: boolean): number {
  const pathname = usePathname() ?? '';
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    if (!pendingReq || pendingReq.key !== pathname || Date.now() - pendingReq.at > 3000) {
      const p = fetch('/api/access-requests/count-pending').then((r) => (r.ok ? r.json() : null))
        .then((d) => (typeof d?.count === 'number' ? d.count : null)).catch(() => null);
      pendingReq = { key: pathname, at: Date.now(), p };
    }
    pendingReq.p.then((c) => { if (alive && c != null) setN(c); });
    return () => { alive = false; };
  }, [enabled, pathname]);
  return n;
}

/** 운영자(가입 요청만)·최고관리자(전부)에게만 보인다 */
export function OpsDropdown({ role, dark = false, align = 'right', className = '' }: { role: string; dark?: boolean; align?: 'left' | 'right'; className?: string }) {
  const pathname = usePathname() ?? '';
  const isSuper = role === 'SUPER';
  const items = isSuper ? OPS : OPS.filter((o) => o.href.endsWith('access-requests'));
  const [open, setOpen] = useState(false);
  const pending = usePendingCount(true);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const active = items.some((o) => pathname.startsWith(o.href));
  return (
    <div ref={box} className={`relative ${className}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="관리 메뉴"
        className={dark
          ? `scrim-ghost relative !gap-1 !px-2 !py-1.5 text-xs ${active || open ? '!text-white' : ''}`
          : `relative inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs transition-colors hover:bg-accent ${active || open ? 'border-foreground/30 text-foreground' : 'border-border text-muted-foreground'}`}>
        <Wrench className="h-3.5 w-3.5" />
        <span className="hidden whitespace-nowrap sm:inline">관리</span>
        <ChevronDown className={`hidden h-3 w-3 transition-transform sm:block ${open ? 'rotate-180' : ''}`} />
        {pending > 0 && (
          <span className={`absolute -right-1.5 -top-1.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full px-1 text-[10px] font-semibold ${dark ? 'bg-white text-black' : 'bg-foreground text-background'}`}>{pending}</span>
        )}
      </button>
      {open && (
        <div className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} z-50 mt-1.5 w-44 overflow-hidden rounded-lg border py-1 shadow-xl ${dark ? 'border-white/10 bg-[#111318] text-white' : 'border-border bg-popover text-popover-foreground'}`}>
          {items.map((o) => (
            <Link key={o.href} href={o.href}
              className={`flex items-center gap-2 px-3 py-2.5 text-sm ${dark ? 'hover:bg-white/[0.06]' : 'hover:bg-accent'} ${pathname.startsWith(o.href) ? 'font-semibold' : dark ? 'text-white/70 hover:text-white' : 'text-muted-foreground hover:text-foreground'}`}>
              <o.Icon className="h-4 w-4" />
              <span className="flex-1">{o.label}</span>
              {o.href.endsWith('access-requests') && pending > 0 && (
                <span className={`rounded px-1.5 text-xs font-bold ${dark ? 'bg-white text-black' : 'bg-foreground text-background'}`}>{pending}</span>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
