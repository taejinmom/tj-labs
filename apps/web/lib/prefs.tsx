'use client';

import { createContext, useCallback, useContext, useState } from 'react';

// 로그인한 사람의 개인 설정 (DB 저장 — 기기를 바꿔도 따라온다). 바꾸는 화면은 「내 설정」
export const PAGE_SIZES = [10, 20, 50, 100] as const;
export type Prefs = { pageSize: number };
export const DEFAULT_PREFS: Prefs = { pageSize: 20 };

const Ctx = createContext<{ prefs: Prefs; save: (patch: Partial<Prefs>) => Promise<boolean> }>({
  prefs: DEFAULT_PREFS,
  save: async () => false,
});

export function PrefsProvider({ initial, children }: { initial: Prefs; children: React.ReactNode }) {
  const [prefs, setPrefs] = useState(initial);
  const save = useCallback(async (patch: Partial<Prefs>) => {
    try {
      const r = await fetch('/api/me/preferences', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
      });
      if (!r.ok) return false;
      setPrefs(await r.json());
      return true;
    } catch {
      return false;
    }
  }, []);
  return <Ctx.Provider value={{ prefs, save }}>{children}</Ctx.Provider>;
}

export const usePrefs = () => useContext(Ctx);
