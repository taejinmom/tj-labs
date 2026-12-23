'use client';

import { useEffect, useState } from 'react';
import { History } from 'lucide-react';

type Row = { id: number; memberId: number; memberName: string | null; before: string | null; after: string | null; kind: string; actorName: string | null; createdAt: string };

const KIND: Record<string, string> = { MANUAL: '직접', AUTO: '자동', SUGGEST: '추천 적용' };
const when = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

/**
 * 내부 티어 변경 기록 — 누가 언제 무엇을 무엇으로 바꿨는지 (2026-12-23 박태진)
 * 티어 지정 권한을 여러 사람이 나눠 가지므로, 바뀐 이유를 서로 확인할 수 있게 한다.
 * memberId 를 주면 그 회원만, 없으면 최근 전체.
 */
export function TierChangeLog({ memberId, limit = 30, title = '티어 변경 기록' }: { memberId?: number; limit?: number; title?: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams({ limit: String(limit) });
    if (memberId) q.set('memberId', String(memberId));
    fetch(`/api/lolbugi/scrim-stats/tier-history?${q}`)
      .then((r) => { if (r.status === 403) setDenied(true); return r.ok ? r.json() : []; })
      .then((xs: Row[]) => setRows(xs))
      .catch(() => setRows([]));
  }, [memberId, limit]);

  // 티어 지정을 볼 권한이 없으면 칸 자체를 숨긴다
  if (denied) return null;
  return (
    <section className="rounded-xl border bg-card/60 p-4">
      <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
        <History className="h-4 w-4" /> {title}
      </h3>
      {rows === null ? (
        <p className="text-sm text-muted-foreground">불러오는 중…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">아직 바뀐 기록이 없어요</p>
      ) : (
        <ul className="divide-y text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-2">
              <span className="w-20 shrink-0 text-xs tabular-nums text-muted-foreground">{when(r.createdAt)}</span>
              {!memberId && <span className="font-medium">{r.memberName ?? `#${r.memberId}`}</span>}
              <span className="tabular-nums">
                <span className="text-muted-foreground">{r.before ?? '없음'}</span>
                <span className="mx-1">→</span>
                <span className="font-semibold">{r.after ?? '없음'}</span>
              </span>
              <span className="ml-auto text-xs text-muted-foreground">
                {KIND[r.kind] ?? r.kind}
                {r.actorName && r.kind !== 'AUTO' ? ` · ${r.actorName}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
