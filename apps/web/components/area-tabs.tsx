'use client';

import Link from 'next/link';
import { House } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { SECTIONS, visible, type MyMenus } from '@/lib/menus';

// 화면 맨 위 가운데의 「내전 | 운영」 탭. 두 화면이 같은 자리에 같은 모양으로 쓴다.
// 두 화면을 한꺼번에 띄우지는 않는다(방송 노출·서버 부담) — 대신 손을 대면 미리 불러오고, 마지막에 보던 곳으로 돌아간다.
type Area = 'scrim' | 'admin' | 'league';
// 탭마다 설정 → 메뉴의 공개 상태를 따른다 (운영 탭은 메뉴 설정 화면이 있어 늘 보인다)
const AREAS: { id: Area; label: string; home: string; menu?: string }[] = [
  { id: 'scrim', label: '내전', home: '/scrim', menu: 'area_scrim' },
  { id: 'admin', label: '운영', home: '/lolbugi/admin' },
  { id: 'league', label: '리그', home: '/league', menu: 'area_league' },
];
const MENU_CACHE = 'lolbugi.menus';

/** 이 계정에게 보이는 메뉴 — 화면에서 받은 값이 있으면 그걸, 없으면 같은 창 안에서 기억해 둔 값 → 서버 확인 순 */
function useMyMenus(given: MyMenus | undefined): MyMenus | null {
  const [menus, setMenus] = useState<MyMenus | null>(null);
  useEffect(() => {
    if (given) { try { sessionStorage.setItem(MENU_CACHE, JSON.stringify(given)); } catch { /* 저장소를 못 쓰는 브라우저 */ } return; }
    try { const v = sessionStorage.getItem(MENU_CACHE); if (v) setMenus(JSON.parse(v) as MyMenus); } catch { /* 무시 */ }
    let alive = true;
    fetch('/api/settings/my-menus')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: MyMenus | null) => {
        if (!d || !alive) return;
        try { sessionStorage.setItem(MENU_CACHE, JSON.stringify(d)); } catch { /* 무시 */ }
        setMenus(d);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [given]);
  return given ?? menus;
}
const keyOf = (a: Area) => `lolbugi.tab.${a}`;

/** 그 탭에서 마지막에 보던 주소 (같은 창 안에서만) */
function lastOf(a: Area, home: string): string {
  try {
    const v = sessionStorage.getItem(keyOf(a));
    return v && (v === home || v.startsWith(`${home}/`) || v.startsWith(`${home}?`)) ? v : home;
  } catch {
    return home;
  }
}

/** 로그아웃할 때 — 다음 사람에게 앞사람이 보던 화면이 열리지 않게 */
export function forgetTabs() {
  try { AREAS.forEach((a) => sessionStorage.removeItem(keyOf(a.id))); sessionStorage.removeItem(MENU_CACHE); } catch { /* 저장소를 못 쓰는 브라우저 */ }
  document.cookie = 'lolbugi_area=; path=/; max-age=0';
}

/** menus 를 안 주면 스스로 확인한다 · area 가 없으면(홈·건의사항·내 설정) 고른 탭 없이 보인다 */
export function AreaTabs({ area, menus: given }: { area?: Area; menus?: MyMenus }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [target, setTarget] = useState<Area | null>(null);
  // 다음에 접속하면 마지막에 쓰던 탭부터
  useEffect(() => { if (area) document.cookie = `lolbugi_area=${area}; path=/; max-age=31536000; samesite=lax`; }, [area]);
  const shown = pending && target ? target : area; // 누르는 즉시 옮겨 보인다
  const menus = useMyMenus(given);
  // 확인 전에는 숨겨 둔다 (안 보일 탭이 잠깐 나왔다 사라지지 않게)
  // 탭이 막혔거나 그 안에 보이는 메뉴가 하나도 없으면 탭도 뺀다
  const open = (id: Area, menu?: string) => {
    if (menus == null) return !menu; // 메뉴를 받기 전엔 운영 탭만
    const sec = SECTIONS.find((x) => x.id === id)!;
    if (!visible(menus, sec.area)) return false;
    return sec.id === 'admin' || sec.menus.some((x) => visible(menus, x.key));
  };
  const areas = AREAS.filter((a) => a.id === area || open(a.id, a.menu));

  return (
    <nav aria-label="화면 전환" className="flex shrink-0 rounded-xl bg-white/[0.06] p-1 ring-1 ring-inset ring-white/10">
      {/* 홈 — 볼 수 있는 구역을 골라 들어가는 첫 화면 */}
      <Link href="/" prefetch={false} title="홈" aria-label="홈" aria-current={pathname === '/' ? 'page' : undefined}
        className={`flex h-9 w-9 items-center justify-center rounded-lg ${pathname === '/' ? 'bg-white text-black' : 'text-white/65 hover:text-white'}`}>
        <House className="h-4 w-4" />
      </Link>
      {areas.map((a) => {
        const on = shown === a.id;
        const warm = () => {
          // 화면 전체를 미리 받아 둔다 (30초까지만 쓴다 — next.config staleTimes)
          if (a.id !== area) router.prefetch(lastOf(a.id, a.home), { kind: 'full' } as unknown as Parameters<typeof router.prefetch>[1]);
        };
        return (
          <Link
            key={a.id}
            href={a.home}
            prefetch={false}
            aria-current={area === a.id ? 'true' : undefined}
            onPointerEnter={warm}
            onTouchStart={warm}
            onFocus={warm}
            onClick={(e) => {
              if (a.id === area || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              if (area) try { sessionStorage.setItem(keyOf(area), window.location.pathname + window.location.search); } catch { /* 처음 화면으로 간다 */ }
              setTarget(a.id);
              start(() => router.push(lastOf(a.id, a.home)));
            }}
            // 휴대폰에서는 탭을 좁혀 오른쪽 이름 칸과 겹치지 않게 (2026-12-23 박태진)
            className={`flex h-9 min-w-[3rem] items-center justify-center whitespace-nowrap rounded-lg px-2.5 text-sm font-semibold transition-colors sm:min-w-[5rem] sm:px-3 ${
              on ? 'bg-white text-black' : 'text-white/65 hover:text-white'} ${pending && on ? 'animate-pulse' : ''}`}
          >
            {a.label}
          </Link>
        );
      })}
    </nav>
  );
}
