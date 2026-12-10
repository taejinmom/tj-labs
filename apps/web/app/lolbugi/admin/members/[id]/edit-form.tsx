'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2, Save } from 'lucide-react';
import { toast } from 'sonner';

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
  internalTier: { internalTier: string; locked: boolean; updatedAt: string; updatedBy: string | null } | null;
  status: string;
  joinedAt: string;
  leftAt: string | null;
};

// 서버 시각(UTC) → 한국 날짜 YYYY-MM-DD
const kstDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }) : '';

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
  internalTierAuto: boolean;
  noticeChat: boolean;
  recruitChat: boolean;
  mainChat: boolean;
  status: string;
  joinedAt: string;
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
    internalTierAuto: !m.internalTier?.locked,
    noticeChat: m.noticeChat,
    recruitChat: m.recruitChat,
    mainChat: m.mainChat,
    status: m.status ?? 'ACTIVE',
    joinedAt: kstDate(m.joinedAt),
  };
}

export default function EditForm({ member, returnUrl }: { member: Member; returnUrl: string }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(toFormState(member));
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleChange = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);

    const { normalizeTier } = await import('@/lib/lol');
    const payload: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(form)) {
      if (k === 'birthYear') {
        if (v === '') { payload[k] = null; continue; }
        const first = String(v).trim().match(/^\d{1,2}/)?.[0];
        if (first) {
          const n = parseInt(first, 10);
          if (!isNaN(n)) payload[k] = n;
        }
      } else if (typeof v === 'boolean') {
        payload[k] = v;
      } else if (k === 'peakTier' || k === 'currentTier' || k === 'internalTier') {
        payload[k] = v === '' ? null : normalizeTier(v as string);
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
      toast.success(`${member.name} 수정 완료`);
      router.push(returnUrl);
      router.refresh();
    } catch (err) {
      toast.error('수정 실패', { description: (err as Error).message });
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm(`정말 "${member.name}" 님을 삭제하시겠어요?\n회비·참가비 기록이 있는 회원은 삭제되지 않으니, 그만둔 회원은 상태를 '탈퇴'로 바꿔 주세요.`)) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/lolbugi/members/${member.id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) {
        const data = await res.json();
        throw new Error(data.message || res.statusText);
      }
      toast.success(`${member.name} 삭제됨`);
      router.push(returnUrl);
      router.refresh();
    } catch (err) {
      toast.error('삭제 실패', { description: (err as Error).message });
      setDeleting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mt-6 rounded-md border border-border bg-card p-5">
      <h2 className="text-sm font-semibold">회원 정보</h2>

      <div className="mt-3 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
        <Field label="이름 *" value={form.name} onChange={(v) => handleChange('name', v)} required />
        <Field label="생년 (예: 95 또는 95.11.20)" value={form.birthYear} onChange={(v) => handleChange('birthYear', v)} />
        <Field label="소환사명#tag" value={form.lolId} onChange={(v) => handleChange('lolId', v)} />
        <Field label="거주지" value={form.address} onChange={(v) => handleChange('address', v)} />
        <SelectField label="주라인" value={form.mainLane} onChange={(v) => handleChange('mainLane', v)} options={LANES} allowCustom />
        <SelectField label="부라인" value={form.subLane} onChange={(v) => handleChange('subLane', v)} options={LANES} allowCustom />
        <Field label="탑티어" value={form.peakTier} onChange={(v) => handleChange('peakTier', v)} />
        <Field label="현티어" value={form.currentTier} onChange={(v) => handleChange('currentTier', v)} />
        <div className="flex flex-col gap-1">
          <Field
            label="내부티어 (소모임 평가)"
            value={form.internalTier}
            // 직접 고치면 그 값으로 고정 — 다시 자동으로 돌리려면 아래 체크
            onChange={(v) => setForm((prev) => ({ ...prev, internalTier: v, internalTierAuto: false }))}
          />
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input type="checkbox" checked={form.internalTierAuto} onChange={(e) => handleChange('internalTierAuto', e.target.checked)} />
            내전 기록으로 매일 자동 갱신 (10판 이상)
          </label>
          {member.internalTier && (
            <span className="text-[11px] text-muted-foreground">
              {member.internalTier.locked ? '고정' : '자동'} · 마지막 변경 {kstDate(member.internalTier.updatedAt)}
              {member.internalTier.updatedBy ? ` (${member.internalTier.updatedBy})` : ''}
            </span>
          )}
        </div>
        <Field label="MBTI" value={form.mbti} onChange={(v) => handleChange('mbti', v)} />
        <Field label="가입일 (회비 월할 계산 기준)" type="date" value={form.joinedAt} onChange={(v) => handleChange('joinedAt', v)} />
        <label className="flex flex-col gap-1">
          <span className="form-label">
            상태{member.status === 'LEFT' && member.leftAt ? ` (탈퇴일 ${kstDate(member.leftAt)})` : ''}
          </span>
          <select value={form.status} onChange={(e) => handleChange('status', e.target.value)} className="form-input">
            <option value="ACTIVE">활동</option>
            <option value="LEFT">탈퇴</option>
          </select>
        </label>
      </div>

      <div className="mt-3">
        <label className="flex flex-col gap-1">
          <span className="form-label">한마디</span>
          <textarea
            value={form.intro}
            onChange={(e) => handleChange('intro', e.target.value)}
            rows={2}
            className="form-input"
          />
        </label>
      </div>

      <h2 className="mt-6 text-sm font-semibold">단톡방 참여</h2>
      <div className="mt-2 flex flex-wrap gap-5">
        <Checkbox label="공지방" checked={form.noticeChat} onChange={(v) => handleChange('noticeChat', v)} />
        <Checkbox label="구인방" checked={form.recruitChat} onChange={(v) => handleChange('recruitChat', v)} />
        <Checkbox label="메인 단톡방" checked={form.mainChat} onChange={(v) => handleChange('mainChat', v)} />
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button type="submit" disabled={submitting || deleting} className="btn-primary">
            <Save className="h-3.5 w-3.5" />
            {submitting ? '저장 중...' : '수정 저장'}
          </button>
          <a href={returnUrl} className="btn-ghost">취소</a>
        </div>
        <button
          type="button"
          onClick={handleDelete}
          disabled={deleting || submitting}
          className="btn-danger"
        >
          <Trash2 className="h-3.5 w-3.5" />
          {deleting ? '삭제 중...' : '회원 삭제'}
        </button>
      </div>
    </form>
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
  allowCustom = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  allowCustom?: boolean;
}) {
  const isCustom = allowCustom && value !== '' && !options.includes(value);
  return (
    <label className="flex flex-col gap-1">
      <span className="form-label">{label}</span>
      <div className="flex gap-1.5">
        <select
          value={isCustom ? '__custom__' : value}
          onChange={(e) => {
            if (e.target.value === '__custom__') return;
            onChange(e.target.value);
          }}
          className="form-input"
          style={{ flex: '0 0 auto', width: 'auto' }}
        >
          <option value="">—</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        {isCustom && (
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="form-input"
            style={{ flex: '1 1 0', minWidth: 0 }}
          />
        )}
      </div>
    </label>
  );
}

function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4"
      />
      <span>{label}</span>
    </label>
  );
}
