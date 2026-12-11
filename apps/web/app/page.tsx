import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

// 첫 화면 — 마지막에 쓰던 탭으로 바로 연다. 처음이면 내전.
export default function RootPage() {
  redirect(cookies().get('lolbugi_area')?.value === 'admin' ? '/lolbugi/admin' : '/scrim');
}
