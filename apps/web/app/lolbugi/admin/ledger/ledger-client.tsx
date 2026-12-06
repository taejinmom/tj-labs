'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Tx = {
  id: number;
  type: string;
  category: string;
  amount: number;
  description: string | null;
  occurredAt: string;
  memberId: number | null;
  member: { id: number; name: string } | null;
  relatedTeam: string | null;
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
  recent: Tx[];
};

const CATEGORY_LABELS: Record<string, string> = {
  REFUND: '환급',
  EVENT_COST: '이벤트 운영비',
  MISC: '기타',
  OTHER_INCOME: '기타 수입',
};

const EXPENSE_CATEGORIES = ['REFUND', 'EVENT_COST', 'MISC'];
const INCOME_CATEGORIES = ['OTHER_INCOME', 'MISC'];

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
  const [filter, setFilter] = useState<'ALL' | 'INCOME' | 'EXPENSE'>('ALL');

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
  const [message, setMessage] = useState<string | null>(null);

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
    setMessage(null);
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
      setForm({ type: 'EXPENSE', category: 'REFUND', amount: '', description: '', occurredAt: today, memberId: '' });
      setOpen(false);
      router.refresh();
    } catch (err) {
      setMessage(`에러: ${(err as Error).message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('이 거래를 삭제하시겠어요?')) return;
    const res = await fetch(`/api/lolbugi/transactions/${id}`, { method: 'DELETE' });
    if (res.ok || res.status === 204) router.refresh();
  };

  const filteredTxs =
    filter === 'ALL' ? txs : txs.filter((t) => t.type === filter);

  const { breakdown } = balance;

  return (
    <main>
      <h1>장부</h1>
      <p style={{ color: 'var(--legacy-muted)', fontSize: '0.9rem' }}>
        회비 · 이벤트 · 기타 수입/지출 통합 집계
      </p>

      {/* 주머니 */}
      <div
        style={{
          marginTop: '1rem',
          padding: '1.5rem',
          background: 'linear-gradient(135deg, #0d1117, #0f1d1a)',
          border: '1px solid var(--legacy-accent)',
          borderRadius: 10,
          textAlign: 'center',
        }}
      >
        <div style={{ color: 'var(--legacy-muted)', fontSize: '0.8rem' }}>💰 주머니 (총 잔액)</div>
        <div style={{ color: 'var(--legacy-accent)', fontSize: '2.2rem', fontWeight: 700, marginTop: '0.3rem' }}>
          ₩{balance.totalBalance.toLocaleString()}
        </div>
      </div>

      {/* 세부 집계 */}
      <div
        style={{
          display: 'grid',
          gap: '0.75rem',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          marginTop: '1rem',
        }}
      >
        <SummaryCard
          label="회비 (수금)"
          value={`₩${breakdown.feesTotal.toLocaleString()}`}
          sub={`${breakdown.feesCount}건`}
          color="#5eead4"
        />
        <SummaryCard
          label="이벤트 (수금)"
          value={`₩${breakdown.eventsTotal.toLocaleString()}`}
          sub={`${breakdown.eventsCount}건`}
          color="#5eead4"
        />
        <SummaryCard
          label="기타 수입"
          value={`₩${breakdown.miscIncome.toLocaleString()}`}
          sub={`${breakdown.miscIncomeCount}건`}
          color="#93c5fd"
        />
        <SummaryCard
          label="지출"
          value={`-₩${breakdown.expenses.toLocaleString()}`}
          sub={`${breakdown.expensesCount}건`}
          color="#f87171"
        />
      </div>

      {/* 추가 폼 / 필터 */}
      <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '0.3rem' }}>
          <FilterBtn label="전체" active={filter === 'ALL'} onClick={() => setFilter('ALL')} />
          <FilterBtn label="수입" active={filter === 'INCOME'} onClick={() => setFilter('INCOME')} />
          <FilterBtn label="지출" active={filter === 'EXPENSE'} onClick={() => setFilter('EXPENSE')} />
        </div>
        <button type="button" onClick={() => setOpen((v) => !v)} style={btn('primary')}>
          {open ? '취소' : '+ 수입/지출 추가'}
        </button>
      </div>

      {open && (
        <form onSubmit={handleSubmit} className="card">
          <div style={{ display: 'grid', gap: '0.75rem', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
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
          <div style={{ marginTop: '0.75rem' }}>
            <Field label="설명" value={form.description} onChange={(v) => setForm({ ...form, description: v })} />
          </div>
          <div style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <button type="submit" disabled={submitting} style={btn('primary')}>
              {submitting ? '추가 중...' : '추가'}
            </button>
            {message && <span style={{ color: '#f87171', fontSize: '0.85rem' }}>{message}</span>}
          </div>
        </form>
      )}

      {/* 거래 타임라인 */}
      {filteredTxs.length === 0 ? (
        <div className="card" style={{ color: 'var(--legacy-muted)', fontSize: '0.9rem', textAlign: 'center' }}>
          거래 내역이 없습니다.
        </div>
      ) : (
        <table style={{ marginTop: '1rem' }}>
          <thead>
            <tr>
              <th>날짜</th>
              <th>유형</th>
              <th>카테고리</th>
              <th>금액</th>
              <th>관련</th>
              <th>설명</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filteredTxs.map((t) => (
              <tr key={t.id}>
                <td style={{ fontSize: '0.85rem', color: 'var(--legacy-muted)' }}>
                  {new Date(t.occurredAt).toLocaleDateString('ko-KR')}
                </td>
                <td>
                  <TypeBadge type={t.type} />
                </td>
                <td style={{ fontSize: '0.85rem' }}>{CATEGORY_LABELS[t.category] ?? t.category}</td>
                <td style={{ color: t.type === 'INCOME' ? '#5eead4' : '#f87171', fontWeight: 600 }}>
                  {t.type === 'INCOME' ? '+' : '-'}₩{t.amount.toLocaleString()}
                </td>
                <td style={{ fontSize: '0.85rem' }}>{t.member?.name ?? t.relatedTeam ?? '-'}</td>
                <td style={{ fontSize: '0.85rem' }}>{t.description ?? '-'}</td>
                <td style={{ textAlign: 'right' }}>
                  <button onClick={() => handleDelete(t.id)} style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', fontSize: '0.85rem' }}>
                    삭제
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}

function SummaryCard({ label, value, sub, color }: { label: string; value: string; sub?: string; color: string }) {
  return (
    <div className="card" style={{ margin: 0 }}>
      <div style={{ color: 'var(--legacy-muted)', fontSize: '0.75rem' }}>{label}</div>
      <div style={{ color, fontSize: '1.2rem', fontWeight: 700, marginTop: '0.25rem' }}>{value}</div>
      {sub && <div style={{ color: 'var(--legacy-muted)', fontSize: '0.72rem', marginTop: '0.1rem' }}>{sub}</div>}
    </div>
  );
}

function TypeBadge({ type }: { type: string }) {
  if (type === 'INCOME') {
    return (
      <span style={{ padding: '0.1rem 0.5rem', background: 'rgba(94,234,212,0.15)', color: '#5eead4', borderRadius: 4, fontSize: '0.75rem', fontWeight: 600 }}>
        수입
      </span>
    );
  }
  return (
    <span style={{ padding: '0.1rem 0.5rem', background: 'rgba(239,68,68,0.1)', color: '#f87171', borderRadius: 4, fontSize: '0.75rem', fontWeight: 600 }}>
      지출
    </span>
  );
}

function FilterBtn({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: '0.35rem 0.8rem',
        background: active ? 'var(--legacy-accent)' : 'transparent',
        color: active ? '#000' : 'var(--legacy-muted)',
        border: '1px solid ' + (active ? 'var(--legacy-accent)' : 'var(--legacy-border)'),
        borderRadius: 6,
        cursor: 'pointer',
        fontSize: '0.85rem',
        fontWeight: active ? 600 : 400,
      }}
    >
      {label}
    </button>
  );
}

const labelStyle: React.CSSProperties = { color: 'var(--legacy-muted)', fontSize: '0.8rem' };
const inputStyle: React.CSSProperties = {
  padding: '0.45rem 0.6rem',
  background: '#0d0e12',
  color: 'var(--legacy-fg)',
  border: '1px solid var(--legacy-border)',
  borderRadius: '6px',
  fontSize: '0.95rem',
};

function btn(kind: 'primary'): React.CSSProperties {
  return { padding: '0.5rem 1rem', background: 'var(--legacy-accent)', color: '#000', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 };
}

function Field({ label, value, onChange, type = 'text', required = false }: { label: string; value: string; onChange: (v: string) => void; type?: string; required?: boolean }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
      <span style={labelStyle}>{label}</span>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} required={required} style={inputStyle} />
    </label>
  );
}

function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: Array<{ value: string; label: string }> }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
      <span style={labelStyle}>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} style={inputStyle}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}
