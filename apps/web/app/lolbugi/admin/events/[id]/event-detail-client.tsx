'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useTable } from '@/lib/use-table';
import { dateInput, fmtDate, parseAmount, won } from '@/lib/periods';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';
import { SearchBox } from '@/components/search-box';
import {
  AmountInput, Empty, MoreMenu, PageHeader, Stat, api, listCls, smBtn, tableBox, tableCls,
} from '@/components/ui/admin-kit';
import { useAsk } from '@/components/ui/ask-dialog';
import { ReadOnlyBadge, useCanWrite } from '@/components/perm-context';
import EventForm, { typeLabel } from '../event-form';
import TxForm, { type TxDraft } from '../../ledger/tx-form';
import AddParticipants from './add-participants';

type Participation = {
  id: number;
  memberId: number;
  team: string | null;
  amount: number;
  status: string;
  paidAt: string | null;
  member: { id: number; name: string };
};

type Expense = { id: number; category: string; amount: number; description: string | null; occurredAt: string; memberId: number | null };

export type EventDetail = {
  id: number;
  name: string;
  type: string;
  heldAt: string;
  feePerPerson: number | null;
  description: string | null;
  participations: Participation[];
  transactions: Expense[];
};

type Row = Participation & { _memberName: string };
type Open = 'edit' | 'add' | TxDraft | null;

