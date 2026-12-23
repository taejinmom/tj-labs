'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ChevronDown, Minus, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { dateInput, fmtDate, won } from '@/lib/periods';
import { useTable } from '@/lib/use-table';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';
import { SearchBox } from '@/components/search-box';
import {
  Empty, MoreMenu, PageHeader, Stat, api, listCls, smBtn, tableBox, tableCls, useUrlState,
} from '@/components/ui/admin-kit';
import { useAsk } from '@/components/ui/ask-dialog';
import { ReadOnlyBadge, useCanWrite } from '@/components/perm-context';
import TxForm, { CATEGORY_LABELS, type TxDraft } from './tx-form';

export type Tx = {
  id: string; // "tx:1" | "fee:2" | "evt:3"
  source: 'transaction' | 'fee' | 'event';
  type: 'INCOME' | 'EXPENSE';
  category: string;
  amount: number;
  description: string | null;
  occurredAt: string;
  member: { id: number; name: string } | null;
  relatedTeam: string | null;
  txId: number | null;
  event: { id: number; name: string } | null;
  period: { year: number; quarter: number } | null;
};

export type Balance = { totalBalance: number };

type Row = Tx & { _date: string };

const monthLabel = (m: string) => `${m.slice(0, 4)}년 ${Number(m.slice(5))}월`;
const groupOf = (t: Tx) => (t.type === 'EXPENSE' ? 'EXPENSE' : t.source === 'fee' ? 'FEE' : t.source === 'event' ? 'EVENT' : 'MISC');
const sum = (list: Tx[]) => list.reduce((s, t) => s + t.amount, 0);

