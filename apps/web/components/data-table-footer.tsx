'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PAGE_SIZES } from '@/lib/use-table';

type Props = {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  setPage: (n: number) => void;
  setPageSize: (n: number) => void;
};

export function DataTableFooter({ page, totalPages, totalItems, pageSize, setPage, setPageSize }: Props) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <div>
        총 <span className="font-medium text-foreground">{totalItems}</span>건 · 페이지 {page} / {totalPages}
      </div>
      <div className="flex items-center gap-2">
        <select
          value={pageSize}
          onChange={(e) => setPageSize(parseInt(e.target.value, 10))}
          className="h-7 rounded border border-border bg-background px-2 text-xs"
        >
          {PAGE_SIZES.map((s) => (
            <option key={s} value={s}>{s}개씩</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setPage(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="flex h-7 w-7 items-center justify-center rounded border border-border transition-colors hover:bg-accent disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <ChevronLeft className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={() => setPage(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="flex h-7 w-7 items-center justify-center rounded border border-border transition-colors hover:bg-accent disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <ChevronRight className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
