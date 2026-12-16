'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  RefreshCw, Trophy, Users, Swords, Handshake, Crosshair, UserRound,
  History, Link2, CalendarDays, Activity, Crown, Flame, Snowflake,
  Settings as SettingsIcon, Target, Eye, EyeOff, X as XIcon, ChevronDown,
} from 'lucide-react';
import { toast } from 'sonner';
import { deeplolTierLabel } from '@/lib/lol';
import { TierChip, ConfidenceTag, PageHeader, Chip } from '../ui';
import SearchSelect from '../search-select';
import { matches } from '@/lib/search';
import { useTable } from '@/lib/use-table';
import { usePrefs } from '@/lib/prefs';
import { Footer, ListSearch, Table, td, useUrl, wide } from './list';
import ScorecardTab from './scorecard';

// ============================================================================
// 타입 (API 응답)
// ============================================================================

type PosStat = {
  games: number; wins: number; winRate: number;
  laneGames: number; laneWins: number; laneWinRate: number;
  avgCsDiff: number; avgLaneScore15: number; avgAi: number; kda: number; laneRating: number; laneTier: string | null; gameTier: string | null;
};

export type Player = {
  key: string; name: string; memberId: number | null; accounts: string[]; inGroup: boolean;
  games: number; wins: number; winRate: number; kills: number; deaths: number; assists: number;
  kda: number; avgAi: number; avgKp: number; mvp: number; ace: number;
  lastPlayedAt: string | null; games30d: number; streak: number; recentForm: string;
  rating: number; baseTier: string; soloTier: string | null; suggestedTier: string | null; tierDelta: number | null;
  tierDeltaExact: number | null; perfTier: string | null; laneTierAll: string | null; teamAvgTier: string | null; oppAvgTier: string | null; laneOppAvgTier: string | null;
  internalTier: string | null; currentTier: string | null;
  positions: Record<string, PosStat>;
  champions: { championId: number; games: number; wins: number; winRate: number; kda: number }[];
};

type Matchup = {
  pos: string; a: string; b: string; aName: string; bName: string;
  games: number; aWins: number; laneGames: number; aLaneWins: number; aCsDiff: number; aKillDiff: number;
};
type Pair = { a: string; b: string; aName: string; bName: string; games: number; wins?: number; aWins?: number; winRate?: number };

export type Summary = {
  totals: { matches: number; from: string | null; to: string | null; players: number };
  lastSync: { startedAt: string; finishedAt: string | null; status: string; newMatches: number } | null;
  players: Player[];
  positions: Record<string, (PosStat & { key: string; name: string })[]>;
  matchups: Matchup[];
  synergy: (Pair & { wins: number; winRate: number })[];
  rivals: (Pair & { aWins: number })[];
  monthly: {
    month: string; games: number; players: number;
    mvp: { name: string; avgAi: number; games: number } | null;
    mostPlayed: { name: string; games: number } | null;
    bestWinRate: { name: string; games: number; winRate: number } | null;
    bestDuo: { a: string; b: string; games: number; winRate: number } | null;
  }[];
  activity: { memberId: number; name: string; linked: boolean; games: number; games30d: number; lastPlayedAt: string | null }[];
};

type Game = {
  id: string; playedAt: string; name: string | null; durationSec: number; blueWin: boolean;
  players: { key: string; name: string; side: string; position: string; championId: number; kills: number; deaths: number; assists: number; aiScore: number; win: boolean; mvp: boolean }[];
};

export type Champions = { version: string; champions: Record<string, { name: string; icon: string }> };

export type Account = {
  puuid: string; riotName: string; riotTag: string; memberId: number | null; inGroup: boolean;
  soloTier: string | null; soloLp: number | null; groupGames: number | null; groupWins: number | null; scanDone: boolean;
  departed: boolean;
  member: { id: number; name: string } | null; _count: { players: number };
};

export type MemberLite = { id: number; name: string; lolId: string | null; status: string };

// ============================================================================
// 공통
// ============================================================================

const POS = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'] as const;
const POS_KR: Record<string, string> = { TOP: '탑', JUNGLE: '정글', MID: '미드', BOT: '원딜', SUPPORT: '서폿' };

const TABS = [
  { id: 'overview', label: '요약', Icon: Activity },
  { id: 'ranking', label: '랭킹', Icon: Trophy },
  { id: 'lanes', label: '라인별 순위', Icon: Crosshair },
  { id: 'matchups', label: '맞라인 1:1', Icon: Swords },
  { id: 'synergy', label: '팀원 궁합', Icon: Handshake },
  { id: 'rivals', label: '상대 전적', Icon: Users },
  { id: 'player', label: '선수 카드', Icon: UserRound },
  { id: 'recent', label: '경기 기록', Icon: History },
  { id: 'scorecard', label: '예측 성적표', Icon: Target },
  { id: 'accounts', label: '계정 연결', Icon: Link2 },
] as const;
type TabId = (typeof TABS)[number]['id'];
// 기간을 고를 수 있는 탭 / 최소 판수를 쓰는 탭
const PERIOD_TABS: TabId[] = ['ranking', 'lanes', 'matchups', 'synergy', 'rivals', 'player', 'recent'];
const MIN_TABS: TabId[] = ['overview', 'ranking', 'lanes', 'matchups', 'synergy', 'rivals', 'player'];
const PERIODS = [['', '전체'], ['30d', '최근 30일'], ['month', '이번 달'], ['prev', '지난달'], ['60g', '최근 60판'], ['30g', '최근 30판']] as const;

// SUPER용 통계 탭 가시성 설정 모달
function TabVisibilityModal({
  current,
  onSave,
  onClose,
}: {
  current: Record<TabId, boolean>;
  onSave: (next: Record<TabId, boolean>) => void | Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Record<TabId, boolean>>(current);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="scrim-panel scrim-pop w-full max-w-md bg-[#0d0f17] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <SettingsIcon className="h-4 w-4 text-sky-400" /> 통계 탭 설정
          </h3>
          <button type="button" onClick={onClose} className="rounded p-1 text-white/65 hover:bg-white/10">
            <XIcon className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-3 text-xs text-white/65">숨긴 탭 · 일반 관리자에게 안 보임</p>
        <ul className="divide-y divide-white/10">
          {TABS.map((t) => {
            const on = draft[t.id];
            return (
              <li key={t.id} className="flex items-center gap-2 py-2">
                <t.Icon className="h-4 w-4 flex-shrink-0 text-white/65" />
                <span className="flex-1 text-sm">{t.label}</span>
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, [t.id]: !prev[t.id] }))}
                  className={
                    on
                      ? 'inline-flex items-center gap-1 rounded-md border border-emerald-400/60 bg-emerald-400/10 px-2.5 py-1 text-xs font-semibold text-emerald-400 hover:bg-emerald-400/20'
                      : 'inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1 text-xs text-white/65 hover:bg-white/10 hover:text-white'
                  }
                >
                  {on ? (<><Eye className="h-3 w-3" /> 활성화</>) : (<><EyeOff className="h-3 w-3" /> 비활성화</>)}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={() => onSave(draft)} className="scrim-btn flex-1">저장</button>
          <button type="button" onClick={onClose} className="scrim-ghost">취소</button>
        </div>
      </div>
    </div>
  );
}

const pct = (w: number, n: number) => (n ? Math.round((w / n) * 1000) / 10 : 0);
const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString('ko-KR') : '-');
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

