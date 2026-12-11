'use client';

import { useEffect, useState } from 'react';
import { useTable } from '@/lib/use-table';
import { Footer, ListSearch } from './list';

type Band = { label: string; games: number; hits: number; expected: number | null };
type Sum = { games: number; hits: number; bands: Band[] };
type Scorecard = {
  live: Sum; past: Sum; since: string; nextTuneIn: number;
  rows: { id: string; playedAt: string; name: string | null; probBlue: number; blueWin: boolean; live: boolean; hit: boolean; blue: string[]; red: string[] }[];
  log: { at: string; games: number; applied: boolean }[];
};

const rate = (h: number, n: number) => (n ? `${Math.round((h / n) * 100)}%` : '-');
const day = (s: string) => new Date(s).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' });

// 예측 성적표 — 예상 승률이 실제로 맞았는지
export default function ScorecardTab() {
  const [data, setData] = useState<Scorecard | null | 'error'>(null);
  useEffect(() => {
    fetch('/api/lolbugi/scrim-stats/scorecard')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setData)
      .catch(() => setData('error'));
  }, []);

  if (data === null) return <p className="scrim-panel p-5 text-sm text-white/65">불러오는 중…</p>;
  if (data === 'error') return <p className="scrim-panel p-5 text-sm text-white/65">성적표를 불러오지 못했습니다</p>;

  // 새 판이 아직 없으면 과거 시험 결과를 보여준다
  const isLive = data.live.games > 0;
  const main = isLive ? data.live : data.past;
  const last = data.log[0];

  return (
    <div className="space-y-4">
      <section className="scrim-panel scrim-rise p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-white">예상 승률이 맞았을까?</h2>
        <p className="mt-1 text-xs text-white/65">판마다 그 판 직전 기록만으로 계산한 예상 승률을 실제 결과와 비교</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Stat title="새 판 성적" sum={data.live} note={`${day(data.since)}부터`} empty="다음 내전부터 자동으로 쌓입니다" />
          <Stat title="과거 판 시험" sum={data.past} note="계산식을 만들 때 참고한 판이라 실제보다 좋게 나올 수 있음" empty="기록 없음" />
        </div>
        <p className="mt-3 text-xs text-white/65">
          계산 비중은 새 판 30판마다 자동으로 다시 시험 · 다음까지 {data.nextTuneIn}판
          {last && ` · 최근 시험 ${day(last.at)} (${last.games}판): ${last.applied ? '더 잘 맞는 값으로 변경' : '지금 값 유지'}`}
        </p>
      </section>

      <section className="scrim-panel scrim-rise p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-white">
          자신 있게 예측한 판일수록 잘 맞았을까? <span className="font-normal text-white/65">{isLive ? '새 판' : '과거 판'}</span>
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/10 text-left text-xs text-white/65">
                <th className="py-2 pr-3 font-medium">유리한 팀 예상</th>
                <th className="py-2 pr-3 text-right font-medium">판</th>
                <th className="py-2 pr-3 text-right font-medium">평균 예상</th>
                <th className="py-2 text-right font-medium">실제로 이김</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 tabular-nums">
              {main.bands.map((b) => (
                <tr key={b.label}>
                  <td className="py-2 pr-3 text-white/85">{b.label}</td>
                  <td className="py-2 pr-3 text-right text-white/60">{b.games}</td>
                  <td className="py-2 pr-3 text-right text-white/60">{b.expected != null ? `${b.expected}%` : '-'}</td>
                  <td className="py-2 text-right font-semibold text-white">{rate(b.hits, b.games)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <RowList rows={data.rows} />
    </div>
  );
}

function RowList({ rows }: { rows: Scorecard['rows'] }) {
  const t = useTable(rows, { urlKey: 't', searchText: (r) => [...r.blue, ...r.red].join(' ') });
  return (
    <section className="scrim-panel scrim-rise p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-white">판별 기록</h2>
        <ListSearch t={t} />
      </div>
      <ul className="mt-2 divide-y divide-white/5">
        {t.data.map((r) => {
          const favBlue = r.probBlue > 0.5;
          const fav = Math.round(Math.max(r.probBlue, 1 - r.probBlue) * 100);
          return (
            <li key={r.id} className="flex items-start gap-3 py-2.5 text-sm">
              <span className={`mt-0.5 w-14 shrink-0 rounded-md py-0.5 text-center text-xs font-semibold ${r.hit ? 'bg-emerald-400/10 text-emerald-300' : 'bg-rose-400/10 text-rose-300'}`}>
                {r.hit ? '맞음' : '빗나감'}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-white/85">
                  {favBlue ? '블루' : '레드'} {fav}% 예상 → {r.blueWin ? '블루' : '레드'} 승
                  {!r.live && <span className="ml-2 text-xs text-white/65">과거 시험</span>}
                </div>
                <div className="mt-0.5 text-xs leading-relaxed text-white/65">
                  <span className="text-sky-300/80">{r.blue.join(' · ')}</span>
                  <span className="px-1.5 text-white/30">vs</span>
                  <span className="text-rose-300/80">{r.red.join(' · ')}</span>
                </div>
              </div>
              <span className="shrink-0 text-xs tabular-nums text-white/65">{day(r.playedAt)}</span>
            </li>
          );
        })}
      </ul>
      {t.totalItems === 0 && <p className="py-6 text-center text-sm text-white/65">{t.query ? '검색 결과 없음' : '기록 없음'}</p>}
      <Footer t={t} />
    </section>
  );
}

function Stat({ title, sum, note, empty }: { title: string; sum: Sum; note: string; empty: string }) {
  return (
    <div className="rounded-xl bg-black/20 p-4 ring-1 ring-inset ring-white/5">
      <div className="text-xs font-semibold text-white/60">{title}</div>
      {sum.games > 0 ? (
        <>
          <div className="mt-1 text-3xl font-black tabular-nums text-white">{rate(sum.hits, sum.games)}</div>
          <div className="mt-0.5 text-xs text-white/60">{sum.games}판 중 {sum.hits}판 맞힘</div>
        </>
      ) : <div className="mt-2 text-sm text-white/60">{empty}</div>}
      <div className="mt-1 text-xs text-white/65">{note}</div>
    </div>
  );
}
