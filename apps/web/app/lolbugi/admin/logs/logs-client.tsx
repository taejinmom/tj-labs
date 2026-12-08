'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Trash2, ArrowDown, Search } from 'lucide-react';
import { toast } from 'sonner';

type LogEntry = {
  id: number;
  ts: number;
  level: 'log' | 'warn' | 'error' | 'debug' | 'verbose';
  context: string;
  message: string;
};

const POLL_MS = 2000;
const LEVEL_COLORS: Record<string, string> = {
  log: 'text-foreground',
  warn: 'text-amber-400',
  error: 'text-destructive',
  debug: 'text-muted-foreground',
  verbose: 'text-muted-foreground',
};

export default function LogsClient() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [paused, setPaused] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [filter, setFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState<Set<string>>(new Set(['log', 'warn', 'error']));
  const afterIdRef = useRef<number>(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const fetchLogs = useCallback(async () => {
    try {
      const r = await fetch(`/api/logs?after=${afterIdRef.current}&limit=500`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!r.ok) {
        if (r.status === 401 || r.status === 403) {
          toast.error('로그 조회 권한 없음', { description: 'SUPER 전용 메뉴입니다' });
        }
        return;
      }
      const incoming: LogEntry[] = await r.json();
      if (incoming.length === 0) return;
      afterIdRef.current = incoming[incoming.length - 1].id;
      setLogs((prev) => {
        const merged = [...prev, ...incoming];
        return merged.slice(-1000);
      });
    } catch {
      // 네트워크 에러는 무시
    }
  }, []);

  useEffect(() => {
    if (paused) return;
    fetchLogs();
    const interval = setInterval(fetchLogs, POLL_MS);
    return () => clearInterval(interval);
  }, [paused, fetchLogs]);

  useEffect(() => {
    if (autoScroll && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [logs, autoScroll]);

  const handleClear = async () => {
    if (!confirm('서버 로그 버퍼를 비울까요?')) return;
    try {
      const r = await fetch('/api/logs', { method: 'DELETE', credentials: 'include' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setLogs([]);
      afterIdRef.current = 0;
      toast.success('버퍼 비워짐');
    } catch (e) {
      toast.error('실패', { description: (e as Error).message });
    }
  };

  const toggleLevel = (lvl: string) => {
    setLevelFilter((prev) => {
      const next = new Set(prev);
      if (next.has(lvl)) next.delete(lvl);
      else next.add(lvl);
      return next;
    });
  };

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return logs.filter((l) => {
      if (!levelFilter.has(l.level)) return false;
      if (!q) return true;
      return (
        l.context.toLowerCase().includes(q) ||
        l.message.toLowerCase().includes(q)
      );
    });
  }, [logs, filter, levelFilter]);

  const counts = useMemo(() => {
    const c = { log: 0, warn: 0, error: 0, debug: 0, verbose: 0 };
    for (const l of logs) c[l.level] = (c[l.level] ?? 0) + 1;
    return c;
  }, [logs]);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          className={paused ? 'btn-primary' : 'btn-ghost'}
          title={paused ? '폴링 재개' : '폴링 일시정지'}
        >
          {paused ? (<><Play className="h-3.5 w-3.5" /> 재개</>) : (<><Pause className="h-3.5 w-3.5" /> 일시정지</>)}
        </button>
        <button
          type="button"
          onClick={() => setAutoScroll((a) => !a)}
          className={autoScroll ? 'btn-primary' : 'btn-ghost'}
          title="새 로그 들어오면 자동으로 아래로"
        >
          <ArrowDown className="h-3.5 w-3.5" />
          자동 스크롤 {autoScroll ? 'ON' : 'OFF'}
        </button>

        <div className="flex items-center gap-1">
          {(['log', 'warn', 'error', 'debug'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => toggleLevel(lvl)}
              className={
                levelFilter.has(lvl)
                  ? `rounded-md border border-border bg-muted px-2 py-1 text-[11px] font-semibold ${LEVEL_COLORS[lvl]}`
                  : 'rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground opacity-40 hover:opacity-100'
              }
            >
              {lvl} <span className="ml-0.5 tabular-nums">{counts[lvl] || 0}</span>
            </button>
          ))}
        </div>

        <div className="relative flex-1 min-w-[180px]">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="context 또는 message 검색 (예: Scrim, Auth, Deeplol)"
            className="w-full rounded-md border border-border bg-background py-1.5 pl-7 pr-2 text-xs"
          />
        </div>

        <button
          type="button"
          onClick={handleClear}
          className="btn-ghost"
          title="버퍼 비우기"
        >
          <Trash2 className="h-3.5 w-3.5" /> 비우기
        </button>
      </div>

      <div
        ref={scrollRef}
        className="h-[70vh] overflow-y-auto rounded-md border border-border bg-black/40 p-2 font-mono text-[11px] leading-relaxed"
      >
        {filtered.length === 0 ? (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            {logs.length === 0 ? '로그 대기 중...' : '필터에 걸리는 로그가 없어요'}
          </div>
        ) : (
          <>
            {filtered.map((l) => (
              <div key={l.id} className="flex gap-2 py-0.5 hover:bg-muted/20">
                <span className="w-16 flex-shrink-0 text-muted-foreground tabular-nums">
                  {new Date(l.ts).toLocaleTimeString('ko-KR', { hour12: false })}
                </span>
                <span className={`w-12 flex-shrink-0 text-right font-semibold uppercase ${LEVEL_COLORS[l.level] ?? ''}`}>
                  {l.level}
                </span>
                <span className="w-32 flex-shrink-0 truncate text-sky-400">
                  {l.context}
                </span>
                <span className={`flex-1 whitespace-pre-wrap break-words ${LEVEL_COLORS[l.level] ?? ''}`}>
                  {l.message}
                </span>
              </div>
            ))}
            <div ref={bottomRef} />
          </>
        )}
      </div>

      <div className="mt-2 text-xs text-muted-foreground">
        총 {logs.length}줄 · 표시 {filtered.length}줄 · 2초마다 폴링
      </div>
    </>
  );
}
