import { notFound } from 'next/navigation';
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
}: {
  params: { id: string };
}) {
  const [event, members] = await Promise.all([getEvent(params.id), getMembers()]);
  if (!event) notFound();

  return (
    <main>
      <p style={{ marginBottom: '0.5rem' }}>
        <a href="/lolbugi/admin/events">← 목록으로</a>
      </p>
      <EventDetailClient event={event} members={members} />
    </main>
  );
}
