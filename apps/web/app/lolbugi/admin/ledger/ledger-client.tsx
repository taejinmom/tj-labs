'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, X, Trash2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { useTable } from '@/lib/use-table';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';

type Tx = {
  id: string;             // "tx:1" | "fee:2" | "evt:3"
  source: 'transaction' | 'fee' | 'event';
  type: string;
  category: string;
  amount: number;
  description: string | null;
  occurredAt: string;
  member: { id: number; name: string } | null;
  relatedTeam: string | null;
  txId: number | null;
};

type Balance = {
  totalBalance: number;
  breakdown: {
    feesTotal: number;
    feesCount: number;
    eventsTotal: number;
    eventsCount: number;
    miscIncome: number;
    miscIncomeCount: number;
    expenses: number;
    expensesCount: number;
  };
  recent: unknown[];
};

const CATEGORY_LABELS: Record<string, string> = {
  REFUND: '환급',
  EVENT_COST: '이벤트 운영비',
  MISC: '기타',
  OTHER_INCOME: '기타 수입',
  FEE_INCOME: '회비 수금',
  EVENT_INCOME: '이벤트 수금',
};

const EXPENSE_CATEGORIES = ['REFUND', 'EVENT_COST', 'MISC'];
const INCOME_CATEGORIES = ['OTHER_INCOME', 'MISC'];

type Row = Tx & { _date: string };

