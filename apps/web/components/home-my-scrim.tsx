import Link from 'next/link';
import { Flame, Snowflake, Swords, TrendingUp } from 'lucide-react';

export type MyScrim =
  | { linked: false; weekGames: number; lastPlayedAt: string | null }
  | {
      linked: true; weekGames: number; lastPlayedAt: string | null; myWeekGames: number;
      name: string | null; games: number; wins: number; winRate: number | null; recentForm: string; streak: number; games30d: number;
      internalTier: string | null; suggestedTier: string | null; soloTier: string | null;
      lastTierChange: { before: string | null; after: string | null; at: string } | null;
    };

const day = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};

/**
 * 첫 화면 「내 내전」 — 들어올 이유가 되도록 내 최근 전적·티어 변화를 먼저 보여 준다 (2026-12-23 박태진)
 * 회원 연결이 안 된 계정은 모임 소식만.
 */
export function HomeMyScrim({ data, statsHref }: { data: MyScrim; statsHref: string | null }) {
  const box = 'rounded-2xl bg-white/[0.04] p-4 ring-1 ring-inset ring-white/10';
  if (!data.linked) {
    return (
      <section className={`${box} mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-white/70`}>
        <span className="flex items-center gap-1.5"><Swords className="h-4 w-4 text-sky-300" />이번 주 모임 내전 <b className="text-white">{data.weekGames}판</b></span>
        <Link href="/link-member" className="text-sky-300 hover:underline">회원 연결하면 내 전적이 여기 보여요 →</Link>
      </section>
    );
  }
  const streak = data.streak >= 3 ? { Icon: Flame, text: `${data.streak}연승 중`, tone: 'text-orange-300' }
    : data.streak <= -3 ? { Icon: Snowflake, text: `${-data.streak}연패 중`, tone: 'text-sky-300' } : null;
  return (
    <section className="mb-6 grid gap-3 sm:grid-cols-3">
      <div className={box}>
        <p className="text-xs text-white/50">이번 주 내전</p>
        <p className="mt-1 text-2xl font-black text-white">{data.myWeekGames}<span className="text-sm font-semibold text-white/50">판 / 모임 {data.weekGames}판</span></p>
        <p className="mt-1 text-xs text-white/50">최근 30일 {data.games30d}판</p>
      </div>
      <div className={box}>
        <p className="text-xs text-white/50">최근 10판</p>
        <div className="mt-2 flex gap-1">
          {data.recentForm ? data.recentForm.split('').map((c, i) => (
            <span key={i} className={`flex h-6 w-6 items-center justify-center rounded text-[11px] font-bold ${c === 'W' ? 'bg-sky-500/25 text-sky-200' : 'bg-rose-500/20 text-rose-200'}`}>{c === 'W' ? '승' : '패'}</span>
          )) : <span className="text-sm text-white/50">아직 기록이 없어요</span>}
        </div>
        <p className="mt-2 text-xs text-white/50">
          전체 {data.games}판 · 승률 {data.winRate ?? 0}%
          {streak && <span className={`ml-2 inline-flex items-center gap-0.5 ${streak.tone}`}><streak.Icon className="h-3 w-3" />{streak.text}</span>}
        </p>
      </div>
      <div className={box}>
        <p className="text-xs text-white/50">내 티어</p>
        <p className="mt-1 text-lg font-bold text-white">
          {data.internalTier ?? '내부 티어 없음'}
          {data.soloTier && <span className="ml-2 text-xs font-normal text-white/50">솔랭 {data.soloTier}</span>}
        </p>
        {data.suggestedTier && data.suggestedTier !== data.internalTier && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-emerald-300"><TrendingUp className="h-3 w-3" />내전 기준 {data.suggestedTier}</p>
        )}
        {data.lastTierChange && (
          <p className="mt-1 text-xs text-white/50">{day(data.lastTierChange.at)} {data.lastTierChange.before ?? '없음'} → {data.lastTierChange.after ?? '없음'}</p>
        )}
        {statsHref && <Link href={statsHref} className="mt-2 inline-block text-xs text-sky-300 hover:underline">내 통계 보기 →</Link>}
      </div>
    </section>
  );
}
