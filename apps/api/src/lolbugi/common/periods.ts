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

// 추천 분기 회비 — "첫 달 제외" 룰
//   분기 첫 달 가입 → 정액 5000
//   중간 달 가입    → (가입 다음 월부터 남은 개월) × 1600
//   마지막 달 가입  → 0 (면제)
//   분기 밖 가입    → 분기 전이면 정액 5000, 분기 후면 0 (해당 없음)
export function suggestFeeFor(joinedAt: Date, period: Period, monthlyRate = DEFAULT_MONTHLY_RATE): number {
  const months = getQuarterMonths(period.quarter);
  const joinY = joinedAt.getFullYear();
  const joinM = joinedAt.getMonth() + 1;
  // Q1이 12·1·2이라 계산 시 "분기 시작 연도" 보정이 필요하지만, 보통 가입은 분기 중이거나 이후이므로 단순 월 비교로 충분
  const joinPeriodKey = (joinY * 100) + joinM;
  const firstMonth = months[0];
  const lastMonth = months[months.length - 1];
  // 분기 1월 경계 보정: Q1 (12,1,2) 시작 연도는 period.year - 1
  const quarterStartYear = period.quarter === 1 && firstMonth === 12 ? period.year - 1 : period.year;
  const quarterEndYear = period.year;
  const quarterStart = quarterStartYear * 100 + firstMonth;
  const quarterEnd = quarterEndYear * 100 + lastMonth;
  if (joinPeriodKey < quarterStart) return DEFAULT_QUARTER_FEE; // 분기 전 가입 — 정액
  if (joinPeriodKey > quarterEnd) return 0;                      // 분기 후 가입 — 해당 없음
  const idx = months.indexOf(joinM);
  if (idx <= 0) return DEFAULT_QUARTER_FEE;                      // 첫 달 가입
  const remaining = months.length - idx - 1;                     // 가입 다음 월부터
  return remaining * monthlyRate;
}

// 호환용 — 기존 호출부가 남아있다면
export function calcMidJoinFee(joinedAt: Date, period: Period, monthlyRate = DEFAULT_MONTHLY_RATE): number {
  const months = getQuarterMonths(period.quarter);
  const joinMonth = joinedAt.getMonth() + 1;
  const monthIdx = months.indexOf(joinMonth);
  if (monthIdx === -1) return 0;
  return (months.length - monthIdx) * monthlyRate;
}
