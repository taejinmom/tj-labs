import { NextRequest, NextResponse } from 'next/server';

const AUTH_COOKIE = 'tj_auth';

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const token = req.cookies.get(AUTH_COOKIE)?.value;

  // 로그인 안 돼있으면 /login 으로
  if (!token) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    if (pathname !== '/' && !pathname.startsWith('/login')) {
      url.searchParams.set('next', pathname + search);
    }
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

// 보호할 경로만 middleware 실행
// 정적 자원, _next, favicon, /login, /signup, /api는 제외 (API는 자체 가드)
export const config = {
  matcher: ['/((?!_next|login|signup|api|favicon.ico|.*\\..*).*)'],
};
