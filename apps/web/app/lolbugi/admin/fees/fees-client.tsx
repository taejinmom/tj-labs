'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Check, X, UserMinus, Pencil, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import type { Period } from '@/lib/periods';
import { periodLabel, suggestAmount, DEFAULT_QUARTER_FEE } from '@/lib/periods';
import { useTable } from '@/lib/use-table';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';

// 저장 요청 — 실패하면 서버 메시지를 담아 던진다 (성공 토스트가 거짓으로 뜨지 않게)
async function send(url: string, init: RequestInit): Promise<void> {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...init });
  if (res.ok) return;
  let msg = res.statusText;
  try {
    const d = await res.json();
    msg = Array.isArray(d.message) ? d.message.join(', ') : d.message || msg;
  } catch {
    // 본문 없는 오류
  }
  throw new Error(`${res.status} ${msg}`);
}

type Cell = {
  id: number;
  amount: number;
  status: string;
  paidAt: string | null;
  note: string | null;
  exempt?: boolean;
};

type Row = {
  memberId: number;
  name: string;
  joinedAt: string;
  memberStatus: string;
  autoExempt?: boolean;
  cell: Cell | null;
};

type Data = {
  period: Period;
  rows: Row[];
  summary: {
    quarterFee: number;
    totalMembers: number;
    paidCount: number;
    paidAmount: number;
    unpaidCount: number;
    exemptCount?: number;
    leftCount: number;
  };
};

const PERIOD_STRUCT: Record<number, string> = {
  1: '12·1·2월',
  2: '3·4·5월',
  3: '6·7·8월',
  4: '9·10·11월',
};