export default function EventDetailClient({ event, members, returnUrl }: {
  event: EventDetail;
  members: { id: number; name: string }[]; // 활동 회원만
  returnUrl: string;
}) {
  const router = useRouter();
  const { ask, askUi } = useAsk();
  const [open, setOpen] = useState<Open>(null); // 펼친 입력 화면
  const canWrite = useCanWrite(); // 읽기 권한이면 칸은 글자로만, 수정·삭제·납부 버튼은 숨긴다 (2026-12-23 박태진)
  const base = `/api/lolbugi/events/${event.id}`;

  const rows: Row[] = useMemo(
    () => event.participations.map((p) => ({ ...p, _memberName: p.member.name })),
    [event.participations],
  );
  const t = useTable<Row>(rows, {
    initialSort: { key: '_memberName', dir: 'asc' },
    urlKey: 'p',
    searchText: (p) => `${p.member.name} ${p.team ?? ''}`,
  });

  const paid = event.participations.filter((p) => p.status === 'PAID');
  const got = paid.reduce((s, p) => s + p.amount, 0);
  const spent = event.transactions.reduce((s, x) => s + x.amount, 0);
  const total = event.participations.length;

  // 저장하고 화면을 새로 읽는다. 실패하면 알린다
  const save = async (fn: () => Promise<unknown>, fail: string): Promise<boolean> => {
    try {
      await fn();
      router.refresh();
      return true;
    } catch (e) {
      toast.error(fail, { description: (e as Error).message });
      return false;
    }
  };
  const patch = (p: Participation, body: unknown) =>
    save(() => api(`${base}/participations/${p.id}`, 'PATCH', body), '저장하지 못했습니다');

  const togglePaid = async (p: Participation) => {
    const toPaid = p.status !== 'PAID';
    if (!(await patch(p, { status: toPaid ? 'PAID' : 'UNPAID' }))) return;
    toast.success(`${p.member.name} ${toPaid ? '납부 기록' : '미납으로 바꿈'}`, {
      duration: 10_000,
      action: { label: '실행취소', onClick: () => void patch(p, toPaid ? { status: 'UNPAID' } : { status: 'PAID', paidAt: p.paidAt }) },
    });
  };
  const removeParticipant = async (p: Participation) => {
    const ok = await ask({
      title: `${p.member.name}님을 참석자에서 뺄까요?`,
      body: p.status === 'PAID' ? `낸 돈 ${won(p.amount)}도 장부에서 빠집니다.` : undefined,
      ok: '빼기', danger: true,
    });
    if (ok !== null) await save(() => api(`${base}/participations/${p.id}`, 'DELETE'), '빼지 못했습니다');
  };
  const removeExpense = async (x: Expense) => {
    const ok = await ask({ title: '이 지출을 지울까요?', body: `${x.description ?? '지출'} · ${won(x.amount)}\n장부에서도 지워집니다.`, ok: '삭제', danger: true });
    if (ok !== null) await save(() => api(`/api/lolbugi/transactions/${x.id}`, 'DELETE'), '지우지 못했습니다');
  };
  const removeEvent = async () => {
    const ok = await ask({
      title: `'${event.name}' 행사를 삭제할까요?`,
      body: `참석자 기록 ${total}건이 함께 지워집니다.${spent > 0 ? ' 지출은 장부에 남습니다.' : ''}`,
      ok: '삭제', danger: true,
    });
    if (ok === null) return;
    try {
      await api(base, 'DELETE');
      toast.success('행사를 삭제했습니다');
      router.push(returnUrl);
      router.refresh();
    } catch (e) {
      toast.error('삭제하지 못했습니다', { description: (e as Error).message });
    }
  };

  const payBtn = (p: Participation) => (!canWrite ? (
    p.status === 'PAID'
      ? <span className="text-sm text-emerald-700 dark:text-emerald-400">납부</span>
      : <span className="text-sm text-destructive">미납</span>
  ) : (
    <button
      type="button"
      onClick={() => togglePaid(p)}
      aria-label={`${p.member.name} ${p.status === 'PAID' ? '미납으로 바꾸기' : '납부로 바꾸기'}`}
      className={`${smBtn} ${p.status === 'PAID'
        ? 'border-emerald-600/40 text-emerald-700 dark:border-emerald-400/40 dark:text-emerald-400'
        : 'border-destructive/50 text-destructive'}`}
    >
      {p.status === 'PAID' ? '납부' : '미납'}
    </button>
  ));
  const more = (p: Participation) => canWrite && (
    <MoreMenu label={p.member.name} items={[{ label: '참석자에서 빼기', onClick: () => void removeParticipant(p), danger: true }]} />
  );
  const teamInput = (p: Participation) => (!canWrite ? <span className="text-sm">{p.team ?? '-'}</span> : (
    <input
      key={`t${p.team}`}
      defaultValue={p.team ?? ''}
      placeholder="팀"
      aria-label={`${p.member.name} 팀`}
      onBlur={(e) => { const v = e.target.value.trim(); if (v !== (p.team ?? '')) void patch(p, { team: v || null }); }}
      className="h-10 w-full min-w-0 rounded border border-border bg-background px-2 text-sm md:h-8 md:w-28"
    />
  ));
  const amountInput = (p: Participation) => (!canWrite ? <span className="text-sm tabular-nums">{won(p.amount)}</span> : (
    <RowAmount key={`a${p.amount}`} label={`${p.member.name} 금액`} amount={p.amount} onSave={(n) => patch(p, { amount: n })} />
  ));

  return (
    <>
      <PageHeader
        title={event.name}
        sub={[typeLabel(event.type), fmtDate(event.heldAt), event.feePerPerson != null && `1인당 ${won(event.feePerPerson)}`].filter(Boolean).join(' · ')}
      >
        <ReadOnlyBadge />
        {canWrite && (
          <>
            <button type="button" onClick={() => setOpen(open === 'edit' ? null : 'edit')} className="btn-ghost min-h-10">행사 수정</button>
            <button type="button" onClick={() => setOpen(open === 'add' ? null : 'add')} className="btn-primary min-h-10"><Plus className="h-4 w-4" /> 참석자 추가</button>
            <MoreMenu label="행사" items={[{ label: '행사 삭제', onClick: () => void removeEvent(), danger: true }]} />
          </>
        )}
      </PageHeader>
      {event.description && <p className="-mt-2 mb-4 whitespace-pre-line text-sm">{event.description}</p>}

      {open === 'edit' && canWrite && (
        <div className="mb-4">
          <EventForm
            event={event}
            people={{ paid: paid.length, unpaid: total - paid.length }}
            onSaved={() => { setOpen(null); router.refresh(); }}
            onCancel={() => setOpen(null)}
          />
        </div>
      )}
      {open === 'add' && canWrite && (
        <AddParticipants
          eventId={event.id}
          fee={event.feePerPerson}
          members={members.filter((m) => !event.participations.some((p) => p.memberId === m.id))}
          onDone={(saved) => { setOpen(null); if (saved) router.refresh(); }}
        />
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="납부" value={`${paid.length}/${total}명`} />
        <Stat label="걷은 돈" value={won(got)} />
        <Stat label="쓴 돈" value={won(spent)} />
        <Stat label="남은 돈" value={won(got - spent)} tone={got - spent < 0 ? 'bad' : undefined} />
      </div>

      <section className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">참석자</h2>
          {total > 0 && <SearchBox value={t.query} onChange={t.setQuery} count={t.totalItems} className="w-full sm:w-72" />}
        </div>
        {t.totalItems === 0 ? (
          <Empty text={t.query ? '검색 결과가 없습니다' : '참석자가 없습니다'}>
            {t.query
              ? <button type="button" className="btn-ghost min-h-10" onClick={() => t.setQuery('')}>전체 보기</button>
              : canWrite && <button type="button" className="btn-primary min-h-10" onClick={() => setOpen('add')}>참석자 추가</button>}
          </Empty>
        ) : (
          <>
            <div className={tableBox}>
              <table className={tableCls}>
                <thead>
                  <tr>
                    <SortableHeader<Row> sortKey="_memberName" currentSort={t.sort} onSort={t.toggleSort}>이름</SortableHeader>
                    <SortableHeader<Row> sortKey="team" currentSort={t.sort} onSort={t.toggleSort}>팀</SortableHeader>
                    <SortableHeader<Row> sortKey="amount" currentSort={t.sort} onSort={t.toggleSort}>금액</SortableHeader>
                    <th>납부</th>
                    <SortableHeader<Row> sortKey="paidAt" currentSort={t.sort} onSort={t.toggleSort}>납부일</SortableHeader>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {t.data.map((p) => (
                    <tr key={p.id}>
                      <td className="font-medium">{p.member.name}</td>
                      <td>{teamInput(p)}</td>
                      <td>{amountInput(p)}</td>
                      <td>{payBtn(p)}</td>
                      <td className="tabular-nums text-muted-foreground">{fmtDate(p.paidAt)}</td>
                      <td className="w-16 text-right">{more(p)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className={listCls}>
              {t.data.map((p) => (
                <li key={p.id} className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium">{p.member.name}</span>
                    {payBtn(p)}{more(p)}
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <div>{teamInput(p)}</div><div>{amountInput(p)}</div>
                  </div>
                </li>
              ))}
            </ul>
            <DataTableFooter {...t} />
          </>
        )}
      </section>

      <section className="mt-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">쓴 돈</h2>
          {canWrite && <button type="button" onClick={() => setOpen({ type: 'EXPENSE', eventId: event.id })} className={smBtn}><Plus className="h-4 w-4" /> 지출 추가</button>}
        </div>
        {open && typeof open === 'object' && canWrite && (
          <TxForm
            key={open.id ?? 'new'}
            draft={open}
            fixedEvent
            onDone={(saved) => { setOpen(null); if (saved) router.refresh(); }}
          />
        )}
        {event.transactions.length === 0 ? (
          <p className="mt-3 rounded-md border border-border px-3 py-4 text-center text-sm text-muted-foreground">기록 없음</p>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-card">
            {event.transactions.map((x) => (
              <li key={x.id} className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{x.description || '지출'}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{fmtDate(x.occurredAt)}</span>
                </span>
                <span className="tabular-nums">{won(x.amount)}</span>
                {canWrite && (<>
                <button
                  type="button"
                  className={smBtn}
                  onClick={() => setOpen({
                    id: x.id, type: 'EXPENSE', category: x.category, amount: x.amount, description: x.description ?? '',
                    date: dateInput(x.occurredAt), memberId: x.memberId, eventId: event.id,
                  })}
                >
                  수정
                </button>
                <MoreMenu label={x.description ?? '지출'} items={[{ label: '삭제', onClick: () => void removeExpense(x), danger: true }]} />
                </>)}
              </li>
            ))}
          </ul>
        )}
      </section>
      {askUi}
    </>
  );
}

/** 목록 안 금액 칸 — 벗어날 때 저장, 잘못 쓰면 알리고 원래 값으로 */
function RowAmount({ label, amount, onSave }: { label: string; amount: number; onSave: (n: number) => Promise<boolean> }) {
  const shown = amount.toLocaleString('ko-KR');
  const [v, setV] = useState(shown);
  return (
    <AmountInput
      value={v}
      onChange={setV}
      aria-label={label}
      className="h-10 w-full rounded border border-border bg-background px-2 text-sm md:h-8 md:w-28"
      onCommit={async (raw) => {
        const n = parseAmount(raw);
        if (n === amount) return;
        if (n === null) {
          toast.error('금액을 확인해 주세요', { description: '숫자로 입력해 주세요 (예: 15,000). 저장하지 않았습니다' });
          setV(shown);
        } else if (!(await onSave(n))) setV(shown);
      }}
    />
  );
}
