'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { QUARTER_MONTHS, fmtDate, parseAmount, periodLabel, shiftPeriod, won, type Period } from '@/lib/periods';
import { useTable } from '@/lib/use-table';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';
import { SearchBox } from '@/components/search-box';
import {
  Empty, MoreMenu, PageHeader, Stat, Tag, api, listCls, smBtn, tableBox, tableCls, useUrlState,
} from '@/components/ui/admin-kit';
import { useAsk } from '@/components/ui/ask-dialog';
import { ReadOnlyBadge, useCanWrite } from '@/components/perm-context';

type Status = 'PAID' | 'UNPAID' | 'EXEMPT' | 'LEFT' | 'NONE'; // NONE = 기록 없는 미납
type Action = 'PAY' | 'AMOUNT' | 'UNPAID' | 'EXEMPT' | 'LEFT' | 'DELETE';

type Row = {
  memberId: number;
  name: string;
  joinedAt: string;
  memberStatus: string;
  status: Status;
  suggested: number; // 서버가 정한 이번 분기 금액
  cell: { id: number; amount: number; paidAt: string | null; note: string | null } | null;
};

export type FeesData = {
  period: Period;
  rows: Row[];
  summary: {
    quarterFee: number;
    monthlyRate: number;
    totalMembers: number;
    paidCount: number;
    paidAmount: number;
    unpaidCount: number;
    exemptCount: number;
    leftCount: number;
  };
};

type UndoItem = { memberId: number; before: unknown; afterUpdatedAt: string | null };

const RANK: Record<Status, number> = { UNPAID: 0, NONE: 0, PAID: 1, EXEMPT: 2, LEFT: 3 }; // 미납이 먼저
const isUnpaid = (s: Status) => s === 'UNPAID' || s === 'NONE';
const DONE_TEXT: Record<Action, string> = {
  PAY: '납부 기록', AMOUNT: '금액 수정', UNPAID: '미납으로 바꿈', EXEMPT: '면제 처리', LEFT: '나감 처리', DELETE: '기록 삭제',
};

type Shown = { status: Status; amount: number };
type TableRow = Row & { _shown: Shown; _statusRank: number; _amount: number };

