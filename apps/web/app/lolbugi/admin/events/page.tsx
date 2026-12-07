import { serverFetch } from '@/lib/api';
import EventsTable, { type EventListItem } from './events-table';

async function getEvents(): Promise<EventListItem[]> {
  const res = await serverFetch('/api/lolbugi/events');
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

function buildCurrentUrl(searchParams: Record<string, string | string[] | undefined>): string {
  const base = '/lolbugi/admin/events';
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(searchParams)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) v.forEach((x) => params.append(k, x));
    else params.set(k, v);
  }
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  let events: EventListItem[] = [];
  let error: string | null = null;
  try {
    events = await getEvents();
  } catch (e) {
    error = (e as Error).message;
  }

  const currentUrl = buildCurrentUrl(searchParams);

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">이벤트 회비</h1>
          <p className="mt-1 text-xs text-muted-foreground">리그전 · 토너먼트 · 이벤트 참가비 관리</p>
        </div>
        <a
          href={`/lolbugi/admin/events/new?return=${encodeURIComponent(currentUrl)}`}
          className="btn-primary"
        >
          + 이벤트 생성
        </a>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          API 호출 실패: {error}
        </div>
      )}

      <EventsTable events={events} currentUrl={currentUrl} />
    </main>
  );
}