export default function LedgerClient({
  balance,
  txs,
  members,
}: {
  balance: Balance;
  txs: Tx[];
  members: Array<{ id: number; name: string }>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  type LedgerFilter = 'ALL' | 'FEE_INCOME' | 'EVENT_INCOME' | 'MISC_INCOME' | 'EXPENSE';
  const [filter, setFilter] = useState<LedgerFilter>('ALL');

  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    type: 'EXPENSE',
    category: 'REFUND',
    amount: '',
    description: '',
    occurredAt: today,
    memberId: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const handleTypeChange = (t: string) => {
    setForm((prev) => ({
      ...prev,
      type: t,
      category: t === 'INCOME' ? 'OTHER_INCOME' : 'REFUND',
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        type: form.type,
        category: form.category,
        amount: parseInt(form.amount, 10),
        occurredAt: new Date(form.occurredAt).toISOString(),
      };
      if (form.description) payload.description = form.description;
      if (form.memberId) payload.memberId = parseInt(form.memberId, 10);

      const res = await fetch('/api/lolbugi/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          Array.isArray(data.message) ? data.message.join(', ') : data.message || res.statusText,
        );
      }
      toast.success('거래 추가됨');
      setForm({ type: 'EXPENSE', category: 'REFUND', amount: '', description: '', occurredAt: today, memberId: '' });
      setOpen(false);
      router.refresh();
    } catch (err) {
      toast.error('추가 실패', { description: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('이 거래를 삭제하시겠어요?')) return;
    const res = await fetch(`/api/lolbugi/transactions/${id}`, { method: 'DELETE' });
    if (res.ok || res.status === 204) {
      toast.success('거래 삭제됨');
      router.refresh();
    } else {
      toast.error('삭제 실패');
    }
  };

  const filteredTxs = useMemo(() => {
    if (filter === 'ALL') return txs;
    if (filter === 'FEE_INCOME') return txs.filter((t) => t.category === 'FEE_INCOME');
    if (filter === 'EVENT_INCOME') return txs.filter((t) => t.category === 'EVENT_INCOME');
    if (filter === 'MISC_INCOME') {
      return txs.filter((t) => t.type === 'INCOME' && (t.category === 'OTHER_INCOME' || t.category === 'MISC'));
    }
    return txs.filter((t) => t.type === 'EXPENSE');
  }, [filter, txs]);

  const tableRows: Row[] = useMemo(
    () => filteredTxs.map((t) => ({ ...t, _date: t.occurredAt.slice(0, 10) })),
    [filteredTxs],
  );

  const {
    data: pagedTxs, page, setPage, pageSize, setPageSize,
    sort, toggleSort, totalPages, totalItems,
  } = useTable<Row>(tableRows, { initialSort: { key: 'occurredAt', dir: 'desc' }, urlKey: 'l' });

  const { breakdown } = balance;

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <div className="flex items-center gap-3">
        <Wallet className="h-6 w-6 text-emerald-400" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">장부</h1>
          <p className="mt-1 text-xs text-muted-foreground">회비 · 이벤트 · 기타 수입/지출 통합 집계</p>
        </div>
      </div>

      {/* 주머니 */}
      <div
        className="mt-6 rounded-lg border border-[var(--legacy-accent)] p-6 text-center"
        style={{ background: 'linear-gradient(135deg, #0d1117, #0f1d1a)' }}
      >
        <div className="text-xs text-muted-foreground">💰 주머니 (총 잔액)</div>
        <div className="mt-1 text-4xl font-bold text-[var(--legacy-accent)]">
          ₩{balance.totalBalance.toLocaleString()}
        </div>
      </div>

      {/* 세부 집계 — 클릭하면 해당 항목만 필터 */}
      <div
        className="mt-4 grid gap-3"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}
      >
        <SummaryFilterCard
          label="회비 (수금)"
          value={`₩${breakdown.feesTotal.toLocaleString()}`}
          sub={`${breakdown.feesCount}건`}
          color="text-emerald-400"
          borderActive="border-emerald-400"
          active={filter === 'FEE_INCOME'}
          onClick={() => setFilter((f) => (f === 'FEE_INCOME' ? 'ALL' : 'FEE_INCOME'))}
        />
        <SummaryFilterCard
          label="이벤트 (수금)"
          value={`₩${breakdown.eventsTotal.toLocaleString()}`}
          sub={`${breakdown.eventsCount}건`}
          color="text-emerald-400"
          borderActive="border-emerald-400"
          active={filter === 'EVENT_INCOME'}
          onClick={() => setFilter((f) => (f === 'EVENT_INCOME' ? 'ALL' : 'EVENT_INCOME'))}
        />
        <SummaryFilterCard
          label="기타 수입"
          value={`₩${breakdown.miscIncome.toLocaleString()}`}
          sub={`${breakdown.miscIncomeCount}건`}
          color="text-sky-400"
          borderActive="border-sky-400"
          active={filter === 'MISC_INCOME'}
          onClick={() => setFilter((f) => (f === 'MISC_INCOME' ? 'ALL' : 'MISC_INCOME'))}
        />
        <SummaryFilterCard
          label="지출"
          value={`-₩${breakdown.expenses.toLocaleString()}`}
          sub={`${breakdown.expensesCount}건`}
          color="text-rose-400"
          borderActive="border-rose-400"
          active={filter === 'EXPENSE'}
          onClick={() => setFilter((f) => (f === 'EXPENSE' ? 'ALL' : 'EXPENSE'))}
        />
      </div>

      {/* 추가 버튼 */}
      <div className="mt-6 flex items-center justify-end">
        <button type="button" onClick={() => setOpen((v) => !v)} className={open ? 'btn-ghost' : 'btn-primary'}>
          {open ? (<><X className="h-3.5 w-3.5" /> 취소</>) : (<><Plus className="h-3.5 w-3.5" /> 수입/지출 추가</>)}
        </button>
      </div>

      {open && (
        <form onSubmit={handleSubmit} className="mt-3 rounded-md border border-border bg-card p-5">
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
            <SelectField label="유형" value={form.type} onChange={handleTypeChange} options={[
              { value: 'EXPENSE', label: '지출' },
              { value: 'INCOME', label: '수입' },
            ]} />
            <SelectField
              label="카테고리"
              value={form.category}
              onChange={(v) => setForm({ ...form, category: v })}
              options={(form.type === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => ({
                value: c,
                label: CATEGORY_LABELS[c] ?? c,
              }))}
            />
            <Field label="금액 (원) *" type="number" value={form.amount} onChange={(v) => setForm({ ...form, amount: v })} required />
            <Field label="날짜 *" type="date" value={form.occurredAt} onChange={(v) => setForm({ ...form, occurredAt: v })} required />
            <SelectField label="관련 회원 (선택)" value={form.memberId} onChange={(v) => setForm({ ...form, memberId: v })} options={[
              { value: '', label: '—' },
              ...members.map((m) => ({ value: String(m.id), label: m.name })),
            ]} />
          </div>
          <div className="mt-3">
            <Field label="설명" value={form.description} onChange={(v) => setForm({ ...form, description: v })} />
          </div>
          <div className="mt-4 flex items-center gap-2">
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? '추가 중...' : '추가'}
            </button>
          </div>
        </form>
      )}

      {/* 거래 타임라인 */}
      {totalItems === 0 ? (
        <div className="mt-4 rounded-md border border-border bg-card p-6 text-center text-sm text-muted-foreground">
          거래 내역이 없습니다.
        </div>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto rounded-md border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/30 text-xs uppercase text-muted-foreground">
                <tr>
                  <SortableHeader<Row> sortKey="_date" currentSort={sort} onSort={toggleSort}>날짜</SortableHeader>
                  <SortableHeader<Row> sortKey="type" currentSort={sort} onSort={toggleSort}>유형</SortableHeader>
                  <SortableHeader<Row> sortKey="category" currentSort={sort} onSort={toggleSort}>카테고리</SortableHeader>
                  <SortableHeader<Row> sortKey="amount" currentSort={sort} onSort={toggleSort}>금액</SortableHeader>
                  <th className="px-3 py-2 text-left">관련</th>
                  <th className="px-3 py-2 text-left">설명</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pagedTxs.map((t) => (
                  <tr key={t.id} className="border-t border-border hover:bg-muted/20">
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {new Date(t.occurredAt).toLocaleDateString('ko-KR')}
                    </td>
                    <td className="px-3 py-2">
                      <TypeBadge type={t.type} />
                    </td>
                    <td className="px-3 py-2 text-xs">{CATEGORY_LABELS[t.category] ?? t.category}</td>
                    <td className={`px-3 py-2 font-semibold ${t.type === 'INCOME' ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {t.type === 'INCOME' ? '+' : '-'}₩{t.amount.toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-xs">{t.member?.name ?? t.relatedTeam ?? '-'}</td>
                    <td className="px-3 py-2 text-xs">{t.description ?? '-'}</td>
                    <td className="px-3 py-2 text-right">
                      {t.source === 'transaction' && t.txId !== null ? (
                        <button
                          type="button"
                          onClick={() => handleDelete(t.txId as number)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-border text-muted-foreground hover:border-destructive/60 hover:bg-destructive/10 hover:text-destructive"
                          title="삭제"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <span className="text-[10px] text-muted-foreground" title={t.source === 'fee' ? '회비 페이지에서 관리' : '이벤트 상세 페이지에서 관리'}>
                          {t.source === 'fee' ? '회비' : '이벤트'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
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
    </main>
  );
}

function SummaryFilterCard({
  label, value, sub, color, borderActive, active, onClick,
}: {
  label: string; value: string; sub?: string; color: string;
  borderActive: string; active: boolean; onClick: () => void;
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

function TypeBadge({ type }: { type: string }) {
  if (type === 'INCOME') {
    return (
      <span className="inline-flex rounded border border-emerald-400/60 bg-emerald-400/15 px-2 py-0.5 text-xs font-semibold text-emerald-400">
        수입
      </span>
    );
  }
  return (
    <span className="inline-flex rounded border border-destructive/60 bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive">
      지출
    </span>
  );
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
  required = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="form-label">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        className="form-input"
      />
    </label>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="form-label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="form-input">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
