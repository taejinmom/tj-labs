import { SetMetadata } from '@nestjs/common';
import type { MenuKey } from '../settings/settings.service';

/**
 * 이 주소를 쓰려면 어떤 메뉴 권한이 필요한지 — 인증 가드가 읽는다 (2026-12-23 박태진)
 * keys 중 하나라도 맞으면 된다. level 을 안 주면 조회(GET)는 읽기, 그 밖은 쓰기.
 * 주소 철자(대소문자·끝 /)로 비껴갈 수 없도록 주소 대신 처리 함수에 붙인다.
 */
export const MENU_ACCESS_KEY = 'menuAccess';
export type MenuAccessMeta = { keys: MenuKey[]; level?: 'READ' | 'WRITE' };
export const MenuAccess = (keys: MenuKey | MenuKey[], level?: 'READ' | 'WRITE') =>
  SetMetadata(MENU_ACCESS_KEY, { keys: Array.isArray(keys) ? keys : [keys], level } satisfies MenuAccessMeta);
