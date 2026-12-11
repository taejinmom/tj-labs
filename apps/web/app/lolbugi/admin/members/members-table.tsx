'use client';

import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useTable, useCurrentUrl } from '@/lib/use-table';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';
import { SearchBox } from '@/components/search-box';
import {
  Empty, MoreMenu, PageHeader, Tabs, Tag, api, listCls, smBtn, tableBox, tableCls, useUrlState,
} from '@/components/ui/admin-kit';
import { useAsk } from '@/components/ui/ask-dialog';
import { tierRank, laneRank, laneLabel, normalizeTier } from '@/lib/lol';
import { fmtDate } from '@/lib/periods';

export type MemberRow = {
  id: number;
  name: string;
  birthYear: number | null;
  lolId: string | null;
  mainLane: string | null;
  currentTier: string | null;
  status: string;
  leftAt: string | null;
  internalTier: { internalTier: string; locked?: boolean } | null;
  lolAccounts: { riotName: string; riotTag: string }[];
};

type Row = MemberRow & {
  _mainLaneRank: number;
  _currentTierRank: number;
  _internalTierRank: number;
};

export default function MembersTable({ members }: { members: MemberRow[] }) {
  const router = useRouter();
  const currentUrl = useCurrentUrl();
  const { ask, askUi } = useAsk();
  const [show, setShow] = useUrlState('show', 'ACTIVE', 'm');
  const leftCount = members.filter((m) => m.status === 'LEFT').length;

  const rows: Row[] = useMemo(() => members
    .filter((m) => show === 'ALL' || (m.status === 'LEFT') === (show === 'LEFT'))
    .map((m) => ({
      ...m,
      _mainLaneRank: laneRank(m.mainLane),
      _currentTierRank: tierRank(m.currentTier),
      _internalTierRank: tierRank(m.internalTier?.internalTier),
    })), [members, show]);

  const t = useTable<Row>(rows, {
    initialSort: { key: 'name', dir: 'asc' },
    urlKey: 'm',
    // 부계정 이름으로도 찾는다
    searchText: (m) => [m.name, m.lolId, ...m.lolAccounts.map((a) => `${a.riotName}#${a.riotTag}`)].filter(Boolean).join(' '),
  });

  const back = encodeURIComponent(currentUrl);
  const editHref = (m: Row) => `/lolbugi/admin/members/${m.id}?return=${back}`;
  const newHref = `/lolbugi/admin/members/new?return=${back}`;

  const remove = async (m: Row) => {
    const ok = await ask({
      title: `${m.name}님을 삭제할까요?`,
      body: '회비·참가비 기록이 있으면 삭제되지 않습니다. 그만둔 회원은 수정에서 탈퇴로 바꿔 주세요.',
      ok: '삭제', danger: true,
    });
    if (ok === null) return;
    try {
      await api(`/api/lolbugi/members/${m.id}`, 'DELETE');
      toast.success(`${m.name}님을 삭제했습니다`);
      router.refresh();
    } catch (e) {
      toast.error('삭제하지 못했습니다', { description: (e as Error).message });
    }
  };

  const status = (m: Row) => (m.status === 'LEFT'
    ? <Tag>탈퇴{m.leftAt ? ` ${fmtDate(m.leftAt)}` : ''}</Tag>
    : <span className="text-muted-foreground">활동</span>);
  const internal = (m: Row) => (
    <>
      {normalizeTier(m.internalTier?.internalTier) ?? '-'}
      {m.internalTier?.locked && <span className="ml-1 text-xs text-muted-foreground" title="운영진이 정한 값 — 자동 갱신 안 함">고정</span>}
    </>
  );
  const actions = (m: Row) => (
    <div className="flex justify-end gap-1.5">
      <a href={editHref(m)} className={smBtn}>수정</a>
      <MoreMenu label={m.name} items={[{ label: '삭제', onClick: () => void remove(m), danger: true }]} />
    </div>
  );

  return (
    <>
      <PageHeader title="회원" sub={`활동 ${members.length - leftCount}명${leftCount ? ` · 탈퇴 ${leftCount}명` : ''}`}>
        <a href={newHref} className="btn-primary min-h-10"><Plus className="h-4 w-4" /> 회원 추가</a>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2">
        <Tabs
          label="회원 상태"
          value={show}
          onChange={setShow}
          options={[
            { value: 'ACTIVE', label: '활동 중', count: members.length - leftCount },
            { value: 'LEFT', label: '탈퇴', count: leftCount },
            { value: 'ALL', label: '전체', count: members.length },
          ]}
        />
        <SearchBox value={t.query} onChange={t.setQuery} placeholder="이름 · 소환사명 검색" count={t.totalItems} className="w-full sm:ml-auto sm:w-72" />
      </div>

      {t.totalItems === 0 ? (
        <Empty text={t.query ? '검색 결과가 없습니다' : show === 'LEFT' ? '탈퇴한 회원이 없습니다' : '회원이 없습니다'}>
          {t.query || show !== 'ACTIVE'
            ? <button type="button" className="btn-ghost min-h-10" onClick={() => { t.setQuery(''); setShow('ACTIVE'); }}>활동 회원 보기</button>
            : <a href={newHref} className="btn-primary min-h-10">회원 추가</a>}
        </Empty>
      ) : (
        <>
          <div className={tableBox}>
            <table className={tableCls}>
              <thead>
                <tr>
                  <SortableHeader<Row> sortKey="name" currentSort={t.sort} onSort={t.toggleSort}>이름</SortableHeader>
                  <SortableHeader<Row> sortKey="birthYear" currentSort={t.sort} onSort={t.toggleSort}>년생</SortableHeader>
                  <SortableHeader<Row> sortKey="lolId" currentSort={t.sort} onSort={t.toggleSort}>소환사명</SortableHeader>
                  <SortableHeader<Row> sortKey="_mainLaneRank" currentSort={t.sort} onSort={t.toggleSort}>주라인</SortableHeader>
                  <SortableHeader<Row> sortKey="_currentTierRank" currentSort={t.sort} onSort={t.toggleSort}>현티어</SortableHeader>
                  <SortableHeader<Row> sortKey="_internalTierRank" currentSort={t.sort} onSort={t.toggleSort}>내부티어</SortableHeader>
                  <SortableHeader<Row> sortKey="status" currentSort={t.sort} onSort={t.toggleSort}>상태</SortableHeader>
                  <th />
                </tr>
              </thead>
              <tbody>
                {t.data.map((m) => (
                  <tr key={m.id}>
                    <td className="font-medium"><a href={editHref(m)} className="hover:underline">{m.name}</a></td>
                    <td className="tabular-nums">{m.birthYear != null ? String(m.birthYear).padStart(2, '0') : '-'}</td>
                    <td className="text-muted-foreground">{m.lolId ?? '-'}</td>
                    <td>{laneLabel(m.mainLane)}</td>
                    <td>{normalizeTier(m.currentTier) ?? '-'}</td>
                    <td>{internal(m)}</td>
                    <td>{status(m)}</td>
                    <td className="w-32">{actions(m)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className={listCls}>
            {t.data.map((m) => (
              <li key={m.id} className="flex items-center gap-2 px-3 py-2">
                <a href={editHref(m)} className="min-w-0 flex-1 py-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate font-medium">{m.name}</span>
                    <span className="shrink-0 text-sm">{internal(m)}</span>
                    {m.status === 'LEFT' && <Tag>탈퇴</Tag>}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[m.mainLane && laneLabel(m.mainLane), m.lolId].filter(Boolean).join(' · ') || '-'}
                  </span>
                </a>
                {actions(m)}
              </li>
            ))}
          </ul>
          <DataTableFooter {...t} />
        </>
      )}
      {askUi}
    </>
  );
}
