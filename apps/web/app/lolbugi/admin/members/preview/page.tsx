import { serverFetch } from '@/lib/api';
import PreviewClient, { type PreviewMember } from './preview-client';

// 회원 화면 시안 미리보기 — 실제 데이터로 A/B/C 세 가지를 바꿔 본다. 고른 뒤 본 화면에 반영하고 이 폴더는 지운다.

type Member = {
  id: number; name: string; birthYear: number | null; lolId: string | null; mainLane: string | null; subLane: string | null;
  currentTier: string | null; peakTier: string | null; mbti: string | null; address: string | null; intro: string | null;
  joinedAt: string; leftAt: string | null; status: string;
  noticeChat: boolean; recruitChat: boolean; mainChat: boolean;
  internalTier: { internalTier: string } | null;
};
type Pivot = {
  periods: { year: number; quarter: number }[];
  rows: { memberId: number; byPeriod: Record<string, { status: string; amount: number } | null> }[];
  summary: { currentPeriod: { year: number; quarter: number } };
};
type Player = {
  memberId: number | null; games: number; wins: number; winRate: number; kda: number; rating: number;
  suggestedTier: string | null; recentForm: string; lastPlayedAt: string | null; mvp: number; streak: number;
};
type Account = { memberId: number | null; riotName: string; riotTag: string; soloTier: string | null; soloLp: number | null; groupGames: number | null };

async function get<T>(path: string): Promise<T | null> {
  const res = await serverFetch(path);
  return res.ok ? ((await res.json()) as T) : null;
}

export default async function MembersPreviewPage() {
  const [members, pivot, stats, accounts] = await Promise.all([
    get<Member[]>('/api/lolbugi/members'),
    get<Pivot>('/api/lolbugi/fees/pivot?count=4'),
    get<{ players: Player[] }>('/api/lolbugi/scrim-stats'),
    get<Account[]>('/api/lolbugi/scrim-stats/accounts?all=1'),
  ]);

  const periods = (pivot?.periods ?? []).map((p) => `${p.year}Q${p.quarter}`);
  const cur = pivot ? `${pivot.summary.currentPeriod.year}Q${pivot.summary.currentPeriod.quarter}` : null;

  const list: PreviewMember[] = (members ?? []).map((m) => {
    const feeRow = pivot?.rows.find((r) => r.memberId === m.id);
    const p = stats?.players.find((x) => x.memberId === m.id);
    return {
      ...m,
      internal: m.internalTier?.internalTier ?? null,
      fees: periods.map((k) => ({ period: k, status: feeRow?.byPeriod[k]?.status ?? null })),
      currentFee: cur ? feeRow?.byPeriod[cur]?.status ?? null : null,
      accounts: (accounts ?? []).filter((a) => a.memberId === m.id).map((a) => ({
        name: `${a.riotName}#${a.riotTag}`, soloTier: a.soloTier, soloLp: a.soloLp, games: a.groupGames ?? 0,
      })),
      scrim: p ? {
        games: p.games, wins: p.wins, winRate: p.winRate, kda: p.kda, suggestedTier: p.suggestedTier,
        recentForm: p.recentForm, lastPlayedAt: p.lastPlayedAt, mvp: p.mvp, streak: p.streak,
      } : null,
    };
  });

  return <PreviewClient members={list} currentPeriod={cur} />;
}
