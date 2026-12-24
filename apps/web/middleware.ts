import { NextRequest, NextResponse } from 'next/server';

const AUTH_COOKIE = 'tj_auth';

function claims(token: string): { exp?: number; role?: string; mb?: boolean } {
  try {
    const part = token.split('.')[1];
    return JSON.parse(decodeURIComponent(escape(atob(part.replace(/-/g, '+').replace(/_/g, '/')))));
  } catch {
    return {};
  }
}

const isExpired = (c: { exp?: number }) => typeof c.exp === 'number' && c.exp * 1000 < Date.now();

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const token = req.cookies.get(AUTH_COOKIE)?.value;

  // 로그인 안 돼있거나 토큰 기한이 지났으면 /login 으로 (서명 검사는 API 가 한다 — 여기선 기한만)
  const c = token ? claims(token) : {};
  const expired = !!token && isExpired(c);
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

  // 운영 회원과 연결 안 된 계정은 연결부터 — 최고관리자는 빼고 (2026-12-23 박태진)
  // mb 가 없는 예전 토큰은 하루 안에 새로 찍히며 생기므로 그때부터 적용
  if (c.mb === false && c.role !== 'SUPER' && !pathname.startsWith('/link-member')) {
    const url = req.nextUrl.clone();
    url.pathname = '/link-member';
    url.search = '';
    if (pathname !== '/') url.searchParams.set('next', pathname + search);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

// 보호할 경로만 middleware 실행
// 정적 자원, _next, favicon, /login, /signup, /join(회원 등록 신청), /api는 제외 (API는 자체 가드)
export const config = {
  matcher: ['/((?!_next|login|signup|join|api|favicon.ico|.*\\..*).*)'],
};
