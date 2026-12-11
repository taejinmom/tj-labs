import { serverFetch } from './api';
import type { Prefs } from './prefs';

/** 레이아웃에서 개인 설정을 미리 읽어 첫 화면이 깜빡이지 않게 한다 */
export async function loadPrefs(): Promise<Prefs> {
  try {
    const r = await serverFetch('/api/me/preferences');
    if (r.ok) return (await r.json()) as Prefs;
  } catch {
    // 설정을 못 읽어도 화면은 기본값으로 뜬다
  }
  return { pageSize: 20 };
}
