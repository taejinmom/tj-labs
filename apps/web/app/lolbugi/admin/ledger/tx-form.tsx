'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import SearchSelect from '@/app/scrim/search-select';
import { AmountInput, Field, api, cardBox } from '@/components/ui/admin-kit';
import { fmtDate, parseAmount, today } from '@/lib/periods';

// 수입·지출 추가/수정 — 장부와 행사 상세가 같이 쓴다

export const CATEGORY_LABELS: Record<string, string> = {
  REFUND: '환급',
  EVENT_COST: '행사 운영비',
  MISC: '기타',
  OTHER_INCOME: '기타 수입',
  FEE_INCOME: '회비',
  EVENT_INCOME: '행사 참가비',
};
const CATEGORIES = { EXPENSE: ['MISC', 'EVENT_COST', 'REFUND'], INCOME: ['OTHER_INCOME', 'MISC'] };

export type TxDraft = {
  id?: number; // 있으면 수정
  type: 'INCOME' | 'EXPENSE';
  category?: string;
  amount?: number;
  description?: string;
  date?: string;
  memberId?: number | null;
  eventId?: number | null;
};

export default function TxForm({ draft, members = [], events = [], fixedEvent = false, onDone }: {
  draft: TxDraft;
  members?: { id: number; name: string; left: boolean }[];
  events?: { id: number; name: string; heldAt: string }[];
  fixedEvent?: boolean; // 행사 상세에서 쓸 때 — 행사 고르는 칸을 숨긴다
  onDone: (saved: boolean) => void;
}) {
  const { id, type } = draft;
  const cats = CATEGORIES[type];
  const [f, setF] = useState({
    category: draft.category ?? (fixedEvent ? 'EVENT_COST' : cats[0]),
    amount: draft.amount?.toLocaleString('ko-KR') ?? '',
    description: draft.description ?? '',
    date: draft.date ?? today(),
    memberId: draft.memberId ? String(draft.memberId) : '',
    eventId: draft.eventId ? String(draft.eventId) : '',
  });
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof f>) => setF((p) => ({ ...p, ...patch }));
  const kind = type === 'INCOME' ? '수입' : '지출';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseAmount(f.amount);
    if (!amount) { toast.error('금액을 확인해 주세요', { description: '1원 이상 숫자로 입력해 주세요 (예: 5,000)' }); return; }
    setBusy(true);
    try {
      const body = {
        type,
        category: f.category,
        amount,
        description: f.description.trim() || null,
        memberId: f.memberId ? Number(f.memberId) : null,
        eventId: type === 'EXPENSE' && f.eventId ? Number(f.eventId) : null,
        // 날짜를 안 바꿨으면 저장된 시각을 그대로 둔다
        ...(id && f.date === draft.date ? {} : { occurredAt: f.date }),
      };
      await api(id ? `/api/lolbugi/transactions/${id}` : '/api/lolbugi/transactions', id ? 'PATCH' : 'POST', body);
      toast.success(id ? '거래를 고쳤습니다' : `${kind}을 추가했습니다`);
      onDone(true);
    } catch (err) {
      toast.error('저장하지 못했습니다', { description: (err as Error).message });
      setBusy(false);
    }
  };

  // 새로 고를 땐 탈퇴자를 빼되, 이미 연결된 사람은 남긴다
  const memberOptions = members.filter((m) => !m.left || m.id === draft.memberId).map((m) => ({ value: String(m.id), label: m.name }));

  return (
    <form onSubmit={submit} className={`mt-4 ${cardBox}`}>
      <h2 className="text-sm font-semibold">{kind} {id ? '수정' : '추가'}</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="금액 (원) *"><AmountInput value={f.amount} onChange={(v) => set({ amount: v })} min={1} required autoFocus /></Field>
        <Field label="날짜 *"><input type="date" required value={f.date} onChange={(e) => set({ date: e.target.value })} className="form-input" /></Field>
        <Field label="분류">
          <select value={f.category} onChange={(e) => set({ category: e.target.value })} className="form-input">
            {[...new Set([...cats, f.category])].map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c] ?? c}</option>)}
          </select>
        </Field>
        {type === 'EXPENSE' && !fixedEvent && (
          <Field label="행사 (행사에 쓴 돈이면)">
            <select value={f.eventId} onChange={(e) => set({ eventId: e.target.value })} className="form-input">
              <option value="">없음</option>
              {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.name} ({fmtDate(ev.heldAt)})</option>)}
            </select>
          </Field>
        )}
        {!fixedEvent && (
          <div className="flex flex-col gap-1">
            <span className="form-label">회원 (선택)</span>
            <SearchSelect variant="plain" width="w-full" value={f.memberId} onChange={(v) => set({ memberId: v })} placeholder="회원 검색" emptyLabel="없음" options={memberOptions} />
          </div>
        )}
        <Field label="내용" className="sm:col-span-2 lg:col-span-3"><input value={f.description} onChange={(e) => set({ description: e.target.value })} className="form-input" /></Field>
      </div>
      <div className="mt-4 flex gap-2">
        <button type="submit" disabled={busy} className="btn-primary min-h-10">{busy ? '저장 중...' : id ? '저장' : `${kind} 추가`}</button>
        <button type="button" onClick={() => onDone(false)} className="btn-ghost min-h-10">취소</button>
      </div>
    </form>
  );
}
