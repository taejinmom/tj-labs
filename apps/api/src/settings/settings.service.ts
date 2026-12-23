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
// USER 기본 노출 메뉴 — 핀볼은 ADMIN+ 전용 (Top10 지정 기능 때문에)
const USER_DEFAULT: readonly string[] = ['area_scrim', 'scrim', 'stats', 'captain', 'ladder'];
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
// 로그인 뒤 첫 화면(구역 고르기) 모양 — SUPER 가 설정에서 고른다 (2026-12-22 박태진)
export const START_STYLES = ['poster', 'icons', 'list'] as const;
export type StartStyle = typeof START_STYLES[number];
const START_STYLE_KEY = 'start.style';
// 로그인 유지 기간 — 마지막으로 쓴 때부터 며칠 (SUPER 설정, 2026-12-23 박태진)
const SESSION_DAYS_KEY = 'auth.sessionDays';
// 핀볼로 뽑힌 10명이 티어를 지정할 수 있는 기간(일) — 최고관리자 설정 (2026-12-23 박태진)
const TIER_GRANT_PERIOD_KEY = 'tierGrant.period';
export const TIER_GRANT_PERIODS = ['thisMonth', 'nextMonth'] as const;
export type TierGrantPeriod = (typeof TIER_GRANT_PERIODS)[number];

/** 권한 기간 — 한국시간 달력 기준. 이번 달: 지금~이번 달 말일 / 다음 달: 다음 달 1일~말일 (2026-12-23 박태진) */
export function tierGrantRange(period: TierGrantPeriod, now = Date.now()): { from: string; until: string } {
  const KST = 9 * 3600_000;
  const k = new Date(now + KST);
  const y = k.getUTCFullYear(), m = k.getUTCMonth();
  const monthStart = (yy: number, mm: number) => Date.UTC(yy, mm, 1) - KST;
  if (period === 'nextMonth') {
    return { from: new Date(monthStart(y, m + 1)).toISOString(), until: new Date(monthStart(y, m + 2) - 1).toISOString() };
  }
  return { from: new Date(now).toISOString(), until: new Date(monthStart(y, m + 1) - 1).toISOString() };
}

