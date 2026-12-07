'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Save } from 'lucide-react';
import { toast } from 'sonner';

const TYPES = [
  { value: 'TOURNAMENT', label: '토너먼트' },
  { value: 'SCRIM_LEAGUE', label: '내전 리그' },
  { value: 'ETC', label: '기타' },
];

export default function NewEventPage() {
  return (
    <Suspense>
      <NewEventForm />
    </Suspense>
  );
}

function NewEventForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnUrl = searchParams.get('return') || '/lolbugi/admin/events';

  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    name: '',
    type: 'TOURNAMENT',
    heldAt: today,
    feePerPerson: '',
    description: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (field: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);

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
      toast.success(`${form.name} 생성 완료`);
      // 생성 후엔 상세 페이지로 이동 (list 복귀 URL은 상세에 전달)
      router.push(`/lolbugi/admin/events/${data.id}?return=${encodeURIComponent(returnUrl)}`);
      router.refresh();
    } catch (err) {
      toast.error('생성 실패', { description: (err as Error).message });
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <a
        href={returnUrl}
        className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3 w-3" /> 목록으로
      </a>
      <h1 className="text-2xl font-semibold tracking-tight">이벤트 생성</h1>

      <form onSubmit={handleSubmit} className="mt-6 rounded-md border border-border bg-card p-5">
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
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

        <div className="mt-3">
          <label className="flex flex-col gap-1">
            <span className="form-label">설명</span>
            <textarea
              value={form.description}
              onChange={(e) => handleChange('description', e.target.value)}
              rows={3}
              className="form-input"
            />
          </label>
        </div>

        <div className="mt-6 flex items-center gap-2">
          <button type="submit" disabled={submitting} className="btn-primary">
            <Save className="h-3.5 w-3.5" />
            {submitting ? '생성 중...' : '생성'}
          </button>
          <a href={returnUrl} className="btn-ghost">취소</a>
        </div>
      </form>
    </main>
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