export default function FeesClient({ data }: { data: FeesData }) {
  const router = useRouter();
  const params = useSearchParams();
  const { ask, askUi } = useAsk();
  const { period, rows, summary } = data;
  const [busy, setBusy] = useState(false);
  const canWrite = useCanWrite(); // 읽기 권한이면 납부·수정·고르기를 숨긴다 (2026-12-23 박태진)
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [filter, setFilterUrl] = useUrlState('status', 'ALL', 'f');
  // 방금 처리한 사람은 처리 전 상태로 자리를 지킨다 — 줄이 사라져 다음 사람 버튼을 잘못 누르지 않게
  const [held, setHeld] = useState<Map<number, Shown>>(new Map());
  const setFilter = (f: string) => { setHeld(new Map()); setFilterUrl(f); };

  const run = async (targets: Row[], action: Action, amount?: number) => {
    if (busy || targets.length === 0) return;
    setBusy(true);
    try {
      const { items } = await api<{ items: UndoItem[] }>(
        '/api/lolbugi/fees/change', 'POST', { ...period, memberIds: targets.map((r) => r.memberId), action, amount },
      );
      setHeld((prev) => {
        const next = new Map(prev);
        for (const r of targets) if (!next.has(r.memberId)) next.set(r.memberId, { status: r.status, amount: r.cell?.amount ?? 0 });
        return next;
      });
      setPicked(new Set());
      router.refresh();
      if (items.length === 0) { toast.info('바뀐 것이 없습니다'); return; }
      const who = targets.length === 1 ? targets[0].name : `${items.length}명`;
      toast.success(`${who} ${DONE_TEXT[action]}`, {
        duration: 10_000,
        action: { label: '실행취소', onClick: () => void undo(items, who) },
      });
    } catch (e) {
      toast.error('저장하지 못했습니다', { description: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const undo = async (items: UndoItem[], who: string) => {
    try {
      await api('/api/lolbugi/fees/undo', 'POST', { ...period, items });
      toast.success(`${who} 되돌림`);
    } catch (e) {
      toast.error('되돌리지 못했습니다', { description: (e as Error).message });
    }
    router.refresh();
  };

  const payOther = async (r: Row, action: 'PAY' | 'AMOUNT') => {
    const v = await ask({
      title: `${r.name} · ${periodLabel(period)}`,
      ok: action === 'PAY' ? '납부' : '저장',
      input: {
        label: '금액 (원)',
        kind: 'amount',
        initial: (action === 'AMOUNT' && r.cell ? r.cell.amount : r.suggested || summary.quarterFee).toLocaleString('ko-KR'),
      },
    });
    const n = v === null ? null : parseAmount(v);
    if (n) await run([r], action, n);
  };
  const pay = (r: Row) => (r.suggested > 0 ? run([r], 'PAY') : payOther(r, 'PAY'));

  // 금액이 지워지는 동작은 한 번 묻는다
  const change = async (r: Row, action: 'UNPAID' | 'EXEMPT' | 'LEFT' | 'DELETE') => {
    const amount = r.status === 'PAID' ? r.cell?.amount ?? 0 : 0;
    if (amount > 0 || action === 'LEFT' || action === 'DELETE') {
      const what = { UNPAID: '미납으로 바꿀까요?', EXEMPT: '면제로 바꿀까요?', LEFT: '나감으로 바꿀까요?', DELETE: '기록을 지울까요?' }[action];
      const ok = await ask({
        title: `${r.name} · ${what}`,
        body: amount > 0 ? `${periodLabel(period)} 납부 금액 ${won(amount)}이 장부에서 빠집니다.` : `${periodLabel(period)} 회비에만 적용됩니다.`,
        ok: action === 'DELETE' ? '삭제' : '바꾸기',
        danger: true,
      });
      if (ok === null) return;
    }
    await run([r], action);
  };

  const tableRows: TableRow[] = useMemo(() => rows.map((r) => {
    const shown = held.get(r.memberId) ?? { status: r.status, amount: r.cell?.amount ?? 0 };
    return { ...r, _shown: shown, _statusRank: RANK[shown.status] ?? 9, _amount: shown.amount };
  }).filter((r) => filter === 'ALL' || (filter === 'UNPAID' ? isUnpaid(r._shown.status) : r._shown.status === filter)),
  [rows, held, filter]);

  const t = useTable<TableRow>(tableRows, {
    initialSort: { key: '_statusRank', dir: 'asc' },
    urlKey: 'f',
    searchText: (r) => r.name,
  });
  const sortBy = (k: keyof TableRow) => { setHeld(new Map()); t.toggleSort(k); };

  // 검색으로 가려진 사람까지 납부되지 않게, 검색어가 바뀌면 고른 것을 푼다
  useEffect(() => { setPicked(new Set()); }, [t.query]);

  // 한 번에 납부 — 기준 금액이 있는 미납자만 고를 수 있다
  const canPick = (r: Row) => canWrite && isUnpaid(r.status) && r.suggested > 0;
  const pickedRows = rows.filter((r) => picked.has(r.memberId) && canPick(r));
  const pagePickable = t.data.filter(canPick);
  const allPicked = pagePickable.length > 0 && pagePickable.every((r) => picked.has(r.memberId));
  const toggle = (ids: number[], on: boolean) => setPicked((prev) => {
    const next = new Set(prev);
    for (const id of ids) { if (on) next.add(id); else next.delete(id); }
    return next;
  });

  const unpaidRows = rows.filter((r) => isUnpaid(r.status));
  const copyUnpaid = async () => {
    const text = [
      `${periodLabel(period)} 회비 미납 ${unpaidRows.length}명`,
      ...unpaidRows.map((r) => `${r.name} ${r.suggested > 0 ? `${r.suggested.toLocaleString('ko-KR')}원` : '(금액 확인)'}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`미납자 ${unpaidRows.length}명 복사됨`);
    } catch {
      await ask({ title: '아래 글을 복사해 주세요', body: text });
    }
  };

  const periodHref = (p: Period) => {
    const q = new URLSearchParams(params.toString());
    q.set('year', String(p.year));
    q.set('quarter', String(p.quarter));
    q.delete('f_page');
    return `/lolbugi/admin/fees?${q}`;
  };
  const prev = shiftPeriod(period, -1);
  const next = shiftPeriod(period, 1);
  const card = (key: string) => ({ active: filter === key, onClick: () => setFilter(filter === key ? 'ALL' : key) });

  const pickBox = (r: Row) => canPick(r) && (
    <input
      type="checkbox"
      className="h-5 w-5 align-middle md:h-4 md:w-4"
      aria-label={`${r.name} 고르기`}
      checked={picked.has(r.memberId)}
      onChange={(e) => toggle([r.memberId], e.target.checked)}
    />
  );
  const actions = (r: Row) => canWrite && (
    <div className="flex justify-end gap-1.5">
      {isUnpaid(r.status) && (
        <button type="button" disabled={busy} onClick={() => pay(r)} className={`${smBtn} border-foreground/60 font-semibold`}>
          납부{r.suggested > 0 && <span className="tabular-nums md:hidden">{won(r.suggested)}</span>}
        </button>
      )}
      {r.status === 'PAID' && <button type="button" disabled={busy} onClick={() => payOther(r, 'AMOUNT')} className={smBtn}>수정</button>}
      {(r.status === 'EXEMPT' || r.status === 'LEFT') && (
        <button type="button" disabled={busy} onClick={() => change(r, 'UNPAID')} className={smBtn}>{r.status === 'EXEMPT' ? '면제 해제' : '미납으로'}</button>
      )}
      <MoreMenu
        label={r.name}
        disabled={busy}
        items={[
          ...(r.status !== 'PAID' ? [{ label: '다른 금액으로 납부', onClick: () => void payOther(r, 'PAY') }] : []),
          ...(r.status === 'PAID' ? [{ label: '미납으로', onClick: () => void change(r, 'UNPAID') }] : []),
          ...(r.status !== 'EXEMPT' ? [{ label: '면제', onClick: () => void change(r, 'EXEMPT') }] : []),
          ...(r.status !== 'LEFT' ? [{ label: '나감', onClick: () => void change(r, 'LEFT') }] : []),
          ...(r.cell ? [{ label: '기록 삭제', onClick: () => void change(r, 'DELETE'), danger: true }] : []),
        ]}
      />
    </div>
  );

  return (
    <main className="mx-auto max-w-5xl">
      <PageHeader title="회비" sub={`분기 ${won(summary.quarterFee)} · 중간 가입 월 ${won(summary.monthlyRate)}`}>
        <ReadOnlyBadge />
        <button type="button" onClick={copyUnpaid} disabled={unpaidRows.length === 0} className="btn-ghost min-h-10 disabled:opacity-40">
          <Copy className="h-4 w-4" /> 미납자 명단 복사
        </button>
      </PageHeader>

      <div className="flex items-stretch gap-2">
        <Link href={periodHref(prev)} aria-label={`${periodLabel(prev)}로`} className={`${smBtn} !h-auto min-h-12`}>
          <ChevronLeft className="h-4 w-4" /><span className="hidden sm:inline">{periodLabel(prev)}</span>
        </Link>
        <div className="flex-1 rounded-md border border-border bg-card px-3 py-2 text-center">
          <div className="font-semibold">{periodLabel(period)}</div>
          <div className="text-xs text-muted-foreground">{QUARTER_MONTHS[period.quarter]}</div>
        </div>
        <Link href={periodHref(next)} aria-label={`${periodLabel(next)}로`} className={`${smBtn} !h-auto min-h-12`}>
          <span className="hidden sm:inline">{periodLabel(next)}</span><ChevronRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
        <Stat label="납부" value={`${summary.paidCount}명`} sub={won(summary.paidAmount)} tone="good" {...card('PAID')} />
        <Stat label="미납" value={`${summary.unpaidCount}명`} tone={summary.unpaidCount > 0 ? 'bad' : undefined} {...card('UNPAID')} />
        <Stat label="면제" value={`${summary.exemptCount}명`} {...card('EXEMPT')} />
        <Stat label="나감" value={`${summary.leftCount}명`} {...card('LEFT')} />
        <Stat label="전체" value={`${summary.totalMembers}명`} active={filter === 'ALL'} onClick={() => setFilter('ALL')} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <SearchBox value={t.query} onChange={t.setQuery} count={t.totalItems} className="w-full sm:w-72" />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {filter !== 'ALL' && held.size > 0 && (
            <button type="button" onClick={() => setHeld(new Map())} className={smBtn}>처리한 줄 정리</button>
          )}
          {pagePickable.length > 0 && (
            <button type="button" onClick={() => toggle(pagePickable.map((r) => r.memberId), !allPicked)} className={`${smBtn} md:hidden`}>
              {allPicked ? '모두 해제' : '미납 모두 고르기'}
            </button>
          )}
          {pickedRows.length > 0 && (
            <button type="button" disabled={busy} onClick={() => run(pickedRows, 'PAY')} className="btn-primary min-h-10">
              {pickedRows.length}명 납부 · {won(pickedRows.reduce((s, r) => s + r.suggested, 0))}
            </button>
          )}
        </div>
      </div>

      {t.totalItems === 0 ? (
        <Empty text={t.query ? '검색 결과가 없습니다' : rows.length === 0 ? '회원이 없습니다' : '해당하는 회원이 없습니다'}>
          {rows.length === 0
            ? canWrite && <Link href="/lolbugi/admin/members/new" className="btn-primary min-h-10">회원 추가</Link>
            : <button type="button" className="btn-ghost min-h-10" onClick={() => { t.setQuery(''); setFilter('ALL'); }}>전체 보기</button>}
        </Empty>
      ) : (
        <>
          <div className={tableBox}>
            <table className={tableCls}>
              <thead>
                <tr>
                  <th className="w-8">
                    {pagePickable.length > 0 && (
                      <input type="checkbox" className="h-4 w-4 align-middle" aria-label="이 쪽의 미납 모두 고르기" checked={allPicked}
                        onChange={(e) => toggle(pagePickable.map((r) => r.memberId), e.target.checked)} />
                    )}
                  </th>
                  <SortableHeader<TableRow> sortKey="name" currentSort={t.sort} onSort={sortBy}>회원</SortableHeader>
                  <SortableHeader<TableRow> sortKey="_statusRank" currentSort={t.sort} onSort={sortBy}>상태</SortableHeader>
                  <SortableHeader<TableRow> sortKey="_amount" currentSort={t.sort} onSort={sortBy}>금액</SortableHeader>
                  <th>납부일</th>
                  <SortableHeader<TableRow> sortKey="joinedAt" currentSort={t.sort} onSort={sortBy}>가입일</SortableHeader>
                  <th />
                </tr>
              </thead>
              <tbody>
                {t.data.map((r) => (
                  <tr key={r.memberId}>
                    <td>{pickBox(r)}</td>
                    <td className="font-medium">{r.name}{r.memberStatus === 'LEFT' && <span className="ml-1 text-xs font-normal text-muted-foreground">탈퇴</span>}</td>
                    <td><StatusTag status={r.status} /></td>
                    <td className="tabular-nums"><Amount r={r} /></td>
                    <td className="tabular-nums text-muted-foreground">{r.status === 'PAID' ? fmtDate(r.cell?.paidAt) : '-'}</td>
                    <td className="tabular-nums text-muted-foreground">{fmtDate(r.joinedAt)}</td>
                    <td className="w-40">{actions(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className={listCls}>
            {t.data.map((r) => (
              <li key={r.memberId} className="flex items-center gap-2 px-3 py-2">
                <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5">
                  <span className="flex w-5 shrink-0">{pickBox(r)}</span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate font-medium">{r.name}</span><StatusTag status={r.status} />
                    </span>
                    <span className="block truncate text-xs tabular-nums text-muted-foreground">
                      {r.status === 'PAID' ? <>{won(r.cell?.amount ?? 0)} · {fmtDate(r.cell?.paidAt)}</> : <>가입 {fmtDate(r.joinedAt)}</>}
                    </span>
                  </span>
                </label>
                {actions(r)}
              </li>
            ))}
          </ul>
          <DataTableFooter {...t} />
        </>
      )}
      {askUi}
    </main>
  );
}

function Amount({ r }: { r: Row }) {
  if (r.status === 'PAID') return <>{won(r.cell?.amount ?? 0)}</>;
  if (isUnpaid(r.status) && r.suggested > 0) return <span className="text-muted-foreground">{won(r.suggested)}</span>;
  return <span className="text-muted-foreground">-</span>;
}

function StatusTag({ status }: { status: Status }) {
  if (status === 'PAID') return <Tag tone="good">납부</Tag>;
  if (status === 'EXEMPT') return <Tag>면제</Tag>;
  if (status === 'LEFT') return <Tag>나감</Tag>;
  return <Tag tone="bad">미납</Tag>;
}
