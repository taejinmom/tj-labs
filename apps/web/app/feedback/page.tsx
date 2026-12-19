import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/api';
import FeedbackClient from './feedback-client';

export const metadata = { title: '건의사항' };
export const dynamic = 'force-dynamic';

export default async function FeedbackPage() {
  const res = await serverFetch('/api/auth/me');
  const me = res.ok ? (await res.json())?.user : null;
  if (!me) redirect('/login?next=/feedback');
  return <FeedbackClient role={me.role} meId={me.id} />;
}
