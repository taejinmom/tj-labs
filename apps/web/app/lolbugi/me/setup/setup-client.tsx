'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Check, Link2, Unlink } from 'lucide-react';
import { SearchBox } from '@/components/search-box';
import { laneLabel } from '@/lib/lol';

export type MeInfo = {
  id: number;
  username: string;
  name: string | null;
  role: string;
  memberId: number | null;
  memberName: string | null;
};
export type MemberCandidate = {
  id: number;
  name: string;
  lolId: string | null;
  mainLane: string | null;
};

export default function SetupClient({ me, candidates }: { me: MeInfo; candidates: MemberCandidate[] }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<number | null>(me.memberId);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter((c) =>
      c.name.toLowerCase().includes(q) || (c.lolId ?? '').toLowerCase().includes(q),
    );
  }, [candidates, query]);

  const save = async () => {
    if (picked === me.memberId) return;
    setBusy(true);
    try {
      const r = await fetch('/api/auth/me/member', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ memberId: picked }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `${r.status}`);
      toast.success(picked ? '연결되었습니다' : '연결 해제됨');
      router.refresh();
    } catch (e) {
      toast.error('저장하지 못했습니다', { description: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const unlink = async () => {
    setPicked(null);
    setBusy(true);
    try {
      const r = await fetch('/api/auth/me/member', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ memberId: null }),
      });
      if (!r.ok) throw new Error(`${r.status}`);
      toast.success('연결 해제됨');
      router.refresh();
    } catch (e) {
      toast.error('해제 실패', { description: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 현재 상태 */}
      <section className="rounded-md border border-border bg-card p-4">
        <div className="mb-1 text-xs text-muted-foreground">현재 연결</div>
        {me.memberId ? (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-base font-semibold">
              <Check className="h-4 w-4 text-emerald-500" />
              {me.memberName ?? `#${me.memberId}`}
            </div>
            <button type="button" disabled={busy} onClick={() => void unlink()}
              className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40">
              <Unlink className="h-3 w-3" /> 해제
            </button>
          </div>
        ) : (
          <div className="text-sm text-muted-foreground">아직 연결된 회원이 없습니다. 아래에서 자신의 이름을 골라 주세요.</div>
        )}
      </section>

      {/* 후보 리스트 */}
      <section className="rounded-md border border-border bg-card p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">회원 선택</h2>
          <SearchBox value={query} onChange={setQuery} placeholder="이름 · 소환사명" className="w-48" />
        </div>
        {filtered.length === 0 ? (
          <div className="py-6 text-center text-sm text-muted-foreground">
            {candidates.length === 0 ? '연결 가능한 회원이 없습니다 (모두 이미 다른 계정과 연결됨)' : '검색 결과가 없습니다'}
          </div>
        ) : (
          <ul className="max-h-[420px] divide-y divide-border overflow-y-auto">
            {filtered.map((c) => {
              const active = picked === c.id;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setPicked(active ? null : c.id)}
                    className={`flex w-full items-center justify-between gap-3 px-2 py-2.5 text-left ${
                      active ? 'bg-emerald-500/10 ring-1 ring-inset ring-emerald-500/40' : 'hover:bg-accent'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{c.name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {[c.lolId, laneLabel(c.mainLane)].filter(Boolean).join(' · ') || '정보 없음'}
                      </div>
                    </div>
                    {active && <Check className="h-4 w-4 flex-shrink-0 text-emerald-500" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 저장 */}
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy || picked === me.memberId}
          className="btn-primary min-h-10 disabled:opacity-40"
        >
          <Link2 className="h-4 w-4" />
          {busy ? '저장 중...' : '연결 저장'}
        </button>
      </div>
    </div>
  );
}
