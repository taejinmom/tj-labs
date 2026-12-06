'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { Period } from '@/lib/periods';
import { periodLabel, suggestAmount, DEFAULT_QUARTER_FEE } from '@/lib/periods';

type Cell = {
  id: number;
  amount: number;
  status: string;
  paidAt: string | null;
  note: string | null;
};

type Row = {
  memberId: number;
  name: string;
  joinedAt: string;
  memberStatus: string;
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
    leftCount: number;
  };
};

const PERIOD_STRUCT: Record<number, string> = {
  1: '12·1·2월',
  2: '3·4·5월',
  3: '6·7·8월',
  4: '9·10·11월',
};

function prev(p: Period): Period {
  return p.quarter === 1 ? { year: p.year - 1, quarter: 4 } : { year: p.year, quarter: p.quarter - 1 };
}
function next(p: Period): Period {
  return p.quarter === 4 ? { year: p.year + 1, quarter: 1 } : { year: p.year, quarter: p.quarter + 1 };
}

export default function FeesClient({ data }: { data: Data }) {
  const router = useRouter();
  const [pending, setPending] = useState<Set<number>>(new Set());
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
      await fetch('/api/lolbugi/fees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: row.memberId,
          year: period.year,
          quarter: period.quarter,
          amount,
          status: 'PAID',
        }),
      });
      router.refresh();
    } finally {
      markPending(row.memberId, false);
    }
  };

  const handleSetStatus = async (row: Row, status: string) => {
    markPending(row.memberId, true);
    try {
      if (row.cell) {
        await fetch(`/api/lolbugi/fees/${row.cell.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status,
            amount: status === 'PAID' ? row.cell.amount || DEFAULT_QUARTER_FEE : 0,
          }),
        });
      } else {
        await fetch('/api/lolbugi/fees', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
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
    } finally {
      markPending(row.memberId, false);
    }
  };

  const handleDelete = async (row: Row) => {
    if (!row.cell) return;
    markPending(row.memberId, true);
    try {
      await fetch(`/api/lolbugi/fees/${row.cell.id}`, { method: 'DELETE' });
      router.refresh();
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
      alert('0 이상의 숫자를 입력하세요');
      return;
    }
    markPending(row.memberId, true);
    try {
      await fetch(`/api/lolbugi/fees/${row.cell.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: n, status: n > 0 ? 'PAID' : 'UNPAID' }),
      });
      router.refresh();
    } finally {
      markPending(row.memberId, false);
    }
  };

  const p = period;
  const pPrev = prev(p);
  const pNext = next(p);

  return (
    <main>
      <h1>회비 관리</h1>
      <p style={{ color: 'var(--legacy-muted)', fontSize: '0.9rem' }}>
        분기별 회비 납부 현황 · 분기 정액 <b>₩{summary.quarterFee.toLocaleString()}</b> · 월할{' '}
        <b>₩1,600/월</b>
      </p>

      {/* 분기 네비 */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          marginTop: '1rem',
        }}
      >
        <Link href={`/lolbugi/admin/fees?year=${pPrev.year}&quarter=${pPrev.quarter}`} style={navBtn}>
          ← {pPrev.year} {pPrev.quarter}분기
        </Link>
        <div
          style={{
            flex: 1,
            textAlign: 'center',
            padding: '0.5rem 1rem',
            background: '#111318',
            border: '1px solid var(--legacy-accent)',
            borderRadius: 8,
          }}
        >
          <div style={{ fontSize: '1.1rem', fontWeight: 700 }}>
            {periodLabel(p)}
          </div>
          <div style={{ color: 'var(--legacy-muted)', fontSize: '0.75rem', marginTop: '0.1rem' }}>
            {PERIOD_STRUCT[p.quarter]}
          </div>
        </div>
        <Link href={`/lolbugi/admin/fees?year=${pNext.year}&quarter=${pNext.quarter}`} style={navBtn}>
          {pNext.year} {pNext.quarter}분기 →
        </Link>
      </div>

      {/* 요약 카드 */}
      <div
        style={{
          display: 'grid',
          gap: '0.75rem',
          gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
          marginTop: '1rem',
        }}
      >
        <SummaryCard label="납부 완료" value={`${summary.paidCount}명`} sub={`₩${summary.paidAmount.toLocaleString()}`} color="#5eead4" />
        <SummaryCard label="미납" value={`${summary.unpaidCount}명`} color="#f87171" />
        <SummaryCard label="나감" value={`${summary.leftCount}명`} color="var(--legacy-muted)" />
        <SummaryCard label="총 회원" value={`${summary.totalMembers}명`} color="#93c5fd" />
      </div>

      {/* 회원별 상태 */}
      <table style={{ marginTop: '1rem' }}>
        <thead>
          <tr>
            <th>회원</th>
            <th>상태</th>
            <th>금액</th>
            <th style={{ textAlign: 'right' }}>작업</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const cell = row.cell;
            const status = cell?.status ?? 'NONE';
            const isPending = pending.has(row.memberId);
            return (
              <tr key={row.memberId} style={{ opacity: isPending ? 0.5 : 1 }}>
                <td>
                  <a
                    href={`/lolbugi/admin/members/${row.memberId}`}
                    style={{ color: 'inherit', textDecoration: 'none' }}
                  >
                    {row.name}
                  </a>
                  {row.memberStatus === 'LEFT' && (
                    <span style={{ fontSize: '0.7rem', color: 'var(--legacy-muted)', marginLeft: '0.3rem' }}>
                      (탈퇴회원)
                    </span>
                  )}
                </td>
                <td>
                  <StatusBadge status={status} />
                </td>
                <td>
                  {cell && cell.status === 'PAID' ? (
                    <span
                      style={{ color: '#5eead4', fontWeight: 600, cursor: 'pointer' }}
                      onClick={() => handleEditAmount(row)}
                      title="클릭하여 금액 수정"
                    >
                      ₩{cell.amount.toLocaleString()}
                    </span>
                  ) : (
                    <span style={{ color: 'var(--legacy-muted)', fontSize: '0.85rem' }}>—</span>
                  )}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <ActionButtons
                    row={row}
                    quarter={p.quarter}
                    onPay={() => handlePay(row, false)}
                    onPayMonthly={() => handlePay(row, true)}
                    onUnpay={() => handleSetStatus(row, 'UNPAID')}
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
    </main>
  );
}

