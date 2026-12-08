/**
 * 롤 티어 ↔ 점수 변환.
 * 점수 = 한 단계(디비전)당 1점. 아이언4 = 0 … 다이아1 = 27, 마스터 0점 = 28.
 * 마스터 위는 단계가 없어 '마스터 N점'(실제 LP 와 같은 눈금, 100점 = 1단계)으로 이어 붙인다.
 * 그랜드마스터·챌린저는 서버 순위로 정해지는 티어라 내부에서는 쓰지 않는다 — 입력되면 점수로만 받는다.
 * 입력은 딥롤 표기("DIAMOND IV", "MASTER" + LP)와 회원 정보 표기("다이아2", "에메4", "마스터 300점", "그마 600")를 모두 받는다.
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
const MASTER = 28;
// 점수 없이 '그랜드마스터'·'챌린저'만 적힌 경우의 최소 기준(실제 승급 최소 LP)
const SPECIAL: Record<string, number> = { '마스터': MASTER, '그랜드마스터': MASTER + 2, '챌린저': MASTER + 5 };

export function tierScore(raw: string | null | undefined, lp?: number | null): number | null {
  if (!raw) return null;
  let s = raw.trim();
  if (!s || /^(언랭|UNRANKED|NONE)/i.test(s)) return null;

  // 마스터 이상 + 점수: "마스터 300점", "마300", "그마 600LP", "MASTER 250"
  const pts = s.match(/^(마스터|마스|마|그랜드마스터|그랜드|그마|그|챌린저|챌|MASTER|GRANDMASTER|CHALLENGER)\s*(\d+)\s*(점|LP)?$/i);
  if (pts) return MASTER + parseInt(pts[2], 10) / 100;

  // 딥롤 영문 표기
  const en = s.toUpperCase().match(/^([A-Z]+)\s*([IV]+|\d)?$/);
  if (en && EN[en[1]]) {
    const kr = EN[en[1]];
    if (SPECIAL[kr] !== undefined) return lp != null && lp > 0 ? MASTER + lp / 100 : SPECIAL[kr];
    const div = en[2] ? (ROMAN[en[2]] ?? parseInt(en[2], 10)) : 4;
    // 다이아 이하는 LP 를 한 단계 안의 위치로 더한다 (다이아2 75LP = 다이아2 와 다이아1 사이 3/4 지점)
    return BASES.indexOf(kr as (typeof BASES)[number]) * 4 + (4 - div) + (lp != null ? Math.min(Math.max(lp, 0), 99) / 100 : 0);
  }

  // 한글 표기
  s = s.replace(/\s+/g, '');
  if (s === '마' || s.startsWith('마스')) return SPECIAL['마스터'];
  if (s.startsWith('그')) return SPECIAL['그랜드마스터'];
  if (s.startsWith('챌')) return SPECIAL['챌린저'];
  const m = s.match(/^(.+?)([1-4])$/);
  const base = KR_ALIAS[m ? m[1] : s];
  if (!base) return null;
  const div = m ? parseInt(m[2], 10) : 4;
  return BASES.indexOf(base as (typeof BASES)[number]) * 4 + (4 - div);
}

export function tierName(score: number): string {
  // 마스터 0점에 실제로 닿아야 마스터 — 반올림으로 다이아1 상위가 '마스터 0점'이 되지 않게
  if (score >= MASTER) return `마스터 ${Math.round((score - MASTER) * 100)}점`;
  // 롤처럼 다음 단계 0LP 에 닿아야 승급 — 반올림하지 않고 내림
  const s = Math.max(0, Math.min(MASTER - 1, Math.floor(score + 1e-6)));
  return `${BASES[Math.floor(s / 4)]}${4 - (s % 4)}`;
}
