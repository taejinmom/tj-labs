'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useTable } from '@/lib/use-table';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';

type Participation = {
  id: number;
  memberId: number;
  team: string | null;
  amount: number;
  status: string;
  paidAt: string | null;
  note: string | null;
  member: { id: number; name: string };
};

type Event = {
  id: number;
  name: string;
  type: string;
  heldAt: string;
  feePerPerson: number | null;
  totalFee: number | null;
  description: string | null;
  participations: Participation[];
};

type MemberLite = { id: number; name: string };

const TYPE_LABEL: Record<string, string> = {
  TOURNAMENT: '토너먼트',
  SCRIM_LEAGUE: '내전 리그',
  ETC: '기타',
};

type Row = Participation & { _memberName: string };

export default function EventDetailClient({
  event: initialEvent,
  members,
  returnUrl,
}: {
  event: Event;
  members: MemberLite[];
  returnUrl: string;
}) {
  const router = useRouter();
  const [event, setEvent] = useState<Event>(initialEvent);
  const [adding, setAdding] = useState(false);

  const [newMemberId, setNewMemberId] = useState<string>('');
  const [newAmount, setNewAmount] = useState<string>(
    event.feePerPerson != null ? String(event.feePerPerson) : '',
  );
  const [newTeam, setNewTeam] = useState<string>('');
  // 참가 신청만 한 사람이 수금액에 잡히지 않도록 기본은 미납
  const [newPaid, setNewPaid] = useState(false);
  const [addMessage, setAddMessage] = useState<string | null>(null);

  const alreadyParticipating = new Set(event.participations.map((p) => p.memberId));
  const availableMembers = members.filter((m) => !alreadyParticipating.has(m.id));

  const rows: Row[] = useMemo(
    () => event.participations.map((p) => ({ ...p, _memberName: p.member.name })),
    [event.participations],
  );

  const {
    data, page, setPage, pageSize, setPageSize, sort, toggleSort, totalPages, totalItems,
  } = useTable<Row>(rows, { initialSort: { key: '_memberName', dir: 'asc' }, initialPageSize: 20 });

  const refresh = async () => {
    const res = await fetch(`/api/lolbugi/events/${event.id}`);
    if (res.ok) setEvent(await res.json());
    router.refresh();
  };

  const handleAddParticipation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberId) return;
    setAdding(true);
    setAddMessage(null);
    try {
      const payload: Record<string, unknown> = {
        memberId: parseInt(newMemberId, 10),
        amount: newAmount === '' ? 0 : parseInt(newAmount, 10),
        status: newPaid ? 'PAID' : 'UNPAID',
      };
      if (newTeam) payload.team = newTeam;

      const res = await fetch(`/api/lolbugi/events/${event.id}/participations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(Array.isArray(data.message) ? data.message.join(', ') : data.message || res.statusText);
      }
      setNewMemberId('');
      setNewAmount(event.feePerPerson != null ? String(event.feePerPerson) : '');
      setNewTeam('');
      setNewPaid(false);
      await refresh();
    } catch (err) {
      setAddMessage(`에러: ${(err as Error).message}`);
    } finally {
      setAdding(false);
    }
  };

  // 참가자 변경 공통 — 실패하면 조용히 넘어가지 않고 알린다
  const patchParticipation = async (p: Participation, init: RequestInit, failMsg: string) => {
    const res = await fetch(`/api/lolbugi/events/${event.id}/participations/${p.id}`, {
      headers: { 'Content-Type': 'application/json' },
      ...init,
    });
    if (res.ok) await refresh();
    else toast.error(failMsg, { description: `${res.status} ${res.statusText}` });
  };

  const handleToggleStatus = (p: Participation) =>
    patchParticipation(
      p,
      { method: 'PATCH', body: JSON.stringify({ status: p.status === 'PAID' ? 'UNPAID' : 'PAID' }) },
      '납부 상태 변경 실패',
    );

  const handleUpdateAmount = (p: Participation, amount: number) =>
    patchParticipation(p, { method: 'PATCH', body: JSON.stringify({ amount }) }, '금액 변경 실패');

  const handleUpdateTeam = (p: Participation, team: string) =>
    patchParticipation(p, { method: 'PATCH', body: JSON.stringify({ team: team || null }) }, '팀 변경 실패');

  const handleRemoveParticipation = async (p: Participation) => {
    if (!confirm(`${p.member.name} 님을 참가자에서 제외하시겠어요?`)) return;
    await patchParticipation(p, { method: 'DELETE' }, '참가자 제외 실패');
  };

  const handleDeleteEvent = async () => {
    if (!confirm(`정말 "${event.name}" 이벤트를 삭제하시겠어요? 참가자 기록도 모두 삭제됩니다.`)) return;
    const res = await fetch(`/api/lolbugi/events/${event.id}`, { method: 'DELETE' });
    if (res.ok || res.status === 204) {
      router.push(returnUrl);
      router.refresh();
    } else {
      const d = await res.json().catch(() => null);
      toast.error('이벤트 삭제 실패', { description: d?.message || `${res.status}` });
    }
  };

  const total = event.participations.length;
  const paid = event.participations.filter((p) => p.status === 'PAID').length;
  const paidAmount = event.participations.reduce((s, p) => (p.status === 'PAID' ? s + p.amount : s), 0);

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{event.name}</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            {TYPE_LABEL[event.type] ?? event.type} · {new Date(event.heldAt).toLocaleDateString('ko-KR')}
            {event.feePerPerson != null && ` · 1인당 ₩${event.feePerPerson.toLocaleString()}`}
            {event.totalFee != null && ` · 총액 ₩${event.totalFee.toLocaleString()}`}
          </p>
          {event.description && <p className="mt-1 text-sm">{event.description}</p>}
        </div>
        <button
          type="button"
          onClick={handleDeleteEvent}
          className="inline-flex items-center gap-1 rounded-md border border-destructive/60 bg-destructive/10 px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/20"
        >
          <Trash2 className="h-3.5 w-3.5" /> 이벤트 삭제
        </button>
      </div>

      {/* 요약 */}
      <div className="mt-4 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        <SummaryCard label="참가자" value={`${total}명`} color="text-sky-400" />
        <SummaryCard label="납부 완료" value={`${paid}/${total}`} color="text-emerald-400" />
        <SummaryCard label="수금액" value={`₩${paidAmount.toLocaleString()}`} color="text-emerald-400" />
      </div>

      {/* 참가자 추가 */}
      <div className="mt-6 rounded-md border border-border bg-card p-4">
        <h2 className="mt-0 text-sm font-semibold">참가자 추가</h2>
        {availableMembers.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">추가 가능한 회원이 없습니다.</p>
        ) : (
          <form onSubmit={handleAddParticipation} className="mt-3 flex flex-wrap items-end gap-2">
            <label className="flex flex-1 flex-col gap-1" style={{ minWidth: 150 }}>
              <span className="text-xs text-muted-foreground">회원</span>
              <select
                value={newMemberId}
                onChange={(e) => setNewMemberId(e.target.value)}
                required
                className="rounded-md border border-border bg-background px-2.5 py-1.5 text-sm"
              >
                <option value="">선택</option>
                {availableMembers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1" style={{ flex: '0 0 120px' }}>
              <span className="text-xs text-muted-foreground">금액</span>
              <input
                type="number"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
                placeholder="0"
                className="rounded-md border border-border bg-background px-2.5 py-1.5 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1" style={{ flex: '0 0 120px' }}>
              <span className="text-xs text-muted-foreground">팀 (선택)</span>
              <input
                type="text"
                value={newTeam}
                onChange={(e) => setNewTeam(e.target.value)}
                placeholder="재홍팀 등"
                className="rounded-md border border-border bg-background px-2.5 py-1.5 text-sm"
              />
            </label>
            <label className="flex items-center gap-1.5 self-end pb-2 text-xs">
              <input type="checkbox" checked={newPaid} onChange={(e) => setNewPaid(e.target.checked)} />
              이미 냈음
            </label>
            <button type="submit" disabled={adding} className="btn-primary">
              {adding ? '추가 중...' : '+ 추가'}
            </button>
          </form>
        )}
        {addMessage && <p className="mt-2 text-xs text-destructive">{addMessage}</p>}
      </div>

      {/* 참가자 목록 */}
      {totalItems > 0 && (
        <>
          <div className="mt-4 overflow-x-auto rounded-md border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/30 text-xs uppercase text-muted-foreground">
                <tr>
                  <SortableHeader<Row> sortKey="_memberName" currentSort={sort} onSort={toggleSort}>회원</SortableHeader>
                  <SortableHeader<Row> sortKey="team" currentSort={sort} onSort={toggleSort}>팀</SortableHeader>
                  <SortableHeader<Row> sortKey="amount" currentSort={sort} onSort={toggleSort}>금액</SortableHeader>
                  <SortableHeader<Row> sortKey="status" currentSort={sort} onSort={toggleSort}>상태</SortableHeader>
                  <SortableHeader<Row> sortKey="paidAt" currentSort={sort} onSort={toggleSort}>납부일</SortableHeader>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.map((p) => (
                  <tr key={p.id} className="border-t border-border hover:bg-muted/20">
                    <td className="px-3 py-2 font-medium">{p.member.name}</td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        defaultValue={p.team ?? ''}
                        onBlur={(e) => {
                          if (e.target.value !== (p.team ?? '')) handleUpdateTeam(p, e.target.value);
                        }}
                        className="w-24 rounded border border-border bg-background px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        defaultValue={p.amount}
                        onBlur={(e) => {
                          const n = parseInt(e.target.value, 10);
                          if (!isNaN(n) && n !== p.amount) handleUpdateAmount(p, n);
                        }}
                        className="w-24 rounded border border-border bg-background px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(p)}
                        className={
                          p.status === 'PAID'
                            ? 'inline-flex rounded border border-emerald-400/60 bg-emerald-400/15 px-2 py-0.5 text-xs font-semibold text-emerald-400 hover:bg-emerald-400/25'
                            : 'inline-flex rounded border border-destructive/60 bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive hover:bg-destructive/20'
                        }
                      >
                        {p.status === 'PAID' ? '납부' : '미납'}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {p.paidAt ? new Date(p.paidAt).toLocaleDateString('ko-KR') : '-'}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveParticipation(p)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded border border-border text-muted-foreground hover:border-destructive/60 hover:bg-destructive/10 hover:text-destructive"
                        title="제외"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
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
        </>
      )}
    </>
  );
}

function SummaryCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="rounded-md border border-border bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 text-xl font-bold ${color}`}>{value}</div>
    </div>
  );
}
