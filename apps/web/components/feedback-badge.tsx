'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

// 건의사항 아이콘의 숫자 — 관리자는 처리할 건의, 쓴 사람은 안 읽은 답변 (서버가 계산)
export function useFeedbackBadge() {
  const pathname = usePathname();
  const [n, setN] = useState(0);
  useEffect(() => {
    let off = false;
    const load = () =>
      fetch('/api/feedback/badge')
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { total?: number } | null) => { if (!off) setN(d?.total ?? 0); })
        .catch(() => undefined);
    load();
    const t = window.setInterval(load, 60_000);
    window.addEventListener('feedback:changed', load);
    return () => { off = true; window.clearInterval(t); window.removeEventListener('feedback:changed', load); };
  }, [pathname]);
  return n;
}

/** 아이콘 오른쪽 위 빨간 숫자 — 부모에 relative 필요 */
export function BadgeDot({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
      {n > 9 ? '9+' : n}
    </span>
  );
}

/** 건의사항 아이콘 링크용 — 숫자를 붙여 준다 */
export function FeedbackBadge() {
  return <BadgeDot n={useFeedbackBadge()} />;
}
