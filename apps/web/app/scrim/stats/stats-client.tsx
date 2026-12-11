'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BarChart3, RefreshCw, Trophy, Users, Swords, Handshake, Crosshair, UserRound,
  History, Link2, CalendarDays, Activity, Crown, Flame, Snowflake,
  Settings as SettingsIcon, Target, Eye, EyeOff, X as XIcon,
  Search, ChevronDown,
} from 'lucide-react';
import { toast } from 'sonner';
import { deeplolTierLabel } from '@/lib/lol';
import { TierChip, ConfidenceTag, PageHeader, Chip } from '../ui';
import SearchSelect, { matches } from '../search-select';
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
  recent: {
    id: string; playedAt: string; name: string | null; durationSec: number; blueWin: boolean;
    players: { key: string; name: string; side: string; position: string; championId: number; kills: number; deaths: number; assists: number; aiScore: number; win: boolean; mvp: boolean }[];
  }[];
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
          <button type="button" onClick={onClose} className="rounded p-1 text-white/45 hover:bg-muted">
            <XIcon className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-3 text-[11px] text-white/45">숨긴 탭 · 일반 관리자에게 안 보임</p>
        <ul className="divide-y divide-border">
          {TABS.map((t) => {
            const on = draft[t.id];
            return (
              <li key={t.id} className="flex items-center gap-2 py-2">
                <t.Icon className="h-4 w-4 flex-shrink-0 text-white/45" />
                <span className="flex-1 text-sm">{t.label}</span>
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, [t.id]: !prev[t.id] }))}
                  className={
                    on
                      ? 'inline-flex items-center gap-1 rounded-md border border-emerald-400/60 bg-emerald-400/10 px-2.5 py-1 text-xs font-semibold text-emerald-400 hover:bg-emerald-400/20'
                      : 'inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-white/45 hover:bg-accent hover:text-foreground'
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
  if (games < min) return 'text-white/45/60';
  if (r >= 60) return 'text-emerald-400 font-semibold';
  if (r >= 50) return 'text-sky-300';
  if (r >= 40) return 'text-amber-300';
  return 'text-rose-400';
}

function Rate({ w, n, min }: { w: number; n: number; min: number }) {
  const r = pct(w, n);
  return (
    <span className="inline-flex items-center gap-1.5" title={`${n}판 ${w}승`}>
      <span className={`tabular-nums ${rateClass(r, n, min)}`}>{r}%</span>
      <ConfidenceTag games={n} />
    </span>
  );
}

// games 를 주면 판수가 적을 때 「잠정」 표시 — 추천·체감 티어는 판수가 쌓여야 믿을 만하다
function TierBadge({ tier, games }: { tier: string | null; games?: number }) {
  if (!tier) return <span className="text-white/30">-</span>;
  return <TierChip tier={tier} provisional={games != null && games < 15} />;
}

