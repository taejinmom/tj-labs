import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

// 탭(area_*)은 구역, 그 안의 메뉴마다 따로 — 운영(members·fees·events·ledger) / 내전(scrim=팀 짜기, stats=통계, captain·pinball·ladder) / 리그(league_*)
export const MENU_KEYS = [
  'members', 'fees', 'events', 'scrim', 'stats', 'tiers', 'ledger',
  'area_scrim', 'area_league', 'captain', 'pinball', 'ladder',
  'league_home', 'league_auction', 'league_draft', 'league_bracket',
] as const;
export type MenuKey = typeof MENU_KEYS[number];

// 활성화(PUBLIC) = 모두, 미리보기(PREVIEW) = 지정한 계정만, 비활성화(HIDDEN) = 아무도(SUPER 포함) 안 보임
export type MenuStatus = 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
export type MenuVisibility = Record<MenuKey, MenuStatus>;

const DEFAULT_VISIBILITY: MenuVisibility = {
  members: 'PUBLIC',
  fees: 'PUBLIC',
  events: 'PUBLIC',
  scrim: 'PUBLIC',
  stats: 'PUBLIC',
  tiers: 'PUBLIC', // 메뉴 자체는 PUBLIC 이지만 getMyMenus 에서 Top10 아니면 HIDDEN 처리
  ledger: 'PUBLIC',
  area_scrim: 'PUBLIC',
  area_league: 'PREVIEW', // 시험 중
  captain: 'HIDDEN',
  pinball: 'PUBLIC',
  ladder: 'PUBLIC',
  league_home: 'PUBLIC',
  league_auction: 'PUBLIC',
  league_draft: 'PUBLIC',
  league_bracket: 'PUBLIC',
};
// 미리보기 계정 — 메뉴별 관리자 id. 아직 정한 적 없는 메뉴는 SUPER 계정이 미리보기한다 (예전 동작)
const MENU_PREVIEW_KEY = 'menu.previewers';
// 활성화 메뉴를 볼 수 있는 권한 — SUPER 는 늘 본다. 저장 안 된 메뉴는 ADMIN 만, 내전은 USER 도 (2026-12-16 박태진: USER 는 내전만 기본)
const MENU_ROLES_KEY = 'menu.roles';
export const GRANT_ROLES = ['ADMIN', 'USER'] as const;
export type GrantRole = typeof GRANT_ROLES[number];
export type MenuRoles = Record<MenuKey, GrantRole[]>;
const USER_DEFAULT: readonly string[] = ['area_scrim', 'scrim', 'stats', 'captain', 'pinball', 'ladder'];
export type MenuPreviewers = Record<MenuKey, number[]>;

const MENU_VIS_KEY = 'menu.visibility';

// 내전 통계 하위 탭
export const STATS_TAB_KEYS = [
  'overview', 'ranking', 'lanes', 'matchups', 'synergy', 'rivals', 'player', 'recent', 'scorecard', 'accounts',
] as const;
export type StatsTabKey = typeof STATS_TAB_KEYS[number];
export type StatsTabVisibility = Record<StatsTabKey, boolean>;

const DEFAULT_STATS_TABS: StatsTabVisibility = {
  overview: true, ranking: true, lanes: true, matchups: true,
  synergy: true, rivals: true, player: true, recent: true, scorecard: true, accounts: true,
};
const STATS_TABS_KEY = 'stats.tabs.visibility';

// 홈 화면 레이아웃
// 예전 값(current·a·b·c)이 저장돼 있으면 기본값으로 읽힌다
export const HOME_LAYOUTS = ['sidebar', 'cards', 'launcher'] as const;
export type HomeLayout = typeof HOME_LAYOUTS[number];
const HOME_LAYOUT_KEY = 'home.layout';
const DEFAULT_HOME_LAYOUT: HomeLayout = 'sidebar';

