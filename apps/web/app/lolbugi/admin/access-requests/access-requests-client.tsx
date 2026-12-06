'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

type AccessRequest = {
  id: number;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  status: string;
  note: string | null;
  requestedAt: string;
  respondedAt: string | null;
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: '대기 중',
  APPROVED: '승인',
  REJECTED: '거절',
};

export default function AccessRequestsClient({ requests }: { requests: AccessRequest[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');

  const markPending = (id: number, on: boolean) => {
    setPending((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleApprove = async (req: AccessRequest) => {
    if (!confirm(`${req.email}을(를) 승인하시겠어요?\n\n- Admin 계정이 자동 생성됩니다.\n- Google 로그인으로만 접근 가능합니다.`)) return;
    markPending(req.id, true);
    try {
      const res = await fetch(`/api/access-requests/${req.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'ADMIN' }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || res.statusText);
      }
      router.refresh();
    } catch (err) {
      alert(`승인 실패: ${(err as Error).message}`);
    } finally {
      markPending(req.id, false);
    }
  };

  const handleReject = async (req: AccessRequest) => {
    const note = prompt(`${req.email} 요청을 거절하시겠어요? (사유 입력 - 선택)`, '');
    if (note === null) return;
    markPending(req.id, true);
    try {
      const res = await fetch(`/api/access-requests/${req.id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: note || undefined }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || res.statusText);
      }
      router.refresh();
    } catch (err) {
      alert(`거절 실패: ${(err as Error).message}`);
    } finally {
      markPending(req.id, false);
    }
  };

  const handleDelete = async (req: AccessRequest) => {
    if (!confirm(`${req.email} 기록을 삭제하시겠어요?`)) return;
    markPending(req.id, true);
    try {
      const res = await fetch(`/api/access-requests/${req.id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) throw new Error(res.statusText);
      router.refresh();
    } catch (err) {
      alert(`삭제 실패: ${(err as Error).message}`);
    } finally {
      markPending(req.id, false);
    }
  };

  const filtered = filter === 'ALL' ? requests : requests.filter((r) => r.status === filter);

  return (
    <>
      <div style={{ display: 'flex', gap: '0.3rem', marginTop: '1rem' }}>
        {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((s) => {
          const count = s === 'ALL' ? requests.length : requests.filter((r) => r.status === s).length;
          return (
            <FilterBtn
              key={s}
              label={`${STATUS_LABEL[s] ?? '전체'} (${count})`}
              active={filter === s}
              onClick={() => setFilter(s)}
            />
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="card" style={{ color: 'var(--legacy-muted)', fontSize: '0.9rem', textAlign: 'center' }}>
          {filter === 'PENDING' ? '대기 중인 요청이 없습니다.' : '해당 상태의 요청이 없습니다.'}
        </div>
      ) : (
        <table style={{ marginTop: '1rem' }}>
          <thead>
            <tr>
              <th></th>
              <th>이메일</th>
              <th>이름</th>
              <th>상태</th>
              <th>요청일</th>
              <th style={{ textAlign: 'right' }}>작업</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => {
              const isPending = pending.has(r.id);
              return (
                <tr key={r.id} style={{ opacity: isPending ? 0.5 : 1 }}>
                  <td style={{ width: 40 }}>
                    {r.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.avatarUrl} alt="" style={{ width: 28, height: 28, borderRadius: '50%' }} />
                    ) : (
                      <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--legacy-border)' }} />
                    )}
                  </td>
                  <td style={{ fontSize: '0.9rem' }}>{r.email}</td>
                  <td>{r.name ?? '-'}</td>
                  <td>
                    <StatusBadge status={r.status} />
                  </td>
                  <td style={{ color: 'var(--legacy-muted)', fontSize: '0.85rem' }}>
                    {new Date(r.requestedAt).toLocaleString('ko-KR')}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {r.status === 'PENDING' ? (
                      <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end' }}>
                        <button onClick={() => handleApprove(r)} disabled={isPending} style={btn('approve')}>
                          승인
                        </button>
                        <button onClick={() => handleReject(r)} disabled={isPending} style={btn('reject')}>
                          거절
                        </button>
                      </div>
                    ) : (
                      <button onClick={() => handleDelete(r)} disabled={isPending} style={btn('ghost')}>
                        삭제
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { bg: string; color: string; border: string }> = {
    PENDING: { bg: 'rgba(251, 191, 36, 0.15)', color: '#fbbf24', border: '#fbbf24' },
    APPROVED: { bg: 'rgba(94, 234, 212, 0.15)', color: '#5eead4', border: '#5eead4' },
    REJECTED: { bg: 'rgba(239, 68, 68, 0.1)', color: '#f87171', border: '#ef4444' },
  };
  const s = map[status] ?? { bg: 'transparent', color: 'var(--legacy-muted)', border: 'var(--legacy-border)' };
  return (
    <span style={{ padding: '0.1rem 0.5rem', background: s.bg, color: s.color, border: `1px solid ${s.border}`, borderRadius: 4, fontSize: '0.75rem', fontWeight: 600 }}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

function FilterBtn({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: '0.35rem 0.7rem',
        background: active ? 'var(--legacy-accent)' : 'transparent',
        color: active ? '#000' : 'var(--legacy-muted)',
        border: '1px solid ' + (active ? 'var(--legacy-accent)' : 'var(--legacy-border)'),
        borderRadius: 6,
        cursor: 'pointer',
        fontSize: '0.8rem',
        fontWeight: active ? 600 : 400,
      }}
    >
      {label}
    </button>
  );
}

function btn(kind: 'approve' | 'reject' | 'ghost'): React.CSSProperties {
  const base = { padding: '0.3rem 0.7rem', border: '1px solid transparent', borderRadius: 4, cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 };
  if (kind === 'approve') return { ...base, background: 'rgba(94, 234, 212, 0.15)', borderColor: '#5eead4', color: '#5eead4' };
  if (kind === 'reject') return { ...base, background: 'rgba(239, 68, 68, 0.1)', borderColor: '#ef4444', color: '#f87171' };
  return { ...base, background: 'transparent', borderColor: 'var(--legacy-border)', color: 'var(--legacy-muted)' };
}