function rateClass(r: number, games: number, min: number) {
  if (games < min) return 'text-white/60';
  if (r >= 60) return 'text-emerald-400 font-semibold';
  if (r >= 40) return 'text-white/85';
  return 'text-rose-400';
}

function Rate({ w, n, min, bare }: { w: number; n: number; min: number; bare?: boolean }) {
  const r = pct(w, n);
  return (
    <span className="inline-flex flex-col items-start gap-0.5 sm:flex-row sm:items-center sm:gap-1.5" title={`${n}판 ${w}승`}>
      <span className={`tabular-nums ${rateClass(r, n, min)}`}>{r}%</span>
      {!bare && (
        <>
          <span className="text-[10px] tabular-nums text-white/45">· {n}판</span>
          <ConfidenceTag games={n} />
        </>
      )}
    </span>
  );
}

// games 를 주면 판수가 적을 때 「잠정」 표시 — 추천·체감 티어는 판수가 쌓여야 믿을 만하다
function TierBadge({ tier, games }: { tier: string | null; games?: number }) {
  if (!tier) return <span className="text-white/65">-</span>;
  return <TierChip tier={tier} provisional={games != null && games < 15} />;
}

function Delta({ d }: { d: number | null }) {
  if (d == null) return <span className="text-xs text-white/65">판수 부족</span>;
  if (Math.abs(d) < 0.1) return <span className="text-xs text-white/65">유지</span>;
  return d > 0
    ? <span className="whitespace-nowrap text-xs font-semibold text-emerald-400">▲{d}단계</span>
    : <span className="whitespace-nowrap text-xs font-semibold text-rose-400">▼{-d}단계</span>;
}

function Form({ form }: { form: string }) {
  return (
    <span className="inline-flex gap-0.5">
      {form.split('').map((c, i) => (
        <span key={i} className={`h-2.5 w-2.5 rounded-sm ${c === 'W' ? 'bg-emerald-400' : 'bg-rose-400/80'}`} />
      ))}
    </span>
  );
}

function Card({ title, Icon, children, right }: { title: string; Icon?: typeof Activity; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="scrim-panel scrim-rise min-w-0 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight text-white">
          {Icon && <Icon className="h-4 w-4 text-white/60" />} {title}
        </h2>
        {right}
      </div>
      {children}
    </section>
  );
}

// ============================================================================
// 본체
// ============================================================================

