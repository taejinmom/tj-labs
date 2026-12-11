'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { SearchBox } from '@/components/search-box';
import { DataTableFooter } from '@/components/data-table-footer';

// 통계 탭의 목록들이 함께 쓰는 표·검색·페이지 부품

export const td = 'whitespace-nowrap px-1.5 py-2 sm:px-2';
/** 휴대폰에서는 감추는 칸 */
export const wide = 'hidden sm:table-cell';

export type Head = React.ReactNode | { label: React.ReactNode; className: string };
const isSpec = (h: Head): h is { label: React.ReactNode; className: string } => !!h && typeof h === 'object' && 'className' in h;

export function Table({ head, children }: { head: Head[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-b border-white/[0.08] text-left text-xs text-white/60">
            {head.map((h, i) => (
              <th key={i} className={`whitespace-nowrap px-1.5 py-1.5 font-medium sm:px-2 ${isSpec(h) ? h.className : ''}`}>{isSpec(h) ? h.label : h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.04] [&>tr]:transition-colors [&>tr:hover]:bg-white/[0.03]">{children}</tbody>
      </table>
    </div>
  );
}

type PageState = { page: number; totalPages: number; totalItems: number; pageSize: number; setPage: (n: number) => void; setPageSize: (n: number) => void };

// 내전 화면은 언제나 어두우므로 밝은 테마를 쓰는 사람에게도 어두운 색으로 (dark)
export function Footer({ t }: { t: PageState }) {
  if (t.totalItems === 0) return null;
  return (
    <div className="dark">
      <DataTableFooter page={t.page} totalPages={t.totalPages} totalItems={t.totalItems} pageSize={t.pageSize} setPage={t.setPage} setPageSize={t.setPageSize} />
    </div>
  );
}

export function ListSearch({ t, placeholder = '선수 검색 · 초성도 됨' }: {
  t: { query: string; setQuery: (q: string) => void; totalItems: number }; placeholder?: string;
}) {
  return <SearchBox variant="dark" value={t.query} onChange={t.setQuery} count={t.totalItems} placeholder={placeholder} className="w-full sm:w-64" />;
}

/** 화면 상태를 주소에 담는다 — 새로고침·뒤로가기에도 그대로 */
export function useUrl() {
  const sp = useSearchParams();
  const pathname = usePathname();
  const write = (params: URLSearchParams, push: boolean) => {
    const qs = params.toString();
    const url = qs ? `${pathname}?${qs}` : pathname;
    if (push) window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
  };
  return {
    get: (key: string) => sp.get(key) ?? '',
    /** 값이 빈 글자면 지운다. 쪽 번호가 아닌 것이 바뀌면 첫 쪽으로 */
    set(patch: Record<string, string>, push = false) {
      const p = new URLSearchParams(window.location.search);
      if (!('t_page' in patch)) p.delete('t_page');
      for (const [k, v] of Object.entries(patch)) { if (v) p.set(k, v); else p.delete(k); }
      write(p, push);
    },
    /** 다른 탭으로 — 기간·최소 판수·고른 선수만 가져간다. 뒤로가기로 돌아올 수 있다 */
    openTab(tab: string, player?: string) {
      const now = new URLSearchParams(window.location.search);
      const p = new URLSearchParams();
      if (tab !== 'overview') p.set('tab', tab);
      for (const k of ['period', 'min', 'player']) if (now.get(k)) p.set(k, now.get(k)!);
      if (player) p.set('player', player);
      write(p, true);
    },
  };
}
