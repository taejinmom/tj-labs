// 분기·날짜·금액 표기 (화면용). 분기 회비 금액은 서버(common/periods.ts suggestFeeFor)가 정한다.
export type Period = { year: number; quarter: number };

export const QUARTER_MONTHS: Record<number, string> = {
  1: '12·1·2월',
  2: '3·4·5월',
  3: '6·7·8월',
  4: '9·10·11월',
};

export function periodLabel(p: Period): string {
  return `${p.year}년 ${p.quarter}분기`;
}

export function shiftPeriod(p: Period, step: 1 | -1): Period {
  const q = p.quarter + step;
  if (q < 1) return { year: p.year - 1, quarter: 4 };
  if (q > 4) return { year: p.year + 1, quarter: 1 };
  return { year: p.year, quarter: q };
}

// ---- 날짜: 서버·브라우저 시간대와 상관없이 한국 날짜 ----
/** 2026-12-11 (날짜 입력칸용). 값이 없으면 빈 글자 */
export function dateInput(at: string | Date | null | undefined): string {
  return at ? new Date(at).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }) : '';
}
export const today = () => dateInput(new Date());
/** 2026.12.11 */
export function fmtDate(at: string | Date | null | undefined): string {
  return at ? dateInput(at).replace(/-/g, '.') : '-';
}
/** 2026.12.11 14:05 */
export function fmtDateTime(at: string | Date | null | undefined): string {
  if (!at) return '-';
  return new Date(at).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 16).replace(/-/g, '.');
}

// ---- 금액 ----
export const won = (n: number) => `${n < 0 ? '-' : ''}₩${Math.abs(n).toLocaleString('ko-KR')}`;

/** 금액 입력 읽기 — "5000", "5,000", "5,000원", "₩5,000" 만 받는다. 그 밖(소수·음수·글자)은 null */
export function parseAmount(raw: string): number | null {
  const s = raw.trim().replace(/^₩\s*/, '').replace(/\s*원$/, '');
  if (!/^(\d+|\d{1,3}(,\d{3})+)$/.test(s)) return null;
  const n = Number(s.replace(/,/g, ''));
  return n <= 100_000_000 ? n : null;
}
