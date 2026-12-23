'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useTable } from '@/lib/use-table';
import { fmtDateTime } from '@/lib/periods';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';
import { SearchBox } from '@/components/search-box';
import {
  Empty, MoreMenu, PageHeader, Tabs, Tag, api, listCls, smBtn, tableBox, tableCls, useUrlState,
} from '@/components/ui/admin-kit';
import { useAsk } from '@/components/ui/ask-dialog';

export type AccessRequest = {
  id: number;
  email: string | null;    // Google OAuth 가입 경로 (일반 가입은 null)
  username: string | null; // 일반 가입 (아이디), Google 은 null
  memberId: number | null; // 가입 시 선택한 운영 회원
  memberName: string | null; // 서버가 조인해 넘겨준 회원 이름
  name: string | null;
  avatarUrl: string | null;
  status: string;
  note: string | null;
  requestedAt: string;
};

const STATUS: { value: string; label: string }[] = [
  { value: 'PENDING', label: '대기' },
  { value: 'APPROVED', label: '승인' },
  { value: 'REJECTED', label: '거절' },
];
const label = (s: string) => STATUS.find((x) => x.value === s)?.label ?? s;

export default function AccessRequestsClient({ requests, isSuper }: { requests: AccessRequest[]; isSuper: boolean }) {
  const router = useRouter();
  const { ask, askUi } = useAsk();
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useUrlState('status', 'PENDING', 'r');
  const count = (s: string) => requests.filter((r) => r.status === s).length;

  const t = useTable<AccessRequest>(filter === 'ALL' ? requests : requests.filter((r) => r.status === filter), {
    initialSort: { key: 'requestedAt', dir: 'desc' },
    urlKey: 'r',
    searchText: (r) => `${r.name ?? ''} ${r.email ?? ''} ${r.username ?? ''}`,
  });
  const idOf = (r: AccessRequest) => r.name ?? r.username ?? r.email ?? `#${r.id}`;

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      router.refresh();
    } catch (e) {
      toast.error('처리하지 못했습니다', { description: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const approve = async (r: AccessRequest, role: 'USER' | 'ADMIN') => {
    const roleLabel = role === 'ADMIN' ? '운영자(ADMIN)' : '일반 사용자(USER)';
    const ok = await ask({
      title: `${idOf(r)} 를 ${roleLabel} 로 승인할까요?`,
      body: `${r.email ?? r.username}\n${role === 'ADMIN' ? '수정 권한 포함. 나중에 계정 · 권한 화면에서 바꿀 수 있습니다.' : '보기 전용. 나중에 계정 · 권한 화면에서 올릴 수 있습니다.'}`,
      ok: `${roleLabel} 승인`,
    });
    if (ok !== null) await run(() => api(`/api/access-requests/${r.id}/approve`, 'POST', { role }), `${idOf(r)} 승인됨`);
  };
  const reject = async (r: AccessRequest) => {
    const note = await ask({ title: `${idOf(r)} 거절할까요?`, body: r.email ?? r.username ?? '', ok: '거절', danger: true, input: { label: '사유 (선택)' } });
    if (note !== null) await run(() => api(`/api/access-requests/${r.id}/reject`, 'POST', { note: note.trim() || undefined }), `${idOf(r)} 거절됨`);
  };
  const remove = async (r: AccessRequest) => {
    const ok = await ask({ title: '이 요청 기록을 삭제할까요?', body: r.email ?? r.username ?? '', ok: '삭제', danger: true });
    if (ok !== null) await run(() => api(`/api/access-requests/${r.id}`, 'DELETE'), '삭제됨');
  };

  const actions = (r: AccessRequest) => (
    <div className="flex justify-end gap-1.5">
      {r.status === 'PENDING' ? (
        <>
          <button type="button" disabled={busy} onClick={() => approve(r, 'USER')} className={`${smBtn} font-semibold`}>일반 사용자로 승인</button>
          {isSuper && <button type="button" disabled={busy} onClick={() => approve(r, 'ADMIN')} className={`${smBtn} border-foreground/60 font-semibold`}>운영자로 승인</button>}
          <button type="button" disabled={busy} onClick={() => reject(r)} className={smBtn}>거절</button>
        </>
      ) : (
        isSuper ? <MoreMenu label={idOf(r)} disabled={busy} items={[{ label: '기록 삭제', onClick: () => void remove(r), danger: true }]} /> : null
      )}
    </div>
  );
  const avatar = (r: AccessRequest) => (r.avatarUrl
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={r.avatarUrl} alt="" className="h-8 w-8 max-w-none shrink-0 rounded-full" />
    : <span className="block h-8 w-8 max-w-none shrink-0 rounded-full bg-muted" />);

  return (
    <>
      <PageHeader title="가입 요청" sub={`대기 ${count('PENDING')}건`} />
      <div className="flex flex-wrap items-center gap-2">
        <Tabs
          label="요청 상태"
          value={filter}
          onChange={setFilter}
          options={[...STATUS.map((s) => ({ ...s, count: count(s.value) })), { value: 'ALL', label: '전체', count: requests.length }]}
        />
        <SearchBox value={t.query} onChange={t.setQuery} placeholder="이름 · 이메일 검색" count={t.totalItems} className="w-full sm:ml-auto sm:w-72" />
      </div>

      {t.totalItems === 0 ? (
        <Empty text={t.query ? '검색 결과가 없습니다' : filter === 'PENDING' ? '대기 중인 요청이 없습니다' : '요청이 없습니다'}>
          {(t.query || (filter !== 'ALL' && requests.length > 0)) && (
            <button type="button" className="btn-ghost min-h-10" onClick={() => { t.setQuery(''); setFilter('ALL'); }}>전체 보기</button>
          )}
        </Empty>
      ) : (
        <>
          <div className={tableBox}>
            <table className={tableCls}>
              <thead>
                <tr>
                  <th className="w-14" />
                  <SortableHeader<AccessRequest> sortKey="name" currentSort={t.sort} onSort={t.toggleSort}>이름</SortableHeader>
                  <SortableHeader<AccessRequest> sortKey="email" currentSort={t.sort} onSort={t.toggleSort}>이메일</SortableHeader>
                  <SortableHeader<AccessRequest> sortKey="status" currentSort={t.sort} onSort={t.toggleSort}>상태</SortableHeader>
                  <SortableHeader<AccessRequest> sortKey="requestedAt" currentSort={t.sort} onSort={t.toggleSort}>요청일</SortableHeader>
                  <th />
                </tr>
              </thead>
              <tbody>
                {t.data.map((r) => (
                  <tr key={r.id}>
                    <td className="min-w-14">{avatar(r)}</td>
                    <td className="font-medium">
                      {r.name ?? '-'}
                      {r.username && <span className="ml-1 text-[11px] text-muted-foreground">(@{r.username})</span>}
                      {r.memberName && (
                        <div className="text-[11px] text-emerald-500">→ 회원 매핑: {r.memberName}</div>
                      )}
                    </td>
                    <td className="text-muted-foreground">{r.email ?? <span className="text-[11px]">일반 가입</span>}</td>
                    <td><Tag>{label(r.status)}</Tag></td>
                    <td className="tabular-nums text-muted-foreground">{fmtDateTime(r.requestedAt)}</td>
                    <td className="w-56">{actions(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className={listCls}>
            {t.data.map((r) => (
              <li key={r.id} className="flex items-center gap-2.5 px-3 py-2.5">
                {avatar(r)}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5"><span className="truncate font-medium">{r.name ?? '-'}</span>{r.username && <span className="text-[11px] text-muted-foreground">@{r.username}</span>}<Tag>{label(r.status)}</Tag></div>
                  <div className="truncate text-xs text-muted-foreground">{r.email ?? '일반 가입'}</div>
                  {r.memberName && <div className="text-[11px] text-emerald-500">→ 회원 매핑: {r.memberName}</div>}
                  <div className="text-xs tabular-nums text-muted-foreground">{fmtDateTime(r.requestedAt)}</div>
                </div>
                {actions(r)}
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