function Delta({ d }: { d: number | null }) {
  if (d == null) return <span className="text-[11px] text-white/45">판수 부족</span>;
  if (Math.abs(d) < 0.1) return <span className="text-[11px] text-white/45">유지</span>;
  return d > 0
    ? <span className="whitespace-nowrap text-[11px] font-semibold text-emerald-400">▲{d}단계</span>
    : <span className="whitespace-nowrap text-[11px] font-semibold text-rose-400">▼{-d}단계</span>;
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
    <section className="scrim-panel scrim-rise p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight text-white">
          {Icon && <Icon className="h-4 w-4 text-violet-300" />} {title}
        </h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function Table({ head, children }: { head: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-white/[0.08] text-left text-[11px] text-white/40">
            {head.map((h, i) => <th key={i} className="whitespace-nowrap px-2 py-1.5 font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.04] [&>tr]:transition-colors [&>tr:hover]:bg-white/[0.03]">{children}</tbody>
      </table>
    </div>
  );
}

const td = 'whitespace-nowrap px-2 py-2';

/** 긴 목록은 처음에 일부만 보여주고 「더 보기」로 늘린다 */
function useLimit<T>(rows: T[], step: number, resetKey: unknown) {
  const [n, setN] = useState(step);
  const [key, setKey] = useState(resetKey);
  if (key !== resetKey) { setKey(resetKey); setN(step); }
  const more = rows.length > n ? (
    <div className="mt-3 flex items-center justify-center gap-3 text-xs text-white/45">
      <span>{n} / {rows.length}개 표시</span>
      <button type="button" onClick={() => setN(n + step)} className="scrim-ghost">{Math.min(step, rows.length - n)}개 더 보기</button>
      <button type="button" onClick={() => setN(rows.length)} className="scrim-ghost">전부 보기</button>
    </div>
  ) : null;
  return [rows.slice(0, n), more] as const;
}

// ============================================================================
// 본체
// ============================================================================

export default function StatsClient({
  summary, champions, accounts, members,
}: { summary: Summary; champions: Champions; accounts: Account[]; members: MemberLite[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>('overview');
  const [isSuper, setIsSuper] = useState(false);
  const [tabVis, setTabVis] = useState<Record<TabId, boolean>>(() =>
    TABS.reduce((acc, t) => ({ ...acc, [t.id]: true }), {} as Record<TabId, boolean>),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [minGames, setMinGames] = useState(3);
  const [focus, setFocus] = useState<string>('');
  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState('');
  const prevSyncingRef = useRef(false);

  const champ = (id: number) => champions.champions[String(id)];
  const players = summary.players;
  const groupPlayers = useMemo(() => players.filter((p) => p.inGroup), [players]);
  const nameOf = useMemo(() => new Map(players.map((p) => [p.key, p.name])), [players]);

  // role + 탭 가시성
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/api/auth/me').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/settings/stats-tabs').then((r) => (r.ok ? r.json() : null)),
    ]).then(([me, tabs]) => {
      if (cancelled) return;
      if (me?.user?.role === 'SUPER') setIsSuper(true);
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
        kicker="Scrim · Stats"
        title="랭킹 · 통계"
        sub={
          <>
            <Chip className="!text-white/80">내전 {summary.totals.matches}판 기준</Chip>
            <Chip>{fmtDate(summary.totals.from)} ~ {fmtDate(summary.totals.to)}</Chip>
            {summary.lastSync && <Chip>마지막 수집 {new Date(summary.lastSync.startedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</Chip>}
          </>
        }
        right={
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-white/50">
            최소 판수
            <select value={minGames} onChange={(e) => setMinGames(Number(e.target.value))}
              className="rounded-lg border border-white/10 bg-black/40 px-1.5 py-1 text-xs text-white">
              {[1, 3, 5, 10].map((n) => <option key={n} value={n}>{n}판</option>)}
            </select>
          </label>
          <button type="button" onClick={startSync} disabled={syncing} className="scrim-btn disabled:opacity-50">
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? `수집 중 · ${progress || '준비'}` : '새 기록 가져오기'}
          </button>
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

      <div className="scrim-rise mb-5 flex flex-wrap gap-1 rounded-xl bg-white/[0.03] p-1 ring-1 ring-inset ring-white/[0.06]" style={{ animationDelay: '60ms' }}>
        {TABS.filter((t) => tabVis[t.id] || (isSuper && settingsOpen)).map(({ id, label, Icon }) => (
          <button key={id} type="button" onClick={() => setTab(id)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs transition-all ${
              tab === id ? 'bg-white/10 font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]' : 'text-white/50 hover:bg-white/[0.04] hover:text-white'}`}>
            <Icon className="h-3.5 w-3.5" /> {label}
            {!tabVis[id] && isSuper && (
              <span className="rounded border border-rose-400/40 bg-rose-400/10 px-1 text-[9px] text-rose-400">숨김</span>
            )}
          </button>
        ))}
      </div>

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
      {tab === 'ranking' && <Ranking players={groupPlayers} minGames={minGames} onPick={(k) => { setFocus(k); setTab('player'); }} />}
      {tab === 'lanes' && <Lanes summary={summary} minGames={minGames} onPick={(k) => { setFocus(k); setTab('player'); }} />}
      {tab === 'matchups' && <Matchups summary={summary} minGames={minGames} focus={focus} setFocus={setFocus} players={groupPlayers} />}
      {tab === 'synergy' && <PairsView kind="synergy" summary={summary} minGames={minGames} focus={focus} setFocus={setFocus} players={groupPlayers} />}
      {tab === 'rivals' && <PairsView kind="rivals" summary={summary} minGames={minGames} focus={focus} setFocus={setFocus} players={groupPlayers} />}
      {tab === 'player' && <PlayerDetail summary={summary} minGames={minGames} focus={focus} setFocus={setFocus} players={groupPlayers} champ={champ} />}
      {tab === 'recent' && <Recent summary={summary} champ={champ} nameOf={nameOf} />}
      {tab === 'scorecard' && <ScorecardTab />}
      {tab === 'accounts' && <Accounts accounts={accounts} members={members} />}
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
            <li>🎮 내전 <b>{month.games}판</b> · 참가 {month.players}명</li>
            {month.mvp && <li>👑 MVP · AI 점수 평균 <b>{month.mvp.name}</b> — {month.mvp.avgAi}점 · {month.mvp.games}판</li>}
            {month.mostPlayed && <li>🔥 최다 출전 <b>{month.mostPlayed.name}</b> — {month.mostPlayed.games}판</li>}
            {month.bestWinRate && <li>📈 최고 승률(5판↑) <b>{month.bestWinRate.name}</b> — {month.bestWinRate.winRate}% · {month.bestWinRate.games}판</li>}
            {month.bestDuo && <li>🤝 최고 궁합(3판↑) <b>{month.bestDuo.a} + {month.bestDuo.b}</b> — {month.bestDuo.winRate}% · {month.bestDuo.games}판</li>}
          </ul>
        ) : <p className="text-xs text-white/45">기록 없음</p>}
        {summary.monthly.length > 1 && (
          <details className="mt-3 text-xs">
            <summary className="cursor-pointer text-white/45">지난 달 보기</summary>
            <ul className="mt-2 space-y-1.5">
              {summary.monthly.slice(1).map((m) => (
                <li key={m.month} className="text-white/45">
                  <b className="text-foreground">{m.month}</b> {m.games}판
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
            {hot.length ? hot.map((p) => <div key={p.key}>{p.name} <b className="text-emerald-400">{p.streak}연승</b></div>) : <div className="text-white/45">없음</div>}
          </div>
          <div>
            <div className="mb-1 flex items-center gap-1 text-sky-300"><Snowflake className="h-3.5 w-3.5" /> 연패 중</div>
            {cold.length ? cold.map((p) => <div key={p.key}>{p.name} <b className="text-rose-400">{-p.streak}연패</b></div>) : <div className="text-white/45">없음</div>}
          </div>
        </div>
      </Card>

      <Card title="최근 30일 활동" Icon={CalendarDays}>
        {summary.activity.length === 0 ? (
          <p className="text-xs text-white/40">회원 없음</p>
        ) : (
          <>
            <p className="mb-2 text-xs text-white/45">
              활동 회원 {summary.activity.length - inactive.length}명 · 30일간 내전 없음 {inactive.length}명
            </p>
            <Paged
              rows={summary.activity}
              pageSize={10}
              render={(a) => (
                <tr key={a.memberId} className={a.games30d === 0 ? 'text-white/45' : ''}>
                  <td className={td}>{a.name}</td>
                  <td className={td}>{a.games30d}</td>
                  <td className={td}>{a.games}</td>
                  <td className={td}>{fmtDate(a.lastPlayedAt)}</td>
                  <td className={td}>{a.linked ? '연결됨' : <span className="text-amber-400">미연결</span>}</td>
                </tr>
              )}
              head={['회원', '30일', '전체', '마지막 내전', '딥롤 계정']}
            />
          </>
        )}
      </Card>

      <Card title="최근 30일 참여 순위" Icon={Activity}>
        <Paged
          rows={[...summary.players].filter((p) => p.inGroup && p.games30d > 0).sort((a, b) => b.games30d - a.games30d)}
          pageSize={10}
          render={(p) => (
            <tr key={p.key}>
              <td className={td}>{p.name}</td>
              <td className={td}>{p.games30d}</td>
              <td className={td}>{p.games}</td>
              <td className={td}><Rate w={p.wins} n={p.games} min={minGames} /></td>
              <td className={td}><Form form={p.recentForm} /></td>
            </tr>
          )}
          head={['선수', '30일', '전체', '승률', '최근 10판']}
        />
      </Card>
    </div>
  );
}

// 공통 페이지네이션 테이블 — 상위 N개 + 좌우 페이징
function Paged<T>({
  rows, pageSize, render, head,
}: {
  rows: T[];
  pageSize: number;
  render: (r: T, i: number) => React.ReactNode;
  head: React.ReactNode[];
}) {
  const [page, setPage] = useState(1);
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safe = Math.min(page, totalPages);
  const start = (safe - 1) * pageSize;
  const slice = rows.slice(start, start + pageSize);

  return (
    <>
      <Table head={head}>
        {slice.map(render)}
      </Table>
      {totalPages > 1 && (
        <div className="mt-2 flex items-center justify-between text-xs text-white/45">
          <span>
            {total}명 중 {start + 1}–{Math.min(start + pageSize, total)}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safe <= 1}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border disabled:opacity-30 hover:bg-accent hover:text-foreground"
              aria-label="이전"
            >
              ‹
            </button>
            <span className="tabular-nums">
              {safe} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safe >= totalPages}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border disabled:opacity-30 hover:bg-accent hover:text-foreground"
              aria-label="다음"
            >
              ›
            </button>
          </div>
        </div>
      )}
    </>
  );
}

// ============================================================================
// 탭: 티어 · 랭킹 (추천 내부티어 · 체감 티어)
// ============================================================================

type SortKey = 'rating' | 'winRate' | 'games' | 'kda' | 'avgAi' | 'tierDelta';

function Ranking({ players, minGames, onPick }: { players: Player[]; minGames: number; onPick: (k: string) => void }) {
  const [sort, setSort] = useState<SortKey>('winRate');
  const [q, setQ] = useState('');
  const list = players.filter((p) => p.games >= minGames && matches(p.name, q)).sort((a, b) => ((b[sort] ?? -99) as number) - ((a[sort] ?? -99) as number));
  const SortBtn = ({ k, label }: { k: SortKey; label: string }) => (
    <button type="button" onClick={() => setSort(k)} className={sort === k ? 'font-semibold text-foreground' : ''}>{label}{sort === k ? ' ▼' : ''}</button>
  );
  return (
    <Card title="랭킹" Icon={Trophy}
      right={<SearchBox value={q} onChange={setQ} placeholder="선수 검색" />}>
      <Table head={['#', '선수', '출발 티어', <SortBtn key="g" k="games" label="판" />,
        <SortBtn key="w" k="winRate" label="승률" />, <SortBtn key="k" k="kda" label="KDA" />, <SortBtn key="a" k="avgAi" label="AI 점수" />]}>
        {list.map((p, i) => (
          <tr key={p.key} className="cursor-pointer hover:bg-white/[0.05]" onClick={() => onPick(p.key)}>
            <td className={td}>{i + 1}</td>
            <td className={`${td} font-semibold text-white`}>{p.name}</td>
            <td className={td}><TierBadge tier={p.baseTier} /><div className="mt-0.5 text-[10px] text-white/35">{p.soloTier ? '솔랭' : p.currentTier ? '회원 정보' : '추정'}</div></td>
            <td className={td}>{p.games}</td>
            <td className={td}><Rate w={p.wins} n={p.games} min={minGames} /></td>
            <td className={`${td} tabular-nums`}>{p.kda}</td>
            <td className={`${td} tabular-nums`}>{p.avgAi}</td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}

// ============================================================================
// 탭: 라인별 (라이너 승률 · 라인전 지표)
// ============================================================================

function Lanes({ summary, minGames, onPick }: { summary: Summary; minGames: number; onPick: (k: string) => void }) {
  const [pos, setPos] = useState<string>('TOP');
  const groupKeys = new Set(summary.players.filter((p) => p.inGroup).map((p) => p.key));
  const list = (summary.positions[pos] ?? []).filter((x) => groupKeys.has(x.key) && x.games >= minGames);
  return (
    <Card title="라인별 순위" Icon={Crosshair}
      right={
        <div className="flex gap-1">
          {POS.map((p) => (
            <button key={p} type="button" onClick={() => setPos(p)}
              className={`rounded-lg px-2.5 py-1 text-xs transition-colors ${pos === p ? 'bg-violet-400/20 font-semibold text-white ring-1 ring-inset ring-violet-300/40' : 'text-white/50 hover:bg-white/5 hover:text-white'}`}>
              {POS_KR[p]}
            </button>
          ))}
        </div>
      }>
      <Table head={['#', '선수', '판', '승률', '라인전 승률', 'CS 차', '라인 점수', 'KDA', 'AI 점수']}>
        {list.map((x, i) => (
          <tr key={x.key} className="cursor-pointer hover:bg-white/[0.05]" onClick={() => onPick(x.key)}>
            <td className={td}>{i + 1}</td>
            <td className={`${td} font-medium`}>{x.name}</td>
            <td className={td}>{x.games}</td>
            <td className={td}><Rate w={x.wins} n={x.games} min={minGames} /></td>
            <td className={td}><Rate w={x.laneWins} n={x.laneGames} min={minGames} /></td>
            <td className={`${td} tabular-nums ${x.avgCsDiff > 0 ? 'text-emerald-400' : x.avgCsDiff < 0 ? 'text-rose-400' : ''}`}>{signed(x.avgCsDiff)}</td>
            <td className={`${td} tabular-nums`}>{x.avgLaneScore15}</td>
            <td className={`${td} tabular-nums`}>{x.kda}</td>
            <td className={`${td} tabular-nums`}>{x.avgAi}</td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}

// ============================================================================
// 탭: 맞라인 상대 (a vs b 매치업)
// ============================================================================

function PlayerSelect({ players, value, onChange, allowAll = true }: { players: Player[]; value: string; onChange: (v: string) => void; allowAll?: boolean }) {
  return (
    <SearchSelect
      value={value}
      onChange={onChange}
      emptyLabel={allowAll ? '전체 선수' : undefined}
      placeholder="선수 검색"
      options={[...players].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.key, label: p.name, sub: `${p.games}판` }))}
    />
  );
}

function Matchups({ summary, minGames, focus, setFocus, players }: { summary: Summary; minGames: number; focus: string; setFocus: (k: string) => void; players: Player[] }) {
  const [pos, setPos] = useState<string>('');
  const rows = summary.matchups
    .filter((m) => (!pos || m.pos === pos) && m.games >= minGames)
    .filter((m) => !focus || m.a === focus || m.b === focus)
    .map((m) => {
      // 선택한 선수가 있으면 그 선수 기준으로 뒤집어서 보여준다
      if (focus && m.b === focus) {
        return {
          ...m, a: m.b, b: m.a, aName: m.bName, bName: m.aName, aWins: m.games - m.aWins,
          aLaneWins: m.laneGames - m.aLaneWins, aCsDiff: -m.aCsDiff, aKillDiff: -m.aKillDiff,
        };
      }
      return m;
    })
    .sort((a, b) => b.games - a.games);
  const [shown, more] = useLimit(rows, 30, `${focus}|${pos}|${minGames}`);

  return (
    <Card title="맞라인 1:1 전적" Icon={Swords}
      right={
        <div className="flex items-center gap-2">
          <PlayerSelect players={players} value={focus} onChange={setFocus} />
          <select value={pos} onChange={(e) => setPos(e.target.value)} className="rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs text-white">
            <option value="">전 라인</option>
            {POS.map((p) => <option key={p} value={p}>{POS_KR[p]}</option>)}
          </select>
        </div>
      }>
      <Table head={['라인', '선수', '상대', '판', '경기 승률', '라인전 승률', 'CS 차', '킬−데스 차']}>
        {shown.map((m) => (
          <tr key={`${m.pos}|${m.a}|${m.b}`}>
            <td className={td}>{POS_KR[m.pos] ?? m.pos}</td>
            <td className={`${td} font-medium`}>{m.aName}</td>
            <td className={td}>{m.bName}</td>
            <td className={td}>{m.games}</td>
            <td className={td}><Rate w={m.aWins} n={m.games} min={minGames} /></td>
            <td className={td}><Rate w={m.aLaneWins} n={m.laneGames} min={minGames} /></td>
            <td className={`${td} tabular-nums ${m.aCsDiff > 0 ? 'text-emerald-400' : m.aCsDiff < 0 ? 'text-rose-400' : ''}`}>{signed(m.aCsDiff)}</td>
            <td className={`${td} tabular-nums`}>{signed(m.aKillDiff)}</td>
          </tr>
        ))}
      </Table>
      {more}
      {rows.length === 0 && <p className="py-6 text-center text-xs text-white/45">맞대결 기록 없음 · 최소 판수 낮추기</p>}
    </Card>
  );
}

// ============================================================================
// 탭: 팀원 궁합 / 상대 전적
// ============================================================================

function PairsView({ kind, summary, minGames, focus, setFocus, players }: {
  kind: 'synergy' | 'rivals'; summary: Summary; minGames: number; focus: string; setFocus: (k: string) => void; players: Player[];
}) {
  const [order, setOrder] = useState<'best' | 'worst' | 'games'>('games');
  const groupKeys = new Set(players.map((p) => p.key));
  const base = (kind === 'synergy' ? summary.synergy : summary.rivals)
    .filter((x) => x.games >= minGames && groupKeys.has(x.a) && groupKeys.has(x.b))
    .filter((x) => !focus || x.a === focus || x.b === focus)
    .map((x) => {
      const w = kind === 'synergy' ? (x as { wins: number }).wins : (x as { aWins: number }).aWins;
      if (focus && x.b === focus) {
        return { ...x, a: x.b, b: x.a, aName: x.bName, bName: x.aName, w: kind === 'synergy' ? w : x.games - w };
      }
      return { ...x, w };
    });
  const rows = [...base].sort((a, b) =>
    order === 'games' ? b.games - a.games
      : order === 'best' ? b.w / b.games - a.w / a.games || b.games - a.games
        : a.w / a.games - b.w / b.games || b.games - a.games);
  const [shown, more] = useLimit(rows, 30, `${kind}|${focus}|${order}|${minGames}`);

  return (
    <Card title={kind === 'synergy' ? '팀원 궁합 · 같은 팀 승률' : '상대 전적 · 맞붙었을 때 승률'} Icon={kind === 'synergy' ? Handshake : Users}
      right={
        <div className="flex items-center gap-2">
          <PlayerSelect players={players} value={focus} onChange={setFocus} />
          <select value={order} onChange={(e) => setOrder(e.target.value as typeof order)} className="rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs text-white">
            <option value="games">판수 순</option>
            <option value="best">승률 높은 순</option>
            <option value="worst">승률 낮은 순</option>
          </select>
        </div>
      }>
      <Table head={kind === 'synergy' ? ['선수', '팀원', '함께 한 판', '승률'] : ['선수', '상대', '맞붙은 판', '선수 승률']}>
        {shown.map((x) => (
          <tr key={`${x.a}|${x.b}`}>
            <td className={`${td} font-medium`}>{x.aName}</td>
            <td className={td}>{x.bName}</td>
            <td className={td}>{x.games}</td>
            <td className={td}><Rate w={x.w} n={x.games} min={minGames} /></td>
          </tr>
        ))}
      </Table>
      {more}
      {rows.length === 0 && <p className="py-6 text-center text-xs text-white/45">기록 없음 · 최소 판수 낮추기</p>}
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
  const p = players.find((x) => x.key === focus) ?? players[0];
  if (!p) return <p className="text-xs text-white/40">선수 없음</p>;
  const groupKeys = new Set(players.map((x) => x.key));
  const mates = summary.synergy.filter((s) => (s.a === p.key || s.b === p.key) && s.games >= minGames)
    .map((s) => ({ name: s.a === p.key ? s.bName : s.aName, key: s.a === p.key ? s.b : s.a, games: s.games, wins: s.wins }))
    .filter((s) => groupKeys.has(s.key));
  const foes = summary.rivals.filter((s) => (s.a === p.key || s.b === p.key) && s.games >= minGames)
    .map((s) => ({ name: s.a === p.key ? s.bName : s.aName, key: s.a === p.key ? s.b : s.a, games: s.games, wins: s.a === p.key ? s.aWins : s.games - s.aWins }))
    .filter((s) => groupKeys.has(s.key));
  const byRate = <T extends { games: number; wins: number }>(xs: T[], dir: 1 | -1) =>
    [...xs].sort((a, b) => dir * (b.wins / b.games - a.wins / a.games) || b.games - a.games).slice(0, 5);
  const lanes = summary.matchups.filter((m) => (m.a === p.key || m.b === p.key) && m.games >= minGames)
    .map((m) => m.a === p.key
      ? { pos: m.pos, name: m.bName, games: m.games, wins: m.aWins, laneGames: m.laneGames, laneWins: m.aLaneWins, cs: m.aCsDiff }
      : { pos: m.pos, name: m.aName, games: m.games, wins: m.games - m.aWins, laneGames: m.laneGames, laneWins: m.laneGames - m.aLaneWins, cs: -m.aCsDiff })
    .sort((a, b) => b.games - a.games);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <PlayerSelect players={players} value={p.key} onChange={setFocus} allowAll={false} />
        <ConfidenceTag games={p.games} />
        <span className="text-xs text-white/40">{p.accounts.join(', ')}</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ['승률', `${p.winRate}%`, `${p.games}판 ${p.wins}승`],
          ['KDA', `${p.kda}`, `${p.kills}/${p.deaths}/${p.assists}`],
          ['AI 점수', `${p.avgAi}`, `MVP ${p.mvp} · ACE ${p.ace}`],
        ].map(([label, value, sub], i) => (
          <div key={label} className="scrim-panel scrim-rise p-3.5" style={{ animationDelay: `${i * 50}ms` }}>
            <div className="text-[11px] text-white/45">{label}</div>
            <div className="mt-1 truncate text-xl font-black tabular-nums tracking-tight text-white">{value}</div>
            {sub && <div className="truncate text-[11px] text-white/40">{sub}</div>}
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
            <div className="text-[11px] text-white/45">잘 맞는 팀원</div>
            <div className="text-[11px] text-white/45">안 맞는 팀원</div>
            <div>{byRate(mates, 1).map((m) => <div key={m.key} className="flex justify-between gap-2"><span>{m.name}</span><Rate w={m.wins} n={m.games} min={minGames} /></div>)}</div>
            <div>{byRate(mates, -1).map((m) => <div key={m.key} className="flex justify-between gap-2"><span>{m.name}</span><Rate w={m.wins} n={m.games} min={minGames} /></div>)}</div>
          </div>
        </Card>

        <Card title="상대 전적" Icon={Users}>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="text-[11px] text-white/45">잘 이기는 상대</div>
            <div className="text-[11px] text-white/45">천적 · 자주 지는 상대</div>
            <div>{byRate(foes, 1).map((m) => <div key={m.key} className="flex justify-between gap-2"><span>{m.name}</span><Rate w={m.wins} n={m.games} min={minGames} /></div>)}</div>
            <div>{byRate(foes, -1).map((m) => <div key={m.key} className="flex justify-between gap-2"><span>{m.name}</span><Rate w={m.wins} n={m.games} min={minGames} /></div>)}</div>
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

function Recent({ summary, champ, nameOf }: {
  summary: Summary; champ: (id: number) => { name: string; icon: string } | undefined; nameOf: Map<string, string>;
}) {
  const [shown, more] = useLimit(summary.recent, 10, 'recent');
  return (
    <div className="space-y-3">
      {shown.map((g) => (
        <div key={g.id} className="scrim-panel scrim-rise p-3.5">
          <div className="mb-2 flex items-center justify-between text-xs text-white/45">
            <span>{new Date(g.playedAt).toLocaleString('ko-KR')} · {g.name ?? '내전'} · {Math.floor(g.durationSec / 60)}분</span>
            <span>{g.id}</span>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {(['BLUE', 'RED'] as const).map((side) => {
              const won = side === 'BLUE' ? g.blueWin : !g.blueWin;
              return (
                <div key={side} className={`rounded-xl p-2.5 ring-1 ring-inset ${side === 'BLUE' ? 'bg-sky-500/[0.07]' : 'bg-rose-500/[0.07]'} ${won ? 'ring-emerald-300/40' : 'ring-white/[0.06] opacity-80'}`}>
                  <div className="mb-1 flex items-center justify-between text-xs font-bold"><span className={side === 'BLUE' ? 'text-sky-300' : 'text-rose-300'}>{side === 'BLUE' ? 'BLUE' : 'RED'}</span><span className={won ? 'text-emerald-300' : 'text-white/40'}>{won ? '승리' : '패배'}</span></div>
                  {POS.map((pos) => {
                    const pl = g.players.find((x) => x.side === side && x.position === pos);
                    if (!pl) return null;
                    return (
                      <div key={pos} className="flex items-center gap-2 py-0.5 text-xs">
                        <span className="w-8 text-white/45">{POS_KR[pos]}</span>
                        {champ(pl.championId) && <img src={champ(pl.championId)!.icon} alt="" className="h-5 w-5 rounded" title={champ(pl.championId)!.name} />}
                        <span className="flex-1 truncate">{nameOf.get(pl.key) ?? pl.name}{pl.mvp && <Crown className="ml-1 inline h-3 w-3 text-amber-400" />}</span>
                        <span className="tabular-nums text-white/45">{pl.kills}/{pl.deaths}/{pl.assists}</span>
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
      {more}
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
  const [q, setQ] = useState('');
  const [showDeparted, setShowDeparted] = useState(false);
  const memberOptions = useMemo(
    () => members.filter((m) => m.status !== 'LEFT').sort((x, y) => x.name.localeCompare(y.name))
      .map((m) => ({ value: String(m.id), label: m.name, sub: m.lolId ?? undefined })),
    [members],
  );
  const searched = list.filter((a) =>
    matches(`${a.riotName}#${a.riotTag}`, q) || (a.member ? matches(a.member.name, q) : false));
  // 나간 사람으로 표시한 미연결 계정은 아래 접힌 묶음으로 뺀다
  const isDeparted = (a: Account) => a.departed && !a.memberId;
  const shownAccounts = searched.filter((a) => !isDeparted(a));
  const departedAccounts = searched.filter(isDeparted);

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
        <div className="flex items-center gap-2">
          <SearchBox value={q} onChange={setQ} placeholder="계정 · 회원 검색" />
          <label className="flex items-center gap-1 text-xs text-white/45">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> 그룹 밖 계정(용병) 포함
          </label>
          <button type="button" onClick={autoLink} className="scrim-ghost">롤 아이디로 자동 연결</button>
        </div>
      }>
      <Table head={['계정', '솔랭 티어', '내전 기록', '수집된 판', '과거 수집', '회원']}>
        {shownAccounts.map((a) => (
          <tr key={a.puuid}>
            <td className={`${td} font-medium`}>{a.riotName}<span className="text-white/45">#{a.riotTag}</span>{!a.inGroup && <span className="ml-1 text-[10px] text-white/45">(그룹 밖)</span>}</td>
            <td className={td}><TierBadge tier={deeplolTierLabel(a.soloTier, a.soloLp)} /></td>
            <td className={td}>{a.groupGames != null ? `${a.groupGames}판 ${a.groupWins}승` : '-'}</td>
            <td className={td}>{a._count.players}</td>
            <td className={td}>{a.inGroup ? (a.scanDone ? '완료' : <span className="text-amber-400">진행 중</span>) : '-'}</td>
            <td className={td}>
              <div className="flex items-center gap-1.5">
                <SearchSelect
                  value={a.memberId ? String(a.memberId) : ''}
                  onChange={(v) => link(a.puuid, v ? Number(v) : null)}
                  emptyLabel="미연결"
                  placeholder="회원 검색"
                  tone="warn"
                  width="w-44"
                  options={memberOptions}
                />
                {!a.memberId && (
                  <button type="button" onClick={() => setDeparted(a, true)} className="scrim-ghost whitespace-nowrap text-[11px]"
                    title="모임을 나간 사람 — 미연결 목록·랭킹에서 빠지고, 함께 뛴 판은 다른 사람 통계에 그대로 남음">
                    나간 사람
                  </button>
                )}
              </div>
            </td>
          </tr>
        ))}
      </Table>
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
                    <td className={td}>{a.riotName}<span className="text-white/35">#{a.riotTag}</span></td>
                    <td className={td}><TierBadge tier={deeplolTierLabel(a.soloTier, a.soloLp)} /></td>
                    <td className={td}>{a.groupGames != null ? `${a.groupGames}판 ${a.groupWins}승` : '-'}</td>
                    <td className={td}>{a._count.players}</td>
                    <td className={td}>
                      <button type="button" onClick={() => setDeparted(a, false)} className="scrim-ghost text-[11px]">되돌리기</button>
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

// 표 위 이름 검색 (초성도 됨)
function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-40 rounded-lg border border-white/10 bg-black/40 py-1.5 pl-7 pr-2 text-xs text-white outline-none placeholder:text-white/30 focus:border-white/25"
      />
    </div>
  );
}
