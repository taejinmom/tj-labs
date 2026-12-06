// 커스텀 분기 체계 (롤부기)
// 1분기 = 12, 1, 2월  (12월이 시작)
// 2분기 = 3, 4, 5월
// 3분기 = 6, 7, 8월
// 4분기 = 9, 10, 11월

export type Period = { year: number; quarter: number };

export const DEFAULT_MONTHLY_RATE = 1600;
export const DEFAULT_QUARTER_FEE = 5000;

const QUARTER_MONTHS: Record<number, number[]> = {
  1: [12, 1, 2],
  2: [3, 4, 5],
  3: [6, 7, 8],
  4: [9, 10, 11],
};

export function getQuarterMonths(quarter: number): number[] {
  const arr = QUARTER_MONTHS[quarter];
  if (!arr) throw new Error(`Invalid quarter: ${quarter}`);
  return arr;
}

export function getCurrentPeriod(date = new Date()): Period {
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  if (month === 12) return { year: year + 1, quarter: 1 };
  if (month <= 2) return { year, quarter: 1 };
  if (month <= 5) return { year, quarter: 2 };
  if (month <= 8) return { year, quarter: 3 };
  return { year, quarter: 4 };
}

export function nextPeriod(p: Period): Period {
  return p.quarter === 4
    ? { year: p.year + 1, quarter: 1 }
    : { year: p.year, quarter: p.quarter + 1 };
}

export function prevPeriod(p: Period): Period {
  return p.quarter === 1
    ? { year: p.year - 1, quarter: 4 }
    : { year: p.year, quarter: p.quarter - 1 };
}

export function periodKey(p: Period): string {
  return `${p.year}Q${p.quarter}`;
}

export function parsePeriodKey(key: string): Period | null {
  const m = key.match(/^(\d{4})Q([1-4])$/);
  if (!m) return null;
  return { year: parseInt(m[1], 10), quarter: parseInt(m[2], 10) };
}

export function periodEquals(a: Period, b: Period): boolean {
  return a.year === b.year && a.quarter === b.quarter;
}

export function periodCompare(a: Period, b: Period): number {
  if (a.year !== b.year) return a.year - b.year;
  return a.quarter - b.quarter;
}

export function recentPeriods(count: number, base?: Period): Period[] {
  const start = base ?? getCurrentPeriod();
  const periods: Period[] = [];
  let cur = start;
  for (let i = 0; i < count; i++) {
    periods.unshift(cur);
    cur = prevPeriod(cur);
  }
  return periods;
}

// 중간가입 월할: 가입월이 분기 중간이면 남은 개월 수 × monthlyRate
// 예: 2분기(3,4,5월) 4월 가입 → 남은 2개월(4,5월) × 1600 = 3200
export function calcMidJoinFee(
  joinedAt: Date,
  period: Period,
  monthlyRate = DEFAULT_MONTHLY_RATE,
): number {
  const months = getQuarterMonths(period.quarter);
  const joinMonth = joinedAt.getMonth() + 1;
  const monthIdx = months.indexOf(joinMonth);
  if (monthIdx === -1) return 0;
  return (months.length - monthIdx) * monthlyRate;
}
