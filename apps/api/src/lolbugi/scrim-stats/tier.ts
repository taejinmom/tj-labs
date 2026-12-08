/**
 * 롤 티어 ↔ 점수 변환.
 * 점수 = 한 단계(디비전)당 1점. 아이언4 = 0 … 다이아1 = 27, 마스터 28, 그랜드마스터 29, 챌린저 30.
 * 입력은 딥롤 표기("DIAMOND IV", "EMERALD 4")와 회원 정보 표기("다이아2", "에메4", "마스터")를 모두 받는다.
 */

const BASES = ['아이언', '브론즈', '실버', '골드', '플래티넘', '에메랄드', '다이아'] as const;
const EN: Record<string, string> = {
  IRON: '아이언', BRONZE: '브론즈', SILVER: '실버', GOLD: '골드', PLATINUM: '플래티넘',
  EMERALD: '에메랄드', DIAMOND: '다이아', MASTER: '마스터', GRANDMASTER: '그랜드마스터', CHALLENGER: '챌린저',
};
const KR_ALIAS: Record<string, string> = {
  '아': '아이언', '아이언': '아이언', '브': '브론즈', '브론즈': '브론즈', '실': '실버', '실버': '실버',
  '골': '골드', '골드': '골드', '플': '플래티넘', '플레': '플래티넘', '플래티넘': '플래티넘', '플레티넘': '플래티넘',
  '에': '에메랄드', '에메': '에메랄드', '에메랄드': '에메랄드', '다': '다이아', '다이아': '다이아', '다이아몬드': '다이아',
};
const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4 };
const SPECIAL: Record<string, number> = { '마스터': 28, '그랜드마스터': 29, '챌린저': 30 };

export const MAX_TIER_SCORE = 30;

export function tierScore(raw: string | null | undefined): number | null {
  if (!raw) return null;
  let s = raw.trim();
  if (!s || /^(언랭|UNRANKED|NONE)/i.test(s)) return null;

  // 딥롤 영문 표기
  const en = s.toUpperCase().match(/^([A-Z]+)\s*([IV]+|\d)?$/);
  if (en && EN[en[1]]) {
    const kr = EN[en[1]];
    if (SPECIAL[kr] !== undefined) return SPECIAL[kr];
    const div = en[2] ? (ROMAN[en[2]] ?? parseInt(en[2], 10)) : 4;
    return BASES.indexOf(kr as (typeof BASES)[number]) * 4 + (4 - div);
  }

  // 한글 표기
  s = s.replace(/\s+/g, '');
  if (s === '마' || s.startsWith('마스')) return 28;
  if (s.startsWith('그')) return 29;
  if (s.startsWith('챌')) return 30;
  const m = s.match(/^(.+?)([1-4])$/);
  const base = KR_ALIAS[m ? m[1] : s];
  if (!base) return null;
  const div = m ? parseInt(m[2], 10) : 4;
  return BASES.indexOf(base as (typeof BASES)[number]) * 4 + (4 - div);
}

export function tierName(score: number): string {
  const s = Math.max(0, Math.min(MAX_TIER_SCORE, Math.round(score)));
  if (s >= 30) return '챌린저';
  if (s >= 29) return '그랜드마스터';
  if (s >= 28) return '마스터';
  return `${BASES[Math.floor(s / 4)]}${4 - (s % 4)}`;
}
