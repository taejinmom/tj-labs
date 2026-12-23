'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, CheckCheck } from 'lucide-react';
import { BadgeDot } from '@/components/feedback-badge';

type Item = { id: number; kind: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string };

const ago = (iso: string) => {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
};

/**
 * 알림함 — 건의 답변·가입 요청·티어 지정 권한 등을 사이트 안에서 모아 본다 (2026-12-23 박태진)
 * 디스코드 DM 을 안 쓰는 사람도 놓치지 않게. 1분마다 안 읽은 수만 확인하고, 열 때 목록을 받는다.
 */
export function NotifyBell({ className = '' }: { className?: string }) {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[] | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const loadCount = useCallback(() => {
    fetch('/api/notifications/unread')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { unread?: number } | null) => setUnread(d?.unread ?? 0))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    loadCount();
    const t = window.setInterval(loadCount, 60_000);
    return () => window.clearInterval(t);
  }, [loadCount, pathname]);

  useEffect(() => setOpen(false), [pathname]);

  // 바깥을 누르면 닫는다
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const toggle = async () => {
    if (open) { setOpen(false); return; }
    setOpen(true);
    const r = await fetch('/api/notifications').catch(() => null);
    if (r?.ok) {
      const d = (await r.json()) as { unread: number; items: Item[] };
      setItems(d.items);
      setUnread(d.unread);
    } else {
      setItems([]);
    }
  };

  const readAll = async () => {
    const r = await fetch('/api/notifications/read-all', { method: 'POST' }).catch(() => null);
    if (r?.ok) {
      setUnread(0);
      setItems((xs) => xs?.map((x) => ({ ...x, readAt: x.readAt ?? new Date().toISOString() })) ?? xs);
    }
  };

  const readOne = (id: number) => {
    void fetch(`/api/notifications/${id}/read`, { method: 'POST' }).then((r) => (r.ok ? r.json() : null)).then((d: { unread?: number } | null) => {
      if (d) setUnread(d.unread ?? 0);
    }).catch(() => undefined);
    setOpen(false);
  };

  return (
    <div ref={box} className={`relative ${className}`}>
      <button
        type="button"
        onClick={toggle}
        aria-label={unread ? `알림 ${unread}개` : '알림'}
        className="relative flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <Bell className="h-4 w-4" />
        <BadgeDot n={unread} />
      </button>
      {open && (
        <div className="fixed inset-x-3 top-14 z-50 overflow-hidden sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-[22rem] rounded-lg border bg-popover text-popover-foreground shadow-xl">
          <div className="flex items-center justify-between border-b px-3 py-2">
            <span className="text-sm font-semibold">알림</span>
            {unread > 0 && (
              <button type="button" onClick={readAll} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                <CheckCheck className="h-3.5 w-3.5" /> 모두 읽음
              </button>
            )}
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {items === null ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">불러오는 중…</p>
            ) : items.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">새 알림이 없어요</p>
            ) : (
              items.map((n) => {
                const inner = (
                  <div className={`flex gap-2 px-3 py-2.5 ${n.readAt ? 'opacity-60' : ''}`}>
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? 'bg-transparent' : 'bg-red-500'}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium leading-snug">{n.title}</p>
                      {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.body}</p>}
                      <p className="mt-1 text-[11px] text-muted-foreground">{ago(n.createdAt)}</p>
                    </div>
                  </div>
                );
                return n.link ? (
                  <Link key={n.id} href={n.link} onClick={() => readOne(n.id)} className="block border-b last:border-0 hover:bg-accent">
                    {inner}
                  </Link>
                ) : (
                  <button key={n.id} type="button" onClick={() => readOne(n.id)} className="block w-full border-b text-left last:border-0 hover:bg-accent">
                    {inner}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
