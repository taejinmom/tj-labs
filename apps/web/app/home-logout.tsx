'use client';

import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { forgetTabs } from '@/components/area-tabs';

export default function HomeLogout() {
  const router = useRouter();
  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    forgetTabs();
    router.push('/login');
    router.refresh();
  };
  return (
    <button type="button" onClick={logout} className="scrim-ghost !px-2.5 !py-1.5" title="로그아웃" aria-label="로그아웃">
      <LogOut className="h-3.5 w-3.5" />
    </button>
  );
}
