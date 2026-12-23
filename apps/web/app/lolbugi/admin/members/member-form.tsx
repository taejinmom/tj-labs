'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Field, api, cardBox } from '@/components/ui/admin-kit';
import { useAsk } from '@/components/ui/ask-dialog';
import { useCanWrite } from '@/components/perm-context';
import { TIER_EXAMPLE, isReadableTier, laneLabel, normalizeTier } from '@/lib/lol';
import { dateInput, today } from '@/lib/periods';
import { parseBirthYear } from './birth-year';

// 회원 추가·수정이 같이 쓰는 입력 화면

const LANES = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'];

export type Member = {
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
  status: string;
  joinedAt: string;
  leftAt: string | null;
  internalTier: { internalTier: string; locked: boolean; updatedAt: string; updatedBy: string | null } | null;
};

export type MemberFormState = {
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
  leftAt: string;
};

export function toForm(m: Member | null): MemberFormState {
  return {
    name: m?.name ?? '',
    birthYear: m?.birthYear != null ? String(m.birthYear).padStart(2, '0') : '',
    lolId: m?.lolId ?? '',
    mainLane: m?.mainLane ?? '',
    subLane: m?.subLane ?? '',
    peakTier: m?.peakTier ?? '',
    currentTier: m?.currentTier ?? '',
    address: m?.address ?? '',
    mbti: m?.mbti ?? '',
    intro: m?.intro ?? '',
    internalTier: m?.internalTier?.internalTier ?? '',
    internalTierAuto: !m?.internalTier?.locked,
    noticeChat: m?.noticeChat ?? false,
    recruitChat: m?.recruitChat ?? false,
    mainChat: m?.mainChat ?? false,
    status: m?.status ?? 'ACTIVE',
    joinedAt: dateInput(m?.joinedAt) || today(),
    leftAt: dateInput(m?.leftAt),
  };
}

type Errors = Partial<Record<keyof MemberFormState, string>>;
const TIERS = ['peakTier', 'currentTier', 'internalTier'] as const;

/** 바뀐 칸만 모아 저장할 값으로 바꾼다. 손대지 않은 옛 값(예: 읽히지 않는 티어) 때문에 저장이 막히지 않게 한다 */
function build(form: MemberFormState, base: MemberFormState, isNew: boolean) {
  const errors: Errors = {};
  const payload: Record<string, unknown> = {};
  const changed = (k: keyof MemberFormState) => form[k] !== base[k];

  if (!form.name.trim()) errors.name = '이름을 입력해 주세요';
  else if (isNew || form.name.trim() !== base.name) payload.name = form.name.trim();

  if (changed('birthYear')) {
    const y = form.birthYear.trim() === '' ? null : parseBirthYear(form.birthYear);
    if (y === undefined) errors.birthYear = '출생 연도를 확인해 주세요 (예: 95, 1995, 95.11.20)';
    else payload.birthYear = y;
  }
  for (const k of TIERS) {
    const auto = k === 'internalTier' && (isNew || changed('internalTierAuto'));
    if (!changed(k) && !auto) continue;
    const v = form[k].trim();
    if (changed(k) && v && !isReadableTier(v)) errors[k] = `티어를 읽을 수 없습니다 (${TIER_EXAMPLE})`;
    else if (changed(k) || v) payload[k] = v ? normalizeTier(v) : null;
    if (k === 'internalTier') payload.internalTierAuto = form.internalTierAuto;
  }
  for (const k of ['lolId', 'mainLane', 'subLane', 'address', 'mbti', 'intro'] as const) {
    if (changed(k)) payload[k] = form[k].trim() || null;
  }
  for (const k of ['noticeChat', 'recruitChat', 'mainChat'] as const) {
    if (changed(k)) payload[k] = form[k];
  }
  if (!form.joinedAt) errors.joinedAt = '가입일을 입력해 주세요';
  else if (changed('joinedAt')) payload.joinedAt = form.joinedAt;
  if (changed('status')) payload.status = form.status;
  if (form.status === 'LEFT') {
    if (!form.leftAt) errors.leftAt = '탈퇴일을 입력해 주세요';
    else if (form.leftAt < form.joinedAt) errors.leftAt = '탈퇴일이 가입일보다 빠릅니다';
    else if (changed('leftAt') || changed('status')) payload.leftAt = form.leftAt;
  }
  return { errors, payload };
}

