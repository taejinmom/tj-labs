'use client';

import { Plus } from 'lucide-react';
import { useCurrentUrl, useTable } from '@/lib/use-table';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';
import { SearchBox } from '@/components/search-box';
import { Empty, PageHeader, listCls, smBtn, tableBox, tableCls } from '@/components/ui/admin-kit';
import { fmtDate, won } from '@/lib/periods';
import { typeLabel } from './event-form';
import { ReadOnlyBadge, useCanWrite } from '@/components/perm-context';

export type EventListItem = {
  id: number;
  name: string;
  type: string;
  heldAt: string;
  feePerPerson: number | null;
  participations: Array<{ amount: number; status: string }>;
  transactions: Array<{ amount: number }>;
};

type Row = EventListItem & { _people: number; _paid: number; _got: number; _spent: number; _typeLabel: string };

export default function EventsTable({ events }: { events: EventListItem[] }) {
  const currentUrl = useCurrentUrl();
  const canWrite = useCanWrite(); // 읽기 권한이면 행사 추가를 숨긴다 (2026-12-23 박태진)
  const rows: Row[] = events.map((e) => {
    const paid = e.participations.filter((p) => p.status === 'PAID');
    return {
      ...e,
      _people: e.participations.length,
      _paid: paid.length,
      _got: paid.reduce((s, p) => s + p.amount, 0),
      _spent: e.transactions.reduce((s, x) => s + x.amount, 0),
      _typeLabel: typeLabel(e.type),
    };
  });
  const t = useTable<Row>(rows, {
    initialSort: { key: 'heldAt', dir: 'desc' },
    urlKey: 'e',
    searchText: (e) => e.name,
  });
  const back = encodeURIComponent(currentUrl);
  const href = (e: Row) => `/lolbugi/admin/events/${e.id}?return=${back}`;
  const newHref = `/lolbugi/admin/events/new?return=${back}`;

  return (
    <>
      <PageHeader title="행사" sub={`${events.length}건`}>
        <ReadOnlyBadge />
        {canWrite && <a href={newHref} className="btn-primary min-h-10"><Plus className="h-4 w-4" /> 행사 추가</a>}
      </PageHeader>
      <SearchBox value={t.query} onChange={t.setQuery} count={t.totalItems} className="w-full sm:w-72" />

      {t.totalItems === 0 ? (
        <Empty text={t.query ? '검색 결과가 없습니다' : '행사가 없습니다'}>
          {t.query
            ? <button type="button" className="btn-ghost min-h-10" onClick={() => t.setQuery('')}>전체 보기</button>
            : canWrite && <a href={newHref} className="btn-primary min-h-10">행사 추가</a>}
        </Empty>
      ) : (
        <>
          <div className={tableBox}>
            <table className={tableCls}>
              <thead>
                <tr>
                  <SortableHeader<Row> sortKey="name" currentSort={t.sort} onSort={t.toggleSort}>이름</SortableHeader>
                  <SortableHeader<Row> sortKey="_typeLabel" currentSort={t.sort} onSort={t.toggleSort}>종류</SortableHeader>
                  <SortableHeader<Row> sortKey="heldAt" currentSort={t.sort} onSort={t.toggleSort}>날짜</SortableHeader>
                  <SortableHeader<Row> sortKey="feePerPerson" currentSort={t.sort} onSort={t.toggleSort}>1인당</SortableHeader>
                  <SortableHeader<Row> sortKey="_paid" currentSort={t.sort} onSort={t.toggleSort}>납부</SortableHeader>
                  <SortableHeader<Row> sortKey="_got" currentSort={t.sort} onSort={t.toggleSort}>걷은 돈</SortableHeader>
                  <SortableHeader<Row> sortKey="_spent" currentSort={t.sort} onSort={t.toggleSort}>쓴 돈</SortableHeader>
                  <th />
                </tr>
              </thead>
              <tbody>
                {t.data.map((e) => (
                  <tr key={e.id}>
                    <td className="font-medium"><a href={href(e)} className="hover:underline">{e.name}</a></td>
                    <td className="text-muted-foreground">{e._typeLabel}</td>
                    <td className="tabular-nums text-muted-foreground">{fmtDate(e.heldAt)}</td>
                    <td className="tabular-nums">{e.feePerPerson != null ? won(e.feePerPerson) : '-'}</td>
                    <td className="tabular-nums">{e._paid}/{e._people}명</td>
                    <td className="tabular-nums">{won(e._got)}</td>
                    <td className="tabular-nums">{won(e._spent)}</td>
                    <td className="w-20 text-right"><a href={href(e)} className={smBtn}>열기</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className={listCls}>
            {t.data.map((e) => (
              <li key={e.id}>
                <a href={href(e)} className="block px-3 py-3">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate font-medium">{e.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{fmtDate(e.heldAt)}</span>
                  </span>
                  <span className="mt-1 flex justify-between gap-3 text-sm tabular-nums text-muted-foreground">
                    <span>납부 {e._paid}/{e._people}명</span>
                    <span>걷음 {won(e._got)} · 씀 {won(e._spent)}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <DataTableFooter {...t} />
        </>
      )}
    </>
  );
}
