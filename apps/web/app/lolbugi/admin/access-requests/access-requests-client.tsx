'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, X, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useTable } from '@/lib/use-table';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';

type AccessRequest = {
  id: number;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  status: string;
  note: string | null;
  requestedAt: string;
  respondedAt: string | null;
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: '대기 중',
  APPROVED: '승인',
  REJECTED: '거절',
};

type Filter = 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED';

export default function AccessRequestsClient({ requests }: { requests: AccessRequest[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<Filter>('PENDING');

  const markPending = (id: number, on: boolean) => {
    setPending((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleApprove = async (req: AccessRequest) => {
    if (!confirm(`${req.email}을(를) 승인하시겠어요?\n\n- Admin 계정이 자동 생성됩니다.\n- Google 로그인으로만 접근 가능합니다.`)) return;
    markPending(req.id, true);
    try {
      const res = await fetch(`/api/access-requests/${req.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'ADMIN' }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || res.statusText);
      }
      toast.success(`${req.email} 승인됨`);
      router.refresh();
    } catch (err) {
      toast.error('승인 실패', { description: (err as Error).message });
    } finally {
      markPending(req.id, false);
    }
  };

  const handleReject = async (req: AccessRequest) => {
    const note = prompt(`${req.email} 요청을 거절하시겠어요? (사유 입력 - 선택)`, '');
    if (note === null) return;
    markPending(req.id, true);
    try {
      const res = await fetch(`/api/access-requests/${req.id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: note || undefined }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || res.statusText);
      }
      toast.success(`${req.email} 거절됨`);
      router.refresh();
    } catch (err) {
      toast.error('거절 실패', { description: (err as Error).message });
    } finally {
      markPending(req.id, false);
    }
  };

  const handleDelete = async (req: AccessRequest) => {
    if (!confirm(`${req.email} 기록을 삭제하시겠어요?`)) return;
    markPending(req.id, true);
    try {
      const res = await fetch(`/api/access-requests/${req.id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) throw new Error(res.statusText);
      toast.success('삭제됨');
      router.refresh();
    } catch (err) {
      toast.error('삭제 실패', { description: (err as Error).message });
    } finally {
      markPending(req.id, false);
    }
  };

  const filtered = filter === 'ALL' ? requests : requests.filter((r) => r.status === filter);

  const {
    data, page, setPage, pageSize, setPageSize, sort, toggleSort, totalPages, totalItems,
  } = useTable<AccessRequest>(filtered, { initialSort: { key: 'requestedAt', dir: 'desc' } });

  return (
    <>
      <div className="mt-4 flex gap-1.5">
        {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((s) => {
          const count = s === 'ALL' ? requests.length : requests.filter((r) => r.status === s).length;
          const active = filter === s;
          return (
            <button
              key={s}
              type="button"
              onClick={() => { setFilter(s); setPage(1); }}
              className={
                active
                  ? 'rounded-md border border-[var(--legacy-accent)] bg-[var(--legacy-accent)] px-2.5 py-1.5 text-xs font-semibold text-background'
                  : 'rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground'
              }
            >
              {STATUS_LABEL[s] ?? '전체'} ({count})
            </button>
          );
        })}
      </div>

      {totalItems === 0 ? (
        <div className="mt-4 rounded-md border border-border bg-card p-6 text-center text-sm text-muted-foreground">
          {filter === 'PENDING' ? '대기 중인 요청이 없습니다.' : '해당 상태의 요청이 없습니다.'}
        </div>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto rounded-md border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/30 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left"></th>
                  <SortableHeader<AccessRequest> sortKey="email" currentSort={sort} onSort={toggleSort}>이메일</SortableHeader>
                  <SortableHeader<AccessRequest> sortKey="name" currentSort={sort} onSort={toggleSort}>이름</SortableHeader>
                  <SortableHeader<AccessRequest> sortKey="status" currentSort={sort} onSort={toggleSort}>상태</SortableHeader>
                  <SortableHeader<AccessRequest> sortKey="requestedAt" currentSort={sort} onSort={toggleSort}>요청일</SortableHeader>
                  <th className="px-3 py-2 text-right">작업</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r) => {
                  const isPending = pending.has(r.id);
                  return (
                    <tr
                      key={r.id}
                      className="border-t border-border hover:bg-muted/20"
                      style={{ opacity: isPending ? 0.5 : 1 }}
                    >
                      <td className="px-3 py-2" style={{ width: 48 }}>
                        {r.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={r.avatarUrl} alt="" className="h-7 w-7 rounded-full" />
                        ) : (
                          <div className="h-7 w-7 rounded-full bg-border" />
                        )}
                      </td>
                      <td className="px-3 py-2 text-xs">{r.email}</td>
                      <td className="px-3 py-2">{r.name ?? '-'}</td>
                      <td className="px-3 py-2">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">
                        {new Date(r.requestedAt).toLocaleString('ko-KR')}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1.5">
                          {r.status === 'PENDING' ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleApprove(r)}
                                disabled={isPending}
                                className="inline-flex items-center gap-1 rounded border border-[#5eead4]/60 bg-[#5eead4]/15 px-2 py-1 text-xs font-semibold text-[#5eead4] hover:bg-[#5eead4]/25 disabled:opacity-50"
                                title="승인"
                              >
                                <Check className="h-3 w-3" /> 승인
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReject(r)}
                                disabled={isPending}
                                className="inline-flex items-center gap-1 rounded border border-destructive/60 bg-destructive/10 px-2 py-1 text-xs font-semibold text-destructive hover:bg-destructive/20 disabled:opacity-50"
                                title="거절"
                              >
                                <X className="h-3 w-3" /> 거절
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDelete(r)}
                              disabled={isPending}
                              className="inline-flex h-7 w-7 items-center justify-center rounded border border-border text-muted-foreground hover:border-destructive/60 hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                              title="삭제"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <DataTableFooter
            page={page}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={pageSize}
            setPage={setPage}
            setPageSize={setPageSize}
          />
        </>
      )}
    </>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    PENDING: 'border-amber-400/60 bg-amber-400/15 text-amber-400',
    APPROVED: 'border-[#5eead4]/60 bg-[#5eead4]/15 text-[#5eead4]',
    REJECTED: 'border-destructive/60 bg-destructive/10 text-destructive',
  };
  const cls = map[status] ?? 'border-border text-muted-foreground';
  return (
    <span className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-semibold ${cls}`}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}
