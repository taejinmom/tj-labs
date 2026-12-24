'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Users, X } from 'lucide-react';

// 접속자 보기 — 디스코드 오른쪽 칸처럼. 지금은 최고관리자만 본다 (2026-12-23 박태진)
// 열어 둔 화면은 1분마다 신호를 보내고(가드가 「마지막으로 본 때」를 적음), 3분 안이면 온라인으로 친다
const OPEN_PAGES = ['/login', '/signup', '/join'];
const ONLINE_MS = 3 * 60 * 1000;
const ROLE_KR: Record<string, string> = { SUPER: '최고관리자', ADMIN: '운영자', USER: '일반' };
type Row = { id: number; username: string; name: string | null; role: string; avatarUrl: string | null; memberName: string | null; lastSeenAt: string | null };

function ago(iso: string | null, now: number) {
  if (!iso) return '접속 기록 없음';
  const m = Math.floor((now - new Date(iso).getTime()) / 60000);
  if (m < 60) return `${Math.max(m, 1)}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  const d = Math.floor(h / 24);
  return d < 30 ? `${d}일 전` : new Date(iso).toLocaleDateString('ko-KR');
}

// 떠 있는 손잡이가 목록 버튼·금액을 가려 머리말 버튼으로 옮김 — 머리말과 서랍이 이 값을 같이 본다 (2026-12-23 박태진)
// online: 최고관리자가 아니면 null(버튼 숨김)
type Shared = { online: number | null; open: boolean };
let shared: Shared = { online: null, open: false };
const subs = new Set<() => void>();
function setShared(v: Partial<Shared>) {
  shared = { ...shared, ...v };
  subs.forEach((f) => f());
}
export function openPresence() { setShared({ open: true }); }
function usePresenceShared(): Shared {
  const [v, setV] = useState(shared);
  useEffect(() => {
    const f = () => setV(shared);
    subs.add(f);
    f();
    return () => { subs.delete(f); };
  }, []);
  return v;
}
/** 머리말에서 접속자 수 보기 — 최고관리자가 아니면 null */
export function usePresenceCount(): number | null {
  return usePresenceShared().online;
}

/** 머리말 오른쪽의 접속자 버튼 — 최고관리자만 보인다 */
export function PresenceButton({ className = '' }: { className?: string }) {
  const n = usePresenceCount();
  if (n == null) return null;
  return (
    <button type="button" onClick={openPresence} title="접속자" aria-label={`접속자 보기 · 온라인 ${n}명`}
      className={`scrim-ghost !gap-1 !px-2 !py-1.5 text-xs ${className}`}>
      <Users className="h-3.5 w-3.5" />
      <span className="flex items-center gap-1 tabular-nums"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />{n}</span>
    </button>
  );
}

/** 프로필 사진 — 못 불러오면 이름 첫 글자 */
function Avatar({ src, text }: { src: string | null; text: string }) {
  const [bad, setBad] = useState(false);
  if (src && !bad) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setBad(true)} className="h-8 w-8 rounded-full object-cover" />;
  }
  return <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white/80">{text}</span>;
}

export function PresenceDock() {
  const path = usePathname();
  const open = OPEN_PAGES.some((p) => path?.startsWith(p));
  const [role, setRole] = useState<string | null>(null);
  const show = usePresenceShared().open;
  const setShow = (v: boolean) => setShared({ open: v });
  const [rows, setRows] = useState<Row[]>([]);
  const [now, setNow] = useState(() => Date.now());

  // 내 권한 — 오른쪽 위 이름 칸이 같은 창에 기억해 둔 값을 먼저 쓴다
  useEffect(() => {
    if (open) return;
    try { const c = sessionStorage.getItem('lolbugi.me'); if (c) setRole(JSON.parse(c).role ?? null); } catch { /* 없으면 아래서 */ }
    fetch('/api/auth/me').then((r) => (r.ok ? r.json() : null)).then((d) => setRole(d?.user?.role ?? null)).catch(() => {});
  }, [open]);

  // 살아 있다는 신호 — 화면을 보고 있을 때만
  useEffect(() => {
    if (open || !role) return;
    const beat = () => { if (document.visibilityState === 'visible') void fetch('/api/auth/ping', { cache: 'no-store' }).catch(() => {}); };
    const t = setInterval(beat, 60 * 1000);
    document.addEventListener('visibilitychange', beat);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', beat); };
  }, [open, role]);

  // 목록 — 최고관리자만. 펼쳐 두면 30초, 접어 두면 2분마다
  useEffect(() => {
    if (open || role !== 'SUPER') return;
    const load = () => fetch('/api/admins/presence', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (Array.isArray(d)) { setRows(d); setNow(Date.now()); } }).catch(() => {});
    load();
    const t = setInterval(load, show ? 30 * 1000 : 120 * 1000);
    return () => clearInterval(t);
  }, [open, role, show]);

  const visibleDock = !open && role === 'SUPER';
  const onlineCount = rows.filter((r) => r.lastSeenAt && now - new Date(r.lastSeenAt).getTime() < ONLINE_MS).length;
  useEffect(() => {
    setShared(visibleDock ? { online: onlineCount } : { online: null, open: false });
  }, [visibleDock, onlineCount]);

  if (!visibleDock) return null;
  const online = rows.filter((r) => r.lastSeenAt && now - new Date(r.lastSeenAt).getTime() < ONLINE_MS);
  const offline = rows.filter((r) => !online.includes(r));

  const Person = ({ r, on }: { r: Row; on: boolean }) => (
    <li className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 ${on ? '' : 'opacity-55'}`}>
      <span className="relative shrink-0">
        <Avatar src={r.avatarUrl} text={(r.name ?? r.username).slice(0, 1)} />
        <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-[#111318] ${on ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-sm text-white">
          <span className="truncate">{r.name ?? r.username}</span>
          {r.role !== 'USER' && <span className="shrink-0 rounded bg-white/10 px-1 text-[10px] text-white/60">{ROLE_KR[r.role] ?? r.role}</span>}
        </span>
        <span className="block truncate text-[11px] text-white/45">{on ? '온라인' : ago(r.lastSeenAt, now)}{r.memberName && r.memberName !== r.name ? ` · ${r.memberName}` : ''}</span>
      </span>
    </li>
  );

  return (
    <>
      {show && (
        <>
          <div className="fixed inset-0 z-40 bg-black/30 md:hidden" onClick={() => setShow(false)} />
          <aside aria-label="접속자" className="fixed inset-y-0 right-0 z-50 flex w-72 max-w-[85vw] flex-col bg-[#111318]/97 shadow-2xl ring-1 ring-white/10 backdrop-blur">
            <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Users className="h-4 w-4" />접속자</h2>
              <button type="button" onClick={() => setShow(false)} aria-label="닫기" className="rounded p-1 text-white/60 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
            </header>
            <div className="flex-1 overflow-y-auto px-2 py-3">
              <h3 className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-white/45">온라인 — {online.length}</h3>
              <ul>{online.map((r) => <Person key={r.id} r={r} on />)}</ul>
              {online.length === 0 && <p className="px-2 pb-2 text-xs text-white/40">지금은 없어요</p>}
              <h3 className="mt-4 px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-white/45">오프라인 — {offline.length}</h3>
              <ul>{offline.map((r) => <Person key={r.id} r={r} on={false} />)}</ul>
            </div>
            <p className="border-t border-white/10 px-4 py-2 text-[11px] text-white/40">3분 안에 화면을 쓴 사람이 온라인 · 최고관리자만 보임</p>
          </aside>
        </>
      )}
    </>
  );
}
