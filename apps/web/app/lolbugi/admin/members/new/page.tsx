'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Save, Wand2, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { parseTemplate } from './parse-template';

const LANES = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'];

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
  joinedAt: string;        // 비우면 서버 기본값(오늘)
  noticeChat: boolean;
  recruitChat: boolean;
  mainChat: boolean;
};

const EMPTY_FORM: FormState = {
  name: '',
  birthYear: '',
  lolId: '',
  mainLane: '',
  subLane: '',
  peakTier: '',
  currentTier: '',
  address: '',
  mbti: '',
  intro: '',
  internalTier: '',
  internalTierAuto: true,
  joinedAt: '',
  noticeChat: false,
  recruitChat: false,
  mainChat: false,
};

const TEMPLATE_EXAMPLE = `(｡•̀ᴗ-)✧𓆉
롤부기 가입인사입니다.


이름 :라기성
생년월일 : 95.11.20
거주지 : 충북

탑티어 :다3
현티어 :에4

아이디 : 아플땐병원#kr11
주라인 :탑
부라인 :그 외
MBTI :enfp

한마디 :안녕하세요`;

export default function NewMemberPage() {
  return (
    <Suspense>
      <NewMemberForm />
    </Suspense>
  );
}

function NewMemberForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnUrl = searchParams.get('return') || '/lolbugi/admin/members';

  const [template, setTemplate] = useState('');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [unmatched, setUnmatched] = useState<Array<{ key: string; value: string }>>([]);
  const [submitting, setSubmitting] = useState(false);

  const handleParse = () => {
    const { parsed, unmatched } = parseTemplate(template);
    setForm((prev) => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(parsed)) {
        (next as any)[k] = typeof v === 'number' ? String(v) : v;
      }
      return next;
    });
    setUnmatched(unmatched);
    toast.info(`${Object.keys(parsed).length}개 필드 자동 입력됨${unmatched.length ? ` · 매칭 실패 ${unmatched.length}개` : ''}`);
  };

  const handleChange = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleReset = () => {
    setTemplate('');
    setForm(EMPTY_FORM);
    setUnmatched([]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);

    const { normalizeTier } = await import('@/lib/lol');
    const payload: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(form)) {
      if (v === '' || v === null || v === undefined) continue;
      if (k === 'birthYear') {
        // "95" 또는 "95.11.20" 전부 허용 — 앞 2자리를 year로
        const first = String(v).trim().match(/^\d{1,2}/)?.[0];
        if (first) {
          const n = parseInt(first, 10);
          if (!isNaN(n)) payload[k] = n;
        }
      } else if (k === 'peakTier' || k === 'currentTier' || k === 'internalTier') {
        const normalized = normalizeTier(v as string);
        if (normalized) payload[k] = normalized;
      } else {
        payload[k] = v;
      }
    }

    try {
      const res = await fetch('/api/lolbugi/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(Array.isArray(data.message) ? data.message.join(', ') : data.message || res.statusText);
      }
      toast.success(`${form.name} 저장 완료 (id=${data.id})`);
      router.push(returnUrl);
      router.refresh();
    } catch (err) {
      toast.error('저장 실패', { description: (err as Error).message });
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
      <h1 className="text-2xl font-semibold tracking-tight">회원 추가</h1>

      {/* 템플릿 파싱 */}
      <div className="mt-6 rounded-md border border-border bg-card p-5">
        <h2 className="text-sm font-semibold">소모임 템플릿 붙여넣기</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          소모임 앱 가입인사 템플릿을 붙여넣고 <b>파싱</b>을 누르면 아래 폼이 자동 채워집니다.
        </p>
        <textarea
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
          rows={10}
          placeholder={TEMPLATE_EXAMPLE}
          className="form-input mt-3 font-mono text-xs"
          style={{ lineHeight: 1.5 }}
        />
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={handleParse} className="btn-primary">
            <Wand2 className="h-3.5 w-3.5" /> 파싱 → 폼에 채우기
          </button>
          <button type="button" onClick={handleReset} className="btn-ghost">
            <RotateCcw className="h-3.5 w-3.5" /> 초기화
          </button>
        </div>

        {unmatched.length > 0 && (
          <div className="mt-3 rounded-md border border-border bg-muted/30 p-3">
            <div className="text-xs font-medium text-muted-foreground">
              매칭 실패 ({unmatched.length}) — 수동으로 참고
            </div>
            <div className="mt-1 space-y-0.5">
              {unmatched.map((u, i) => (
                <div key={i} className="text-xs text-muted-foreground">
                  <code className="rounded bg-background px-1">{u.key}</code> {u.value}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 회원 정보 */}
      <form onSubmit={handleSubmit} className="mt-4 rounded-md border border-border bg-card p-5">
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
            <Field label="내부티어 (소모임 평가)" value={form.internalTier} onChange={(v) => handleChange('internalTier', v)} />
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <input type="checkbox" checked={form.internalTierAuto} onChange={(e) => handleChange('internalTierAuto', e.target.checked)} />
              내전 기록으로 매일 자동 갱신 (10판 이상)
            </label>
          </div>
          <Field label="MBTI" value={form.mbti} onChange={(v) => handleChange('mbti', v)} />
          <Field label="가입일 (비우면 오늘)" type="date" value={form.joinedAt} onChange={(v) => handleChange('joinedAt', v)} />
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

        <div className="mt-6 flex items-center gap-2">
          <button type="submit" disabled={submitting} className="btn-primary">
            <Save className="h-3.5 w-3.5" />
            {submitting ? '저장 중...' : '저장'}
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
