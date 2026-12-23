'use client';

import { normalizeTier } from '@/lib/lol';

// 티어를 손으로 치면 오타로 점수 계산이 안 돼 고르는 방식으로 — 만드는 값은 모두 서버 tierScore 가 읽는 표기 (2026-12-23 박태진)
// 다이아 이하는 「다이아1」~「아이언4」, 마스터는 「마스터」 또는 점수를 넣으면 「마스터 N점」
const BASES = ['다이아', '에메랄드', '플래티넘', '골드', '실버', '브론즈', '아이언'] as const;
export const TIER_OPTIONS: string[] = ['마스터', ...BASES.flatMap((b) => [1, 2, 3, 4].map((d) => `${b}${d}`))];
const UNRANKED = '언랭';

/** 저장된 값 → (고른 티어, 마스터 점수). 목록에 없는 옛 값은 그대로 둔다 */
function split(raw: string): { tier: string; pts: string } {
  const v = normalizeTier(raw) ?? '';
  const m = v.match(/^마스터 (\d+)점$/);
  if (m) return { tier: '마스터', pts: m[1] };
  return { tier: v, pts: '' };
}
const join = (tier: string, pts: string) => (tier === '마스터' && pts !== '' ? `마스터 ${Number(pts)}점` : tier);

/** 읽기 전용일 때 보여 줄 글자 */
export function tierText(raw: string | null | undefined): string {
  return normalizeTier(raw) ?? '';
}

export function TierSelect({ value, onChange, allowUnranked = false, emptyLabel = '없음', disabled = false, className = '' }: {
  value: string;
  onChange: (v: string) => void;
  allowUnranked?: boolean;
  emptyLabel?: string;
  disabled?: boolean;
  className?: string;
}) {
  const { tier, pts } = split(value);
  const known = tier === '' || TIER_OPTIONS.includes(tier) || (allowUnranked && tier === UNRANKED);
  const box = 'h-9 rounded-md border border-white/10 bg-black/40 px-2 text-sm text-white disabled:opacity-60 [&>option]:bg-[#111318]';
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <select value={tier} disabled={disabled} onChange={(e) => onChange(join(e.target.value, e.target.value === '마스터' ? pts : ''))}
        className={`${box} min-w-0 flex-1`} aria-label="티어">
        <option value="">{emptyLabel}</option>
        {!known && <option value={tier}>{tier} (예전 값)</option>}
        {allowUnranked && <option value={UNRANKED}>언랭</option>}
        {TIER_OPTIONS.map((t) => <option key={t} value={t}>{t}</option>)}
      </select>
      {tier === '마스터' && (
        <label className="inline-flex shrink-0 items-center gap-1 text-xs text-white/60">
          <input type="number" inputMode="numeric" min={0} max={3000} step={10} value={pts} disabled={disabled}
            onChange={(e) => onChange(join('마스터', e.target.value.replace(/\D/g, '')))}
            placeholder="0" className={`${box} w-20`} aria-label="마스터 점수" />
          점
        </label>
      )}
    </span>
  );
}
