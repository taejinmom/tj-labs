'use client';

import { useEffect } from 'react';

// 로그인 만료 감시 — 열어 둔 화면에서 토큰이 끝나면 오류만 나던 것을 로그인 화면으로 보낸다 (2026-12-23 박태진)
// 1) 사이트의 /api 요청이 401 이면  2) 오래 비운 탭으로 돌아왔을 때 로그인이 풀렸으면
const OPEN_PAGES = ['/login', '/signup', '/join'];
const SKIP_API = /\/api\/auth\/(login|google)|\/api\/access-requests\/signup|\/api\/member-applications\/public/;

function toLogin() {
  const here = window.location.pathname + window.location.search;
  if (OPEN_PAGES.some((p) => window.location.pathname.startsWith(p))) return;
  window.location.href = `/login?expired=1&next=${encodeURIComponent(here)}`;
}

export function SessionWatch() {
  useEffect(() => {
    const w = window as typeof window & { __tjFetchWrapped?: boolean };
    if (!w.__tjFetchWrapped) {
      w.__tjFetchWrapped = true;
      const orig = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const res = await orig(input, init);
        if (res.status === 401) {
          const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
          const sameSiteApi = url.startsWith('/api/') || url.startsWith(`${window.location.origin}/api/`);
          if (sameSiteApi && !SKIP_API.test(url)) toLogin();
        }
        return res;
      };
    }
    let hiddenAt = 0;
    const onVis = () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
      // 10분 넘게 비웠다 돌아오면 로그인이 살아 있는지 한 번 확인 (401 이면 위 감시가 로그인으로 보낸다)
      if (hiddenAt && Date.now() - hiddenAt > 10 * 60 * 1000) void fetch('/api/auth/me', { cache: 'no-store' }).catch(() => {});
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  return null;
}
