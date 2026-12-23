'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, RefreshCw, ChevronDown, ChevronUp, Eye, List } from 'lucide-react';
import { SearchBox } from '@/components/search-box';
import { DataTableFooter } from '@/components/data-table-footer';
import { usePrefs } from '@/lib/prefs';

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
  summary: string | null;
  error: string | null;
  createdAt: string;
};

const RESOURCE_LABEL: Record<string, string> = {
  member: '회원',
  fee: '회비',
  event: '행사',
  transaction: '장부',
  admin: '계정',
  'access-request': '가입 요청',
  feedback: '건의사항',
  league: '리그',
  auth: '로그인',
  setting: '설정',
  'scrim-stat': '내전 통계',
  trash: '삭제된 항목',
};

const ACTION_META: Record<AuditRow['action'], { label: string; Icon: typeof Plus; color: string }> = {
  CREATE: { label: '추가', Icon: Plus, color: 'text-foreground' },
  UPDATE: { label: '수정', Icon: Pencil, color: 'text-foreground' },
  DELETE: { label: '삭제', Icon: Trash2, color: 'text-rose-400' },
  READ:   { label: '조회', Icon: Eye,  color: 'text-muted-foreground' },
  LIST:   { label: '목록', Icon: List, color: 'text-muted-foreground' },
};

const RESOURCES = Object.keys(RESOURCE_LABEL);
// 조회는 더 기록하지 않는다 (2026-12-23) — 바꾼 것만
const ACTIONS: AuditRow['action'][] = ['CREATE', 'UPDATE', 'DELETE'];

