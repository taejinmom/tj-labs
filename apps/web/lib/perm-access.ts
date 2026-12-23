// 메뉴별 내 권한(없음·읽기·쓰기) — 화면·서버 공용 타입과 이름표
import { ADMIN_MENUS, LEAGUE_MENUS, SCRIM_MENUS } from '@/lib/menus';

export type AccessLevel = 'NONE' | 'READ' | 'WRITE';
export type MyAccess = Record<string, AccessLevel>;

const RANK: Record<AccessLevel, number> = { NONE: 0, READ: 1, WRITE: 2 };
export const maxLevel = (a: AccessLevel, b: AccessLevel): AccessLevel => (RANK[a] >= RANK[b] ? a : b);
export const LEVEL_LABEL: Record<AccessLevel, string> = { NONE: '없음', READ: '읽기', WRITE: '쓰기' };

// 권한 안내에 쓰는 메뉴 이름 — 구역 탭 이름도 같이 둔다
export const MENU_LABEL: Record<string, string> = {
  ...Object.fromEntries([...SCRIM_MENUS, ...LEAGUE_MENUS, ...ADMIN_MENUS].map((m) => [m.key, m.label])),
  area_scrim: '내전',
  area_league: '리그',
  area_admin: '운영',
  admin: '운영',
  super: '관리',
};
export const menuLabel = (key: string) => MENU_LABEL[key] ?? key;
export const MENU_HREF: Record<string, string> = Object.fromEntries(
  [...SCRIM_MENUS, ...LEAGUE_MENUS, ...ADMIN_MENUS].map((m) => [m.key, m.href]),
);

/** 권한 표 묶음 — 설정 화면과 같은 순서 (구역 탭 → 메뉴) */
export const ACCESS_GROUPS: readonly { label: string; keys: readonly string[] }[] = [
  { label: '내전', keys: ['area_scrim', ...SCRIM_MENUS.map((m) => m.key)] },
  { label: '리그', keys: ['area_league', ...LEAGUE_MENUS.map((m) => m.key)] },
  { label: '운영', keys: ADMIN_MENUS.map((m) => m.key) },
];