export default function MemberForm({ member, form, setForm, returnUrl }: {
  member: Member | null; // null = 새 회원
  form: MemberFormState;
  setForm: (fn: (prev: MemberFormState) => MemberFormState) => void;
  returnUrl: string;
}) {
  const router = useRouter();
  const { ask, askUi } = useAsk();
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const isNew = !member;
  const canWrite = useCanWrite(); // 읽기 권한이면 칸을 잠그고 저장·삭제를 숨긴다 (2026-12-23 박태진)

  const set = <K extends keyof MemberFormState>(k: K, v: MemberFormState[K]) => {
    setForm((p) => ({ ...p, [k]: v }));
    setErrors((p) => ({ ...p, [k]: undefined }));
  };
  const text = (k: keyof MemberFormState, label: string, rest: React.ComponentProps<'input'> = {}) => (
    <Field label={label} error={errors[k]}>
      <input {...rest} value={String(form[k])} onChange={(e) => set(k, e.target.value as never)} className="form-input" />
    </Field>
  );

  const save = async (payload: Record<string, unknown>) => {
    try {
      await (isNew
        ? api('/api/lolbugi/members', 'POST', payload)
        : api(`/api/lolbugi/members/${member.id}`, 'PATCH', payload));
    } catch (e) {
      const err = e as Error & { code?: string };
      if (err.code === 'SAME_NAME') {
        const ok = await ask({ title: err.message, body: '그래도 저장할까요?', ok: '저장' });
        if (ok !== null) await save({ ...payload, allowSameName: true });
        return;
      }
      toast.error('저장하지 못했습니다', { description: err.message });
      return;
    }
    toast.success(isNew ? `${form.name.trim()}님을 추가했습니다` : `${form.name.trim()}님 정보를 저장했습니다`);
    router.push(returnUrl);
    router.refresh();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    const { errors: errs, payload } = build(form, toForm(member), isNew);
    setErrors(errs);
    const first = Object.values(errs).find(Boolean);
    if (first) { toast.error('입력을 확인해 주세요', { description: first }); return; }
    if (Object.keys(payload).length === 0) { toast.info('바뀐 것이 없습니다'); return; }
    setBusy(true);
    await save(payload);
    setBusy(false);
  };

  const remove = async () => {
    if (!member) return;
    const ok = await ask({
      title: `${member.name}님을 삭제할까요?`,
      body: '회비·참가비 기록이 있으면 삭제되지 않습니다. 그만둔 회원은 상태를 탈퇴로 바꿔 주세요.',
      ok: '삭제', danger: true,
    });
    if (ok === null) return;
    setBusy(true);
    try {
      await api(`/api/lolbugi/members/${member.id}`, 'DELETE');
      toast.success(`${member.name}님을 삭제했습니다`);
      router.push(returnUrl);
      router.refresh();
    } catch (e) {
      toast.error('삭제하지 못했습니다', { description: (e as Error).message });
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className={`mt-4 ${cardBox}`}>
      <fieldset disabled={!canWrite} className="contents">
      <h2 className="text-sm font-semibold">회원 정보</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {text('name', '이름 *')}
        {text('birthYear', '출생 연도 (예: 95)')}
        {text('lolId', '소환사명#태그')}
        {text('address', '거주지')}
        <LaneField label="주라인" value={form.mainLane} onChange={(v) => set('mainLane', v)} />
        <LaneField label="부라인" value={form.subLane} onChange={(v) => set('subLane', v)} />
        {text('peakTier', '탑티어')}
        {text('currentTier', '현티어')}
        <div className="flex flex-col gap-1">
          <Field label="내부티어 (소모임 평가)" error={errors.internalTier}>
            <input
              className="form-input"
              value={form.internalTier}
              // 직접 고치면 그 값으로 고정 — 다시 자동으로 돌리려면 아래 체크
              onChange={(e) => { set('internalTier', e.target.value); if (!isNew) set('internalTierAuto', false); }}
            />
          </Field>
          <label className="flex min-h-10 items-center gap-2 text-xs text-muted-foreground md:min-h-0">
            <input type="checkbox" className="h-4 w-4" checked={form.internalTierAuto} onChange={(e) => set('internalTierAuto', e.target.checked)} />
            내전 기록으로 매일 자동 갱신 (10판 이상)
          </label>
          {member?.internalTier && (
            <span className="text-xs text-muted-foreground">
              마지막 변경 {dateInput(member.internalTier.updatedAt).replace(/-/g, '.')}
              {member.internalTier.updatedBy ? ` (${member.internalTier.updatedBy})` : ''}
            </span>
          )}
        </div>
        {text('mbti', 'MBTI')}
        {text('joinedAt', '가입일 (회비 계산 기준)', { type: 'date' })}
        {!isNew && (
          <Field label="상태">
            <select
              value={form.status}
              onChange={(e) => {
                set('status', e.target.value);
                if (e.target.value === 'LEFT' && !form.leftAt) set('leftAt', today());
              }}
              className="form-input"
            >
              <option value="ACTIVE">활동</option>
              <option value="LEFT">탈퇴</option>
            </select>
          </Field>
        )}
        {form.status === 'LEFT' && text('leftAt', '탈퇴일', { type: 'date' })}
        <Field label="한마디" className="sm:col-span-2">
          <textarea value={form.intro} onChange={(e) => set('intro', e.target.value)} rows={2} className="form-input" />
        </Field>
      </div>

      <h2 className="mt-5 text-sm font-semibold">단톡방</h2>
      <div className="mt-1 flex flex-wrap gap-x-5">
        {([['noticeChat', '공지방'], ['recruitChat', '구인방'], ['mainChat', '메인 단톡방']] as const).map(([k, label]) => (
          <label key={k} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={form[k]} onChange={(e) => set(k, e.target.checked)} className="h-4 w-4" />
            {label}
          </label>
        ))}
      </div>
      </fieldset>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {canWrite && <button type="submit" disabled={busy} className="btn-primary min-h-10">{busy ? '저장 중...' : isNew ? '회원 추가' : '저장'}</button>}
        <a href={returnUrl} className="btn-ghost min-h-10">{canWrite ? '취소' : '목록으로'}</a>
        {!isNew && canWrite && <button type="button" onClick={remove} disabled={busy} className="btn-danger ml-auto min-h-10">회원 삭제</button>}
      </div>
      {askUi}
    </form>
  );
}

function LaneField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const custom = value !== '' && !LANES.includes(value); // 가입 인사에 적힌 그대로 들어온 값 (예: 그 외)
  return (
    <Field label={label}>
      <span className="flex gap-1.5">
        <select value={custom ? '__custom__' : value} onChange={(e) => { if (e.target.value !== '__custom__') onChange(e.target.value); }} className="form-input">
          <option value="">-</option>
          {LANES.map((o) => <option key={o} value={o}>{laneLabel(o)}</option>)}
          {custom && <option value="__custom__">직접 입력</option>}
        </select>
        {custom && <input value={value} onChange={(e) => onChange(e.target.value)} aria-label={`${label} 직접 입력`} className="form-input" />}
      </span>
    </Field>
  );
}
