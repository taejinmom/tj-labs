'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { SearchBox } from '@/components/search-box';
import { AmountInput, Field, api, cardBox, smBtn } from '@/components/ui/admin-kit';
import { matches } from '@/lib/search';
import { parseAmount } from '@/lib/periods';

/** 참석자 여러 명 한 번에 추가 */
export default function AddParticipants({ eventId, fee, members, onDone }: {
  eventId: number;
  fee: number | null;
  members: { id: number; name: string }[]; // 아직 참석자가 아닌 활동 회원
  onDone: (saved: boolean) => void;
}) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [amount, setAmount] = useState(fee?.toLocaleString('ko-KR') ?? '');
  const [team, setTeam] = useState('');
  // 신청만 한 사람이 걷은 돈에 잡히지 않도록 기본은 미납
  const [isPaid, setIsPaid] = useState(false);
  const [busy, setBusy] = useState(false);

  const list = members.filter((m) => matches(m.name, q));
  const allOn = list.length > 0 && list.every((m) => picked.has(m.id));
  const toggle = (ids: number[], on: boolean) => setPicked((prev) => {
    const next = new Set(prev);
    for (const id of ids) { if (on) next.add(id); else next.delete(id); }
    return next;
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = amount.trim() === '' ? 0 : parseAmount(amount);
    if (n === null) { toast.error('금액을 확인해 주세요', { description: '숫자로 입력해 주세요 (예: 15,000)' }); return; }
    setBusy(true);
    try {
      const r = await api<{ added: number; skipped: number }>(`/api/lolbugi/events/${eventId}/participations/bulk`, 'POST', {
        memberIds: [...picked], amount: n, status: isPaid ? 'PAID' : 'UNPAID', team: team.trim() || null,
      });
      toast.success(`참석자 ${r.added}명을 추가했습니다`, { description: r.skipped ? `${r.skipped}명은 이미 있거나 탈퇴해서 뺐습니다` : undefined });
      onDone(true);
    } catch (err) {
      toast.error('추가하지 못했습니다', { description: (err as Error).message });
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`mb-4 ${cardBox}`}>
      <h2 className="text-sm font-semibold">참석자 추가</h2>
      {members.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">추가할 회원이 없습니다</p> : (
        <>
          <div className="mt-3 flex items-center justify-between gap-2">
            <SearchBox value={q} onChange={setQ} className="flex-1" />
            <button type="button" onClick={() => toggle(list.map((m) => m.id), !allOn)} className={smBtn}>{allOn ? '모두 해제' : '모두 고르기'}</button>
          </div>
          <ul className="mt-2 grid max-h-60 grid-cols-2 gap-x-2 overflow-y-auto rounded-md border border-border p-1 sm:grid-cols-4">
            {list.length === 0 && <li className="col-span-full p-3 text-center text-sm text-muted-foreground">검색 결과가 없습니다</li>}
            {list.map((m) => (
              <li key={m.id}>
                <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded px-2 text-sm hover:bg-accent">
                  <input type="checkbox" className="h-4 w-4" checked={picked.has(m.id)} onChange={(e) => toggle([m.id], e.target.checked)} />
                  <span className="truncate">{m.name}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="금액 (원)"><AmountInput value={amount} onChange={setAmount} placeholder="0" /></Field>
            <Field label="팀 (선택)"><input value={team} onChange={(e) => setTeam(e.target.value)} className="form-input" /></Field>
            <label className="flex min-h-10 items-center gap-2 text-sm sm:self-end">
              <input type="checkbox" className="h-4 w-4" checked={isPaid} onChange={(e) => setIsPaid(e.target.checked)} /> 이미 냈음
            </label>
          </div>
        </>
      )}
      <div className="mt-4 flex gap-2">
        <button type="submit" disabled={busy || picked.size === 0} className="btn-primary min-h-10">{picked.size}명 추가</button>
        <button type="button" onClick={() => onDone(false)} className="btn-ghost min-h-10">취소</button>
      </div>
    </form>
  );
}
