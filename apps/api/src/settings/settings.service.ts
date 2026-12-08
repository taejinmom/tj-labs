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
}
