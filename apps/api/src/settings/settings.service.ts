import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

export const MENU_KEYS = [
  'members', 'fees', 'events', 'scrim', 'stats', 'ledger',
] as const;
export type MenuKey = typeof MENU_KEYS[number];

// 공개 = 모든 Admin, 숨김 = SUPER만 미리보기, 비공개 = 아무도 안 보임
export type MenuStatus = 'PUBLIC' | 'PREVIEW' | 'HIDDEN';
export type MenuVisibility = Record<MenuKey, MenuStatus>;

const DEFAULT_VISIBILITY: MenuVisibility = {
  members: 'PUBLIC',
  fees: 'PUBLIC',
  events: 'PUBLIC',
  scrim: 'PUBLIC',
  stats: 'PREVIEW', // 신규 기능: SUPER만 미리보기
  ledger: 'PUBLIC',
};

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
