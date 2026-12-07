'use client';

import { useTable } from '@/lib/use-table';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';

export type EventListItem = {
  id: number;
  name: string;
  type: string;
  heldAt: string;
  feePerPerson: number | null;
  totalFee: number | null;
  description: string | null;
  _count: { participations: number };
  participations: Array<{ amount: number; status: string }>;
};

const TYPE_LABEL: Record<string, string> = {
  TOURNAMENT: '토너먼트',
  SCRIM_LEAGUE: '내전 리그',
  ETC: '기타',
};

type Row = EventListItem & {
  _participantCount: number;
  _paidCount: number;
  _paidAmount: number;
  _typeLabel: string;
};

export default function EventsTable({ events, currentUrl }: { events: EventListItem[]; currentUrl: string }) {
  const rows: Row[] = events.map((e) => {
    const paid = e.participations.filter((p) => p.status === 'PAID');
    return {
      ...e,
      _participantCount: e._count.participations,
      _paidCount: paid.length,
      _paidAmount: paid.reduce((s, p) => s + p.amount, 0),
      _typeLabel: TYPE_LABEL[e.type] ?? e.type,
    };
  });

  const {
    data, page, setPage, pageSize, setPageSize, sort, toggleSort, totalPages, totalItems,
  } = useTable<Row>(rows, { initialSort: { key: 'heldAt', dir: 'desc' }, urlKey: 'e' });

  if (totalItems === 0) {
    return (
      <div className="rounded-md border border-border bg-card p-6 text-center text-sm text-muted-foreground">
        아직 등록된 이벤트가 없어요.
      </div>
    );
  }

  return (
    <>
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/30 text-xs uppercase text-muted-foreground">
            <tr>
              <SortableHeader<Row> sortKey="name" currentSort={sort} onSort={toggleSort}>이름</SortableHeader>
              <SortableHeader<Row> sortKey="_typeLabel" currentSort={sort} onSort={toggleSort}>유형</SortableHeader>
              <SortableHeader<Row> sortKey="heldAt" currentSort={sort} onSort={toggleSort}>개최일</SortableHeader>
              <SortableHeader<Row> sortKey="feePerPerson" currentSort={sort} onSort={toggleSort}>참가비</SortableHeader>
              <SortableHeader<Row> sortKey="_participantCount" currentSort={sort} onSort={toggleSort}>참가자</SortableHeader>
              <SortableHeader<Row> sortKey="_paidAmount" currentSort={sort} onSort={toggleSort}>납부율</SortableHeader>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data.map((e) => {
              const feeDisplay = e.feePerPerson != null ? `₩${e.feePerPerson.toLocaleString()}/인` : '-';
              return (
                <tr key={e.id} className="border-t border-border hover:bg-muted/20">
                  <td className="px-3 py-2 font-medium">{e.name}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{e._typeLabel}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{new Date(e.heldAt).toLocaleDateString('ko-KR')}</td>
                  <td className="px-3 py-2">{feeDisplay}</td>
                  <td className="px-3 py-2">{e._participantCount}명</td>
                  <td className="px-3 py-2">
                    {e._participantCount > 0 ? (
                      <span>
                        {e._paidCount}/{e._participantCount}
                        <span className="ml-1 text-xs text-muted-foreground">(₩{e._paidAmount.toLocaleString()})</span>
                      </span>
                    ) : '-'}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <a
                      href={`/lolbugi/admin/events/${e.id}?return=${encodeURIComponent(currentUrl)}`}
                      className="text-xs text-[var(--legacy-accent)] hover:underline"
                    >
                      상세
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <DataTableFooter
        page={page}
        totalPages={totalPages}
        totalItems={totalItems}
        pageSize={pageSize}
        setPage={setPage}
        setPageSize={setPageSize}
      />
    </>
  );
}
