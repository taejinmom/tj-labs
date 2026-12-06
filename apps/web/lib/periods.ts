// 분기 유틸 (프론트) — 백엔드 periods.ts와 동일 로직
export type Period = { year: number; quarter: number };

const QUARTER_MONTHS: Record<number, number[]> = {
  1: [12, 1, 2],
  2: [3, 4, 5],
  3: [6, 7, 8],
  4: [9, 10, 11],
};

export function periodKey(p: Period): string {
  return `${p.year}Q${p.quarter}`;
}

export function periodLabel(p: Period): string {
  return `${p.year} ${p.quarter}분기`;
}

export function periodLabelShort(p: Period): string {
  return `${String(p.year).slice(-2)}'Q${p.quarter}`;
}

export function getQuarterMonths(quarter: number): number[] {
  return QUARTER_MONTHS[quarter] ?? [];
}

export const DEFAULT_QUARTER_FEE = 5000;
export const DEFAULT_MONTHLY_RATE = 1600;

/**
 * 분기 회비 추천 금액.
 * - 분기 첫 달에 가입(또는 그 이전): 정액 ₩5,000
 * - 분기 중간 달 가입: 남은 월수 × ₩1,600 (예: 4월 가입 2분기 → 3,200)
 * - 분기 밖 가입: 정액 ₩5,000
 */
export function suggestAmount(joinedAt: Date, quarter: number): number {
  const months = getQuarterMonths(quarter);
  const joinMonth = joinedAt.getMonth() + 1;
  const monthIdx = months.indexOf(joinMonth);
  if (monthIdx <= 0) return DEFAULT_QUARTER_FEE; // -1 (밖) 또는 0 (첫 달)
  return (months.length - monthIdx) * DEFAULT_MONTHLY_RATE;
}
