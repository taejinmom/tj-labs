'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Save, Users } from 'lucide-react';
import { deeplolTierLabel, laneLabel, normalizeTier, tierRank } from '@/lib/lol';
import { SearchBox } from '@/components/search-box';
import { TierSelect, tierText } from '@/components/tier-select';

export type TopPlayer = { memberId: number; name: string; games: number };

export type MemberRow = {
  id: number;
  name: string;
  mainLane: string | null;
  currentTier: string | null;
  status: string;
  internalTier: { internalTier: string; locked?: boolean } | null;
  lolAccounts?: { riotName: string; riotTag: string; soloTier: string | null; soloLp: number | null; soloTierAt: string | null }[];
};

/** 연결된 롤 계정 중 가장 높은 솔랭 — 있으면 현재 티어는 이 값(매일 새벽 수집) */
function soloOf(m: MemberRow) {
  const acc = (m.lolAccounts ?? []).filter((a) => a.soloTier)
    .map((a) => ({ ...a, label: deeplolTierLabel(a.soloTier, a.soloLp) ?? '' }))
    .sort((a, b) => tierRank(b.label) - tierRank(a.label));
  return acc[0] ?? null;
}
const whenText = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso), today = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  return d.toDateString() === today.toDateString() ? `오늘 ${hh}시` : `${d.getMonth() + 1}/${d.getDate()} ${hh}시`;
};

const LANES = [
  { id: '', label: '전체' },
  { id: 'TOP', label: '탑' },
  { id: 'JUNGLE', label: '정글' },
  { id: 'MID', label: '미드' },
  { id: 'BOT', label: '원딜' },
  { id: 'SUPPORT', label: '서폿' },
];

