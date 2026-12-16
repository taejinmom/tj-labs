'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { emptyData, normalize, type LeagueData } from './model';

// 리그 화면들이 같이 쓰는 상태 — 메뉴를 옮겨도 고른 리그와 저장 상태가 이어지게 레이아웃에 한 번 둔다
// 조작할 때마다 잠깐 모았다가 서버에 통째로 저장한다 (새로고침해도 그대로)

export type LeagueRow = { id: number; name: string; updatedAt: string };
export type Member = {
  id: number; name: string; mainLane: string | null; currentTier: string | null; status?: string;
  internalTier: { internalTier: string } | null;
};
type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

type Ctx = {
  list: LeagueRow[] | null;
  id: number | null;
  name: string;
  data: LeagueData | null;
  loading: boolean;
  save: SaveState;
  members: Member[];
  select: (id: number | null) => void;
  create: (name: string) => Promise<void>;
  rename: (name: string) => Promise<void>;
  remove: () => Promise<void>;
  update: (fn: (d: LeagueData) => LeagueData) => void;
};

const LeagueCtx = createContext<Ctx | null>(null);
const SELECT_KEY = 'lolbugi.league.selected';
const SAVE_DELAY = 600;

export function useLeague() {
  const c = useContext(LeagueCtx);
  if (!c) throw new Error('LeagueProvider 밖');
  return c;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/lolbugi/leagues${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message ?? `요청 실패 (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export function LeagueProvider({ children }: { children: React.ReactNode }) {
  const [list, setList] = useState<LeagueRow[] | null>(null);
  const [id, setId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [data, setData] = useState<LeagueData | null>(null);
  const [loading, setLoading] = useState(false);
  const [save, setSave] = useState<SaveState>('saved');
  const [members, setMembers] = useState<Member[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ id: number; data: LeagueData } | null>(null);

  const refreshList = useCallback(async () => {
    const rows = await api<LeagueRow[]>('');
    setList(rows);
    return rows;
  }, []);

  const flush = useCallback(async (keepalive = false) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    setSave('saving');
    try {
      await api(`/${p.id}`, { method: 'PUT', body: JSON.stringify({ data: p.data }), keepalive });
      setSave(pending.current ? 'dirty' : 'saved');
    } catch {
      // 실패하면 다음 조작 때 다시 보낸다
      pending.current = pending.current ?? p;
      setSave('error');
    }
  }, []);

  // 처음: 목록 · 마지막에 보던 리그 · 회원
  useEffect(() => {
    refreshList()
      .then((rows) => {
        const saved = Number(localStorage.getItem(SELECT_KEY));
        const pick = rows.find((r) => r.id === saved) ?? rows[0];
        if (pick) setId(pick.id);
      })
      .catch(() => setList([]));
    fetch('/api/lolbugi/members')
      .then((r) => (r.ok ? r.json() : []))
      .then((ms: Member[]) => setMembers(ms.filter((m) => m.status !== 'LEFT')))
      .catch(() => {});
  }, [refreshList]);

  // 리그를 바꾸면 앞 리그의 남은 저장부터 끝낸다
  useEffect(() => {
    if (id == null) { setData(null); setName(''); return; }
    let alive = true;
    setLoading(true);
    void flush();
    try { localStorage.setItem(SELECT_KEY, String(id)); } catch { /* 무시 */ }
    api<{ id: number; name: string; data: unknown }>(`/${id}`)
      .then((row) => { if (alive) { setName(row.name); setData(normalize(row.data)); setSave('saved'); } })
      .catch(() => { if (alive) { setData(null); setId(null); } })
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [id, flush]);

  // 창을 닫을 때 남은 저장
  useEffect(() => {
    const onHide = () => { void flush(true); };
    window.addEventListener('pagehide', onHide);
    return () => { window.removeEventListener('pagehide', onHide); void flush(true); };
  }, [flush]);

  const update = useCallback((fn: (d: LeagueData) => LeagueData) => {
    setData((prev) => {
      if (!prev || id == null) return prev;
      const next = fn(prev);
      if (next === prev) return prev;
      pending.current = { id, data: next };
      setSave('dirty');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => { void flush(); }, SAVE_DELAY);
      return next;
    });
  }, [id, flush]);

  const create = useCallback(async (n: string) => {
    await flush();
    const row = await api<{ id: number }>('', { method: 'POST', body: JSON.stringify({ name: n }) });
    await api(`/${row.id}`, { method: 'PUT', body: JSON.stringify({ data: emptyData() }) });
    await refreshList();
    setId(row.id);
  }, [flush, refreshList]);

  const rename = useCallback(async (n: string) => {
    if (id == null) return;
    await api(`/${id}`, { method: 'PUT', body: JSON.stringify({ name: n }) });
    setName(n);
    await refreshList();
  }, [id, refreshList]);

  const remove = useCallback(async () => {
    if (id == null) return;
    pending.current = null;
    if (timer.current) clearTimeout(timer.current);
    await api(`/${id}`, { method: 'DELETE' });
    const rows = await refreshList();
    setId(rows[0]?.id ?? null);
  }, [id, refreshList]);

  return (
    <LeagueCtx.Provider value={{ list, id, name, data, loading, save, members, select: setId, create, rename, remove, update }}>
      {children}
    </LeagueCtx.Provider>
  );
}
