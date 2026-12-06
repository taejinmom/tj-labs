'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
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
  const router = useRouter();
  const [template, setTemplate] = useState('');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [unmatched, setUnmatched] = useState<Array<{ key: string; value: string }>>([]);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageType, setMessageType] = useState<'info' | 'error' | 'success'>('info');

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
    setMessage(`${Object.keys(parsed).length}개 필드 자동 입력됨${unmatched.length ? ` · 매칭 실패 ${unmatched.length}개` : ''}`);
    setMessageType('info');
  };

  const handleChange = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleReset = () => {
    setTemplate('');
    setForm(EMPTY_FORM);
    setUnmatched([]);
    setMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);

    const payload: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(form)) {
      if (v === '' || v === null || v === undefined) continue;
      if (k === 'birthYear') {
        const n = parseInt(v as string, 10);
        if (!isNaN(n)) payload[k] = n;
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
      setMessage(`저장 완료 (id=${data.id})`);
      setMessageType('success');
      setTimeout(() => {
        router.push('/lolbugi/admin/members');
        router.refresh();
      }, 600);
    } catch (err) {
      setMessage(`에러: ${(err as Error).message}`);
      setMessageType('error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main>
      <h1>회원 추가</h1>
      <p style={{ marginBottom: '1rem' }}>
        <a href="/lolbugi/admin/members">← 목록으로</a>
      </p>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>소모임 템플릿 붙여넣기</h2>
        <p style={{ color: 'var(--legacy-muted)', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
          소모임 앱 가입인사 템플릿을 그대로 붙여넣고 <b>파싱</b>을 누르세요. 아래 폼에서 수정 가능합니다.
        </p>
        <textarea
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
          rows={10}
          placeholder={TEMPLATE_EXAMPLE}
          style={{
            width: '100%',
            padding: '0.6rem',
            background: '#0d0e12',
            color: 'var(--legacy-fg)',
            border: '1px solid var(--legacy-border)',
            borderRadius: '6px',
            fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
            fontSize: '0.85rem',
            lineHeight: 1.5,
          }}
        />
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
          <button type="button" onClick={handleParse} style={btn('primary')}>
            파싱 → 폼에 채우기
          </button>
          <button type="button" onClick={handleReset} style={btn('ghost')}>
            초기화
          </button>
        </div>

        {unmatched.length > 0 && (
          <div style={{ marginTop: '1rem', padding: '0.6rem', background: '#1a1a1f', border: '1px solid var(--legacy-border)', borderRadius: '6px' }}>
            <div style={{ color: 'var(--legacy-muted)', fontSize: '0.8rem', marginBottom: '0.3rem' }}>
              매칭 실패 ({unmatched.length}) — 수동으로 참고
            </div>
            {unmatched.map((u, i) => (
              <div key={i} style={{ fontSize: '0.85rem', color: 'var(--legacy-muted)' }}>
                <code>{u.key}</code>: {u.value}
              </div>
            ))}
          </div>
        )}
      </div>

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

        <div style={{ marginTop: '1.25rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button type="submit" disabled={submitting} style={btn('primary')}>
            {submitting ? '저장 중...' : '저장'}
          </button>
          {message && (
            <span
              style={{
                fontSize: '0.9rem',
                color:
                  messageType === 'error' ? '#f87171' : messageType === 'success' ? '#5eead4' : 'var(--legacy-muted)',
              }}
            >
              {message}
            </span>
          )}
        </div>
      </form>
    </main>
  );
}

// ------ style helpers ------
const labelStyle: React.CSSProperties = { color: 'var(--legacy-muted)', fontSize: '0.8rem' };
const inputStyle: React.CSSProperties = {
  padding: '0.45rem 0.6rem',
  background: '#0d0e12',
  color: 'var(--legacy-fg)',
  border: '1px solid var(--legacy-border)',
  borderRadius: '6px',
  fontSize: '0.95rem',
};

function btn(kind: 'primary' | 'ghost'): React.CSSProperties {
  if (kind === 'primary') {
    return {
      padding: '0.5rem 1.1rem',
      background: 'var(--legacy-accent)',
      color: '#000',
      border: 'none',
      borderRadius: '6px',
      cursor: 'pointer',
      fontWeight: 600,
    };
  }
  return {
    padding: '0.5rem 1.1rem',
    background: 'transparent',
    color: 'var(--legacy-muted)',
    border: '1px solid var(--legacy-border)',
    borderRadius: '6px',
    cursor: 'pointer',
  };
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
    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
      <span style={labelStyle}>{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        style={inputStyle}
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
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
          {allowCustom && <option value="__custom__">(수동)</option>}
        </select>
        {isCustom && (
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            style={{ ...inputStyle, flex: 1 }}
          />
        )}
      </div>
    </label>
  );
}

function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