export default function TiersClient({ members, granted, from, until, canWrite = true }: { members: MemberRow[]; top?: TopPlayer[]; granted: string[]; from?: string | null; until: string | null; canWrite?: boolean }) {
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

  // 고르는 칸에 보일 값 — 고친 값이 있으면 그것, 없으면 저장된 값
  const valueOf = (m: MemberRow, key: 'currentTier' | 'internalTier') =>
    edits[m.id]?.[key] ?? normalizeTier(key === 'currentTier' ? m.currentTier : m.internalTier?.internalTier) ?? '';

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

  // 휴대폰은 표 대신 회원마다 카드 — 이름이 한 글자씩 꺾이고 내부 티어 칸이 잘리던 문제 (2026-12-23 박태진)
  const currentCell = (m: MemberRow) => {
    const solo = soloOf(m);
    if (solo) return (
      <span className="flex flex-col leading-tight" title={`${solo.riotName}#${solo.riotTag}`}>
        <span className="font-semibold">{solo.label}{solo.soloLp != null && !solo.label.includes('점') ? <span className="ml-1 text-xs font-normal text-white/55">{solo.soloLp}LP</span> : null}</span>
        <span className="text-[11px] text-white/40">자동 · {whenText(solo.soloTierAt)}</span>
      </span>
    );
    return (
      <span className="flex flex-col gap-0.5">
        {canWrite
          ? <TierSelect value={valueOf(m, 'currentTier')} onChange={(v) => setField(m.id, 'currentTier', v)} allowUnranked className="w-full md:w-auto" />
          : <span className="font-semibold">{tierText(m.currentTier) || '-'}</span>}
        <span className="text-[11px] text-amber-200/70">{(m.lolAccounts ?? []).length ? '솔랭 없음(언랭) · 손 입력' : '롤 계정 미연결 · 손 입력'}</span>
      </span>
    );
  };
  const internalCell = (m: MemberRow) => canWrite
    ? <TierSelect value={valueOf(m, 'internalTier')} onChange={(v) => setField(m.id, 'internalTier', v)} emptyLabel="지정 안 함" className="w-full md:w-auto" />
    : <span className="font-semibold">{tierText(m.internalTier?.internalTier) || '-'}</span>;
  const saveButton = (m: MemberRow, wide = false) => {
    if (!canWrite) return null;
    const dirty = edits[m.id]?.currentTier !== undefined || edits[m.id]?.internalTier !== undefined;
    return (
      <button
        type="button"
        onClick={() => void save(m)}
        disabled={!dirty || saving === m.id}
        className={`inline-flex items-center justify-center gap-1 rounded bg-emerald-500/20 font-semibold text-emerald-200 ring-1 ring-inset ring-emerald-400/40 disabled:opacity-40 ${wide ? 'h-10 w-full text-sm' : 'px-2.5 py-1 text-xs'}`}
      >
        <Save className={wide ? 'h-4 w-4' : 'h-3 w-3'} />
        {saving === m.id ? '저장 중' : '저장'}
      </button>
    );
  };

  return (
    <>
      <header className="mb-4 flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Users className="h-6 w-6 text-white/80" />
          <h1 className="text-xl font-bold text-white">라인별 티어 지정</h1>
        </div>
        <p className="text-xs text-white/60">
          핀볼로 뽑힌 사람과 운영진이 라인별로 내부 티어를 지정합니다. 현재 티어는 매일 새벽 솔랭 수집값이며, 롤 계정이 연결 안 된 회원만 손으로 넣습니다.
          권한: {granted.join(', ') || '아직 없음'}{until ? (from && new Date(from).getTime() > Date.now() ? ` · ${new Date(from).getMonth() + 1}월 ${new Date(from).getDate()}일부터 ${new Date(until).getMonth() + 1}월 ${new Date(until).getDate()}일까지` : ` · ${new Date(until).getMonth() + 1}월 ${new Date(until).getDate()}일까지`) : ''}
        </p>
      </header>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label="라인">
          {LANES.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setLane(l.id)}
              className={`rounded-md px-2.5 py-1.5 text-xs ring-1 ring-inset ${
                lane === l.id ? 'bg-white/15 font-semibold text-white ring-white/30' : 'text-white/70 ring-white/10 hover:bg-white/5'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
        <SearchBox value={query} onChange={setQuery} placeholder="이름 검색" className="w-full sm:w-48" />
      </div>

      {/* 휴대폰: 카드 */}
      <ul className="space-y-2 md:hidden">
        {rows.map((m) => (
          <li key={m.id} className="rounded-lg bg-white/[0.03] p-3 text-sm text-white/90 ring-1 ring-inset ring-white/10">
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate text-base font-semibold text-white">{m.name}</span>
              <span className="shrink-0 text-xs text-white/60">{laneLabel(m.mainLane) || '-'}</span>
            </div>
            <dl className="mt-2 grid gap-2">
              <div>
                <dt className="mb-0.5 text-[11px] text-white/50">현재 티어 (솔랭)</dt>
                <dd>{currentCell(m)}</dd>
              </div>
              <div>
                <dt className="mb-0.5 text-[11px] text-white/50">내부 티어</dt>
                <dd>{internalCell(m)}</dd>
              </div>
            </dl>
            {canWrite && <div className="mt-3">{saveButton(m, true)}</div>}
          </li>
        ))}
        {rows.length === 0 && (
          <li className="rounded-lg px-3 py-6 text-center text-sm text-white/50 ring-1 ring-inset ring-white/10">해당 조건의 회원이 없습니다</li>
        )}
      </ul>

      {/* 넓은 화면: 표 */}
      <div className="hidden overflow-x-auto rounded-lg ring-1 ring-inset ring-white/10 md:block">
        <table className="w-full text-sm text-white/90">
          <thead className="bg-white/[0.04] text-xs text-white/60">
            <tr>
              <th className="whitespace-nowrap px-3 py-2 text-left">이름</th>
              <th className="whitespace-nowrap px-3 py-2 text-left">주라인</th>
              <th className="whitespace-nowrap px-3 py-2 text-left">현재 티어 (솔랭)</th>
              <th className="whitespace-nowrap px-3 py-2 text-left">내부 티어</th>
              {canWrite && <th className="px-3 py-2"></th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id} className="border-t border-white/[0.06]">
                <td className="whitespace-nowrap px-3 py-2 font-medium">{m.name}</td>
                <td className="px-3 py-2 text-xs text-white/70">{laneLabel(m.mainLane) || '-'}</td>
                <td className="px-3 py-2">{currentCell(m)}</td>
                <td className="px-3 py-2">{internalCell(m)}</td>
                {canWrite && <td className="px-3 py-2 text-right">{saveButton(m)}</td>}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={canWrite ? 5 : 4} className="px-3 py-6 text-center text-white/50">해당 조건의 회원이 없습니다</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
