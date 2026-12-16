// 메뉴 공개 설정 — 서버·화면 공용 (서버 전용 함수는 menus-server.ts)
export type MenuState = 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
export type MyMenus = Record<string, MenuState>;

// 내전 메뉴 순서 — 보던 메뉴가 막히면 이 순서로 처음 보이는 곳으로 보낸다
export const SCRIM_MENUS = [
  { key: 'scrim', href: '/scrim', label: '팀 짜기' },
  { key: 'stats', href: '/scrim/stats', label: '통계' },
  { key: 'captain', href: '/scrim/captain', label: '팀장 뽑기' },
  { key: 'pinball', href: '/scrim/pinball', label: '핀볼' },
  { key: 'ladder', href: '/scrim/ladder', label: '사다리' },
] as const;

export const visible = (m: MyMenus, key: string) => (m[key] ?? 'PUBLIC') !== 'HIDDEN';