function SummaryCard({ label, value, sub, color }: { label: string; value: string; sub?: string; color: string }) {
  return (
    <div className="card" style={{ margin: 0 }}>
      <div style={{ color: 'var(--legacy-muted)', fontSize: '0.75rem' }}>{label}</div>
      <div style={{ color, fontSize: '1.3rem', fontWeight: 700, marginTop: '0.25rem' }}>{value}</div>
      {sub && <div style={{ color: 'var(--legacy-muted)', fontSize: '0.75rem', marginTop: '0.15rem' }}>{sub}</div>}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  if (status === 'PAID') {
    return (
      <span style={{ padding: '0.1rem 0.5rem', background: 'rgba(94,234,212,0.15)', color: '#5eead4', border: '1px solid #5eead4', borderRadius: 4, fontSize: '0.75rem', fontWeight: 600 }}>
        납부
      </span>
    );
  }
  if (status === 'UNPAID') {
    return (
      <span style={{ padding: '0.1rem 0.5rem', color: '#f87171', border: '1px solid #ef4444', borderRadius: 4, fontSize: '0.75rem', fontWeight: 600 }}>
        미납
      </span>
    );
  }
  if (status === 'LEFT') {
    return (
      <span style={{ padding: '0.1rem 0.5rem', color: 'var(--legacy-muted)', border: '1px dashed var(--legacy-border)', borderRadius: 4, fontSize: '0.75rem' }}>
        나감
      </span>
    );
  }
  return (
    <span style={{ color: 'var(--legacy-muted)', fontSize: '0.75rem' }}>—</span>
  );
}

function ActionButtons({
  row,
  quarter,
  onPay,
  onPayMonthly,
  onUnpay,
  onLeave,
  onDelete,
  onEdit,
  disabled,
}: {
  row: Row;
  quarter: number;
  onPay: () => void;
  onPayMonthly: () => void;
  onUnpay: () => void;
  onLeave: () => void;
  onDelete: () => void;
  onEdit: () => void;
  disabled: boolean;
}) {
  const monthly = suggestAmount(new Date(row.joinedAt), quarter);
  const showMonthly = monthly !== DEFAULT_QUARTER_FEE && monthly > 0;
  const status = row.cell?.status ?? 'NONE';

  return (
    <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
      {status !== 'PAID' && (
        <button onClick={onPay} disabled={disabled} style={actionBtn('paid')} title={`납부 (₩${DEFAULT_QUARTER_FEE.toLocaleString()})`}>
          납부
        </button>
      )}
      {status !== 'PAID' && showMonthly && (
        <button onClick={onPayMonthly} disabled={disabled} style={actionBtn('paid')} title={`월할 납부 (₩${monthly.toLocaleString()})`}>
          월할 ₩{monthly.toLocaleString()}
        </button>
      )}
      {status === 'PAID' && (
        <>
          <button onClick={onEdit} disabled={disabled} style={actionBtn('ghost')}>
            금액 수정
          </button>
          <button onClick={onUnpay} disabled={disabled} style={actionBtn('ghost')}>
            미납 처리
          </button>
        </>
      )}
      {status !== 'LEFT' && status !== 'NONE' && (
        <button onClick={onLeave} disabled={disabled} style={actionBtn('ghost')}>
          나감
        </button>
      )}
      {status !== 'NONE' && (
        <button onClick={onDelete} disabled={disabled} style={actionBtn('danger')} title="납부 기록 삭제">
          ✕
        </button>
      )}
    </div>
  );
}

const navBtn: React.CSSProperties = {
  padding: '0.4rem 0.8rem',
  background: 'transparent',
  border: '1px solid var(--legacy-border)',
  borderRadius: 6,
  color: 'var(--legacy-muted)',
  textDecoration: 'none',
  fontSize: '0.85rem',
  whiteSpace: 'nowrap',
};

function actionBtn(kind: 'paid' | 'ghost' | 'danger'): React.CSSProperties {
  const base: React.CSSProperties = {
    padding: '0.3rem 0.6rem',
    borderRadius: 4,
    cursor: 'pointer',
    fontSize: '0.75rem',
    fontWeight: 600,
    border: '1px solid transparent',
    background: 'transparent',
  };
  if (kind === 'paid') {
    return { ...base, borderColor: '#5eead4', color: '#5eead4' };
  }
  if (kind === 'danger') {
    return { ...base, borderColor: '#ef4444', color: '#f87171', padding: '0.3rem 0.5rem' };
  }
  return { ...base, borderColor: 'var(--legacy-border)', color: 'var(--legacy-muted)' };
}