export default function LedgerClient({ balance, txs, members, events }: {
  balance: Balance;
  txs: Tx[];
  members: { id: number; name: string; left: boolean }[];
  events: { id: number; name: string; heldAt: string }[];
}) {
  const router = useRouter();
  const { ask, askUi } = useAsk();
  const [draft, setDraft] = useState<TxDraft | null>(null);
  const canWrite = useCanWrite(); // 읽기 권한이면 추가·수정·삭제를 숨긴다 (2026-12-23 박태진)
  const formBox = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useUrlState('kind', 'ALL', 'l');
  const [month, setMonth] = useUrlState('month', '', 'l');

  useEffect(() => { if (draft) formBox.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [draft]);

  const all: Row[] = useMemo(() => txs.map((t) => ({ ...t, _date: dateInput(t.occurredAt) })), [txs]);
  // 월별 합계 (최신 달이 위)
  const months = useMemo(() => {
    const map = new Map<string, { income: number; expense: number }>();
    for (const t of all) {
      const m = map.get(t._date.slice(0, 7)) ?? { income: 0, expense: 0 };
      if (t.type === 'INCOME') m.income += t.amount; else m.expense += t.amount;
      map.set(t._date.slice(0, 7), m);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [all]);

  const inMonth = month ? all.filter((t) => t._date.startsWith(month)) : all;
  const of = (k: string) => inMonth.filter((t) => groupOf(t) === k);
  const income = sum(inMonth.filter((t) => t.type === 'INCOME'));
  const expense = sum(of('EXPENSE'));

  const t = useTable<Row>(filter === 'ALL' ? inMonth : of(filter), {
    initialSort: { key: 'occurredAt', dir: 'desc' },
    urlKey: 'l',
    searchText: (r) => `${r.description ?? ''} ${r.member?.name ?? ''} ${r.relatedTeam ?? ''} ${r.event?.name ?? ''}`,
  });

  const edit = (r: Row) => setDraft({
    id: r.txId!, type: r.type, category: r.category, amount: r.amount, description: r.description ?? '',
    date: r._date, memberId: r.member?.id ?? null, eventId: r.event?.id ?? null,
  });
  const remove = async (r: Row) => {
    const ok = await ask({
      title: '이 거래를 지울까요?',
      body: `${fmtDate(r.occurredAt)} · ${r.description || CATEGORY_LABELS[r.category] || r.category} · ${r.type === 'INCOME' ? '+' : '-'}${won(r.amount)}`,
      ok: '삭제', danger: true,
    });
    if (ok === null) return;
    try {
      await api(`/api/lolbugi/transactions/${r.txId}`, 'DELETE');
      toast.success('거래를 지웠습니다');
      router.refresh();
    } catch (e) {
      toast.error('지우지 못했습니다', { description: (e as Error).message });
    }
  };

  const card = (key: string) => ({ active: filter === key, onClick: () => setFilter(filter === key ? 'ALL' : key) });
  const who = (r: Row) => r.member?.name ?? r.relatedTeam ?? null;
  const amountText = (r: Row) => `${r.type === 'INCOME' ? '+' : '-'}${won(r.amount)}`;
  // 회비·행사에서 자동으로 들어온 줄은 원래 화면에서 고친다
  const origin = (r: Row) => {
    if (r.source === 'fee' && r.period) {
      const q = new URLSearchParams({ year: String(r.period.year), quarter: String(r.period.quarter), f_q: r.member?.name ?? '' });
      return { href: `/lolbugi/admin/fees?${q}`, label: canWrite ? '회비에서 수정' : '회비에서 보기' };
    }
    return { href: `/lolbugi/admin/events/${r.event?.id ?? ''}`, label: canWrite ? '행사에서 수정' : '행사에서 보기' };
  };
  const actions = (r: Row) => (r.txId !== null ? canWrite && (
    <div className="flex justify-end gap-1.5">
      <button type="button" onClick={() => edit(r)} className={smBtn}>수정</button>
      <MoreMenu label={r.description ?? '거래'} items={[{ label: '삭제', onClick: () => void remove(r), danger: true }]} />
    </div>
  ) : (
    <Link href={origin(r).href} className={`${smBtn} text-muted-foreground`}>{origin(r).label}</Link>
  ));

  return (
    <main className="mx-auto max-w-5xl">
      <PageHeader title="장부">
        <ReadOnlyBadge />
        {canWrite && (
          <>
            <button type="button" onClick={() => setDraft({ type: 'INCOME' })} className="btn-ghost min-h-10"><Plus className="h-4 w-4" /> 수입 추가</button>
            <button type="button" onClick={() => setDraft({ type: 'EXPENSE' })} className="btn-primary min-h-10"><Minus className="h-4 w-4" /> 지출 추가</button>
          </>
        )}
      </PageHeader>

      <div className="rounded-md border border-border bg-card p-4">
        <div className="text-xs text-muted-foreground">남은 돈 (전체)</div>
        <div className="mt-1 text-3xl font-semibold tabular-nums">{won(balance.totalBalance)}</div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="월 선택" className="h-10 rounded-md border border-border bg-background px-3 text-sm md:h-9">
          <option value="">전체 기간</option>
          {month && !months.some(([m]) => m === month) && <option value={month}>{month}</option>}
          {months.map(([m]) => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </select>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-muted-foreground">
          <span>수입 <b className="font-semibold text-foreground">{won(income)}</b></span>
          <span>지출 <b className="font-semibold text-foreground">{won(expense)}</b></span>
          <span>남은 돈 <b className="font-semibold text-foreground">{won(income - expense)}</b></span>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="회비" value={won(sum(of('FEE')))} sub={`${of('FEE').length}건`} {...card('FEE')} />
        <Stat label="행사 참가비" value={won(sum(of('EVENT')))} sub={`${of('EVENT').length}건`} {...card('EVENT')} />
        <Stat label="기타 수입" value={won(sum(of('MISC')))} sub={`${of('MISC').length}건`} {...card('MISC')} />
        <Stat label="지출" value={won(expense)} sub={`${of('EXPENSE').length}건`} {...card('EXPENSE')} />
      </div>

      {months.length > 0 && (
        <details className="mt-2 rounded-md border border-border bg-card">
          <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between px-3 text-sm">월별 합계 <ChevronDown className="h-4 w-4 text-muted-foreground" /></summary>
          <table className={`${tableCls} border-t border-border [&_td]:!px-2 [&_th]:!px-2 sm:[&_td]:!px-3 sm:[&_th]:!px-3 tabular-nums`}>
            <thead><tr><th>월</th><th className="!text-right">수입</th><th className="!text-right">지출</th><th className="!text-right">남은 돈</th></tr></thead>
            <tbody>
              {months.map(([m, v]) => (
                <tr key={m}>
                  <td><button type="button" onClick={() => setMonth(m)} className="min-h-8 underline-offset-4 hover:underline">{m.replace('-', '.')}</button></td>
                  <td className="text-right">{won(v.income)}</td>
                  <td className="text-right">{won(v.expense)}</td>
                  <td className="text-right font-medium">{won(v.income - v.expense)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      <div ref={formBox}>
        {draft && canWrite && (
          <TxForm
            key={`${draft.id ?? 'new'}-${draft.type}`}
            draft={draft}
            members={members}
            events={events}
            onDone={(saved) => { setDraft(null); if (saved) router.refresh(); }}
          />
        )}
      </div>

      <div className="mt-4"><SearchBox value={t.query} onChange={t.setQuery} placeholder="내용 · 이름 검색" count={t.totalItems} className="w-full sm:w-72" /></div>

      {t.totalItems === 0 ? (
        <Empty text={t.query ? '검색 결과가 없습니다' : '거래가 없습니다'}>
          {txs.length === 0
            ? canWrite && <button type="button" className="btn-primary min-h-10" onClick={() => setDraft({ type: 'EXPENSE' })}>지출 추가</button>
            : <button type="button" className="btn-ghost min-h-10" onClick={() => { t.setQuery(''); setFilter('ALL'); setMonth(''); }}>전체 보기</button>}
        </Empty>
      ) : (
        <>
          <div className={tableBox}>
            <table className={tableCls}>
              <thead>
                <tr>
                  <SortableHeader<Row> sortKey="occurredAt" currentSort={t.sort} onSort={t.toggleSort}>날짜</SortableHeader>
                  <SortableHeader<Row> sortKey="category" currentSort={t.sort} onSort={t.toggleSort}>분류</SortableHeader>
                  <th>내용</th>
                  <th>이름</th>
                  <SortableHeader<Row> sortKey="amount" currentSort={t.sort} onSort={t.toggleSort} align="right">금액</SortableHeader>
                  <th />
                </tr>
              </thead>
              <tbody>
                {t.data.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap tabular-nums text-muted-foreground">{fmtDate(r.occurredAt)}</td>
                    <td className="whitespace-nowrap">{CATEGORY_LABELS[r.category] ?? r.category}</td>
                    <td className="break-words">
                      {r.description ?? '-'}
                      {r.source === 'transaction' && r.event && <span className="ml-1.5 text-xs text-muted-foreground">{r.event.name}</span>}
                    </td>
                    <td className="whitespace-nowrap">{who(r) ?? '-'}</td>
                    <td className={`whitespace-nowrap text-right tabular-nums ${r.type === 'INCOME' ? 'font-semibold' : 'text-muted-foreground'}`}>{amountText(r)}</td>
                    <td className="w-32 text-right">{actions(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className={listCls}>
            {t.data.map((r) => (
              <li key={r.id} className="px-3 py-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate font-medium">{r.description || (CATEGORY_LABELS[r.category] ?? r.category)}</span>
                  <span className={`shrink-0 tabular-nums ${r.type === 'INCOME' ? 'font-semibold' : 'text-muted-foreground'}`}>{amountText(r)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-xs tabular-nums text-muted-foreground">
                    {[fmtDate(r.occurredAt), CATEGORY_LABELS[r.category] ?? r.category, who(r)].filter(Boolean).join(' · ')}
                  </span>
                  {actions(r)}
                </div>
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
