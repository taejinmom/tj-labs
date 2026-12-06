'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

const TYPES = [
  { value: 'TOURNAMENT', label: '토너먼트' },
  { value: 'SCRIM_LEAGUE', label: '내전 리그' },
  { value: 'ETC', label: '기타' },
];

export default function NewEventPage() {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    name: '',
    type: 'TOURNAMENT',
    heldAt: today,
    feePerPerson: '',
    description: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageType, setMessageType] = useState<'info' | 'error' | 'success'>('info');

  const handleChange = (field: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);

    const payload: Record<string, unknown> = {
      name: form.name,
      type: form.type,
      heldAt: new Date(form.heldAt).toISOString(),
    };
    if (form.feePerPerson !== '') payload.feePerPerson = parseInt(form.feePerPerson, 10);
    if (form.description !== '') payload.description = form.description;

    try {
      const res = await fetch('/api/lolbugi/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(Array.isArray(data.message) ? data.message.join(', ') : data.message || res.statusText);
      }
      setMessage(`생성 완료 (id=${data.id})`);
      setMessageType('success');
      setTimeout(() => {
        router.push(`/lolbugi/admin/events/${data.id}`);
        router.refresh();
      }, 500);
    } catch (err) {
      setMessage(`에러: ${(err as Error).message}`);
      setMessageType('error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main>
      <h1>이벤트 생성</h1>
      <p style={{ marginBottom: '1rem' }}>
        <a href="/lolbugi/admin/events">← 목록으로</a>
      </p>

      <form onSubmit={handleSubmit} className="card">
        <div style={{ display: 'grid', gap: '0.75rem', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          <Field label="이벤트 이름 *" value={form.name} onChange={(v) => handleChange('name', v)} required />
          <SelectField
            label="유형"
            value={form.type}
            onChange={(v) => handleChange('type', v)}
            options={TYPES}
          />
          <Field label="개최일 *" value={form.heldAt} onChange={(v) => handleChange('heldAt', v)} type="date" required />
          <Field label="1인당 참가비 (원)" value={form.feePerPerson} onChange={(v) => handleChange('feePerPerson', v)} type="number" />
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <span style={labelStyle}>설명</span>
            <textarea
              value={form.description}
              onChange={(e) => handleChange('description', e.target.value)}
              rows={3}
              style={inputStyle}
            />
          </label>
        </div>

        <div style={{ marginTop: '1.25rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button type="submit" disabled={submitting} style={btn('primary')}>
            {submitting ? '생성 중...' : '생성'}
          </button>
          {message && (
            <span style={{ fontSize: '0.9rem', color: messageType === 'error' ? '#f87171' : messageType === 'success' ? '#5eead4' : 'var(--legacy-muted)' }}>
              {message}
            </span>
          )}
        </div>
      </form>
    </main>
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
  return { padding: '0.5rem 1.1rem', background: 'var(--legacy-accent)', color: '#000', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 };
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
