'use client';

import { ChevronUp, ChevronDown, ChevronsUpDown } from 'lucide-react';
import type { SortState } from '@/lib/use-table';

type Props<T> = {
  sortKey: keyof T;
  currentSort: SortState<T>;
  onSort: (key: keyof T) => void;
  align?: 'left' | 'right' | 'center';
  children: React.ReactNode;
};

export function SortableHeader<T>({ sortKey, currentSort, onSort, align = 'left', children }: Props<T>) {
  const active = currentSort?.key === sortKey;
  const Icon = !active ? ChevronsUpDown : currentSort!.dir === 'asc' ? ChevronUp : ChevronDown;

  return (
    <th
      onClick={() => onSort(sortKey)}
      className="cursor-pointer select-none whitespace-nowrap hover:text-foreground"
      style={{ textAlign: align }}
    >
      <span className="inline-flex items-center gap-1">
        {children}
        <Icon className={`h-3 w-3 ${active ? 'opacity-100 text-foreground' : 'opacity-40'}`} />
      </span>
    </th>
  );
}