export default function AuditClient() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [total, setTotal] = useState(0);
  const { prefs } = usePrefs();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(prefs.pageSize);
  const [error, setError] = useState('');
  const changesOnly = true; // 조회는 더 기록하지 않는다 — 예전 기록에 남은 것도 숨김
  const [loading, setLoading] = useState(false);
  const [resource, setResource] = useState<string>('');
  const [action, setAction] = useState<string>('');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState(''); // 입력이 멈춘 뒤 서버에 보낼 검색어
  useEffect(() => {
    const t = setTimeout(() => { setSearch(query.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [query]);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ limit: String(pageSize), offset: String((page - 1) * pageSize) });
      if (resource) params.set('resource', resource);
      if (action) params.set('action', action);
      if (search) params.set('q', search);
      if (changesOnly) params.set('changes', '1');
      const r = await fetch(`/api/audit?${params.toString()}`, { credentials: 'include' });
      if (!r.ok) {
        setError(r.status === 401 || r.status === 403 ? 'SUPER 전용 메뉴입니다' : '기록을 불러오지 못했습니다');
        return;
      }
      const data = await r.json();
      setRows(data.rows);
      setTotal(data.total);
    } catch {
      setError('기록을 불러오지 못했습니다');
    } finally {
      setLoading(false);
    }
  }, [resource, action, page, pageSize, search, changesOnly]);

  useEffect(() => { void fetchData(); }, [fetchData]);

  const toggleExpand = (id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <>
      {/* 필터 */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchBox value={query} onChange={setQuery} placeholder="이름 · 내용 검색" count={total} className="min-w-[12rem] flex-1" />
        <select
          value={resource}
          onChange={(e) => { setResource(e.target.value); setPage(1); }}
          className="h-10 rounded-md border border-border bg-background px-2 text-sm"
        >
          <option value="">대상 전체</option>
          {RESOURCES.map((r) => (
            <option key={r} value={r}>{RESOURCE_LABEL[r]}</option>
          ))}
        </select>
        <select
          value={action}
          onChange={(e) => { setAction(e.target.value); setPage(1); }}
          className="h-10 rounded-md border border-border bg-background px-2 text-sm"
        >
          <option value="">동작 전체</option>
          {ACTIONS.map((a) => (
            <option key={a} value={a}>{ACTION_META[a].label}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void fetchData()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 h-10 rounded-md border border-border px-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> 새로고침
        </button>
      </div>

      {/* 테이블 */}
      <div className="overflow-x-auto rounded-md border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/30 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="whitespace-nowrap px-3 py-2 text-left">시각</th>
              <th className="whitespace-nowrap px-3 py-2 text-left">누가</th>
              <th className="w-full px-3 py-2 text-left">무엇을</th>
              <th className="w-8 px-2 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 && (
              <tr><td colSpan={4} className="px-3 py-6 text-center text-xs text-muted-foreground">불러오는 중...</td></tr>
            )}
            {error && (
              <tr><td colSpan={4} className="px-3 py-6 text-center text-sm">{error} <button type="button" onClick={() => void fetchData()} className="ml-2 underline">다시 시도</button></td></tr>
            )}
            {!loading && !error && rows.length === 0 && (
              <tr><td colSpan={4} className="px-3 py-6 text-center text-xs text-muted-foreground">기록이 없어요.</td></tr>
            )}
            {rows.map((r) => {
              const meta = ACTION_META[r.action];
              const isOpen = expanded.has(r.id);
              const failed = r.statusCode != null && r.statusCode >= 400;
              return (
                <Fragment key={r.id}>
                  <tr
                    className="cursor-pointer border-t border-border hover:bg-muted/20"
                    onClick={() => toggleExpand(r.id)}
                  >
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground tabular-nums">
                      {new Date(r.createdAt).toLocaleString('ko-KR', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-sm font-medium">{r.actorName ?? '-'}</td>
                    <td className="px-3 py-2 text-sm">
                      {r.summary ? (
                        <span className={`inline-flex items-start gap-1 break-words font-medium ${meta.color}`}>
                          <meta.Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {r.summary}
                        </span>
                      ) : (
                        <>
                          <span className={`inline-flex items-center gap-1 whitespace-nowrap font-semibold ${meta.color}`}>
                            <meta.Icon className="h-3.5 w-3.5" /> {r.resource ? (RESOURCE_LABEL[r.resource] ?? r.resource) : '-'} {meta.label}
                          </span>
                          <span className="ml-2 break-words text-muted-foreground">{detailOf(r)}</span>
                        </>
                      )}
                      {failed && <span className="ml-1.5 text-rose-400">실패{r.error ? ` — ${r.error}` : ''}</span>}
                    </td>
                    <td className="px-2 py-2 text-center text-muted-foreground">
                      {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="border-t border-border/50 bg-background/40">
                      <td colSpan={4} className="px-4 py-2">
                        <div className="break-all font-mono text-xs text-muted-foreground">{r.method} {r.path} · {r.statusCode ?? '-'}</div>
                        {r.body && (
                          <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded bg-black/40 p-2 text-xs text-foreground/80">
                            {prettyJson(r.body)}
                          </pre>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <DataTableFooter
        page={page} totalPages={totalPages} totalItems={total} pageSize={pageSize}
        setPage={setPage} setPageSize={(n) => { setPageSize(n); setPage(1); }}
      />
    </>
  );
}

const STATUS_LABEL: Record<string, string> = { PAID: '납부', UNPAID: '미납', EXEMPT: '면제', LEFT: '나감', ACTIVE: '활동', INCOME: '수입', EXPENSE: '지출' };

/** 요청 내용에서 사람이 알아볼 것만: 이름·상태·금액 */
function detailOf(r: AuditRow): string {
  const id = r.path.match(/\/(\d+)(?:\/|$|\?)/)?.[1];
  let b: Record<string, unknown> = {};
  try { b = JSON.parse(r.body ?? '{}') ?? {}; } catch { /* 잘린 내용 */ }
  const text = (v: unknown) => (typeof v === 'string' && v ? v : null);
  return [
    text(b.name), text(b.title), text(b.description),
    ...[b.status, b.type].map((v) => (typeof v === 'string' ? STATUS_LABEL[v] ?? null : null)),
    typeof b.amount === 'number' ? `₩${b.amount.toLocaleString()}` : null,
    Array.isArray(b.memberIds) ? `${b.memberIds.length}명` : null,
    r.path.includes('/undo') ? '되돌리기' : null,
  ].filter(Boolean).join(' · ') || (id ? `${id}번` : '');
}

function prettyJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}
