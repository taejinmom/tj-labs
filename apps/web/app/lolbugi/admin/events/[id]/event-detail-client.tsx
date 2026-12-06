'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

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

export default function EventDetailClient({
  event: initialEvent,
  members,
}: {
  event: Event;
  members: MemberLite[];
}) {
  const router = useRouter();
  const [event, setEvent] = useState<Event>(initialEvent);
  const [adding, setAdding] = useState(false);

  // 참가자 추가 폼 상태
  const [newMemberId, setNewMemberId] = useState<string>('');
  const [newAmount, setNewAmount] = useState<string>(
    event.feePerPerson != null ? String(event.feePerPerson) : '',
  );
  const [newTeam, setNewTeam] = useState<string>('');
  const [addMessage, setAddMessage] = useState<string | null>(null);

  // 이미 참가 중인 멤버 제외
  const alreadyParticipating = new Set(event.participations.map((p) => p.memberId));
  const availableMembers = members.filter((m) => !alreadyParticipating.has(m.id));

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
      await refresh();
    } catch (err) {
      setAddMessage(`에러: ${(err as Error).message}`);
    } finally {
      setAdding(false);
    }
  };

  const handleToggleStatus = async (p: Participation) => {
    const newStatus = p.status === 'PAID' ? 'UNPAID' : 'PAID';
    const res = await fetch(`/api/lolbugi/events/${event.id}/participations/${p.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    });
    if (res.ok) await refresh();
  };

  const handleUpdateAmount = async (p: Participation, amount: number) => {
    const res = await fetch(`/api/lolbugi/events/${event.id}/participations/${p.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount }),
    });
    if (res.ok) await refresh();
  };

  const handleUpdateTeam = async (p: Participation, team: string) => {
    const res = await fetch(`/api/lolbugi/events/${event.id}/participations/${p.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ team: team || null }),
    });
    if (res.ok) await refresh();
  };

  const handleRemoveParticipation = async (p: Participation) => {
    if (!confirm(`${p.member.name} 님을 참가자에서 제외하시겠어요?`)) return;
    const res = await fetch(`/api/lolbugi/events/${event.id}/participations/${p.id}`, {
      method: 'DELETE',
    });
    if (res.ok) await refresh();
  };

  const handleDeleteEvent = async () => {
    if (!confirm(`정말 "${event.name}" 이벤트를 삭제하시겠어요? 참가자 기록도 모두 삭제됩니다.`)) return;
    const res = await fetch(`/api/lolbugi/events/${event.id}`, { method: 'DELETE' });
    if (res.ok || res.status === 204) {
      router.push('/lolbugi/admin/events');
      router.refresh();
    }
  };

  const total = event.participations.length;
  const paid = event.participations.filter((p) => p.status === 'PAID').length;
  const paidAmount = event.participations.reduce((s, p) => (p.status === 'PAID' ? s + p.amount : s), 0);

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h1>{event.name}</h1>
          <p style={{ color: 'var(--legacy-muted)', fontSize: '0.9rem' }}>
            {TYPE_LABEL[event.type] ?? event.type} · {new Date(event.heldAt).toLocaleDateString('ko-KR')}
            {event.feePerPerson != null && ` · 1인당 ₩${event.feePerPerson.toLocaleString()}`}
            {event.totalFee != null && ` · 총액 ₩${event.totalFee.toLocaleString()}`}
          </p>
          {event.description && <p style={{ fontSize: '0.9rem', marginTop: '0.3rem' }}>{event.description}</p>}
        </div>
        <button onClick={handleDeleteEvent} style={{ ...btn('danger'), fontSize: '0.85rem' }}>
          이벤트 삭제
        </button>
      </div>

      {/* 요약 */}
      <div style={{ display: 'grid', gap: '0.75rem', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', marginTop: '1rem' }}>
        <SummaryCard label="참가자" value={`${total}명`} color="#93c5fd" />
        <SummaryCard label="납부 완료" value={`${paid}/${total}`} color="#5eead4" />
        <SummaryCard label="수금액" value={`₩${paidAmount.toLocaleString()}`} color="#5eead4" />
      </div>

      {/* 참가자 추가 */}
      <div className="card">
        <h2 style={{ marginTop: 0 }}>참가자 추가</h2>
        {availableMembers.length === 0 ? (
          <p style={{ color: 'var(--legacy-muted)', fontSize: '0.85rem', margin: 0 }}>추가 가능한 회원이 없습니다.</p>
        ) : (
          <form onSubmit={handleAddParticipation} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', flex: '1 1 150px' }}>
              <span style={labelStyle}>회원</span>
              <select value={newMemberId} onChange={(e) => setNewMemberId(e.target.value)} required style={inputStyle}>
                <option value="">선택</option>
                {availableMembers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', flex: '0 0 120px' }}>
              <span style={labelStyle}>금액</span>
              <input type="number" value={newAmount} onChange={(e) => setNewAmount(e.target.value)} placeholder="0" style={inputStyle} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', flex: '0 0 120px' }}>
              <span style={labelStyle}>팀 (선택)</span>
              <input type="text" value={newTeam} onChange={(e) => setNewTeam(e.target.value)} placeholder="재홍팀 등" style={inputStyle} />
            </label>
            <button type="submit" disabled={adding} style={btn('primary')}>
              {adding ? '추가 중...' : '추가'}
            </button>
          </form>
        )}
        {addMessage && <p style={{ color: '#f87171', fontSize: '0.85rem', marginTop: '0.4rem' }}>{addMessage}</p>}
      </div>

      {/* 참가자 목록 */}
      {event.participations.length > 0 && (
        <div style={{ marginTop: '1rem' }}>
          <table>
            <thead>
              <tr>
                <th>회원</th>
                <th>팀</th>
                <th>금액</th>
                <th>상태</th>
                <th>납부일</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {event.participations.map((p) => (
                <tr key={p.id}>
                  <td>{p.member.name}</td>
                  <td>
                    <input
                      type="text"
                      defaultValue={p.team ?? ''}
                      onBlur={(e) => {
                        if (e.target.value !== (p.team ?? '')) handleUpdateTeam(p, e.target.value);
                      }}
                      style={{ ...inputStyle, width: 100, padding: '0.25rem 0.4rem', fontSize: '0.85rem' }}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      defaultValue={p.amount}
                      onBlur={(e) => {
                        const n = parseInt(e.target.value, 10);
                        if (!isNaN(n) && n !== p.amount) handleUpdateAmount(p, n);
                      }}
                      style={{ ...inputStyle, width: 90, padding: '0.25rem 0.4rem', fontSize: '0.85rem' }}
                    />
                  </td>
                  <td>
                    <button onClick={() => handleToggleStatus(p)} style={statusBtnStyle(p.status)}>
                      {p.status === 'PAID' ? '납부' : '미납'}
                    </button>
                  </td>
                  <td style={{ color: 'var(--legacy-muted)', fontSize: '0.85rem' }}>
                    {p.paidAt ? new Date(p.paidAt).toLocaleDateString('ko-KR') : '-'}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button onClick={() => handleRemoveParticipation(p)} style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', fontSize: '0.85rem' }}>
                      제외
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function SummaryCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="card" style={{ margin: 0 }}>
      <div style={{ color: 'var(--legacy-muted)', fontSize: '0.75rem' }}>{label}</div>
      <div style={{ color, fontSize: '1.3rem', fontWeight: 700, marginTop: '0.25rem' }}>{value}</div>
    </div>
  );
}

const labelStyle: React.CSSProperties = { color: 'var(--legacy-muted)', fontSize: '0.75rem' };
const inputStyle: React.CSSProperties = {
  padding: '0.45rem 0.6rem',
  background: '#0d0e12',
  color: 'var(--legacy-fg)',
  border: '1px solid var(--legacy-border)',
  borderRadius: '6px',
  fontSize: '0.9rem',
};

function btn(kind: 'primary' | 'danger'): React.CSSProperties {
  const base = { padding: '0.5rem 1rem', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 };
  if (kind === 'primary') return { ...base, background: 'var(--legacy-accent)', color: '#000' };
  return { ...base, background: '#ef4444', color: '#fff' };
}

function statusBtnStyle(status: string): React.CSSProperties {
  if (status === 'PAID') {
    return {
      background: 'transparent',
      border: '1px solid #5eead4',
      color: '#5eead4',
      padding: '0.25rem 0.6rem',
      borderRadius: 4,
      cursor: 'pointer',
      fontSize: '0.8rem',
      fontWeight: 600,
    };
  }
  return {
    background: 'transparent',
    border: '1px solid #ef4444',
    color: '#f87171',
    padding: '0.25rem 0.6rem',
    borderRadius: 4,
    cursor: 'pointer',
    fontSize: '0.8rem',
    fontWeight: 600,
  };
}