function coerceStatus(v: unknown): MenuStatus | null {
  if (v === 'PUBLIC' || v === 'PREVIEW' || v === 'HIDDEN') return v;
  // 레거시 boolean → enum 변환 (true→PUBLIC, false→HIDDEN)
  if (v === true) return 'PUBLIC';
  if (v === false) return 'HIDDEN';
  return null;
}

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getMenuVisibility(): Promise<MenuVisibility> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: MENU_VIS_KEY } });
    if (!row) return { ...DEFAULT_VISIBILITY };
    try {
      const parsed = JSON.parse(row.value) as Record<string, unknown>;
      const next: MenuVisibility = { ...DEFAULT_VISIBILITY };
      for (const k of MENU_KEYS) {
        const coerced = coerceStatus(parsed[k]);
        if (coerced) next[k] = coerced;
      }
      return next;
    } catch {
      return { ...DEFAULT_VISIBILITY };
    }
  }

  async setMenuVisibility(patch: Partial<MenuVisibility>, updatedBy: string): Promise<MenuVisibility> {
    const current = await this.getMenuVisibility();
    const next: MenuVisibility = { ...current };
    for (const k of MENU_KEYS) {
      const v = patch[k];
      const coerced = coerceStatus(v);
      if (coerced) next[k] = coerced;
    }
    await this.prisma.appSetting.upsert({
      where: { key: MENU_VIS_KEY },
      create: { key: MENU_VIS_KEY, value: JSON.stringify(next), updatedBy },
      update: { value: JSON.stringify(next), updatedBy },
    });
    return next;
  }

  async getMenuPreviewers(): Promise<MenuPreviewers> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: MENU_PREVIEW_KEY } });
    let saved: Record<string, unknown> = {};
    try { saved = row ? (JSON.parse(row.value) as Record<string, unknown>) : {}; } catch { /* 깨진 값은 무시 */ }
    let supers: number[] | null = null;
    const out = {} as MenuPreviewers;
    for (const k of MENU_KEYS) {
      const v = saved[k];
      if (Array.isArray(v)) out[k] = v.filter((x): x is number => Number.isInteger(x));
      else out[k] = supers ??= (await this.prisma.admin.findMany({ where: { role: 'SUPER' }, select: { id: true } })).map((a) => a.id);
    }
    return out;
  }

  async setMenuPreviewers(patch: Record<string, unknown>, updatedBy: string): Promise<MenuPreviewers> {
    const next = await this.getMenuPreviewers();
    const ids = new Set((await this.prisma.admin.findMany({ select: { id: true } })).map((a) => a.id));
    for (const k of MENU_KEYS) {
      const v = patch[k];
      if (Array.isArray(v)) next[k] = [...new Set(v.filter((x): x is number => Number.isInteger(x) && ids.has(x)))];
    }
    await this.prisma.appSetting.upsert({
      where: { key: MENU_PREVIEW_KEY },
      create: { key: MENU_PREVIEW_KEY, value: JSON.stringify(next), updatedBy },
      update: { value: JSON.stringify(next), updatedBy },
    });
    return next;
  }

  async getMenuRoles(): Promise<MenuRoles> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: MENU_ROLES_KEY } });
    let saved: Record<string, unknown> = {};
    try { saved = row ? (JSON.parse(row.value) as Record<string, unknown>) : {}; } catch { /* 깨진 값은 무시 */ }
    const out = {} as MenuRoles;
    for (const k of MENU_KEYS) {
      const v = saved[k];
      out[k] = Array.isArray(v)
        ? GRANT_ROLES.filter((r) => v.includes(r))
        : USER_DEFAULT.includes(k) ? ['ADMIN', 'USER'] : ['ADMIN'];
    }
    return out;
  }

  async setMenuRoles(patch: Record<string, unknown>, updatedBy: string): Promise<MenuRoles> {
    const next = await this.getMenuRoles();
    for (const k of MENU_KEYS) {
      const v = patch[k];
      if (Array.isArray(v)) next[k] = GRANT_ROLES.filter((r) => v.includes(r));
    }
    await this.prisma.appSetting.upsert({
      where: { key: MENU_ROLES_KEY },
      create: { key: MENU_ROLES_KEY, value: JSON.stringify(next), updatedBy },
      update: { value: JSON.stringify(next), updatedBy },
    });
    return next;
  }

  /** 이 계정에게 보이는 상태 — 활성화는 권한이 허용된 경우만, 미리보기는 고른 계정만, 나머지는 HIDDEN */
  async getMyMenus(adminId: number): Promise<MenuVisibility> {
    const [vis, prev, roles, me] = await Promise.all([
      this.getMenuVisibility(), this.getMenuPreviewers(), this.getMenuRoles(),
      this.prisma.admin.findUnique({ where: { id: adminId }, select: { role: true, memberId: true } }),
    ]);
    const role = me?.role ?? 'USER';
    const out = { ...vis };
    for (const k of MENU_KEYS) {
      if (vis[k] === 'PREVIEW' && !prev[k].includes(adminId)) out[k] = 'HIDDEN';
      if (vis[k] === 'PUBLIC' && role !== 'SUPER' && !roles[k].includes(role as GrantRole)) out[k] = 'HIDDEN';
    }
    // 티어 지정 메뉴는 "이번 달 Top 10 플레이어" 에게만 노출 — SUPER/ADMIN 도 Top10 아니면 메뉴는 숨김
    // (URL 직접 접근은 SUPER/ADMIN 은 여전히 가능 — 서버 API 가드로 처리)
    if (out.tiers !== 'HIDDEN') {
      const isTop = me?.memberId ? await this.isTopPlayerThisMonth(me.memberId) : false;
      if (!isTop) out.tiers = 'HIDDEN';
    }
    // 운영 탭은 끌 수 없는 탭이라 키가 없다 — USER 는 운영 메뉴를 하나라도 받았을 때만 운영 탭을 본다
    const adminOpen = role !== 'USER' || (['members', 'fees', 'events', 'ledger'] as const).some((k) => out[k] !== 'HIDDEN');
    return { ...out, area_admin: adminOpen ? 'PUBLIC' : 'HIDDEN' } as MenuVisibility;
  }

  /** 이번 달(달력 KST) 가장 많이 한 Top 10 안에 들어 있는지 — 핀볼·티어 지정 메뉴 공통 기준 */
  private async isTopPlayerThisMonth(memberId: number): Promise<boolean> {
    const now = new Date();
    const kst = new Date(now.getTime() + 9 * 3600_000);
    const monthStartUtc = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), 1) - 9 * 3600_000;
    const since = new Date(monthStartUtc);
    const rows = await this.prisma.scrimPlayer.findMany({
      where: { match: { playedAt: { gte: since } } },
      select: { account: { select: { memberId: true } } },
    });
    const counts = new Map<number, number>();
    for (const r of rows) {
      const mid = r.account?.memberId;
      if (!mid) continue;
      counts.set(mid, (counts.get(mid) ?? 0) + 1);
    }
    const top10Ids = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([mid]) => mid);
    return top10Ids.includes(memberId);
  }

  async canSee(key: MenuKey, adminId: number): Promise<boolean> {
    return (await this.getMyMenus(adminId))[key] !== 'HIDDEN';
  }

  async getStatsTabVisibility(): Promise<StatsTabVisibility> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: STATS_TABS_KEY } });
    if (!row) return { ...DEFAULT_STATS_TABS };
    try {
      const parsed = JSON.parse(row.value) as Record<string, unknown>;
      const next: StatsTabVisibility = { ...DEFAULT_STATS_TABS };
      for (const k of STATS_TAB_KEYS) {
        if (typeof parsed[k] === 'boolean') next[k] = parsed[k] as boolean;
      }
      return next;
    } catch {
      return { ...DEFAULT_STATS_TABS };
    }
  }

  async setStatsTabVisibility(patch: Partial<StatsTabVisibility>, updatedBy: string): Promise<StatsTabVisibility> {
    const current = await this.getStatsTabVisibility();
    const next: StatsTabVisibility = { ...current };
    for (const k of STATS_TAB_KEYS) {
      if (typeof patch[k] === 'boolean') next[k] = patch[k] as boolean;
    }
    await this.prisma.appSetting.upsert({
      where: { key: STATS_TABS_KEY },
      create: { key: STATS_TABS_KEY, value: JSON.stringify(next), updatedBy },
      update: { value: JSON.stringify(next), updatedBy },
    });
    return next;
  }

  async getHomeLayout(): Promise<HomeLayout> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: HOME_LAYOUT_KEY } });
    if (!row) return DEFAULT_HOME_LAYOUT;
    const v = row.value.replace(/"/g, '');
    return (HOME_LAYOUTS as readonly string[]).includes(v) ? (v as HomeLayout) : DEFAULT_HOME_LAYOUT;
  }

  async setHomeLayout(layout: HomeLayout, updatedBy: string): Promise<HomeLayout> {
    if (!(HOME_LAYOUTS as readonly string[]).includes(layout)) {
      throw new Error(`Invalid layout: ${layout}`);
    }
    await this.prisma.appSetting.upsert({
      where: { key: HOME_LAYOUT_KEY },
      create: { key: HOME_LAYOUT_KEY, value: JSON.stringify(layout), updatedBy },
      update: { value: JSON.stringify(layout), updatedBy },
    });
    return layout;
  }
}
