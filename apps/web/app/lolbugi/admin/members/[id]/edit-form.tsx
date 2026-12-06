'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

const LANES = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'];

type Member = {
  id: number;
  name: string;
  birthYear: number | null;
  lolId: string | null;
  mainLane: string | null;
  subLane: string | null;
  peakTier: string | null;
  currentTier: string | null;
  address: string | null;
  mbti: string | null;
  intro: string | null;
  noticeChat: boolean;
  recruitChat: boolean;
  mainChat: boolean;
  internalTier: { internalTier: string } | null;
};

type FormState = {
  name: string;
  birthYear: string;
  lolId: string;
  mainLane: string;
  subLane: string;
  peakTier: string;
  currentTier: string;
  address: string;
  mbti: string;
  intro: string;
  internalTier: string;
  noticeChat: boolean;
  recruitChat: boolean;
  mainChat: boolean;
};

function toFormState(m: Member): FormState {
  return {
    name: m.name ?? '',
    birthYear: m.birthYear !== null ? String(m.birthYear) : '',
    lolId: m.lolId ?? '',
    mainLane: m.mainLane ?? '',
    subLane: m.subLane ?? '',
    peakTier: m.peakTier ?? '',
    currentTier: m.currentTier ?? '',
    address: m.address ?? '',
    mbti: m.mbti ?? '',
    intro: m.intro ?? '',
    internalTier: m.internalTier?.internalTier ?? '',
    noticeChat: m.noticeChat,
    recruitChat: m.recruitChat,
    mainChat: m.mainChat,
  };
}

export default function EditForm({ member }: { member: Member }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(toFormState(member));
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageType, setMessageType] = useState<'info' | 'error' | 'success'>('info');

  const handleChange = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);

    const payload: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(form)) {
      if (k === 'birthYear') {
        if (v === '') { payload[k] = null; continue; }
        const n = parseInt(v as string, 10);
        if (!isNaN(n)) payload[k] = n;
      } else if (typeof v === 'boolean') {
        payload[k] = v;
      } else {
        payload[k] = v === '' ? null : v;
      }
    }

    try {
      const res = await fetch(`/api/lolbugi/members/${member.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(Array.isArray(data.message) ? data.message.join(', ') : data.message || res.statusText);
      }
      setMessage('수정 완료');
      setMessageType('success');
      router.refresh();
    } catch (err) {
      setMessage(`에러: ${(err as Error).message}`);
      setMessageType('error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm(`정말 "${member.name}" 님을 삭제하시겠어요? 관련 회비 기록도 모두 삭제됩니다.`)) return;
    setDeleting(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/lolbugi/members/${member.id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) {
        const data = await res.json();
        throw new Error(data.message || res.statusText);
      }
      router.push('/lolbugi/admin/members');
      router.refresh();
    } catch (err) {
      setMessage(`에러: ${(err as Error).message}`);
      setMessageType('error');
      setDeleting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="card">
      <h2 style={{ marginTop: 0 }}>회원 정보</h2>

      <div style={{ display: 'grid', gap: '0.75rem', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
        <Field label="이름 *" value={form.name} onChange={(v) => handleChange('name', v)} required />
        <Field label="년생 (예: 95)" value={form.birthYear} onChange={(v) => handleChange('birthYear', v)} type="number" />
        <Field label="소환사명#tag" value={form.lolId} onChange={(v) => handleChange('lolId', v)} />
        <Field label="거주지" value={form.address} onChange={(v) => handleChange('address', v)} />
        <SelectField label="주라인" value={form.mainLane} onChange={(v) => handleChange('mainLane', v)} options={LANES} allowCustom />
        <SelectField label="부라인" value={form.subLane} onChange={(v) => handleChange('subLane', v)} options={LANES} allowCustom />
        <Field label="탑티어" value={form.peakTier} onChange={(v) => handleChange('peakTier', v)} />
        <Field label="현티어" value={form.currentTier} onChange={(v) => handleChange('currentTier', v)} />
        <Field label="내부티어 (소모임 평가)" value={form.internalTier} onChange={(v) => handleChange('internalTier', v)} />
        <Field label="MBTI" value={form.mbti} onChange={(v) => handleChange('mbti', v)} />
      </div>

      <div style={{ marginTop: '0.75rem' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <span style={labelStyle}>한마디</span>
          <textarea
            value={form.intro}
            onChange={(e) => handleChange('intro', e.target.value)}
            rows={2}
            style={inputStyle}
          />
        </label>
      </div>

      <h2 style={{ marginTop: '1.5rem' }}>단톡방 참여</h2>
      <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
        <Checkbox label="공지방" checked={form.noticeChat} onChange={(v) => handleChange('noticeChat', v)} />
        <Checkbox label="구인방" checked={form.recruitChat} onChange={(v) => handleChange('recruitChat', v)} />
        <Checkbox label="메인 단톡방" checked={form.mainChat} onChange={(v) => handleChange('mainChat', v)} />
      </div>

      <div style={{ marginTop: '1.25rem', display: 'flex', gap: '0.5rem', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button type="submit" disabled={submitting} style={btn('primary')}>
            {submitting ? '저장 중...' : '수정 저장'}
          </button>
          {message && (
            <span style={{ fontSize: '0.9rem', color: messageType === 'error' ? '#f87171' : messageType === 'success' ? '#5eead4' : 'var(--legacy-muted)' }}>
              {message}
            </span>
          )}
        </div>
        <button type="button" onClick={handleDelete} disabled={deleting} style={btn('danger')}>
          {deleting ? '삭제 중...' : '회원 삭제'}
        </button>
      </div>
    </form>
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

function btn(kind: 'primary' | 'ghost' | 'danger'): React.CSSProperties {
  const base = { padding: '0.5rem 1.1rem', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 };
  if (kind === 'primary') return { ...base, background: 'var(--legacy-accent)', color: '#000' };
  if (kind === 'danger') return { ...base, background: '#ef4444', color: '#fff' };
  return { ...base, background: 'transparent', color: 'var(--legacy-muted)', border: '1px solid var(--legacy-border)' };
}

function Field({ label, value, onChange, type = 'text', required = false }: { label: string; value: string; onChange: (v: string) => void; type?: string; required?: boolean }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
      <span style={labelStyle}>{label}</span>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} required={required} style={inputStyle} />
    </label>
  );
}

function SelectField({ label, value, onChange, options, allowCustom = false }: { label: string; value: string; onChange: (v: string) => void; options: string[]; allowCustom?: boolean }) {
  const isCustom = allowCustom && value !== '' && !options.includes(value);
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
      <span style={labelStyle}>{label}</span>
      <div style={{ display: 'flex', gap: '0.3rem' }}>
        <select
          value={isCustom ? '__custom__' : value}
          onChange={(e) => {
            if (e.target.value === '__custom__') return;
            onChange(e.target.value);
          }}
          style={{ ...inputStyle, flex: '0 0 auto' }}
        >
          <option value="">—</option>
          {options.map((o) => <option key={o} value={o}>{o}</option>)}
          {allowCustom && <option value="__custom__">(수동)</option>}
        </select>
        {isCustom && (
          <input type="text" value={value} onChange={(e) => onChange(e.target.value)} style={{ ...inputStyle, flex: 1 }} />
        )}
      </div>
    </label>
  );
}

function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
