import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import EventDetailClient from './event-detail-client';

type Participation = {
  id: number;
  memberId: number;
  team: string | null;
  amount: number;
  status: string;
  paidAt: string | null;
  note: string | null;
  member: { id: number; name: string };
};

type Event = {
  id: number;
  name: string;
  type: string;
  heldAt: string;
  feePerPerson: number | null;
  totalFee: number | null;
  description: string | null;
  participations: Participation[];
};

type MemberLite = { id: number; name: string };

import { serverFetch } from '@/lib/api';

async function getEvent(id: string): Promise<Event | null> {
  const res = await serverFetch(`/api/lolbugi/events/${id}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

async function getMembers(): Promise<MemberLite[]> {
  const res = await serverFetch('/api/lolbugi/members');
  if (!res.ok) return [];
  return res.json();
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

  const returnUrl = searchParams.return || '/lolbugi/admin/events';

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <a
        href={returnUrl}
        className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3 w-3" /> 목록으로
      </a>
      <EventDetailClient event={event} members={members} returnUrl={returnUrl} />
    </main>
  );
}
