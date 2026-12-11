import { serverFetch } from '@/lib/api';
import { ErrorBox } from '@/components/ui/admin-kit';
import EventsTable, { type EventListItem } from './events-table';

export default async function EventsPage() {
  let events: EventListItem[] = [];
  let error: string | null = null;
  try {
    const res = await serverFetch('/api/lolbugi/events');
    if (!res.ok) throw new Error(`${res.status}`);
    events = await res.json();
  } catch (e) {
    error = (e as Error).message;
  }
  return (
    <main className="mx-auto max-w-5xl">
      {error ? <ErrorBox>행사를 불러오지 못했습니다 ({error})</ErrorBox> : <EventsTable events={events} />}
    </main>
  );
}