/** 'top10.members' 값 읽기 — 예전 값은 숫자 배열(기한 없음), 지금은 { ids, until } */
export function parseTop10(value: string | null | undefined, now = Date.now()): { ids: number[]; saved: number[]; from: string | null; until: string | null } {
  const empty = { ids: [], saved: [], from: null, until: null };
  if (!value) return empty;
  try {
    const v = JSON.parse(value);
    if (Array.isArray(v)) { const a = v.filter((x) => Number.isInteger(x)).slice(0, 10); return { ids: a, saved: a, from: null, until: null }; }
    const saved: number[] = Array.isArray(v?.ids) ? v.ids.filter((x: unknown) => Number.isInteger(x)).slice(0, 10) : [];
    const from = typeof v?.from === 'string' ? v.from : null;
    const until = typeof v?.until === 'string' ? v.until : null;
    if (until && new Date(until).getTime() < now) return { ids: [], saved: [], from, until };
    // ids = 지금 권한이 있는 사람 (다음 달부터면 아직 빈 목록), saved = 저장된 명단
    const active = !from || new Date(from).getTime() <= now;
    return { ids: active ? saved : [], saved, from, until };
  } catch {
    return empty;
  }
}
export const SESSION_DAYS_DEFAULT = 7;
export const SESSION_DAYS_MIN = 1;
export const SESSION_DAYS_MAX = 90;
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
    // 최고관리자는 메뉴 상태(숨김·미리보기)·권한과 상관없이 전부 본다 (2026-12-23 박태진)
    if (role === 'SUPER') {
      return { ...Object.fromEntries(MENU_KEYS.map((k) => [k, 'PUBLIC'])), area_admin: 'PUBLIC' } as unknown as MenuVisibility;
    }
    const out = { ...vis };
    for (const k of MENU_KEYS) {
      if (vis[k] === 'PREVIEW' && !prev[k].includes(adminId)) out[k] = 'HIDDEN';
      if (vis[k] === 'PUBLIC' && role !== 'SUPER' && !roles[k].includes(role as GrantRole)) out[k] = 'HIDDEN';
    }
    // 티어 지정 메뉴는 "이번 달 Top 10 플레이어" 에게만 노출 — SUPER/ADMIN 도 Top10 아니면 메뉴는 숨김
    // (URL 직접 접근은 SUPER/ADMIN 은 여전히 가능 — 서버 API 가드로 처리)
    // 권한 칩·미리보기와 상관없이 최고관리자·운영진은 늘, 그 외는 「핀볼로 뽑혀 기간 안」 인 사람만 (2026-12-23 박태진)
    if (vis.tiers !== 'HIDDEN') {
      const isTop = role === 'SUPER' || role === 'ADMIN' || (me?.memberId ? await this.isTopPlayerThisMonth(me.memberId) : false);
      out.tiers = isTop ? 'PUBLIC' : 'HIDDEN';
    }
    // 운영 탭은 끌 수 없는 탭이라 키가 없다 — USER 는 운영 메뉴를 하나라도 받았을 때만 운영 탭을 본다
    const adminOpen = role !== 'USER' || (['members', 'fees', 'events', 'ledger'] as const).some((k) => out[k] !== 'HIDDEN');
    return { ...out, area_admin: adminOpen ? 'PUBLIC' : 'HIDDEN' } as MenuVisibility;
  }

  /** ADMIN+ 가 '핀볼'에서 수동 지정한 Top 10 리스트 안에 들어 있는지 — AppSetting 'top10.members' */
  private async isTopPlayerThisMonth(memberId: number): Promise<boolean> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: 'top10.members' } });
    return parseTop10(row?.value).ids.includes(memberId);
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

  private sessionDaysCache: { v: number; at: number } | null = null;
  /** 로그인 유지 기간(일) — 요청마다 읽히므로 1분 캐시 */
  async getSessionDays(): Promise<number> {
    if (this.sessionDaysCache && Date.now() - this.sessionDaysCache.at < 60_000) return this.sessionDaysCache.v;
    const row = await this.prisma.appSetting.findUnique({ where: { key: SESSION_DAYS_KEY } }).catch(() => null);
    const n = Number(row?.value);
    const v = Number.isInteger(n) && n >= SESSION_DAYS_MIN && n <= SESSION_DAYS_MAX ? n : SESSION_DAYS_DEFAULT;
    this.sessionDaysCache = { v, at: Date.now() };
    return v;
  }

  async setSessionDays(days: number, updatedBy: string): Promise<number> {
    await this.prisma.appSetting.upsert({
      where: { key: SESSION_DAYS_KEY },
      create: { key: SESSION_DAYS_KEY, value: String(days), updatedBy },
      update: { value: String(days), updatedBy },
    });
    this.sessionDaysCache = null;
    return days;
  }

  async getTierGrantPeriod(): Promise<TierGrantPeriod> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: TIER_GRANT_PERIOD_KEY } }).catch(() => null);
    return (TIER_GRANT_PERIODS as readonly string[]).includes(row?.value ?? '') ? (row!.value as TierGrantPeriod) : 'thisMonth';
  }

  async setTierGrantPeriod(period: TierGrantPeriod, updatedBy: string): Promise<TierGrantPeriod> {
    await this.prisma.appSetting.upsert({
      where: { key: TIER_GRANT_PERIOD_KEY },
      create: { key: TIER_GRANT_PERIOD_KEY, value: period, updatedBy },
      update: { value: period, updatedBy },
    });
    return period;
  }

  async getStartStyle(): Promise<StartStyle> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: START_STYLE_KEY } });
    const v = row?.value.replace(/"/g, '');
    return (START_STYLES as readonly string[]).includes(v ?? '') ? (v as StartStyle) : 'poster';
  }

  async setStartStyle(style: StartStyle, updatedBy: string): Promise<StartStyle> {
    await this.prisma.appSetting.upsert({
      where: { key: START_STYLE_KEY },
      create: { key: START_STYLE_KEY, value: JSON.stringify(style), updatedBy },
      update: { value: JSON.stringify(style), updatedBy },
    });
    return style;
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
