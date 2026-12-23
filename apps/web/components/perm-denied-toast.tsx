'use client';

import { Suspense, useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { MENU_HREF, menuLabel } from '@/lib/perm-access';

// 권한 없는 메뉴에서 돌려보낼 때 붙인 ?denied=메뉴 를 읽어 이유를 알려 준다 (2026-12-23 박태진)
function DeniedToast() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const denied = params.get('denied');

  useEffect(() => {
    if (!denied) return;
    // 그 메뉴 목록으로 돌아왔으면 보기는 되고 쓰기만 막힌 것
    const href = MENU_HREF[denied];
    const writeOnly = !!href && pathname === href;
    toast.warning(`‘${menuLabel(denied)}’ 메뉴를 ${writeOnly ? '고칠' : '볼'} 권한이 없어요`, {
      id: `denied-${denied}`,
      description: '필요하면 오른쪽 위 ⋯ → 건의사항으로 요청해 주세요',
      duration: 8000,
    });
    const q = new URLSearchParams(params.toString());
    q.delete('denied');
    const qs = q.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [denied, params, pathname, router]);

  return null;
}

export function PermDeniedToast() {
  return (
    <Suspense fallback={null}>
      <DeniedToast />
    </Suspense>
  );
}
