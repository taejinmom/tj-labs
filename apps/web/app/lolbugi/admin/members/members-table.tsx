'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Trash2, Pencil, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useTable, useCurrentUrl } from '@/lib/use-table';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';
import { tierRank, laneRank, laneLabel, normalizeTier } from '@/lib/lol';

export type Member = {
  id: number;
  name: string;
  birthYear: number | null;
  lolId: string | null;
  mainLane: string | null;
  currentTier: string | null;
  internalTier: { internalTier: string; locked?: boolean } | null;
};

type Row = Member & {
  _mainLaneRank: number;
  _currentTierRank: number;
  _internalTierRank: number;
  _internalTierText: string | null;
};

export default function MembersTable({ members }: { members: Member[] }) {
  const router = useRouter();
  const currentUrl = useCurrentUrl();
  const [query, setQuery] = useState('');

  // 검색 필터 — 이름/소환사명
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.lolId ?? '').toLowerCase().includes(q),
    );
  }, [members, query]);

  // 정렬 보조 필드 미리 계산
  const rows: Row[] = filtered.map((m) => ({
    ...m,
    _mainLaneRank: laneRank(m.mainLane),
    _currentTierRank: tierRank(m.currentTier),
    _internalTierRank: tierRank(m.internalTier?.internalTier),
    _internalTierText: m.internalTier?.internalTier ?? null,
  }));

  const {
    data, page, setPage, pageSize, setPageSize, sort, toggleSort, totalPages, totalItems,
  } = useTable<Row>(rows, { initialSort: { key: 'name', dir: 'asc' }, urlKey: 'm' });

  const handleDelete = async (m: Row) => {
    if (!confirm(`'${m.name}' 회원을 삭제할까요?\n\n회비·참가비 기록이 있는 회원은 삭제되지 않습니다. 그만둔 회원은 수정 화면에서 '탈퇴'로 바꿔 주세요.`)) return;
    try {
      const r = await fetch(`/api/lolbugi/members/${m.id}`, { method: 'DELETE' });
      if (!r.ok && r.status !== 204) {
        const d = await r.json().catch(() => null);
        throw new Error(d?.message || `HTTP ${r.status}`);
      }
      toast.success(`${m.name} 삭제됨`);
      router.refresh();
    } catch (e) {
      toast.error('삭제 실패', { description: (e as Error).message });
    }
  };

  return (
    <>
      <div className="mb-3 flex items-center gap-2">
        <div className="relative flex-1 min-w-0 max-w-md">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="이름 · 소환사명 검색"
            className="w-full rounded-md border border-border bg-background py-1.5 pl-7 pr-2 text-sm"
          />
        </div>
        {query && (
          <span className="text-xs text-muted-foreground">
            {totalItems}명
          </span>
        )}
      </div>

      {totalItems === 0 ? (
        <div className="rounded-md border border-border bg-card p-6 text-center text-sm text-muted-foreground">
          {query ? '검색 결과가 없습니다.' : '등록된 회원이 없습니다.'}
        </div>
      ) : (<>
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/30 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">#</th>
              <SortableHeader<Row> sortKey="name" currentSort={sort} onSort={toggleSort}>이름</SortableHeader>
              <SortableHeader<Row> sortKey="birthYear" currentSort={sort} onSort={toggleSort}>년생</SortableHeader>
              <SortableHeader<Row> sortKey="lolId" currentSort={sort} onSort={toggleSort}>소환사명</SortableHeader>
              <SortableHeader<Row> sortKey="_mainLaneRank" currentSort={sort} onSort={toggleSort}>주라인</SortableHeader>
              <SortableHeader<Row> sortKey="_currentTierRank" currentSort={sort} onSort={toggleSort}>현티어</SortableHeader>
              <SortableHeader<Row> sortKey="_internalTierRank" currentSort={sort} onSort={toggleSort}>내부티어</SortableHeader>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data.map((m, i) => (
              <tr key={m.id} className="border-t border-border hover:bg-muted/20">
                <td className="px-3 py-2 text-muted-foreground tabular-nums">
                  {(page - 1) * pageSize + i + 1}
                </td>
                <td className="px-3 py-2 font-medium">{m.name}</td>
                <td className="px-3 py-2">{m.birthYear ?? '-'}</td>
                <td className="px-3 py-2 text-xs text-muted-foreground">{m.lolId ?? '-'}</td>
                <td className="px-3 py-2">{laneLabel(m.mainLane)}</td>
                <td className="px-3 py-2">{normalizeTier(m.currentTier) ?? '-'}</td>
                <td className="px-3 py-2">
                  {normalizeTier(m._internalTierText) ?? '-'}
                  {m.internalTier?.locked && <span className="ml-1 text-[10px] text-muted-foreground" title="운영진이 정한 값 — 자동 갱신 안 함">고정</span>}
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center justify-end gap-2">
                    <a
                      href={`/lolbugi/admin/members/${m.id}?return=${encodeURIComponent(currentUrl)}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded border border-border text-muted-foreground hover:bg-accent hover:text-foreground"
                      title="수정"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDelete(m)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded border border-border text-muted-foreground transition-colors hover:border-destructive/60 hover:bg-destructive/10 hover:text-destructive"
                      title="삭제"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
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
      </>)}
    </>
  );
}
