import { headers } from 'next/headers';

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
  return fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      cookie: cookieHeader,
    },
    cache: 'no-store',
  });
}