export default function StatsClient({
  summary, champions, accounts, members,
}: { summary: Summary; champions: Champions; accounts: Account[]; members: MemberLite[] }) {
  const router = useRouter();
  const url = useUrl();
  const [isSuper, setIsSuper] = useState(false);
  const [canWrite, setCanWrite] = useState(false); // USER 는 쓰기 작업(새 기록 가져오기 등) 못 하게
  const [tabVis, setTabVis] = useState<Record<TabId, boolean>>(() =>
    TABS.reduce((acc, t) => ({ ...acc, [t.id]: true }), {} as Record<TabId, boolean>),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const minGames = Number(url.get('min')) || 5;
  const focus = url.get('player');
  const setFocus = (k: string) => url.set({ player: k }, true);
  const asked = TABS.find((t) => t.id === url.get('tab'))?.id ?? 'overview';
  const tab: TabId = tabVis[asked] || isSuper ? asked : 'overview'; // 숨긴 탭은 주소로도 열지 않는다
  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState('');
  const prevSyncingRef = useRef(false);

  const champ = (id: number) => champions.champions[String(id)];
  const groupPlayers = useMemo(() => summary.players.filter((p) => p.inGroup), [summary]);

  // 기간을 고르면 그 기간만 계산한 통계를 서버에서 받는다
  const period = PERIOD_TABS.includes(tab) ? PERIODS.find(([id]) => id === url.get('period'))?.[0] ?? '' : '';
  const periodLabel = PERIODS.find(([id]) => id === period)![1];
  const [part, setPart] = useState<{ period: string; data: Summary | 'error' } | null>(null);
  useEffect(() => {
    if (!period) return;
    const ac = new AbortController();
    fetch(`/api/lolbugi/scrim-stats?period=${period}`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data: Summary) => setPart({ period, data }))
      .catch(() => { if (!ac.signal.aborted) setPart({ period, data: 'error' }); });
    return () => ac.abort();
  }, [period, summary]);
  const got = period ? (part?.period === period ? part.data : null) : summary;
  const view = got && got !== 'error' ? got : null;

  // 휴대폰에서 탭 줄이 넘칠 때 지금 탭이 보이게
  const tabBar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = tabBar.current, on = bar?.querySelector<HTMLElement>('[aria-current]');
    if (bar && on) bar.scrollLeft = on.offsetLeft - (bar.clientWidth - on.clientWidth) / 2;
  }, [tab]);

  // role + 탭 가시성
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/api/auth/me').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/settings/stats-tabs').then((r) => (r.ok ? r.json() : null)),
    ]).then(([me, tabs]) => {
      if (cancelled) return;
      const role = me?.user?.role;
      if (role === 'SUPER') setIsSuper(true);
      if (role === 'SUPER' || role === 'ADMIN') setCanWrite(true);
      if (tabs) setTabVis((prev) => ({ ...prev, ...tabs }));
    });
    return () => { cancelled = true; };
  }, []);

  // 수집 상태 폴링 + 완료 toast
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const poll = async () => {
      const r = await fetch('/api/lolbugi/scrim-stats/sync');
      if (!r.ok) return;
      const d = await r.json();
      const wasRunning = prevSyncingRef.current;
      prevSyncingRef.current = d.running;
      setSyncing(d.running);
      setProgress(d.progress ?? '');
      if (wasRunning && !d.running) {
        const last = d.logs?.[0];
        const added = last?.added ?? 0;
        toast.success(`수집 완료${added > 0 ? ` · 새 내전 ${added}판` : ' · 새 내전 없음'}`);
        router.refresh();
      }
    };
    void poll();
    timer = setInterval(poll, 5000);
    return () => { if (timer) clearInterval(timer); };
  }, [router]);

  const startSync = async () => {
    const r = await fetch('/api/lolbugi/scrim-stats/sync', { method: 'POST' });
    if (r.status === 409) toast.info('이미 수집 중');
    else if (r.ok) { toast.success('새 기록 가져오는 중'); setSyncing(true); }
    else toast.error('수집 시작 실패');
  };

  return (
    <>
      <PageHeader
        title="통계"
        sub={
          <>
            내전 {(view ?? summary).totals.matches}판 · {fmtDate((view ?? summary).totals.from)} ~ {fmtDate((view ?? summary).totals.to)}
            {summary.lastSync && <> · 수집 {new Date(summary.lastSync.startedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</>}
          </>
        }
        right={
        <div className="flex items-center gap-2">
          {canWrite && (
            <button type="button" onClick={startSync} disabled={syncing} className="scrim-ghost disabled:opacity-50">
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? `수집 중 · ${progress || '준비'}` : '새 기록 가져오기'}
            </button>
          )}
          {isSuper && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="scrim-ghost !px-2"
              title="통계 탭 설정 (SUPER)"
            >
              <SettingsIcon className="h-4 w-4" />
            </button>
          )}
        </div>
        }
      />

      <div ref={tabBar} className="scrim-rise relative mb-3 flex gap-1 overflow-x-auto rounded-xl bg-white/[0.03] p-1 ring-1 ring-inset ring-white/[0.06] [scrollbar-width:none]" style={{ animationDelay: '60ms' }}>
        {TABS.filter((t) => tabVis[t.id] || (isSuper && settingsOpen)).map(({ id, label, Icon }) => (
          <button key={id} type="button" onClick={() => { if (id !== tab) url.openTab(id); }} aria-current={tab === id ? 'page' : undefined}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-[13px] transition-all ${
              tab === id ? 'bg-white/10 font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]' : 'text-white/65 hover:bg-white/[0.04] hover:text-white'}`}>
            <Icon className="hidden h-3.5 w-3.5 sm:block" /> {label}
            {!tabVis[id] && isSuper && (
              <span className="rounded border border-rose-400/40 bg-rose-400/10 px-1 text-xs text-rose-400">숨김</span>
            )}
          </button>
        ))}
      </div>

      {MIN_TABS.concat(PERIOD_TABS).includes(tab) && (
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          {PERIOD_TABS.includes(tab) && (
            <div className="flex gap-1" role="group" aria-label="기간">
              {PERIODS.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={period === id} onClick={() => url.set({ period: id })}
                  className={`rounded-lg px-2.5 py-1.5 text-[13px] ring-1 ring-inset ${period === id ? 'bg-white/15 font-semibold text-white ring-white/30' : 'text-white/70 ring-white/10 hover:bg-white/[0.06]'}`}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {MIN_TABS.includes(tab) && (
            <label className="flex items-center gap-1.5 text-[13px] text-white/70">
              최소 판수
              <select value={minGames} onChange={(e) => url.set({ min: e.target.value === '5' ? '' : e.target.value })}
                className="h-9 rounded-lg border border-white/10 bg-black/40 px-1.5 text-[13px] text-white">
                {[1, 3, 5, 10].map((n) => <option key={n} value={n}>{n}판</option>)}
              </select>
            </label>
          )}
          {period && tab !== 'recent' && <span className="text-xs text-white/65">레이팅·추천 티어는 항상 전체 기록 기준</span>}
        </div>
      )}

      {settingsOpen && isSuper && (
        <TabVisibilityModal
          current={tabVis}
          onSave={async (next) => {
            const r = await fetch('/api/settings/stats-tabs', {
              method: 'PATCH', credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(next),
            });
            if (r.ok) {
              setTabVis(next);
              toast.success('탭 설정 저장됨');
              setSettingsOpen(false);
            } else {
              toast.error('저장 실패');
            }
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {summary.totals.matches === 0 && (
        <div className="mb-4 rounded-xl bg-amber-400/[0.07] p-3 text-xs text-amber-200 ring-1 ring-inset ring-amber-300/30">
          수집된 내전 없음 · 오른쪽 위 「새 기록 가져오기」 · 첫 수집은 과거 기록 전체라 오래 걸림
        </div>
      )}

      {tab === 'overview' && <Overview summary={summary} minGames={minGames} />}
      {tab === 'recent' && <Recent key={period} period={period} players={groupPlayers} focus={focus} setFocus={setFocus} champ={champ} />}
      {tab === 'scorecard' && <ScorecardTab />}
      {tab === 'accounts' && <Accounts accounts={accounts} members={members} />}
      {PERIOD_TABS.includes(tab) && tab !== 'recent' && !view && (
        <p className="scrim-panel p-5 text-sm text-white/70">{got === 'error' ? '이 기간 통계를 불러오지 못했어요' : '불러오는 중…'}</p>
      )}
      {view && (
        <>
          {tab === 'ranking' && <Ranking players={view.players.filter((p) => p.inGroup)} minGames={minGames} onPick={(k) => url.openTab('player', k)} />}
          {tab === 'lanes' && <Lanes summary={view} minGames={minGames} onPick={(k) => url.openTab('player', k)} />}
          {tab === 'matchups' && <Matchups summary={view} minGames={minGames} players={groupPlayers} periodLabel={periodLabel} />}
          {(tab === 'synergy' || tab === 'rivals') && <PairsView key={tab} kind={tab} summary={view} minGames={minGames} players={groupPlayers} periodLabel={periodLabel} />}
          {tab === 'player' && <PlayerDetail summary={view} minGames={minGames} focus={focus} setFocus={setFocus} players={groupPlayers} champ={champ} />}
        </>
      )}
    </>
  );
}

// ============================================================================
// 탭: 개요 (월간 리포트 + 활동 현황)
// ============================================================================

function Overview({ summary, minGames }: { summary: Summary; minGames: number }) {
  const month = summary.monthly[0];
  const ranked = summary.players.filter((p) => p.inGroup && p.games >= minGames);
  const hot = [...ranked].filter((p) => p.streak >= 3).sort((a, b) => b.streak - a.streak).slice(0, 5);
  const cold = [...ranked].filter((p) => p.streak <= -3).sort((a, b) => a.streak - b.streak).slice(0, 5);
  const inactive = summary.activity.filter((a) => a.games30d === 0);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={month ? `${month.month} 이달의 기록` : '이달의 기록'} Icon={Crown}>
        {month ? (
          <ul className="space-y-2 text-sm">
            <li>내전 <b>{month.games}판</b> · 참가 {month.players}명</li>
            {month.mvp && <li>MVP · AI 점수 평균 <b>{month.mvp.name}</b> — {month.mvp.avgAi}점 · {month.mvp.games}판</li>}
            {month.mostPlayed && <li>최다 출전 <b>{month.mostPlayed.name}</b> — {month.mostPlayed.games}판</li>}
            {month.bestWinRate && <li>📈 최고 승률(5판↑) <b>{month.bestWinRate.name}</b> — {month.bestWinRate.winRate}% · {month.bestWinRate.games}판</li>}
            {month.bestDuo && <li>🤝 최고 궁합(3판↑) <b>{month.bestDuo.a} + {month.bestDuo.b}</b> — {month.bestDuo.winRate}% · {month.bestDuo.games}판</li>}
          </ul>
        ) : <p className="text-xs text-white/65">기록 없음</p>}
        {summary.monthly.length > 1 && (
          <details className="mt-3 text-xs">
            <summary className="cursor-pointer text-white/65">지난 달 보기</summary>
            <ul className="mt-2 space-y-1.5">
              {summary.monthly.slice(1).map((m) => (
                <li key={m.month} className="text-white/65">
                  <b className="text-white">{m.month}</b> {m.games}판
                  {m.mvp && ` · MVP ${m.mvp.name}(${m.mvp.avgAi})`}
                  {m.mostPlayed && ` · 최다 ${m.mostPlayed.name}(${m.mostPlayed.games})`}
                  {m.bestDuo && ` · 궁합 ${m.bestDuo.a}+${m.bestDuo.b}(${m.bestDuo.winRate}%)`}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      <Card title="연승 · 연패" Icon={Flame}>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <div className="mb-1 flex items-center gap-1 text-emerald-400"><Flame className="h-3.5 w-3.5" /> 연승 중</div>
            {hot.length ? hot.map((p) => <div key={p.key}>{p.name} <b className="text-emerald-400">{p.streak}연승</b></div>) : <div className="text-white/65">없음</div>}
          </div>
          <div>
            <div className="mb-1 flex items-center gap-1 text-sky-300"><Snowflake className="h-3.5 w-3.5" /> 연패 중</div>
            {cold.length ? cold.map((p) => <div key={p.key}>{p.name} <b className="text-rose-400">{-p.streak}연패</b></div>) : <div className="text-white/65">없음</div>}
          </div>
        </div>
      </Card>

      <Card title="최근 30일 활동" Icon={CalendarDays}>
        {summary.activity.length === 0 ? (
          <p className="text-xs text-white/65">회원 없음</p>
        ) : (
          <>
            <p className="mb-2 text-xs text-white/65">
              활동 회원 {summary.activity.length - inactive.length}명 · 30일간 내전 없음 {inactive.length}명
            </p>
            <Paged
              rows={summary.activity}
              render={(a) => (
                <tr key={a.memberId} className={a.games30d === 0 ? 'text-white/65' : ''}>
                  <td className={td}>{a.name}</td>
                  <td className={td}>{a.games30d}</td>
                  <td className={td}>{a.games}</td>
                  <td className={td}>{fmtDate(a.lastPlayedAt)}</td>
                  <td className={`${td} ${wide}`}>{a.linked ? '연결됨' : <span className="text-amber-400">미연결</span>}</td>
                </tr>
              )}
              head={['회원', '30일', '전체', '마지막 내전', { label: '딥롤 계정', className: wide }]}
            />
          </>
        )}
      </Card>

      <Card title="최근 30일 참여 순위" Icon={Activity}>
        <Paged
          rows={[...summary.players].filter((p) => p.inGroup && p.games30d > 0).sort((a, b) => b.games30d - a.games30d)}
          render={(p) => (
            <tr key={p.key}>
              <td className={td}>{p.name}</td>
              <td className={td}>{p.games30d}</td>
              <td className={td}>{p.games}</td>
              <td className={td}><Rate w={p.wins} n={p.games} min={minGames} bare /></td>
              <td className={td}><Form form={p.recentForm} /></td>
            </tr>
          )}
          head={['선수', '30일', '전체', '승률', '최근 10판']}
        />
      </Card>
    </div>
  );
}

// 요약 탭의 짧은 표 — 한 쪽 개수는 내 설정
function Paged<T>({ rows, render, head }: { rows: T[]; render: (r: T) => React.ReactNode; head: React.ComponentProps<typeof Table>['head'] }) {
  const t = useTable(rows);
  return (
    <>
      <Table head={head}>{t.data.map(render)}</Table>
      <Footer t={t} />
    </>
  );
}

// ============================================================================
// 탭: 티어 · 랭킹 (추천 내부티어 · 체감 티어)
// ============================================================================

const SORTS = [['games', '판'], ['winRate', '승률'], ['kda', 'KDA'], ['avgAi', 'AI 점수']] as const;
type SortKey = (typeof SORTS)[number][0];

/** 최소 판수를 채운 사람만 순위를 매기고, 나머지는 아래에 「판수 부족」으로. 검색해도 순위는 그대로 */
type Ranked<T> = T & { rank: number | null };
function withRank<T extends { games: number }>(sorted: T[], minGames: number): { ranked: Ranked<T>[]; short: Ranked<T>[] } {
  return {
    ranked: sorted.filter((p) => p.games >= minGames).map((p, i) => ({ ...p, rank: i + 1 })),
    short: sorted.filter((p) => p.games < minGames).map((p) => ({ ...p, rank: null })),
  };
}
const ShortRow = ({ min, cols }: { min: number; cols: number }) => (
  <tr><td colSpan={cols} className="px-2 pb-1.5 pt-4 text-xs text-white/65">판수 부족 · {min}판 미만은 순위에서 빼요</td></tr>
);
// 쪽 안에서 「판수 부족」이 처음 나오는 줄
const firstShort = (rows: { rank: number | null }[]) => rows.findIndex((x) => x.rank === null);

function Ranking({ players, minGames, onPick }: { players: Player[]; minGames: number; onPick: (k: string) => void }) {
  const url = useUrl();
  const [k, d] = url.get('sort').split(':');
  const key: SortKey = SORTS.find(([id]) => id === k)?.[0] ?? 'winRate';
  const asc = d === 'asc';
  const { ranked, short } = withRank([...players].sort((a, b) => b[key] - a[key] || b.games - a.games), minGames);
  const t = useTable([...(asc ? ranked.reverse() : ranked), ...(asc ? short.reverse() : short)], { urlKey: 't', searchText: (p) => `${p.name} ${p.accounts.join(' ')}` });
  const cut = firstShort(t.data);
  const head = ([id, label]: (typeof SORTS)[number]) => (
    <button type="button" onClick={() => url.set({ sort: `${id}:${key === id && !asc ? 'asc' : 'desc'}` })}
      aria-label={`${label} ${key === id && !asc ? '낮은' : '높은'} 순으로 정렬`} className={`py-1 ${key === id ? 'font-semibold text-white' : 'hover:text-white'}`}>
      {label}{key === id ? (asc ? ' ▲' : ' ▼') : ''}
    </button>
  );
  return (
    <Card title="랭킹" Icon={Trophy} right={<ListSearch t={t} />}>
      <Table head={['#', '선수', { label: '출발 티어', className: wide }, head(SORTS[0]), head(SORTS[1]), head(SORTS[2]), { label: head(SORTS[3]), className: wide }]}>
        {t.data.map((p, i) => (
          <Fragment key={p.key}>
            {i === cut && <ShortRow min={minGames} cols={7} />}
            <tr className={`cursor-pointer ${p.rank ? '' : 'opacity-60'}`} onClick={() => onPick(p.key)}>
              <td className={`${td} tabular-nums`}>{p.rank ?? '-'}</td>
              <td className={td}><button type="button" className="font-semibold text-white hover:underline">{p.name}</button></td>
              <td className={`${td} ${wide}`}><TierBadge tier={p.baseTier} /><span className="ml-1.5 text-xs text-white/60">{p.soloTier ? '솔랭' : p.currentTier ? '회원 정보' : '추정'}</span></td>
              <td className={`${td} tabular-nums`}>{p.games}</td>
              <td className={td}><Rate w={p.wins} n={p.games} min={minGames} bare /></td>
              <td className={`${td} tabular-nums`}>{p.kda}</td>
              <td className={`${td} ${wide} tabular-nums`}>{p.avgAi}</td>
            </tr>
          </Fragment>
        ))}
      </Table>
      <Empty t={t} />
      <Footer t={t} />
    </Card>
  );
}

function Empty({ t, text = '기록 없음' }: { t: { totalItems: number; query: string }; text?: string }) {
  return t.totalItems === 0 ? <p className="py-6 text-center text-sm text-white/65">{t.query ? '검색 결과 없음' : text}</p> : null;
}

// ============================================================================
// 탭: 라인별 (라이너 승률 · 라인전 지표)
// ============================================================================

function Lanes({ summary, minGames, onPick }: { summary: Summary; minGames: number; onPick: (k: string) => void }) {
  const url = useUrl();
  const pos = POS.find((p) => p === url.get('pos')) ?? 'TOP';
  const groupKeys = new Set(summary.players.filter((p) => p.inGroup).map((p) => p.key));
  const { ranked, short } = withRank((summary.positions[pos] ?? []).filter((x) => groupKeys.has(x.key)), minGames);
  const t = useTable([...ranked, ...short], { urlKey: 't', searchText: (x) => x.name });
  const cut = firstShort(t.data);
  return (
    <Card title="라인별 순위" Icon={Crosshair} right={<ListSearch t={t} />}>
      <div className="mb-2 flex flex-wrap items-center gap-1">
        {POS.map((p) => (
          <button key={p} type="button" aria-pressed={pos === p} onClick={() => url.set({ pos: p === 'TOP' ? '' : p })}
            className={`rounded-lg px-3 py-1.5 text-[13px] transition-colors ${pos === p ? 'bg-white/15 font-semibold text-white ring-1 ring-inset ring-white/30' : 'text-white/70 hover:bg-white/5 hover:text-white'}`}>
            {POS_KR[p]}
          </button>
        ))}
        <span className="text-xs text-white/65">티어에 내전 라인전 결과를 더한 레이팅 순</span>
      </div>
      <Table head={['#', '선수', '레이팅', { label: '판', className: wide }, '승률', '라인전 승률', ...['CS 차', '라인 점수', 'KDA', 'AI 점수'].map((label) => ({ label, className: wide }))]}>
        {t.data.map((x, i) => (
          <Fragment key={x.key}>
            {i === cut && <ShortRow min={minGames} cols={10} />}
            <tr className={`cursor-pointer ${x.rank ? '' : 'opacity-60'}`} onClick={() => onPick(x.key)}>
              <td className={`${td} tabular-nums`}>{x.rank ?? '-'}</td>
              <td className={td}><button type="button" className="font-semibold text-white hover:underline">{x.name}</button></td>
              <td className={`${td} tabular-nums`}>{Math.round(x.laneRating)}</td>
              <td className={`${td} ${wide} tabular-nums`}>{x.games}</td>
              <td className={td}><Rate w={x.wins} n={x.games} min={minGames} /></td>
              <td className={td}><Rate w={x.laneWins} n={x.laneGames} min={minGames} /></td>
              <td className={`${td} ${wide} tabular-nums ${x.avgCsDiff > 0 ? 'text-emerald-400' : x.avgCsDiff < 0 ? 'text-rose-400' : ''}`}>{signed(x.avgCsDiff)}</td>
              <td className={`${td} ${wide} tabular-nums`}>{x.avgLaneScore15}</td>
              <td className={`${td} ${wide} tabular-nums`}>{x.kda}</td>
              <td className={`${td} ${wide} tabular-nums`}>{x.avgAi}</td>
            </tr>
          </Fragment>
        ))}
      </Table>
      <Empty t={t} />
      <Footer t={t} />
    </Card>
  );
}

// ============================================================================
// 탭: 맞라인 상대 (a vs b 매치업)
// ============================================================================

function PlayerSelect({ players, value, onChange, emptyLabel, width }: { players: Player[]; value: string; onChange: (v: string) => void; emptyLabel?: string; width?: string }) {
  return (
    <SearchSelect
      value={value}
      onChange={onChange}
      emptyLabel={emptyLabel}
      placeholder="선수 검색"
      width={width}
      options={[...players].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.key, label: p.name, sub: `${p.games}판` }))}
    />
  );
}

/** 선수·상대 고르기. 둘 다 고르면 최소 판수 제한 없이 보여준다 */
function useTwo(players: Player[]) {
  const url = useUrl();
  const [one, two] = [url.get('player'), url.get('vs')];
  const me = one || two, vs = one && two !== one ? two : '';
  const name = (k: string) => players.find((p) => p.key === k)?.name ?? '?';
  return {
    me, vs, name,
    has: (x: { a: string; b: string }) => (!me || x.a === me || x.b === me) && (!vs || x.a === vs || x.b === vs),
    controls: (label: string) => (
      <>
        <PlayerSelect players={players} value={me} onChange={(k) => url.set({ player: k, ...(k ? {} : { vs: '' }) }, true)} emptyLabel="전체 선수" width="w-40" />
        <PlayerSelect players={players.filter((p) => p.key !== me)} value={vs} onChange={(k) => url.set(me ? { vs: k } : { player: k }, true)} emptyLabel={`${label} 전체`} width="w-40" />
      </>
    ),
  };
}

function Matchups({ summary, minGames, players, periodLabel }: { summary: Summary; minGames: number; players: Player[]; periodLabel: string }) {
  const url = useUrl();
  const pos = POS.find((p) => p === url.get('pos')) ?? '';
  const { me, vs, name, has, controls } = useTwo(players);
  const rows = summary.matchups
    .filter((m) => (!pos || m.pos === pos) && (vs || m.games >= minGames) && has(m))
    .map((m) => {
      // 선택한 선수가 있으면 그 선수 기준으로 뒤집어서 보여준다
      if (me && m.b === me) {
        return {
          ...m, a: m.b, b: m.a, aName: m.bName, bName: m.aName, aWins: m.games - m.aWins,
          aLaneWins: m.laneGames - m.aLaneWins, aCsDiff: -m.aCsDiff, aKillDiff: -m.aKillDiff,
        };
      }
      return m;
    })
    .sort((a, b) => b.games - a.games);
  const t = useTable(rows, { urlKey: 't', searchText: (m) => `${m.aName} ${m.bName}` });

  return (
    <Card title="맞라인 1:1 전적" Icon={Swords} right={<ListSearch t={t} />}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {controls('상대')}
        <select value={pos} onChange={(e) => url.set({ pos: e.target.value })} aria-label="라인" className="h-8 rounded-lg border border-white/10 bg-black/40 px-2 text-xs text-white">
          <option value="">전 라인</option>
          {POS.map((p) => <option key={p} value={p}>{POS_KR[p]}</option>)}
        </select>
      </div>
      <Table head={['라인', '선수', '상대', { label: '판', className: wide }, '경기 승률', '라인전 승률', { label: 'CS 차', className: wide }, { label: '킬−데스 차', className: wide }]}>
        {t.data.map((m) => (
          <tr key={`${m.pos}|${m.a}|${m.b}`}>
            <td className={td}>{POS_KR[m.pos] ?? m.pos}</td>
            <td className={`${td} font-medium`}>{m.aName}</td>
            <td className={td}>{m.bName}</td>
            <td className={`${td} ${wide}`}>{m.games}</td>
            <td className={td}><Rate w={m.aWins} n={m.games} min={minGames} /></td>
            <td className={td}><Rate w={m.aLaneWins} n={m.laneGames} min={minGames} /></td>
            <td className={`${td} ${wide} tabular-nums ${m.aCsDiff > 0 ? 'text-emerald-400' : m.aCsDiff < 0 ? 'text-rose-400' : ''}`}>{signed(m.aCsDiff)}</td>
            <td className={`${td} ${wide} tabular-nums`}>{signed(m.aKillDiff)}</td>
          </tr>
        ))}
      </Table>
      <Empty t={t} text={vs ? `${name(me)} · ${name(vs)} — ${pos ? `${POS_KR[pos]}에서` : '같은 라인에서'} 맞붙은 기록이 없어요 (${periodLabel})` : '기록 없음 · 최소 판수를 낮춰 보세요'} />
      <Footer t={t} />
    </Card>
  );
}

// ============================================================================
// 탭: 팀원 궁합 / 상대 전적
// ============================================================================

function PairsView({ kind, summary, minGames, players, periodLabel }: {
  kind: 'synergy' | 'rivals'; summary: Summary; minGames: number; players: Player[]; periodLabel: string;
}) {
  const url = useUrl();
  const order = url.get('order') || 'games';
  const { me, vs, name, has, controls } = useTwo(players);
  const groupKeys = new Set(players.map((p) => p.key));
  const rows = (kind === 'synergy' ? summary.synergy : summary.rivals)
    .filter((x) => (vs || x.games >= minGames) && groupKeys.has(x.a) && groupKeys.has(x.b) && has(x))
    .map((x) => {
      const w = kind === 'synergy' ? (x as { wins: number }).wins : (x as { aWins: number }).aWins;
      if (me && x.b === me) {
        return { ...x, a: x.b, b: x.a, aName: x.bName, bName: x.aName, w: kind === 'synergy' ? w : x.games - w };
      }
      return { ...x, w };
    })
    .sort((a, b) =>
      order === 'games' ? b.games - a.games
        : order === 'best' ? b.w / b.games - a.w / a.games || b.games - a.games
          : a.w / a.games - b.w / b.games || b.games - a.games);
  const t = useTable(rows, { urlKey: 't', searchText: (x) => `${x.aName} ${x.bName}` });

  return (
    <Card title={kind === 'synergy' ? '팀원 궁합 · 같은 팀 승률' : '상대 전적 · 맞붙었을 때 승률'} Icon={kind === 'synergy' ? Handshake : Users} right={<ListSearch t={t} />}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {controls(kind === 'synergy' ? '팀원' : '상대')}
        <select value={order} onChange={(e) => url.set({ order: e.target.value === 'games' ? '' : e.target.value })} aria-label="정렬" className="h-8 rounded-lg border border-white/10 bg-black/40 px-2 text-xs text-white">
          <option value="games">판수 순</option>
          <option value="best">승률 높은 순</option>
          <option value="worst">승률 낮은 순</option>
        </select>
      </div>
      <Table head={kind === 'synergy' ? ['선수', '팀원', '함께 한 판', '승률'] : ['선수', '상대', '맞붙은 판', '선수 승률']}>
        {t.data.map((x) => (
          <tr key={`${x.a}|${x.b}`}>
            <td className={`${td} font-medium`}>{x.aName}</td>
            <td className={td}>{x.bName}</td>
            <td className={td}>{x.games}</td>
            <td className={td}><Rate w={x.w} n={x.games} min={minGames} /></td>
          </tr>
        ))}
      </Table>
      <Empty t={t} text={vs ? `${name(me)} · ${name(vs)} — ${kind === 'synergy' ? '같은 팀으로 뛴' : '맞붙은'} 기록이 없어요 (${periodLabel})` : '기록 없음 · 최소 판수를 낮춰 보세요'} />
      <Footer t={t} />
    </Card>
  );
}

// ============================================================================
// 탭: 선수 상세
// ============================================================================

function PlayerDetail({ summary, minGames, focus, setFocus, players, champ }: {
  summary: Summary; minGames: number; focus: string; setFocus: (k: string) => void; players: Player[];
  champ: (id: number) => { name: string; icon: string } | undefined;
}) {
  // 명단(players)은 전체 기록, 성적(p)은 고른 기간
  const key = players.some((x) => x.key === focus) ? focus : players[0]?.key ?? '';
  const select = <PlayerSelect players={players} value={key} onChange={setFocus} />;
  if (focus && key !== focus) return <div className="space-y-4"><PlayerSelect players={players} value="" onChange={setFocus} /><p className="scrim-panel p-5 text-sm text-white/70">내전 기록이 없는 선수예요</p></div>;
  const p = summary.players.find((x) => x.key === key);
  if (!p) return <div className="space-y-4">{select}<p className="scrim-panel p-5 text-sm text-white/70">이 기간에 뛴 기록이 없어요</p></div>;
  const groupKeys = new Set(players.map((x) => x.key));
  // 궁합·상대는 한 쌍 기준 데이터가 적어 전역 minGames(승률 신뢰도용)보다 낮게 잡는다.
  // 2판 이상이면 참고 가치 있음 — 승률 색은 여전히 Rate 안에서 min={minGames} 로 "확실/잠정" 구분됨.
  const pairMin = 3;
  const mates = summary.synergy.filter((s) => (s.a === p.key || s.b === p.key) && s.games >= pairMin)
    .map((s) => ({ name: s.a === p.key ? s.bName : s.aName, key: s.a === p.key ? s.b : s.a, games: s.games, wins: s.wins }))
    .filter((s) => groupKeys.has(s.key));
  const foes = summary.rivals.filter((s) => (s.a === p.key || s.b === p.key) && s.games >= pairMin)
    .map((s) => ({ name: s.a === p.key ? s.bName : s.aName, key: s.a === p.key ? s.b : s.a, games: s.games, wins: s.a === p.key ? s.aWins : s.games - s.aWins }))
    .filter((s) => groupKeys.has(s.key));
  // 좌우로 겹치지 않게 승률 50% 기준으로 쪼갠다.
  // ≥50% 는 "잘 맞는 / 잘 이기는", <50% 는 "안 맞는 / 천적".
  const splitByRate = <T extends { games: number; wins: number }>(xs: T[]) => {
    const good = [...xs].filter((x) => x.wins / x.games >= 0.5)
      .sort((a, b) => (b.wins / b.games - a.wins / a.games) || b.games - a.games).slice(0, 5);
    const bad = [...xs].filter((x) => x.wins / x.games < 0.5)
      .sort((a, b) => (a.wins / a.games - b.wins / b.games) || b.games - a.games).slice(0, 5);
    return { good, bad };
  };
  const mateSplit = splitByRate(mates);
  const foeSplit = splitByRate(foes);
  const lanes = summary.matchups.filter((m) => (m.a === p.key || m.b === p.key) && m.games >= minGames)
    .map((m) => m.a === p.key
      ? { pos: m.pos, name: m.bName, games: m.games, wins: m.aWins, laneGames: m.laneGames, laneWins: m.aLaneWins, cs: m.aCsDiff }
      : { pos: m.pos, name: m.aName, games: m.games, wins: m.games - m.aWins, laneGames: m.laneGames, laneWins: m.laneGames - m.aLaneWins, cs: -m.aCsDiff })
    .sort((a, b) => b.games - a.games);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {select}
        <ConfidenceTag games={p.games} />
        <span className="text-xs text-white/65">{p.accounts.join(', ')}</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ['승률', `${p.winRate}%`, `${p.games}판 ${p.wins}승`],
          ['KDA', `${p.kda}`, `${p.kills}/${p.deaths}/${p.assists}`],
          ['AI 점수', `${p.avgAi}`, `MVP ${p.mvp} · ACE ${p.ace}`],
        ].map(([label, value, sub], i) => (
          <div key={label} className="scrim-panel scrim-rise p-3.5" style={{ animationDelay: `${i * 50}ms` }}>
            <div className="text-xs text-white/65">{label}</div>
            <div className="mt-1 truncate text-xl font-black tabular-nums tracking-tight text-white">{value}</div>
            {sub && <div className="truncate text-xs text-white/65">{sub}</div>}
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="라인별 성적" Icon={Crosshair}>
          <Table head={['라인', '판', '승률', '라인전']}>
            {POS.filter((pos) => p.positions[pos]).map((pos) => {
              const s = p.positions[pos];
              return (
                <tr key={pos}>
                  <td className={td}>{POS_KR[pos]}</td>
                  <td className={td}>{s.games}</td>
                  <td className={td}><Rate w={s.wins} n={s.games} min={minGames} /></td>
                  <td className={td}><Rate w={s.laneWins} n={s.laneGames} min={minGames} /></td>
                </tr>
              );
            })}
          </Table>
        </Card>

        <Card title="많이 한 챔피언" Icon={Trophy}>
          <Table head={['챔피언', '판', '승률', 'KDA']}>
            {p.champions.slice(0, 10).map((c) => (
              <tr key={c.championId}>
                <td className={td}>
                  <span className="inline-flex items-center gap-1.5">
                    {champ(c.championId) && <img src={champ(c.championId)!.icon} alt="" className="h-5 w-5 rounded" />}
                    {champ(c.championId)?.name ?? c.championId}
                  </span>
                </td>
                <td className={td}>{c.games}</td>
                <td className={td}><Rate w={c.wins} n={c.games} min={minGames} /></td>
                <td className={`${td} tabular-nums`}>{c.kda}</td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title="팀원 궁합" Icon={Handshake}>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="text-xs text-white/65">잘 맞는 팀원</div>
            <div className="text-xs text-white/65">안 맞는 팀원</div>
            <div>{mateSplit.good.length === 0 ? <span className="text-white/35">—</span> : mateSplit.good.map((m) => <div key={m.key} className="flex justify-between gap-2"><span>{m.name}</span><Rate w={m.wins} n={m.games} min={minGames} /></div>)}</div>
            <div>{mateSplit.bad.length === 0 ? <span className="text-white/35">—</span> : mateSplit.bad.map((m) => <div key={m.key} className="flex justify-between gap-2"><span>{m.name}</span><Rate w={m.wins} n={m.games} min={minGames} /></div>)}</div>
          </div>
        </Card>

        <Card title="상대 전적" Icon={Users}>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="text-xs text-white/65">잘 이기는 상대</div>
            <div className="text-xs text-white/65">천적 · 자주 지는 상대</div>
            <div>{foeSplit.good.length === 0 ? <span className="text-white/35">—</span> : foeSplit.good.map((m) => <div key={m.key} className="flex justify-between gap-2"><span>{m.name}</span><Rate w={m.wins} n={m.games} min={minGames} /></div>)}</div>
            <div>{foeSplit.bad.length === 0 ? <span className="text-white/35">—</span> : foeSplit.bad.map((m) => <div key={m.key} className="flex justify-between gap-2"><span>{m.name}</span><Rate w={m.wins} n={m.games} min={minGames} /></div>)}</div>
          </div>
        </Card>
      </div>

      <Card title="맞라인 1:1 상대별" Icon={Swords}>
        <Table head={['라인', '상대', '판', '경기 승률', '라인전 승률', 'CS 차']}>
          {lanes.map((l) => (
            <tr key={`${l.pos}|${l.name}`}>
              <td className={td}>{POS_KR[l.pos]}</td>
              <td className={td}>{l.name}</td>
              <td className={td}>{l.games}</td>
              <td className={td}><Rate w={l.wins} n={l.games} min={minGames} /></td>
              <td className={td}><Rate w={l.laneWins} n={l.laneGames} min={minGames} /></td>
              <td className={`${td} tabular-nums`}>{signed(l.cs)}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}

// ============================================================================
// 탭: 최근 경기
// ============================================================================

function Recent({ period, players, focus, setFocus, champ }: {
  period: string; players: Player[]; focus: string; setFocus: (k: string) => void;
  champ: (id: number) => { name: string; icon: string } | undefined;
}) {
  const url = useUrl();
  const prefSize = usePrefs().prefs.pageSize;
  const [query, setQuery] = useState(url.get('t_q'));
  const page = Number(url.get('t_page')) || 1;
  const pageSize = Number(url.get('t_size')) || prefSize;
  const [got, setGot] = useState<{ total: number; rows: Game[] } | 'error' | null>(null);
  const params = new URLSearchParams({ page: String(page), size: String(pageSize) });
  if (period) params.set('period', period);
  if (focus) params.set('player', focus);
  if (query.trim()) params.set('any', players.filter((p) => matches(p.name, query)).map((p) => p.key).join(','));
  const ask = params.toString();
  useEffect(() => {
    const ac = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/lolbugi/scrim-stats/matches?${ask}`, { signal: ac.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then(setGot)
        .catch(() => { if (!ac.signal.aborted) setGot('error'); });
    }, 200);
    return () => { clearTimeout(timer); ac.abort(); };
  }, [ask, players]); // players 가 바뀌면(새로 수집) 다시 받는다
  const data = got && got !== 'error' ? got : { total: 0, rows: [] };
  // 없는 쪽 주소면 첫 쪽으로
  useEffect(() => { if (data.total > 0 && (page - 1) * pageSize >= data.total) url.set({ t_page: '' }); }, [data.total, page, pageSize]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = {
    page, pageSize, query, totalItems: data.total, totalPages: Math.max(1, Math.ceil(data.total / pageSize)),
    setPage: (n: number) => { url.set({ t_page: n > 1 ? String(n) : '' }); window.scrollTo({ top: 0 }); },
    setPageSize: (n: number) => url.set({ t_size: n === prefSize ? '' : String(n) }),
    setQuery: (q: string) => { setQuery(q); url.set({ t_q: q }); },
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <PlayerSelect players={players} value={focus} onChange={setFocus} emptyLabel="전체 선수" width="w-44" />
        <ListSearch t={t} placeholder="함께 뛴 사람 검색 · 초성도 됨" />
      </div>
      {got === null && <p className="scrim-panel p-5 text-sm text-white/70">불러오는 중…</p>}
      {got === 'error' && <p className="scrim-panel p-5 text-sm text-white/70">경기 기록을 불러오지 못했어요</p>}
      {got && got !== 'error' && got.total === 0 && <p className="scrim-panel p-5 text-center text-sm text-white/70">조건에 맞는 판이 없어요</p>}
      {data.rows.map((g) => (
        <div key={g.id} className="scrim-panel scrim-rise p-3.5">
          <div className="mb-2 flex items-center justify-between text-xs text-white/65">
            <span>{new Date(g.playedAt).toLocaleString('ko-KR')} · {g.name ?? '내전'} · {Math.floor(g.durationSec / 60)}분</span>
            
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {(['BLUE', 'RED'] as const).map((side) => {
              const won = side === 'BLUE' ? g.blueWin : !g.blueWin;
              return (
                <div key={side} className={`rounded-xl p-2.5 ring-1 ring-inset ${side === 'BLUE' ? 'bg-sky-500/[0.07]' : 'bg-rose-500/[0.07]'} ${won ? 'ring-emerald-300/40' : 'ring-white/[0.06] opacity-80'}`}>
                  <div className="mb-1 flex items-center justify-between text-xs font-bold"><span className={side === 'BLUE' ? 'text-sky-300' : 'text-rose-300'}>{side === 'BLUE' ? 'BLUE' : 'RED'}</span><span className={won ? 'text-emerald-300' : 'text-white/65'}>{won ? '승리' : '패배'}</span></div>
                  {POS.map((pos) => {
                    const pl = g.players.find((x) => x.side === side && x.position === pos);
                    if (!pl) return null;
                    return (
                      <div key={pos} className="flex items-center gap-2 py-0.5 text-xs">
                        <span className="w-8 text-white/65">{POS_KR[pos]}</span>
                        {champ(pl.championId) && <img src={champ(pl.championId)!.icon} alt="" className="h-5 w-5 rounded" title={champ(pl.championId)!.name} />}
                        <span className="flex-1 truncate"><span className={pl.key === focus ? 'font-bold text-amber-200' : ''}>{pl.name}</span>{pl.mvp && <Crown className="ml-1 inline h-3 w-3 text-amber-400" />}</span>
                        <span className="tabular-nums text-white/65">{pl.kills}/{pl.deaths}/{pl.assists}</span>
                        <span className="w-10 text-right tabular-nums">{pl.aiScore}</span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <Footer t={t} />
    </div>
  );
}

// ============================================================================
// 탭: 계정 연결 (딥롤 계정 ↔ 회원)
// ============================================================================

function Accounts({ accounts, members }: { accounts: Account[]; members: MemberLite[] }) {
  const router = useRouter();
  const [showAll, setShowAll] = useState(false);
  const [list, setList] = useState<Account[]>(accounts);
  const [showDeparted, setShowDeparted] = useState(false);
  const memberOptions = useMemo(
    () => members.filter((m) => m.status !== 'LEFT').sort((x, y) => x.name.localeCompare(y.name))
      .map((m) => ({ value: String(m.id), label: m.name, sub: m.lolId ?? undefined })),
    [members],
  );
  const label = (a: Account) => `${a.riotName}#${a.riotTag} ${a.member?.name ?? ''}`;
  // 나간 사람으로 표시한 미연결 계정은 아래 접힌 묶음으로 뺀다
  const isDeparted = (a: Account) => a.departed && !a.memberId;
  const t = useTable(list.filter((a) => !isDeparted(a)), { urlKey: 't', searchText: label });
  const departedAccounts = list.filter((a) => isDeparted(a) && matches(label(a), t.query));

  useEffect(() => { setList(accounts); }, [accounts]);

  // "그룹 밖 포함" 켜면 서버에 재요청 (?all=1)
  useEffect(() => {
    if (!showAll) { setList(accounts); return; }
    let cancelled = false;
    fetch('/api/lolbugi/scrim-stats/accounts?all=1')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Account[] | null) => { if (!cancelled && d) setList(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [showAll, accounts]);

  const link = async (puuid: string, memberId: number | null) => {
    const r = await fetch(`/api/lolbugi/scrim-stats/accounts/${encodeURIComponent(puuid)}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ memberId }),
    });
    if (!r.ok) { toast.error('저장 실패'); return; }
    const d = await r.json().catch(() => null) as { profile?: { lolId?: [string | null, string]; currentTier?: [string | null, string | null] } | null } | null;
    const ch = d?.profile ?? {};
    const parts = [
      ch.lolId && `롤 아이디 → ${ch.lolId[1]}`,
      ch.currentTier && `현재 티어 ${ch.currentTier[0] ?? '-'} → ${ch.currentTier[1] ?? '-'}`,
    ].filter(Boolean);
    toast.success(parts.length ? `연결 저장 · 회원 정보 갱신 · ${parts.join(' · ')}` : '연결 저장');
    router.refresh();
  };
  const setDeparted = async (a: Account, departed: boolean) => {
    const r = await fetch(`/api/lolbugi/scrim-stats/accounts/${encodeURIComponent(a.puuid)}/departed`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ departed }),
    });
    if (!r.ok) { toast.error('저장 실패'); return; }
    setList((prev) => prev.map((x) => (x.puuid === a.puuid ? { ...x, departed } : x)));
    toast.success(departed ? `${a.riotName} · 나간 사람으로 옮김` : `${a.riotName} · 미연결로 되돌림`);
    router.refresh();
  };
  const autoLink = async () => {
    const r = await fetch('/api/lolbugi/scrim-stats/accounts/auto-link', { method: 'POST' });
    const d = r.ok ? await r.json() : null;
    toast.success(`롤 아이디 일치 · ${d?.linked ?? 0}개 연결`);
    router.refresh();
  };

  return (
    <Card title="딥롤 계정 ↔ 회원 연결 · 부계정 묶기" Icon={Link2}
      right={
        <div className="flex flex-wrap items-center gap-2">
          <ListSearch t={t} placeholder="계정·회원 검색 · 초성도 됨" />
          <label className="flex items-center gap-1 text-xs text-white/65">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> 그룹 밖 계정(용병) 포함
          </label>
          <button type="button" onClick={autoLink} className="scrim-ghost">롤 아이디로 자동 연결</button>
        </div>
      }>
      <Table head={['계정', ...['솔랭 티어', '내전 기록', '수집된 판', '과거 수집'].map((x) => ({ label: x, className: wide })), '회원']}>
        {t.data.map((a) => (
          <tr key={a.puuid}>
            <td className={`${td} max-w-[8.5rem] truncate font-medium sm:max-w-none`}>{a.riotName}<span className="text-white/65">#{a.riotTag}</span>{!a.inGroup && <span className="ml-1 text-xs text-white/65">(그룹 밖)</span>}</td>
            <td className={`${td} ${wide}`}><TierBadge tier={deeplolTierLabel(a.soloTier, a.soloLp)} /></td>
            <td className={`${td} ${wide}`}>{a.groupGames != null ? `${a.groupGames}판 ${a.groupWins}승` : '-'}</td>
            <td className={`${td} ${wide}`}>{a._count.players}</td>
            <td className={`${td} ${wide}`}>{a.inGroup ? (a.scanDone ? '완료' : <span className="text-amber-400">진행 중</span>) : '-'}</td>
            <td className={td}>
              <div className="flex flex-wrap items-center gap-1.5">
                <SearchSelect
                  value={a.memberId ? String(a.memberId) : ''}
                  onChange={(v) => link(a.puuid, v ? Number(v) : null)}
                  emptyLabel="미연결"
                  placeholder="회원 검색"
                  tone="warn"
                  width="w-36 sm:w-44"
                  options={memberOptions}
                />
                {!a.memberId && (
                  <button type="button" onClick={() => setDeparted(a, true)} className="scrim-ghost whitespace-nowrap text-xs"
                    title="모임을 나간 사람 — 미연결 목록·랭킹에서 빠지고, 함께 뛴 판은 다른 사람 통계에 그대로 남음">
                    나간 사람
                  </button>
                )}
              </div>
            </td>
          </tr>
        ))}
      </Table>
      <Empty t={t} text="계정 없음" />
      <Footer t={t} />
      {departedAccounts.length > 0 && (
        <div className="mt-4">
          <button type="button" onClick={() => setShowDeparted((v) => !v)}
            className="flex items-center gap-1 text-xs text-white/55 hover:text-white/80">
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showDeparted ? '' : '-rotate-90'}`} />
            나간 사람 {departedAccounts.length}
          </button>
          {showDeparted && (
            <div className="mt-2">
              <Table head={['계정', '솔랭 티어', '내전 기록', '수집된 판', '']}>
                {departedAccounts.map((a) => (
                  <tr key={a.puuid} className="text-white/55">
                    <td className={td}>{a.riotName}<span className="text-white/65">#{a.riotTag}</span></td>
                    <td className={td}><TierBadge tier={deeplolTierLabel(a.soloTier, a.soloLp)} /></td>
                    <td className={td}>{a.groupGames != null ? `${a.groupGames}판 ${a.groupWins}승` : '-'}</td>
                    <td className={td}>{a._count.players}</td>
                    <td className={td}>
                      <button type="button" onClick={() => setDeparted(a, false)} className="scrim-ghost text-xs">되돌리기</button>
                    </td>
                  </tr>
                ))}
              </Table>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
