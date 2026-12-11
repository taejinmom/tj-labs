'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';

// 화면 맨 위 가운데의 「내전 | 운영」 탭. 두 화면이 같은 자리에 같은 모양으로 쓴다.
// 두 화면을 한꺼번에 띄우지는 않는다(방송 노출·서버 부담) — 대신 손을 대면 미리 불러오고, 마지막에 보던 곳으로 돌아간다.
type Area = 'scrim' | 'admin';
const AREAS: { id: Area; label: string; home: string }[] = [
  { id: 'scrim', label: '내전', home: '/scrim' },
  { id: 'admin', label: '운영', home: '/lolbugi/admin' },
];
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
  try { AREAS.forEach((a) => sessionStorage.removeItem(keyOf(a.id))); } catch { /* 저장소를 못 쓰는 브라우저 */ }
  document.cookie = 'lolbugi_area=; path=/; max-age=0';
}

export function AreaTabs({ area }: { area: Area }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [target, setTarget] = useState<Area | null>(null);
  // 다음에 접속하면 마지막에 쓰던 탭부터
  useEffect(() => { document.cookie = `lolbugi_area=${area}; path=/; max-age=31536000; samesite=lax`; }, [area]);
  const shown = pending && target ? target : area; // 누르는 즉시 옮겨 보인다

  return (
    <nav aria-label="화면 전환" className="flex rounded-xl bg-white/[0.06] p-1 ring-1 ring-inset ring-white/10">
      {AREAS.map((a) => {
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
              try { sessionStorage.setItem(keyOf(area), window.location.pathname + window.location.search); } catch { /* 처음 화면으로 간다 */ }
              setTarget(a.id);
              start(() => router.push(lastOf(a.id, a.home)));
            }}
            className={`flex h-9 min-w-[4rem] items-center justify-center whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition-colors sm:min-w-[5rem] ${
              on ? 'bg-white text-black' : 'text-white/65 hover:text-white'} ${pending && on ? 'animate-pulse' : ''}`}
          >
            {a.label}
          </Link>
        );
      })}
    </nav>
  );
}
