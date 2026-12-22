import { NextRequest, NextResponse } from 'next/server';

const AUTH_COOKIE = 'tj_auth';

function isExpired(token: string): boolean {
  try {
    const part = token.split('.')[1];
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof json.exp === 'number' && json.exp * 1000 < Date.now();
  } catch {
    return false;
  }
}

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const token = req.cookies.get(AUTH_COOKIE)?.value;

  // 로그인 안 돼있거나 토큰 기한이 지났으면 /login 으로 (서명 검사는 API 가 한다 — 여기선 기한만)
  const expired = !!token && isExpired(token);
  if (!token || expired) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    if (pathname !== '/' && !pathname.startsWith('/login')) {
      url.searchParams.set('next', pathname + search);
    }
    if (expired) url.searchParams.set('expired', '1');
    const out = NextResponse.redirect(url);
    if (expired) out.cookies.delete(AUTH_COOKIE);
    return out;
  }

  return NextResponse.next();
}

// 보호할 경로만 middleware 실행
// 정적 자원, _next, favicon, /login, /signup, /api는 제외 (API는 자체 가드)
export const config = {
  matcher: ['/((?!_next|login|signup|api|favicon.ico|.*\\..*).*)'],
};
