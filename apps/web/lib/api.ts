import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

// 서버에서만 쓰는 내부 주소(API_INTERNAL_URL)가 있으면 우선 사용 — 운영에선 Docker 망의 api:3001
const API_BASE =
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:3001';

/**
 * 서버 컴포넌트에서 API 호출 시 사용.
 * 현재 요청의 Cookie 헤더를 그대로 forward 하여 JWT 쿠키 인증이 유지되게 함.
 */
export async function serverFetch(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const h = headers();
  const cookieHeader = h.get('cookie') ?? '';
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      cookie: cookieHeader,
    },
    cache: 'no-store',
  });
  // 로그인이 풀렸으면 빈 화면 대신 로그인으로
  if (res.status === 401) redirect('/login');
  return res;
}
