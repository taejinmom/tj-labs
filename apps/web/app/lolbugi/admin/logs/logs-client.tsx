'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { toast } from 'sonner';
import { SearchBox } from '@/components/search-box';
import { ErrorBox, PageHeader } from '@/components/ui/admin-kit';
import { useAsk } from '@/components/ui/ask-dialog';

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
  warn: 'text-amber-700 dark:text-amber-400',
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
  const { ask, askUi } = useAsk();
  const [failed, setFailed] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const fetchLogs = useCallback(async () => {
    try {
      const r = await fetch(`/api/logs?after=${afterIdRef.current}&limit=500`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!r.ok) {
        setFailed(r.status === 401 || r.status === 403 ? '로그를 볼 권한이 없습니다 (SUPER 전용)' : `로그를 불러오지 못했습니다 (${r.status})`);
        return;
      }
      setFailed(null);
      const incoming: LogEntry[] = await r.json();
      if (incoming.length === 0) return;
      afterIdRef.current = incoming[incoming.length - 1].id;
      setLogs((prev) => {
        const last = prev[prev.length - 1]?.id ?? 0; // 겹쳐 받은 줄은 버린다
        const merged = [...prev, ...incoming.filter((l) => l.id > last)];
        return merged.slice(-1000);
      });
    } catch {
      setFailed('서버에 연결하지 못했습니다. 계속 다시 시도합니다');
    }
  }, []);

  useEffect(() => {
    if (paused) return;
    fetchLogs();
    const interval = setInterval(fetchLogs, POLL_MS);
    return () => clearInterval(interval);
  }, [paused, fetchLogs]);

  useEffect(() => {
    // 로그 상자 안에서만 내린다 (페이지 전체를 밀지 않게)
    if (autoScroll && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [logs, autoScroll]);

  const handleClear = async () => {
    const ok = await ask({ title: '서버에 쌓인 로그를 비울까요?', ok: '비우기', danger: true });
    if (ok === null) return;
    try {
      const r = await fetch('/api/logs', { method: 'DELETE', credentials: 'include' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setLogs([]);
      afterIdRef.current = 0;
      toast.success('로그를 비웠습니다');
    } catch (e) {
      toast.error('비우지 못했습니다', { description: (e as Error).message });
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
      <PageHeader title="실시간 로그" sub="최근 1,000줄">
        <button type="button" onClick={() => setPaused((p) => !p)} className={`${paused ? 'btn-primary' : 'btn-ghost'} min-h-10`}>
          {paused ? (<><Play className="h-4 w-4" /> 재개</>) : (<><Pause className="h-4 w-4" /> 일시정지</>)}
        </button>
        <button type="button" onClick={handleClear} className="btn-ghost min-h-10">비우기</button>
      </PageHeader>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchBox value={filter} onChange={setFilter} placeholder="로그 검색" count={filtered.length} className="w-full sm:w-72" />
        <div className="flex items-center gap-1">
          {(['log', 'warn', 'error', 'debug'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => toggleLevel(lvl)}
              className={
                levelFilter.has(lvl)
                  ? `rounded-md border border-border bg-muted px-2.5 h-10 md:h-9 text-xs font-semibold ${LEVEL_COLORS[lvl]}`
                  : 'rounded-md border border-border px-2.5 h-10 md:h-9 text-xs text-muted-foreground opacity-50 hover:opacity-100'
              }
            >
              {lvl} <span className="ml-0.5 tabular-nums">{counts[lvl] || 0}</span>
            </button>
          ))}
        </div>

        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4" checked={autoScroll} onChange={(e) => setAutoScroll(e.target.checked)} />
          자동 스크롤
        </label>
      </div>
      {failed && <ErrorBox>{failed}</ErrorBox>}

      <div
        ref={scrollRef}
        className="h-[60vh] overflow-y-auto rounded-md border border-border bg-muted/30 p-2 font-mono text-xs leading-relaxed"
      >
        {filtered.length === 0 ? (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            {logs.length > 0 ? '조건에 맞는 로그가 없습니다' : failed ? '불러오지 못했습니다' : '로그 대기 중...'}
          </div>
        ) : (
          <>
            {filtered.map((l) => (
              <div key={l.id} className="flex flex-wrap gap-x-2 py-0.5 hover:bg-muted/40 md:flex-nowrap">
                <span className="w-16 flex-shrink-0 text-muted-foreground tabular-nums">
                  {new Date(l.ts).toLocaleTimeString('sv-SE')}
                </span>
                <span className={`w-12 flex-shrink-0 text-right font-semibold uppercase ${LEVEL_COLORS[l.level] ?? ''}`}>
                  {l.level}
                </span>
                <span className="w-32 flex-shrink-0 truncate text-muted-foreground">
                  {l.context}
                </span>
                <span className={`w-full min-w-0 whitespace-pre-wrap break-words md:w-auto md:flex-1 ${LEVEL_COLORS[l.level] ?? ''}`}>
                  {l.message}
                </span>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="mt-2 text-xs text-muted-foreground">
        총 {logs.length.toLocaleString('ko-KR')}줄 · 2초마다 새로 읽음
      </div>
      {askUi}
    </>
  );
}
