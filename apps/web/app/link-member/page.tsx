import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';
import LinkMemberClient from './link-member-client';

export const metadata = { title: '회원 연결' };
export const dynamic = 'force-dynamic';

// 운영 회원과 연결 안 된 계정은 로그인하면 여기로 온다 — 한 사람 = 계정 하나 = 회원 하나 (2026-12-23 박태진)
export default async function LinkMemberPage({ searchParams }: { searchParams: { next?: string } }) {
  const res = await serverFetch('/api/auth/me');
  if (!res.ok) redirect('/login?next=/link-member');
  const me = (await res.json()).user as { name: string | null; username: string; memberId: number | null };
  const raw = searchParams.next ?? '/';
  const next = raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/link-member') ? raw : '/';
  return <LinkMemberClient name={me.name ?? me.username} linked={!!me.memberId} next={next} />;
}
