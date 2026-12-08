'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Search, RefreshCw, ChevronDown, ChevronUp, Eye, List } from 'lucide-react';
import { toast } from 'sonner';

type AuditRow = {
  id: number;
  actorId: number | null;
  actorName: string | null;
  actorRole: string | null;
  method: string;
  path: string;
  resource: string | null;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'READ' | 'LIST';
  body: string | null;
  statusCode: number | null;
  createdAt: string;
};

const RESOURCE_LABEL: Record<string, string> = {
  member: '회원',
  fee: '회비',
  event: '이벤트',
  transaction: '거래',
  admin: '관리자',
  'access-request': '접근요청',
  setting: '설정',
  'scrim-stat': '내전 통계',
};

const ACTION_META: Record<AuditRow['action'], { label: string; Icon: typeof Plus; color: string }> = {
  CREATE: { label: '생성', Icon: Plus, color: 'text-emerald-400' },
  UPDATE: { label: '수정', Icon: Pencil, color: 'text-sky-400' },
  DELETE: { label: '삭제', Icon: Trash2, color: 'text-rose-400' },
  READ:   { label: '조회', Icon: Eye,  color: 'text-muted-foreground' },
  LIST:   { label: '목록', Icon: List, color: 'text-muted-foreground' },
};

const PAGE_SIZE = 50;
const RESOURCES = Object.keys(RESOURCE_LABEL);
const ACTIONS: AuditRow['action'][] = ['CREATE', 'UPDATE', 'DELETE', 'READ', 'LIST'];

export default function AuditClient() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [resource, setResource] = useState<string>('');
  const [action, setAction] = useState<string>('');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
      if (resource) params.set('resource', resource);
      if (action) params.set('action', action);
      const r = await fetch(`/api/audit?${params.toString()}`, { credentials: 'include' });
      if (!r.ok) {
        if (r.status === 401 || r.status === 403) {
          toast.error('SUPER 전용 메뉴입니다');
        }
        return;
      }
      const data = await r.json();
      setRows(data.rows);
      setTotal(data.total);
    } finally {
      setLoading(false);
    }
  }, [resource, action, offset]);

  useEffect(() => { void fetchData(); }, [fetchData]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      (r.actorName ?? '').toLowerCase().includes(q) ||
      r.path.toLowerCase().includes(q) ||
      (r.body ?? '').toLowerCase().includes(q),
    );
  }, [rows, query]);

  const toggleExpand = (id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.floor(offset / PAGE_SIZE) + 1;

  return (
    <>
      {/* 필터 */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="이름·경로·본문 검색 (현재 페이지 안)"
            className="w-full rounded-md border border-border bg-background py-1.5 pl-7 pr-2 text-xs"
          />
        </div>
        <select
          value={resource}
          onChange={(e) => { setResource(e.target.value); setOffset(0); }}
          className="rounded-md border border-border bg-background px-2 py-1.5 text-xs"
        >
          <option value="">리소스 전체</option>
          {RESOURCES.map((r) => (
            <option key={r} value={r}>{RESOURCE_LABEL[r]}</option>
          ))}
        </select>
        <select
          value={action}
          onChange={(e) => { setAction(e.target.value); setOffset(0); }}
          className="rounded-md border border-border bg-background px-2 py-1.5 text-xs"
        >
          <option value="">액션 전체</option>
          {ACTIONS.map((a) => (
            <option key={a} value={a}>{ACTION_META[a].label}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void fetchData()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> 새로고침
        </button>
      </div>

      {/* 테이블 */}
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/30 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="w-[140px] px-3 py-2 text-left">시각</th>
              <th className="w-[100px] px-3 py-2 text-left">누가</th>
              <th className="w-[90px] px-3 py-2 text-left">리소스</th>
              <th className="w-[80px] px-3 py-2 text-left">액션</th>
              <th className="px-3 py-2 text-left">경로</th>
              <th className="w-[60px] px-3 py-2 text-right">상태</th>
              <th className="w-[32px] px-2 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 && (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-xs text-muted-foreground">불러오는 중...</td></tr>
            )}
            {!loading && filtered.length === 0 && (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-xs text-muted-foreground">기록이 없어요.</td></tr>
            )}
            {filtered.map((r) => {
              const meta = ACTION_META[r.action];
              const isOpen = expanded.has(r.id);
              const statusColor =
                r.statusCode == null ? 'text-muted-foreground'
                  : r.statusCode >= 500 ? 'text-rose-400'
                  : r.statusCode >= 400 ? 'text-amber-400'
                  : 'text-emerald-400';
              return (
                <>
                  <tr
                    key={r.id}
                    className="cursor-pointer border-t border-border hover:bg-muted/20"
                    onClick={() => toggleExpand(r.id)}
                  >
                    <td className="px-3 py-2 text-xs text-muted-foreground tabular-nums">
                      {new Date(r.createdAt).toLocaleString('ko-KR', { hour12: false })}
                    </td>
                    <td className="px-3 py-2">
                      <div className="text-xs font-medium">{r.actorName ?? '-'}</div>
                      {r.actorRole && (
                        <div className="text-[10px] text-muted-foreground">{r.actorRole}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {r.resource ? (RESOURCE_LABEL[r.resource] ?? r.resource) : '-'}
                    </td>
                    <td className={`px-3 py-2 text-xs font-semibold ${meta.color}`}>
                      <span className="inline-flex items-center gap-1">
                        <meta.Icon className="h-3 w-3" /> {meta.label}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-xs font-mono text-muted-foreground">
                      <span className="mr-1 inline-block rounded border border-border px-1 text-[10px] text-foreground/60">{r.method}</span>
                      <span className="truncate">{r.path}</span>
                    </td>
                    <td className={`px-3 py-2 text-right text-xs tabular-nums ${statusColor}`}>
                      {r.statusCode ?? '-'}
                    </td>
                    <td className="px-2 py-2 text-center text-muted-foreground">
                      {r.body && (isOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)}
                    </td>
                  </tr>
                  {isOpen && r.body && (
                    <tr key={`${r.id}-body`} className="border-t border-border/50 bg-background/40">
                      <td colSpan={7} className="px-4 py-2">
                        <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded bg-black/40 p-2 text-[10px] text-foreground/80">
                          {prettyJson(r.body)}
                        </pre>
                      </td>
                    </tr>
                  )}
                </>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 페이지네이션 */}
      <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
        <span>
          총 {total.toLocaleString()}건 · {offset + 1}–{Math.min(offset + PAGE_SIZE, total)}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            disabled={page <= 1}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border disabled:opacity-30 hover:bg-accent hover:text-foreground"
          >‹</button>
          <span className="tabular-nums">{page} / {totalPages}</span>
          <button
            type="button"
            onClick={() => setOffset(offset + PAGE_SIZE)}
            disabled={page >= totalPages}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border disabled:opacity-30 hover:bg-accent hover:text-foreground"
          >›</button>
        </div>
      </div>
    </>
  );
}

function prettyJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}
