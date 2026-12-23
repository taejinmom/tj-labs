// 메뉴 공개 설정 — 서버·화면 공용 (서버 전용 함수는 menus-server.ts)
// 탭(area)은 구역이고, 구역마다 메뉴가 있다. 메뉴마다 활성화·미리보기(고른 계정만)·비활성화를 정한다
export type MenuState = 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
export type MyMenus = Record<string, MenuState>;
export type MenuDef = { key: string; href: string; label: string };

export const SCRIM_MENUS: readonly MenuDef[] = [
  { key: 'scrim', href: '/scrim', label: '팀 짜기' },
  { key: 'stats', href: '/scrim/stats', label: '통계' },
  { key: 'tiers', href: '/scrim/tiers', label: '티어 지정' },
  { key: 'captain', href: '/scrim/captain', label: '팀장 뽑기' },
  { key: 'pinball', href: '/scrim/pinball', label: '핀볼' },
  { key: 'ladder', href: '/scrim/ladder', label: '사다리' },
];
export const LEAGUE_MENUS: readonly MenuDef[] = [
  { key: 'league_home', href: '/league', label: '리그' },
  { key: 'league_auction', href: '/league/auction', label: '경매' },
  { key: 'league_draft', href: '/league/draft', label: '드래프트' },
  { key: 'league_bracket', href: '/league/bracket', label: '대진표' },
];
export const ADMIN_MENUS: readonly MenuDef[] = [
  { key: 'members', href: '/lolbugi/admin/members', label: '회원' },
  { key: 'fees', href: '/lolbugi/admin/fees', label: '회비' },
  { key: 'events', href: '/lolbugi/admin/events', label: '행사' },
  { key: 'ledger', href: '/lolbugi/admin/ledger', label: '장부' },
];

// 운영 탭은 설정 화면이 있는 곳이라 설정에서 끌 수 없다 — area_admin 은 서버가 USER 에게만 닫는다
// 순서 = 화면 위 탭 순서(내전 · 운영 · 리그) — 첫 화면도 이 순서로 보인다
export const SECTIONS = [
  { id: 'scrim', area: 'area_scrim', label: '내전', home: '/scrim', menus: SCRIM_MENUS },
  { id: 'admin', area: 'area_admin', label: '운영', home: '/lolbugi/admin', menus: ADMIN_MENUS }, // area_admin 은 서버가 정함(USER 만 닫힘)
  { id: 'league', area: 'area_league', label: '리그', home: '/league', menus: LEAGUE_MENUS },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'];

export const visible = (m: MyMenus, key: string) => (m[key] ?? 'PUBLIC') !== 'HIDDEN';

/** 막힌 화면에서 돌려보낼 곳 — 볼 구역이 하나라도 있으면 홈(구역 고르기), 없으면 안내 화면 */
export function homeOf(m: MyMenus): string {
  for (const sec of SECTIONS) {
    if (!visible(m, sec.area)) continue;
    const to = sec.id === 'admin' ? sec.home : sec.menus.find((x) => visible(m, x.key))?.href;
    if (to) return '/';
  }
  return '/no-menu';
}
