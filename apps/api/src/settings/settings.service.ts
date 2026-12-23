import { BadRequestException, Injectable } from '@nestjs/common';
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

// 권한 그룹별 메뉴 읽기/쓰기 — { 그룹id: { 메뉴키: 'READ' | 'WRITE' } } (2026-12-23 박태진: 그룹웨어처럼)
const MENU_GRANTS_KEY = 'menu.grants';
export type AccessLevel = 'NONE' | 'READ' | 'WRITE';
export type GrantLevel = Exclude<AccessLevel, 'NONE'>;
export type MenuGrants = Record<string, Partial<Record<MenuKey, GrantLevel>>>;
export type MenuAccess = Record<MenuKey, AccessLevel>;
export const GROUP_KINDS = ['ADMIN', 'USER', 'TIER', 'CUSTOM'] as const;
export type GroupKind = (typeof GROUP_KINDS)[number];
// 자동으로 채워지는 권한 — 지울 수 없고 사람도 직접 넣지 않는다
const SYSTEM_GROUPS: { kind: Exclude<GroupKind, 'CUSTOM'>; name: string; description: string }[] = [
  { kind: 'ADMIN', name: '운영진', description: '운영자 등급 계정 (자동)' },
  { kind: 'USER', name: '일반 회원', description: '일반 사용자 등급 계정 (자동)' },
  { kind: 'TIER', name: '티어 지정자', description: '핀볼로 뽑힌 사람 · 권한 기간 동안 (자동)' },
];
const LEVEL_RANK: Record<AccessLevel, number> = { NONE: 0, READ: 1, WRITE: 2 };
let grantsInit: Promise<void> | null = null;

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

  // ───────── 권한 그룹 ─────────

  /** 처음 한 번 — 자동 권한 3개를 만들고, 예전 설정(메뉴별 등급 칩·미리보기 계정)을 권한으로 옮긴다 */
  private async ensureGrants(): Promise<void> {
    if (await this.prisma.appSetting.findUnique({ where: { key: MENU_GRANTS_KEY } })) return;
    grantsInit ??= (async () => {
      try {
        // 옮기기는 한 번에 — 중간에 실패하면 아무것도 안 바뀐 채로 다음 접속 때 다시 한다 (2026-12-23 박태진)
        await this.prisma.$transaction(async (p) => {
        if (await p.appSetting.findUnique({ where: { key: MENU_GRANTS_KEY } })) return;
        const sys: Record<string, number> = {};
        for (const g of SYSTEM_GROUPS) {
          const found = await p.permissionGroup.findFirst({ where: { kind: g.kind } });
          sys[g.kind] = (found ?? (await p.permissionGroup.create({ data: g }))).id;
        }
        const [vis, roles, prev, supers] = await Promise.all([
          this.getMenuVisibility(), this.getMenuRoles(), this.getMenuPreviewers(),
          p.admin.findMany({ where: { role: 'SUPER' }, select: { id: true } }),
        ]);
        const superIds = new Set(supers.map((x) => x.id));
        const grants: MenuGrants = { [sys.ADMIN]: {}, [sys.USER]: {}, [sys.TIER]: {} };
        const previewGroups = new Map<string, number>(); // 같은 사람 묶음은 권한 하나로
        for (const k of MENU_KEYS) {
          if (vis[k] === 'PREVIEW') {
            const ids = [...new Set(prev[k].filter((id) => !superIds.has(id)))].sort((x, y) => x - y);
            if (ids.length) {
              const sig = ids.join(',');
              let gid = previewGroups.get(sig);
              if (!gid) {
                const name = k.startsWith('league') || k === 'area_league' ? '리그 테스터' : `미리보기 ${previewGroups.size + 1}`;
                gid = (await p.permissionGroup.create({ data: { name, description: '예전 「미리보기 계정」에서 옮김', kind: 'CUSTOM', members: { create: ids.map((adminId) => ({ adminId })) } } })).id;
                previewGroups.set(sig, gid);
                grants[gid] = {};
              }
              grants[gid][k] = 'WRITE';
            }
            vis[k] = 'PUBLIC';
            continue;
          }
          if (k === 'tiers') { grants[sys.ADMIN][k] = 'WRITE'; grants[sys.TIER][k] = 'WRITE'; continue; }
          if (roles[k].includes('ADMIN')) grants[sys.ADMIN][k] = 'WRITE';
          if (roles[k].includes('USER')) grants[sys.USER][k] = 'READ';
        }
        await p.appSetting.create({ data: { key: MENU_GRANTS_KEY, value: JSON.stringify(grants), updatedBy: 'system' } });
        await p.appSetting.upsert({ where: { key: MENU_VIS_KEY }, create: { key: MENU_VIS_KEY, value: JSON.stringify(vis), updatedBy: 'system' }, update: { value: JSON.stringify(vis) } });
        }, { timeout: 20000 });
      } finally { grantsInit = null; }
    })();
    await grantsInit;
  }

  async getMenuGrants(): Promise<MenuGrants> {
    await this.ensureGrants();
    const row = await this.prisma.appSetting.findUnique({ where: { key: MENU_GRANTS_KEY } });
    const out: MenuGrants = {};
    try {
      const v = JSON.parse(row?.value ?? '{}') as Record<string, Record<string, unknown>>;
      for (const [gid, m] of Object.entries(v)) {
        out[gid] = {};
        for (const k of MENU_KEYS) if (m?.[k] === 'READ' || m?.[k] === 'WRITE') out[gid][k] = m[k] as GrantLevel;
      }
    } catch { /* 깨진 값은 무시 */ }
    return out;
  }

  /** 권한 화면 — 권한 목록(사람 포함) · 메뉴별 읽기/쓰기 · 메뉴 상태 */
  async getPermissions() {
    const grants = await this.getMenuGrants();
    const vis = await this.getMenuVisibility();
    const p = this.prisma;
    const [groups, admins, top] = await Promise.all([
      p.permissionGroup.findMany({ orderBy: { id: 'asc' }, include: { members: { select: { adminId: true } } } }),
      p.admin.findMany({ select: { id: true, username: true, name: true, role: true, memberId: true } }),
      p.appSetting.findUnique({ where: { key: 'top10.members' } }),
    ]);
    const tierIds = parseTop10(top?.value).ids;
    const live = new Set(admins.map((a) => a.id));
    const order: Record<string, number> = { ADMIN: 0, USER: 1, TIER: 2, CUSTOM: 3 };
    return {
      vis,
      grants,
      groups: groups.sort((x, y) => order[x.kind] - order[y.kind] || x.id - y.id).map((g) => ({
        id: g.id, name: g.name, description: g.description, kind: g.kind,
        memberIds: g.kind === 'ADMIN' ? admins.filter((a) => a.role === 'ADMIN').map((a) => a.id)
          : g.kind === 'USER' ? admins.filter((a) => a.role === 'USER').map((a) => a.id)
          : g.kind === 'TIER' ? admins.filter((a) => a.memberId != null && tierIds.includes(a.memberId)).map((a) => a.id)
          : g.members.map((m) => m.adminId).filter((id) => live.has(id)),
      })),
    };
  }

  /** 권한 화면 저장 — 한 번에. 새 권한은 음수 id 로 오고, 목록에서 빠진 직접 만든 권한은 삭제(삭제됨 표시) */
  async savePermissions(body: { vis?: unknown; groups?: unknown; grants?: unknown }, updatedBy: string) {
    await this.ensureGrants();
    // 권한 목록·메뉴 권한이 함께 와야 한다 — 일부만 오면 나머지가 지워지므로 거절 (2026-12-23 박태진)
    if (!Array.isArray(body.groups) || !body.grants || typeof body.grants !== 'object') {
      throw new BadRequestException('권한 목록과 메뉴 권한을 함께 보내 주세요');
    }
    const prev = await this.getMenuGrants();
    const inGroups = body.groups as Record<string, unknown>[];
    await this.prisma.$transaction(async (p) => {
    const existing = await p.permissionGroup.findMany({ select: { id: true, kind: true } });
    const adminIds = new Set((await p.admin.findMany({ select: { id: true } })).map((a) => a.id));
    const idMap = new Map<number, number>();
    const keep = new Set<number>();
    for (const g of inGroups) {
      const id = Number(g.id);
      const name = String(g.name ?? '').trim().slice(0, 40);
      const description = g.description == null ? null : String(g.description).trim().slice(0, 100) || null;
      const memberIds = Array.isArray(g.memberIds) ? [...new Set((g.memberIds as unknown[]).map(Number).filter((x) => adminIds.has(x)))] : [];
      if (!name) throw new BadRequestException('권한 이름을 넣어 주세요');
      if (id < 0) {
        const created = await p.permissionGroup.create({ data: { name, description, kind: 'CUSTOM', members: { create: memberIds.map((adminId) => ({ adminId })) } } });
        idMap.set(id, created.id); keep.add(created.id);
        continue;
      }
      const ex = existing.find((x) => x.id === id);
      if (!ex) continue;
      keep.add(id); idMap.set(id, id);
      await p.permissionGroup.update({ where: { id }, data: { name, description } });
      if (ex.kind === 'CUSTOM') {
        await p.permissionGroupMember.deleteMany({ where: { groupId: id } });
        if (memberIds.length) await p.permissionGroupMember.createMany({ data: memberIds.map((adminId) => ({ groupId: id, adminId })) });
      }
    }
    for (const ex of existing) if (ex.kind === 'CUSTOM' && !keep.has(ex.id)) await p.permissionGroup.delete({ where: { id: ex.id } });

    // 메뉴 권한 — 삭제된 권한의 값은 남겨 둔다 (되살리면 그대로)
    const next: MenuGrants = Object.fromEntries(Object.entries(prev).filter(([gid]) => !keep.has(Number(gid)) && !existing.some((x) => x.kind !== 'CUSTOM' && x.id === Number(gid))));
    const inGrants = (body.grants && typeof body.grants === 'object' ? body.grants : {}) as Record<string, Record<string, unknown>>;
    for (const [gid, m] of Object.entries(inGrants)) {
      const real = idMap.get(Number(gid));
      if (!real) continue;
      next[real] = {};
      for (const k of MENU_KEYS) if (m?.[k] === 'READ' || m?.[k] === 'WRITE') next[real][k] = m[k] as GrantLevel;
    }
    await p.appSetting.update({ where: { key: MENU_GRANTS_KEY }, data: { value: JSON.stringify(next), updatedBy } });
    }, { timeout: 20000 });
    if (body.vis && typeof body.vis === 'object') {
      const v = body.vis as Record<string, unknown>;
      const patch: Partial<MenuVisibility> = {};
      for (const k of MENU_KEYS) if (v[k] === 'PUBLIC' || v[k] === 'HIDDEN') patch[k] = v[k] as MenuStatus;
      await this.setMenuVisibility(patch, updatedBy);
    }
    return this.getPermissions();
  }

  /** 이 계정이 메뉴마다 가진 권한 — 최고관리자는 전부 쓰기, 숨긴 메뉴는 없음, 나머지는 속한 권한 중 가장 높은 것 */
  async getMyAccess(adminId: number): Promise<MenuAccess> {
    const me = await this.prisma.admin.findUnique({ where: { id: adminId }, select: { role: true, memberId: true } });
    const role = me?.role ?? 'USER';
    if (role === 'SUPER') return Object.fromEntries(MENU_KEYS.map((k) => [k, 'WRITE'])) as MenuAccess;
    const [vis, grants, groups, mine, top] = await Promise.all([
      this.getMenuVisibility(), this.getMenuGrants(),
      this.prisma.permissionGroup.findMany({ where: { kind: { not: 'CUSTOM' } }, select: { id: true, kind: true } }),
      this.prisma.permissionGroupMember.findMany({ where: { adminId, group: { deletedAt: null } }, select: { groupId: true } }),
      this.prisma.appSetting.findUnique({ where: { key: 'top10.members' } }),
    ]);
    const myGroups = mine.map((m) => m.groupId);
    for (const g of groups) {
      if ((g.kind === 'ADMIN' && role === 'ADMIN') || (g.kind === 'USER' && role === 'USER')
        || (g.kind === 'TIER' && me?.memberId != null && parseTop10(top?.value).ids.includes(me.memberId))) myGroups.push(g.id);
    }
    const out = {} as MenuAccess;
    for (const k of MENU_KEYS) {
      let lv: AccessLevel = 'NONE';
      if (vis[k] !== 'HIDDEN') for (const gid of myGroups) { const l = grants[gid]?.[k]; if (l && LEVEL_RANK[l] > LEVEL_RANK[lv]) lv = l; }
      out[k] = lv;
    }
    return out;
  }

  /** 이 계정에게 보이는 상태 — 읽기 이상이면 보임 */
  async getMyMenus(adminId: number): Promise<MenuVisibility> {
    const [access, me] = await Promise.all([
      this.getMyAccess(adminId),
      this.prisma.admin.findUnique({ where: { id: adminId }, select: { role: true } }),
    ]);
    const role = me?.role ?? 'USER';
    const out = Object.fromEntries(MENU_KEYS.map((k) => [k, access[k] === 'NONE' ? 'HIDDEN' : 'PUBLIC'])) as MenuVisibility;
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
