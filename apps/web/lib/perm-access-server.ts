import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';
import type { AccessLevel, MyAccess } from '@/lib/perm-access';

/** 로그인한 계정의 메뉴별 권한 — 못 읽으면 빈 값(쓰기 버튼은 숨김 쪽으로) */
export async function getMyAccess(): Promise<MyAccess> {
  try {
    const res = await serverFetch('/api/settings/my-access');
    return res.ok ? ((await res.json()) as MyAccess) : {};
  } catch (e) {
    // redirect('/login') 은 그대로 던진다
    if ((e as { digest?: string })?.digest?.startsWith('NEXT_REDIRECT')) throw e;
    return {};
  }
}

export async function getAccess(key: string): Promise<AccessLevel> {
  return (await getMyAccess())[key] ?? 'NONE';
}

/** 쓰기 화면(새로 만들기 등) — 쓰기 권한이 없으면 목록으로 돌려보내며 안내 */
export async function requireWrite(key: string, back: string): Promise<void> {
  if ((await getAccess(key)) !== 'WRITE') redirect(`${back}${back.includes('?') ? '&' : '?'}denied=${key}`);
}
