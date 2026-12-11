'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PAGE_SIZES } from '@/lib/prefs';

type Props = {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  setPage: (n: number) => void;
  setPageSize: (n: number) => void;
};

export function DataTableFooter({ page, totalPages, totalItems, pageSize, setPage, setPageSize }: Props) {
  // 한 쪽에 다 들어가면 쪽 넘김이 필요 없다
  if (totalItems <= PAGE_SIZES[0]) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <div>
        총 <span className="font-medium text-foreground">{totalItems}</span>건 · 페이지 {page} / {totalPages}
      </div>
      <div className="flex items-center gap-2">
        <select
          value={pageSize}
          onChange={(e) => setPageSize(parseInt(e.target.value, 10))}
          aria-label="한 페이지 개수"
          title="이번에만 적용 · 기본값은 내 설정에서"
          className="h-10 rounded border border-border bg-background px-2 text-xs"
        >
          {[...new Set([...PAGE_SIZES, pageSize])].sort((a, b) => a - b).map((s) => (
            <option key={s} value={s}>{s}개씩</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setPage(Math.max(1, page - 1))}
          aria-label="이전 페이지"
          disabled={page <= 1}
          className="flex h-10 w-10 items-center justify-center rounded border border-border transition-colors hover:bg-accent disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setPage(Math.min(totalPages, page + 1))}
          aria-label="다음 페이지"
          disabled={page >= totalPages}
          className="flex h-10 w-10 items-center justify-center rounded border border-border transition-colors hover:bg-accent disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
