import { notFound } from 'next/navigation';
import { serverFetch } from '@/lib/api';
import { BackLink } from '@/components/ui/admin-kit';
import { safeReturn } from '@/components/ui/safe-return';
import EventDetailClient, { type EventDetail } from './event-detail-client';

async function getEvent(id: string): Promise<EventDetail | null> {
  const res = await serverFetch(`/api/lolbugi/events/${id}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

async function getMembers(): Promise<{ id: number; name: string; status: string }[]> {
  const res = await serverFetch('/api/lolbugi/members');
  return res.ok ? res.json() : [];
}

export default async function EventDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { return?: string };
}) {
  const [event, members] = await Promise.all([getEvent(params.id), getMembers()]);
  if (!event) notFound();

  const returnUrl = safeReturn(searchParams.return, '/lolbugi/admin/events');
  return (
    <main className="mx-auto max-w-5xl">
      <BackLink href={returnUrl} />
      <EventDetailClient
        event={event}
        members={members.filter((m) => m.status !== 'LEFT').map(({ id, name }) => ({ id, name }))}
        returnUrl={returnUrl}
      />
    </main>
  );
}
