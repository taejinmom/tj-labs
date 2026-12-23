'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Save, Users } from 'lucide-react';
import { laneLabel, normalizeTier } from '@/lib/lol';
import { SearchBox } from '@/components/search-box';

export type TopPlayer = { memberId: number; name: string; games: number };

export type MemberRow = {
  id: number;
  name: string;
  mainLane: string | null;
  currentTier: string | null;
  status: string;
  internalTier: { internalTier: string; locked?: boolean } | null;
};

const LANES = [
  { id: '', label: '전체' },
  { id: 'TOP', label: '탑' },
  { id: 'JUNGLE', label: '정글' },
  { id: 'MID', label: '미드' },
  { id: 'BOT', label: '원딜' },
  { id: 'SUPPORT', label: '서폿' },
];

// 참고용 — 자유 입력이지만 자주 쓰는 티어 플레이스홀더
const TIER_PLACEHOLDER = '예: GOLD 1, PLAT 3';

export default function TiersClient({ members, granted, until }: { members: MemberRow[]; top?: TopPlayer[]; granted: string[]; until: string | null }) {
  const router = useRouter();
  const [lane, setLane] = useState('');
  const [query, setQuery] = useState('');
  // 로컬 편집 상태 — memberId → { currentTier, internalTier }
  const [edits, setEdits] = useState<Record<number, { currentTier?: string; internalTier?: string }>>({});
  const [saving, setSaving] = useState<number | null>(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members
      .filter((m) => m.status === 'ACTIVE')
      .filter((m) => !lane || (m.mainLane ?? '').split(',').map((s) => s.trim()).includes(lane))
      .filter((m) => !q || m.name.toLowerCase().includes(q));
  }, [members, lane, query]);

  const setField = (id: number, key: 'currentTier' | 'internalTier', value: string) => {
    setEdits((e) => ({ ...e, [id]: { ...e[id], [key]: value } }));
  };

  const save = async (m: MemberRow) => {
    const e = edits[m.id];
    if (!e) return;
    setSaving(m.id);
    try {
      const r = await fetch(`/api/lolbugi/scrim-stats/internal-tier/${m.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...(e.currentTier !== undefined && { currentTier: e.currentTier }),
          ...(e.internalTier !== undefined && { internalTier: e.internalTier }),
        }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `${r.status}`);
      toast.success(`${m.name} 저장됨`);
      setEdits((prev) => { const next = { ...prev }; delete next[m.id]; return next; });
      router.refresh();
    } catch (err) {
      toast.error('저장 실패', { description: (err as Error).message });
    } finally {
      setSaving(null);
    }
  };

  return (
    <>
      <header className="mb-4 flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Users className="h-6 w-6 text-white/80" />
          <h1 className="text-xl font-bold text-white">라인별 티어 지정</h1>
        </div>
        <p className="text-xs text-white/60">
          핀볼로 뽑힌 사람과 운영진이 라인별로 회원의 현재·내부티어를 지정합니다.
          권한: {granted.join(', ') || '아직 없음'}{until ? ` · ${new Date(until).getMonth() + 1}월 ${new Date(until).getDate()}일까지` : ''}
        </p>
      </header>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex gap-1" role="group" aria-label="라인">
          {LANES.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setLane(l.id)}
              className={`rounded-md px-2.5 py-1 text-xs ring-1 ring-inset ${
                lane === l.id ? 'bg-white/15 font-semibold text-white ring-white/30' : 'text-white/70 ring-white/10 hover:bg-white/5'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
        <SearchBox value={query} onChange={setQuery} placeholder="이름 검색" className="w-48" />
      </div>

      <div className="overflow-x-auto rounded-lg ring-1 ring-inset ring-white/10">
        <table className="w-full text-sm text-white/90">
          <thead className="bg-white/[0.04] text-xs text-white/60">
            <tr>
              <th className="px-3 py-2 text-left">이름</th>
              <th className="px-3 py-2 text-left">주라인</th>
              <th className="px-3 py-2 text-left">현재 티어 (솔랭)</th>
              <th className="px-3 py-2 text-left">내부 티어</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const e = edits[m.id] ?? {};
              const dirty = e.currentTier !== undefined || e.internalTier !== undefined;
              return (
                <tr key={m.id} className="border-t border-white/[0.06]">
                  <td className="px-3 py-2 font-medium">{m.name}</td>
                  <td className="px-3 py-2 text-xs text-white/70">{laneLabel(m.mainLane) || '-'}</td>
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      defaultValue={normalizeTier(m.currentTier) ?? ''}
                      onChange={(ev) => setField(m.id, 'currentTier', ev.target.value)}
                      placeholder={TIER_PLACEHOLDER}
                      className="w-40 rounded border border-white/10 bg-black/40 px-2 py-1 text-sm"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      defaultValue={normalizeTier(m.internalTier?.internalTier) ?? ''}
                      onChange={(ev) => setField(m.id, 'internalTier', ev.target.value)}
                      placeholder={TIER_PLACEHOLDER}
                      className="w-40 rounded border border-white/10 bg-black/40 px-2 py-1 text-sm"
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => void save(m)}
                      disabled={!dirty || saving === m.id}
                      className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-200 ring-1 ring-inset ring-emerald-400/40 disabled:opacity-40"
                    >
                      <Save className="h-3 w-3" />
                      {saving === m.id ? '저장 중' : '저장'}
                    </button>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr><td colSpan={5} className="px-3 py-6 text-center text-white/50">해당 조건의 회원이 없습니다</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
