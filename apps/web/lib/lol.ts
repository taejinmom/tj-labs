/**
 * LoL 티어 정규화 + 정렬 순위
 * 입력 다양성 수용: "에4" / "에메4" / "에메랄드4" 전부 "에메랄드4"로.
 */

const TIER_ALIASES: Record<string, string> = {
  '아': '아이언',   '아이언': '아이언',
  '브': '브론즈',   '브론즈': '브론즈',
  '실': '실버',     '실버': '실버',
  '골': '골드',     '골드': '골드',
  '플': '플래티넘', '플레': '플래티넘', '플래티넘': '플래티넘', '플레티넘': '플래티넘',
  '에': '에메랄드', '에메': '에메랄드', '에메랄드': '에메랄드',
  '다': '다이아',   '다이아': '다이아', '다이아몬드': '다이아',
};

const TIER_RANK_BASE: Record<string, number> = {
  '아이언': 0, '브론즈': 1, '실버': 2, '골드': 3,
  '플래티넘': 4, '에메랄드': 5, '다이아': 6,
};

// 마스터 위는 단계가 없어 '마스터 N점'(100점 = 1단계)으로 이어 붙인다. 그마·챌린저는 소모임에서 쓰지 않고 점수로만 받는다.
const MASTER_RANK = 28;
const SPECIAL_RANK: Record<string, number> = {
  '마스터': MASTER_RANK,
  '그랜드마스터': MASTER_RANK + 2,
  '챌린저': MASTER_RANK + 5,
};
const MASTER_POINTS = /^(마스터|마스|마|그랜드마스터|그랜드|그마|그|챌린저|챌|M)\s*(\d+)\s*(점|LP)?$/i;

/**
 * 티어 문자열 정규화.
 * 예: "에4" → "에메랄드4", "마" → "마스터", "언랭" → "언랭"
 * 알 수 없는 입력은 원본 반환.
 */
export function normalizeTier(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s) return null;

  // 마스터 이상 + 점수 → "마스터 N점"
  const pts = s.match(MASTER_POINTS);
  if (pts) return `마스터 ${parseInt(pts[2], 10)}점`;

  // 특수 티어
  if (s === '마' || s.startsWith('마스') || s === 'M') return '마스터';
  if (s === '그' || s.startsWith('그랜') || s === '그마') return '그랜드마스터';
  if (s === '챌' || s === '챌린저') return '챌린저';
  if (s === '언랭' || s === '언랭크' || s.toUpperCase() === 'UNRANKED') return '언랭';

  // 숫자 티어 (예: "에4", "다2")
  const m = s.match(/^(.+?)([1-4])$/);
  if (!m) return s;
  const prefix = m[1].trim();
  const num = m[2];
  const full = TIER_ALIASES[prefix];
  if (!full) return s;
  return `${full}${num}`;
}

/** 저장해도 되는 티어인지 — 정해진 표기로 읽히는 값만 (빈 값은 호출하는 쪽에서 허용) */
export const TIER_EXAMPLE = '예: 에메랄드4, 다2, 마스터 350점, 언랭';
export function isReadableTier(raw: string): boolean {
  return normalizeTier(raw) === '언랭' || tierRank(raw) >= 0;
}

/**
 * 티어 정렬 순위 (낮음 → 높음).
 * 챌린저가 가장 높음.
 * 언랭/null은 가장 아래.
 */
export function tierRank(raw: string | null | undefined): number {
  const tier = normalizeTier(raw);
  if (!tier || tier === '언랭') return -1;

  if (SPECIAL_RANK[tier] !== undefined) return SPECIAL_RANK[tier];
  const pts = tier.match(/^마스터 (\d+)점$/);
  if (pts) return MASTER_RANK + parseInt(pts[1], 10) / 100;

  const m = tier.match(/^(.+?)([1-4])$/);
  if (!m) return -1;
  const base = TIER_RANK_BASE[m[1]];
  if (base === undefined) return -1;
  // 4가 가장 낮고 1이 가장 높음. 예: 아이언4=0, 아이언1=3, 브론즈4=4
  return base * 4 + (4 - parseInt(m[2], 10));
}

/**
 * 딥롤 영문 티어("DIAMOND II", "MASTER I") + LP → 화면 표기("다이아2", "마스터 507점").
 * 소모임은 그마·챌린저를 쓰지 않으므로 마스터 이상은 모두 '마스터 N점'.
 */
export function deeplolTierLabel(tier: string | null | undefined, lp?: number | null): string | null {
  if (!tier) return null;
  const m = tier.trim().toUpperCase().match(/^([A-Z]+)\s*([IV]+)?$/);
  if (!m) return tier;
  if (['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(m[1])) return `마스터 ${lp ?? 0}점`;
  const kr: Record<string, string> = {
    IRON: '아이언', BRONZE: '브론즈', SILVER: '실버', GOLD: '골드', PLATINUM: '플래티넘', EMERALD: '에메랄드', DIAMOND: '다이아',
  };
  const div: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4 };
  return kr[m[1]] ? `${kr[m[1]]}${div[m[2] ?? 'IV'] ?? 4}` : tier;
}

// =========================================================================
// 라인
// =========================================================================

export const LANE_ORDER: Record<string, number> = {
  TOP: 0,
  JUNGLE: 1,
  MID: 2,
  BOT: 3,
  SUPPORT: 4,
};

export function laneRank(raw: string | null | undefined): number {
  if (!raw) return 99;
  // "TOP", "JUNGLE, MID" 같은 복수도 첫 번째 기준
  const first = raw.split(',')[0].trim();
  return LANE_ORDER[first] ?? 50;
}

export function laneLabel(raw: string | null | undefined): string {
  if (!raw) return '-';
  const map: Record<string, string> = {
    TOP: '탑', JUNGLE: '정글', MID: '미드', BOT: '원딜', SUPPORT: '서폿',
  };
  return raw.split(',').map((p) => map[p.trim()] ?? p.trim()).join(', ');
}
