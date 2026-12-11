'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { AmountInput, Field, api, cardBox } from '@/components/ui/admin-kit';
import { dateInput, parseAmount, today } from '@/lib/periods';

const TYPES = [
  { value: 'TOURNAMENT', label: '토너먼트' },
  { value: 'SCRIM_LEAGUE', label: '내전 리그' },
  { value: 'ETC', label: '기타' },
];
export const typeLabel = (type: string) => TYPES.find((t) => t.value === type)?.label ?? type;

type EventInfo = { id: number; name: string; type: string; heldAt: string; feePerPerson: number | null; description: string | null };

/** 행사 추가·수정. event 가 없으면 추가 */
export default function EventForm({ event, people = { paid: 0, unpaid: 0 }, onSaved, onCancel }: {
  event?: EventInfo;
  people?: { paid: number; unpaid: number }; // 등록된 참석자 수
  onSaved: (id: number) => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState({
    name: event?.name ?? '',
    type: event?.type ?? 'TOURNAMENT',
    heldAt: event ? dateInput(event.heldAt) : today(),
    fee: event?.feePerPerson?.toLocaleString('ko-KR') ?? '',
    description: event?.description ?? '',
  });
  const [applyToUnpaid, setApplyToUnpaid] = useState(true);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof f>) => setF((p) => ({ ...p, ...patch }));

  const fee = f.fee.trim() === '' ? null : parseAmount(f.fee);
  const badFee = f.fee.trim() !== '' && fee === null;
  const feeChanged = !!event && !badFee && fee !== event.feePerPerson;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.name.trim()) { toast.error('행사 이름을 입력해 주세요'); return; }
    if (badFee) { toast.error('금액을 확인해 주세요', { description: '숫자로 입력해 주세요 (예: 15,000)' }); return; }
    setBusy(true);
    try {
      const saved = await api<{ id: number }>(event ? `/api/lolbugi/events/${event.id}` : '/api/lolbugi/events', event ? 'PATCH' : 'POST', {
        name: f.name.trim(),
        type: f.type,
        feePerPerson: fee,
        description: f.description.trim() || null,
        ...(event && f.heldAt === dateInput(event.heldAt) ? {} : { heldAt: f.heldAt }),
        ...(feeChanged && people.unpaid > 0 ? { applyFeeToUnpaid: applyToUnpaid } : {}),
      });
      toast.success(event ? '행사 정보를 저장했습니다' : `${f.name.trim()} 추가됨`, {
        description: feeChanged && people.paid > 0 ? `이미 낸 ${people.paid}명의 금액은 그대로입니다` : undefined,
      });
      onSaved(saved.id);
    } catch (err) {
      toast.error('저장하지 못했습니다', { description: (err as Error).message });
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={cardBox}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="이름 *"><input required value={f.name} onChange={(e) => set({ name: e.target.value })} className="form-input" /></Field>
        <Field label="종류">
          <select value={f.type} onChange={(e) => set({ type: e.target.value })} className="form-input">
            {TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
        <Field label="날짜 *"><input type="date" required value={f.heldAt} onChange={(e) => set({ heldAt: e.target.value })} className="form-input" /></Field>
        <Field label="1인당 금액 (원)"><AmountInput value={f.fee} onChange={(v) => set({ fee: v })} /></Field>
        <Field label="메모" className="sm:col-span-2">
          <textarea value={f.description} onChange={(e) => set({ description: e.target.value })} rows={2} className="form-input" />
        </Field>
      </div>
      {feeChanged && people.paid + people.unpaid > 0 && (
        <div className="mt-3 text-sm text-muted-foreground">
          {people.paid > 0 && <p>이미 낸 {people.paid}명의 금액은 바뀌지 않습니다.</p>}
          {people.unpaid > 0 && (
            <label className="flex min-h-10 items-center gap-2">
              <input type="checkbox" className="h-4 w-4" checked={applyToUnpaid} onChange={(e) => setApplyToUnpaid(e.target.checked)} />
              아직 안 낸 사람은 새 금액으로 바꾸기 (금액을 따로 정한 사람 제외)
            </label>
          )}
        </div>
      )}
      <div className="mt-4 flex gap-2">
        <button type="submit" disabled={busy} className="btn-primary min-h-10">{busy ? '저장 중...' : event ? '저장' : '행사 추가'}</button>
        <button type="button" onClick={onCancel} className="btn-ghost min-h-10">취소</button>
      </div>
    </form>
  );
}