// "2025.05.15" 형태로
function fmtJoin(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

function prev(p: Period): Period {
  return p.quarter === 1 ? { year: p.year - 1, quarter: 4 } : { year: p.year, quarter: p.quarter - 1 };
}
function next(p: Period): Period {
  return p.quarter === 4 ? { year: p.year + 1, quarter: 1 } : { year: p.year, quarter: p.quarter + 1 };
}

// 정렬용: 납부 > 미납 > 면제 > 나감 > NONE
const STATUS_RANK: Record<string, number> = {
  PAID: 0,
  UNPAID: 1,
  EXEMPT: 2,
  LEFT: 3,
  NONE: 4,
};

type TableRow = Row & { _status: string; _statusRank: number; _amount: number };

type StatusFilter = 'ALL' | 'PAID' | 'UNPAID' | 'EXEMPT' | 'LEFT' | 'NONE';

export default function FeesClient({ data }: { data: Data }) {
  const router = useRouter();
  const [pending, setPending] = useState<Set<number>>(new Set());
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const { period, rows, summary } = data;

  const markPending = (memberId: number, on: boolean) => {
    setPending((prev) => {
      const next = new Set(prev);
      if (on) next.add(memberId);
      else next.delete(memberId);
      return next;
    });
  };

  const handlePay = async (row: Row, useMonthly: boolean) => {
    markPending(row.memberId, true);
    try {
      const amount = useMonthly
        ? suggestAmount(new Date(row.joinedAt), period.quarter)
        : DEFAULT_QUARTER_FEE;
      await send('/api/lolbugi/fees', {
        method: 'POST',
        body: JSON.stringify({
          memberId: row.memberId,
          year: period.year,
          quarter: period.quarter,
          amount,
          status: 'PAID',
        }),
      });
      toast.success(`${row.name} 납부 기록됨`);
      router.refresh();
    } catch (e) {
      toast.error('납부 기록 실패', { description: (e as Error).message });
    } finally {
      markPending(row.memberId, false);
    }
  };

  const handleSetStatus = async (row: Row, status: string) => {
    markPending(row.memberId, true);
    try {
      if (row.cell) {
        await send(`/api/lolbugi/fees/${row.cell.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            amount: status === 'PAID' ? row.cell.amount || DEFAULT_QUARTER_FEE : 0,
          }),
        });
      } else {
        await send('/api/lolbugi/fees', {
          method: 'POST',
          body: JSON.stringify({
            memberId: row.memberId,
            year: period.year,
            quarter: period.quarter,
            amount: 0,
            status,
          }),
        });
      }
      router.refresh();
    } catch (e) {
      toast.error('상태 변경 실패', { description: (e as Error).message });
    } finally {
      markPending(row.memberId, false);
    }
  };

  const handleDelete = async (row: Row) => {
    if (!row.cell) return;
    if (!confirm(`${row.name} 의 ${period.year} ${period.quarter}분기 회비 기록을 삭제할까요?`)) return;
    markPending(row.memberId, true);
    try {
      await send(`/api/lolbugi/fees/${row.cell.id}`, { method: 'DELETE' });
      toast.success('삭제됨');
      router.refresh();
    } catch (e) {
      toast.error('삭제 실패', { description: (e as Error).message });
    } finally {
      markPending(row.memberId, false);
    }
  };

  const handleEditAmount = async (row: Row) => {
    if (!row.cell) return;
    const input = prompt(`금액 (원) — ${row.name}`, String(row.cell.amount));
    if (input === null) return;
    const n = parseInt(input, 10);
    if (isNaN(n) || n < 0) {
      toast.error('0 이상의 숫자를 입력하세요');
      return;
    }
    markPending(row.memberId, true);
    try {
      await send(`/api/lolbugi/fees/${row.cell.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ amount: n, status: n > 0 ? 'PAID' : 'UNPAID' }),
      });
      toast.success('수정됨');
      router.refresh();
    } catch (e) {
      toast.error('금액 수정 실패', { description: (e as Error).message });
    } finally {
      markPending(row.memberId, false);
    }
  };

  const tableRows: TableRow[] = useMemo(() => {
    const all = rows.map((r) => {
      // 자동 면제: 서버가 지정했거나(autoExempt) cell에 exempt 플래그 있음
      const exempt = !!(r.autoExempt || r.cell?.exempt);
      const raw = r.cell?.status ?? 'NONE';
      const status = exempt ? 'EXEMPT' : raw;
      return {
        ...r,
        _status: status,
        _statusRank: STATUS_RANK[status] ?? 4,
        _amount: r.cell?.amount ?? 0,
      };
    });
    if (statusFilter === 'ALL') return all;
    // 미납 필터는 UNPAID + NONE만 (면제 제외)
    if (statusFilter === 'UNPAID') {
      return all.filter((r) => r._status === 'UNPAID' || r._status === 'NONE');
    }
    return all.filter((r) => r._status === statusFilter);
  }, [rows, statusFilter]);

  const {
    data: pagedRows, page, setPage, pageSize, setPageSize,
    sort, toggleSort, totalPages, totalItems,
  } = useTable<TableRow>(tableRows, {
    initialSort: { key: '_statusRank', dir: 'asc' },
    initialPageSize: 20,
    urlKey: 'f',
  });

  const p = period;
  const pPrev = prev(p);
  const pNext = next(p);

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <div className="flex items-center gap-3">
        <Wallet className="h-6 w-6 text-emerald-400" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">회비 관리</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            분기별 회비 납부 현황 · 분기 정액 <b className="text-foreground">₩{summary.quarterFee.toLocaleString()}</b> · 월할{' '}
            <b className="text-foreground">₩1,600/월</b>
          </p>
        </div>
      </div>

      {/* 분기 네비 */}
      <div className="mt-6 flex items-center gap-2">
        <Link
          href={`/lolbugi/admin/fees?year=${pPrev.year}&quarter=${pPrev.quarter}`}
          className="rounded-md border border-border px-3 py-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          ← {pPrev.year} {pPrev.quarter}분기
        </Link>
        <div className="flex-1 rounded-md border border-[var(--legacy-accent)] bg-card px-4 py-2 text-center">
          <div className="text-base font-bold">{periodLabel(p)}</div>
          <div className="text-[11px] text-muted-foreground">{PERIOD_STRUCT[p.quarter]}</div>
        </div>
        <Link
          href={`/lolbugi/admin/fees?year=${pNext.year}&quarter=${pNext.quarter}`}
          className="rounded-md border border-border px-3 py-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          {pNext.year} {pNext.quarter}분기 →
        </Link>
      </div>

      {/* 요약 카드 — 클릭하면 상태 필터 */}
      <div
        className="mt-4 grid gap-3"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}
      >
        <FilterCard
          label="납부 완료"
          value={`${summary.paidCount}명`}
          sub={`₩${summary.paidAmount.toLocaleString()}`}
          color="text-emerald-400"
          borderActive="border-emerald-400"
          active={statusFilter === 'PAID'}
          onClick={() => setStatusFilter((s) => (s === 'PAID' ? 'ALL' : 'PAID'))}
        />
        <FilterCard
          label="미납"
          value={`${summary.unpaidCount}명`}
          color="text-rose-400"
          borderActive="border-rose-400"
          active={statusFilter === 'UNPAID'}
          onClick={() => setStatusFilter((s) => (s === 'UNPAID' ? 'ALL' : 'UNPAID'))}
        />
        {typeof summary.exemptCount === 'number' && summary.exemptCount > 0 && (
          <FilterCard
            label="면제"
            value={`${summary.exemptCount}명`}
            color="text-sky-300"
            borderActive="border-sky-400"
            active={statusFilter === 'EXEMPT'}
            onClick={() => setStatusFilter((s) => (s === 'EXEMPT' ? 'ALL' : 'EXEMPT'))}
          />
        )}
        <FilterCard
          label="나감"
          value={`${summary.leftCount}명`}
          color="text-muted-foreground"
          borderActive="border-muted-foreground"
          active={statusFilter === 'LEFT'}
          onClick={() => setStatusFilter((s) => (s === 'LEFT' ? 'ALL' : 'LEFT'))}
        />
        <FilterCard
          label="총 회원"
          value={`${summary.totalMembers}명`}
          color="text-sky-400"
          borderActive="border-sky-400"
          active={statusFilter === 'ALL'}
          onClick={() => setStatusFilter('ALL')}
        />
      </div>


      {/* 회원별 상태 테이블 */}
      <div className="mt-4 overflow-x-auto rounded-md border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/30 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">#</th>
              <SortableHeader<TableRow> sortKey="name" currentSort={sort} onSort={toggleSort}>회원</SortableHeader>
              <SortableHeader<TableRow> sortKey="joinedAt" currentSort={sort} onSort={toggleSort}>가입일</SortableHeader>
              <SortableHeader<TableRow> sortKey="_statusRank" currentSort={sort} onSort={toggleSort}>상태</SortableHeader>
              <SortableHeader<TableRow> sortKey="_amount" currentSort={sort} onSort={toggleSort}>금액</SortableHeader>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {pagedRows.map((row, i) => {
              const cell = row.cell;
              const exempt = !!(row.autoExempt || cell?.exempt);
              const status = exempt ? 'EXEMPT' : (cell?.status ?? 'NONE');
              const isPending = pending.has(row.memberId);
              return (
                <tr
                  key={row.memberId}
                  className="border-t border-border hover:bg-muted/20"
                  style={{ opacity: isPending ? 0.5 : 1 }}
                >
                  <td className="px-3 py-2 text-muted-foreground tabular-nums">
                    {(page - 1) * pageSize + i + 1}
                  </td>
                  <td className="px-3 py-2 font-medium">
                    {row.name}
                    {row.memberStatus === 'LEFT' && (
                      <span className="ml-1 text-[10px] text-muted-foreground">(탈퇴)</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground tabular-nums">
                    {fmtJoin(row.joinedAt)}
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge status={status} />
                  </td>
                  <td className="px-3 py-2">
                    {cell && cell.status === 'PAID' ? (
                      <button
                        type="button"
                        onClick={() => handleEditAmount(row)}
                        className="text-left font-semibold text-emerald-400 hover:underline"
                        title="클릭하여 금액 수정"
                      >
                        ₩{cell.amount.toLocaleString()}
                      </button>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <ActionButtons
                      row={row}
                      quarter={p.quarter}
                      status={status}
                      onPay={() => handlePay(row, false)}
                      onPayMonthly={() => handlePay(row, true)}
                      onUnpay={() => handleSetStatus(row, 'UNPAID')}
                      onExempt={() => handleSetStatus(row, 'EXEMPT')}
                      onLeave={() => handleSetStatus(row, 'LEFT')}
                      onDelete={() => handleDelete(row)}
                      onEdit={() => handleEditAmount(row)}
                      disabled={isPending}
                    />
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
    </main>
  );
}

function FilterCard({
  label, value, sub, color, borderActive, active, onClick,
}: {
  label: string;
  value: string;
  sub?: string;
  color: string;
  borderActive: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        active
          ? `rounded-md border-2 ${borderActive} bg-card p-3 text-left shadow-sm transition-all`
          : 'rounded-md border border-border bg-card p-3 text-left transition-all hover:border-foreground/40'
      }
    >
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 text-xl font-bold ${color}`}>{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-muted-foreground">{sub}</div>}
    </button>
  );
}

function StatusBadge({ status }: { status: string }) {
  if (status === 'PAID') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-emerald-400/60 bg-emerald-400/15 px-2 py-0.5 text-xs font-semibold text-emerald-400">
        <Check className="h-3 w-3" /> 납부
      </span>
    );
  }
  if (status === 'EXEMPT') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-sky-400/50 bg-sky-400/10 px-2 py-0.5 text-xs font-semibold text-sky-300" title="첫 달 제외 룰로 자동 면제">
        면제
      </span>
    );
  }
  if (status === 'UNPAID') {
    return (
      <span className="inline-flex rounded border border-destructive/60 bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive">
        미납
      </span>
    );
  }
  if (status === 'LEFT') {
    return (
      <span className="inline-flex rounded border border-dashed border-border px-2 py-0.5 text-xs text-muted-foreground">
        나감
      </span>
    );
  }
  if (status === 'NONE') {
    return (
      <span className="inline-flex rounded border border-destructive/60 bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive">
        미납
      </span>
    );
  }
  return <span className="text-xs text-muted-foreground">—</span>;
}

function ActionButtons({
  row,
  quarter,
  status,
  onPay,
  onPayMonthly,
  onUnpay,
  onExempt,
  onLeave,
  onDelete,
  onEdit,
  disabled,
}: {
  row: Row;
  quarter: number;
  status: string;
  onPay: () => void;
  onPayMonthly: () => void;
  onUnpay: () => void;
  onExempt: () => void;
  onLeave: () => void;
  onDelete: () => void;
  onEdit: () => void;
  disabled: boolean;
}) {
  const monthly = suggestAmount(new Date(row.joinedAt), quarter);
  const showMonthly = monthly !== DEFAULT_QUARTER_FEE && monthly > 0;

  return (
    <div className="flex flex-wrap justify-end gap-1">
      {status !== 'PAID' && status !== 'EXEMPT' && (
        <button
          type="button"
          onClick={onPay}
          disabled={disabled}
          className="inline-flex items-center gap-0.5 rounded border border-emerald-400/60 bg-emerald-400/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-400 hover:bg-emerald-400/20 disabled:opacity-40"
          title={`납부 (₩${DEFAULT_QUARTER_FEE.toLocaleString()})`}
        >
          <Check className="h-3 w-3" /> 납부
        </button>
      )}
      {status !== 'PAID' && status !== 'EXEMPT' && showMonthly && (
        <button
          type="button"
          onClick={onPayMonthly}
          disabled={disabled}
          className="inline-flex rounded border border-emerald-400/60 bg-emerald-400/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-400 hover:bg-emerald-400/20 disabled:opacity-40"
          title={`월할 납부 (₩${monthly.toLocaleString()})`}
        >
          월할 ₩{monthly.toLocaleString()}
        </button>
      )}
      {status === 'PAID' && (
        <>
          <button
            type="button"
            onClick={onEdit}
            disabled={disabled}
            className="inline-flex items-center gap-0.5 rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
          >
            <Pencil className="h-3 w-3" /> 수정
          </button>
          <button
            type="button"
            onClick={onUnpay}
            disabled={disabled}
            className="inline-flex rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
          >
            미납 처리
          </button>
        </>
      )}
      {status !== 'EXEMPT' && status !== 'LEFT' && (
        <button
          type="button"
          onClick={onExempt}
          disabled={disabled}
          className="inline-flex rounded border border-sky-400/50 bg-sky-400/10 px-2 py-0.5 text-[11px] font-semibold text-sky-300 hover:bg-sky-400/20 disabled:opacity-40"
          title="수동 면제 — 이 분기만 0원으로 면제 처리"
        >
          면제
        </button>
      )}
      {status === 'EXEMPT' && (
        <button
          type="button"
          onClick={onUnpay}
          disabled={disabled}
          className="inline-flex rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
          title="면제 해제 — 미납 상태로 전환"
        >
          면제 해제
        </button>
      )}
      {status !== 'LEFT' && status !== 'NONE' && (
        <button
          type="button"
          onClick={onLeave}
          disabled={disabled}
          className="inline-flex items-center gap-0.5 rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
        >
          <UserMinus className="h-3 w-3" /> 나감
        </button>
      )}
      {status !== 'NONE' && (
        <button
          type="button"
          onClick={onDelete}
          disabled={disabled}
          className="inline-flex h-6 w-6 items-center justify-center rounded border border-destructive/60 text-destructive hover:bg-destructive/10 disabled:opacity-40"
          title="기록 삭제"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
