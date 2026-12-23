'use client';

import { createContext, useContext } from 'react';
import type { AccessLevel } from '@/lib/perm-access';

// 메뉴 화면 layout 이 서버에서 읽은 내 권한을 아래 화면들에 나눠 준다 (2026-12-23 박태진)
const Ctx = createContext<AccessLevel | null>(null);

export function PermProvider({ level, children }: { level: AccessLevel; children: React.ReactNode }) {
  return <Ctx.Provider value={level}>{children}</Ctx.Provider>;
}

/** 이 메뉴의 내 권한 — layout 밖이면 쓰기로 본다(서버가 어차피 막는다) */
export function useAccessLevel(): AccessLevel {
  return useContext(Ctx) ?? 'WRITE';
}
export const useCanWrite = () => useAccessLevel() === 'WRITE';

/** 읽기만 가능한 계정에게 제목 옆에 보여 주는 표시 */
export function ReadOnlyBadge() {
  if (useAccessLevel() === 'WRITE') return null;
  return (
    <span
      title="이 메뉴는 보기만 할 수 있어요 — 바꾸려면 건의사항으로 쓰기 권한을 요청해 주세요"
      className="inline-flex items-center rounded border border-amber-400/50 bg-amber-400/10 px-2 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-300"
    >
      보기 전용
    </span>
  );
}
