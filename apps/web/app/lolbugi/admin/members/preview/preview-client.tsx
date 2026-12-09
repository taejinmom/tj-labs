'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Search, X, Pencil, LayoutList, LayoutGrid, Table2, Columns3, Link2, Swords, Wallet, UserRound } from 'lucide-react';
import { deeplolTierLabel, laneLabel, laneRank, normalizeTier, tierRank } from '@/lib/lol';
import { matches } from '@/app/scrim/search-select';

// 회원 화면 시안 3종 — 같은 데이터·같은 상세 패널, 목록 모양만 다르다.

export type PreviewMember = {
  id: number; name: string; birthYear: number | null; lolId: string | null; mainLane: string | null; subLane: string | null;
  currentTier: string | null; peakTier: string | null; mbti: string | null; address: string | null; intro: string | null;
  joinedAt: string; leftAt: string | null; status: string;
  noticeChat: boolean; recruitChat: boolean; mainChat: boolean;
  internal: string | null;
  fees: { period: string; status: string | null }[];
  currentFee: string | null;
  accounts: { name: string; soloTier: string | null; soloLp: number | null; games: number }[];
  scrim: {
    games: number; wins: number; winRate: number; kda: number; suggestedTier: string | null;
    recentForm: string; lastPlayedAt: string | null; mvp: number; streak: number;
  } | null;
};

type Variant = 'A' | 'B' | 'C';
type Filter = 'all' | 'unpaid' | 'unlinked' | 'noscrim' | 'left';

const VARIANTS: { key: Variant; title: string; desc: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'A', title: '시안 A · 목록 + 옆 패널', desc: 'Linear·Discord 식. 가벼운 한 줄 목록, 누르면 오른쪽에 회원 카드', Icon: LayoutList },
  { key: 'B', title: '시안 B · 카드 갤러리', desc: 'OP.GG 식. 티어·라인·내전 성적이 보이는 카드', Icon: LayoutGrid },
  { key: 'C', title: '시안 C · 표 + 회비 보드', desc: 'Attio 식. 촘촘한 표와 이번 분기 회비 칸반 전환', Icon: Table2 },
];

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: '활동 전체' },
  { key: 'unpaid', label: '이번 분기 미납' },
  { key: 'unlinked', label: '계정 미연결' },
  { key: 'noscrim', label: '내전 기록 없음' },
  { key: 'left', label: '탈퇴' },
];

// 티어 계열별 차분한 색 (형광 없이)
function tierTone(t: string | null | undefined): string {
  const n = normalizeTier(t) ?? '';
  if (n.startsWith('마스터') || n.startsWith('그랜드') || n.startsWith('챌린저')) return 'bg-purple-500/10 text-purple-700 dark:text-purple-300 ring-purple-500/20';
  if (n.startsWith('다이아')) return 'bg-sky-500/10 text-sky-700 dark:text-sky-300 ring-sky-500/20';
  if (n.startsWith('에메랄드')) return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-emerald-500/20';
  if (n.startsWith('플래티넘')) return 'bg-teal-500/10 text-teal-700 dark:text-teal-300 ring-teal-500/20';
  if (n.startsWith('골드')) return 'bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-amber-500/20';
  return 'bg-muted text-muted-foreground ring-border';
}
function tierBar(t: string | null | undefined): string {
  const n = normalizeTier(t) ?? '';
  if (n.startsWith('마스터')) return 'bg-purple-500/60';
  if (n.startsWith('다이아')) return 'bg-sky-500/60';
  if (n.startsWith('에메랄드')) return 'bg-emerald-500/60';
  if (n.startsWith('플래티넘')) return 'bg-teal-500/60';
  if (n.startsWith('골드')) return 'bg-amber-500/60';
  return 'bg-muted-foreground/30';
}

function Tier({ t, label }: { t: string | null | undefined; label?: string }) {
  if (!t) return <span className="text-xs text-muted-foreground">-</span>;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${tierTone(t)}`}>
      {label && <span className="font-normal opacity-70">{label}</span>}
      {normalizeTier(t)}
    </span>
  );
}

const FEE_LABEL: Record<string, string> = { PAID: '납부', UNPAID: '미납', LEFT: '탈퇴', EXEMPT: '면제' };
function FeeBadge({ s }: { s: string | null }) {
  const cls = s === 'PAID' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
    : s === 'UNPAID' ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
      : 'bg-muted text-muted-foreground';
  return <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${cls}`}>{s ? FEE_LABEL[s] ?? s : '기록 없음'}</span>;
}

function Avatar({ name, size = 'h-9 w-9 text-sm' }: { name: string; size?: string }) {
  // 이름으로 고정되는 차분한 배경
  const hues = ['bg-slate-500/20', 'bg-stone-500/20', 'bg-zinc-500/20', 'bg-neutral-500/20', 'bg-sky-500/15', 'bg-emerald-500/15', 'bg-amber-500/15', 'bg-rose-500/15'];
  const h = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % hues.length;
  return (
    <span className={`inline-flex flex-shrink-0 items-center justify-center rounded-full font-semibold ${hues[h]} ${size}`}>
      {name.slice(-2)}
    </span>
  );
}

function Form({ form }: { form: string }) {
  if (!form) return null;
  return (
    <span className="inline-flex gap-0.5">
      {[...form].map((c, i) => (
        <span key={i} className={`h-2.5 w-1.5 rounded-sm ${c === 'W' ? 'bg-foreground/70' : 'bg-foreground/15'}`} title={c === 'W' ? '승' : '패'} />
      ))}
    </span>
  );
}

const lanes = (m: PreviewMember) => [m.mainLane, m.subLane].filter(Boolean).map((l) => laneLabel(l)).join(' · ') || '-';
const soloOf = (m: PreviewMember) => {
  const best = [...m.accounts].sort((a, b) => tierRank(deeplolTierLabel(b.soloTier, b.soloLp)) - tierRank(deeplolTierLabel(a.soloTier, a.soloLp)))[0];
  return best ? deeplolTierLabel(best.soloTier, best.soloLp) : null;
};

export default function PreviewClient({ members, currentPeriod }: { members: PreviewMember[]; currentPeriod: string | null }) {
  const [variant, setVariant] = useState<Variant>('A');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<number | null>(null);

  const counts = useMemo(() => {
    const act = members.filter((m) => m.status !== 'LEFT');
    return {
      all: act.length,
      unpaid: act.filter((m) => m.currentFee !== 'PAID').length,
      unlinked: act.filter((m) => m.accounts.length === 0).length,
      noscrim: act.filter((m) => !m.scrim).length,
      left: members.length - act.length,
    } as Record<Filter, number>;
  }, [members]);

  const shown = useMemo(() => members
    .filter((m) => (filter === 'left' ? m.status === 'LEFT' : m.status !== 'LEFT'))
    .filter((m) => filter !== 'unpaid' || m.currentFee !== 'PAID')
    .filter((m) => filter !== 'unlinked' || m.accounts.length === 0)
    .filter((m) => filter !== 'noscrim' || !m.scrim)
    .filter((m) => matches(m.name, q) || (m.lolId ? matches(m.lolId, q) : false))
    .sort((a, b) => a.name.localeCompare(b.name)), [members, filter, q]);

  const open = members.find((m) => m.id === openId) ?? null;

  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-5 rounded-lg border border-dashed border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
        회원 화면 시안 미리보기 · 실제 회원 데이터 · 저장 기능 없음. 마음에 드는 시안을 고르면 본 화면에 반영합니다.
      </div>

      <div className="mb-6 grid gap-2 md:grid-cols-3">
        {VARIANTS.map(({ key, title, desc, Icon }) => (
          <button key={key} type="button" onClick={() => setVariant(key)}
            className={`rounded-xl border p-3 text-left transition-colors ${variant === key ? 'border-foreground/40 bg-accent' : 'border-border hover:bg-accent/50'}`}>
            <div className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4" /> {title}</div>
            <p className="mt-1 text-xs text-muted-foreground">{desc}</p>
          </button>
        ))}
      </div>

      <div className="mb-1 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">회원</h1>
          <p className="mt-1 text-xs text-muted-foreground">활동 {counts.all}명 · 탈퇴 {counts.left}명{currentPeriod ? ` · 이번 분기 ${currentPeriod.replace('Q', '년 ')}분기` : ''}</p>
        </div>
        <Link href="/lolbugi/admin/members/new" className="rounded-md bg-foreground px-3 py-1.5 text-xs font-semibold text-background">+ 회원 추가</Link>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름 · 롤 아이디 · 초성"
            className="w-56 rounded-md border border-border bg-background py-1.5 pl-8 pr-7 text-sm outline-none focus:border-foreground/30" />
          {q && <button type="button" onClick={() => setQ('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"><X className="h-3.5 w-3.5" /></button>}
        </div>
        {FILTERS.map((f) => (
          <button key={f.key} type="button" onClick={() => setFilter(f.key)}
            className={`rounded-full px-3 py-1 text-xs ring-1 ring-inset ${filter === f.key ? 'bg-foreground font-semibold text-background ring-foreground' : 'text-muted-foreground ring-border hover:bg-accent'}`}>
            {f.label} <span className="opacity-60">{counts[f.key]}</span>
          </button>
        ))}
      </div>

      <div className="mt-4">
        {shown.length === 0 && <div className="rounded-lg border border-border py-12 text-center text-sm text-muted-foreground">조건에 맞는 회원 없음</div>}
        {shown.length > 0 && variant === 'A' && <VariantA list={shown} openId={openId} onOpen={setOpenId} />}
        {shown.length > 0 && variant === 'B' && <VariantB list={shown} onOpen={setOpenId} />}
        {shown.length > 0 && variant === 'C' && <VariantC list={shown} onOpen={setOpenId} />}
      </div>

      {open && <DetailPanel m={open} onClose={() => setOpenId(null)} />}
    </main>
  );
}

// ───────── 시안 A: 한 줄 목록 ─────────
function VariantA({ list, openId, onOpen }: { list: PreviewMember[]; openId: number | null; onOpen: (id: number) => void }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      {list.map((m) => (
        <button key={m.id} type="button" onClick={() => onOpen(m.id)}
          className={`flex w-full items-center gap-3 border-b border-border px-4 py-2.5 text-left last:border-0 hover:bg-accent/60 ${openId === m.id ? 'bg-accent' : ''}`}>
          <Avatar name={m.name} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="font-medium">{m.name}</span>
              <span className="text-xs text-muted-foreground">{lanes(m)}</span>
            </div>
            <div className="truncate text-xs text-muted-foreground">{m.lolId ?? '롤 아이디 없음'}</div>
          </div>
          <div className="hidden w-28 sm:block"><Tier t={m.internal} label="내부" /></div>
          <div className="hidden w-32 md:block"><Tier t={soloOf(m) ?? m.currentTier} label="솔랭" /></div>
          <div className="hidden w-28 text-right text-xs text-muted-foreground lg:block">
            {m.scrim ? <>내전 {m.scrim.games}판 · <span className="font-semibold text-foreground">{m.scrim.winRate}%</span></> : '내전 없음'}
          </div>
          <div className="w-16 text-right"><FeeBadge s={m.currentFee} /></div>
          {m.accounts.length === 0 && <span className="text-[11px] text-amber-600 dark:text-amber-400">미연결</span>}
        </button>
      ))}
    </div>
  );
}

// ───────── 시안 B: 카드 갤러리 ─────────
function VariantB({ list, onOpen }: { list: PreviewMember[]; onOpen: (id: number) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {list.map((m) => (
        <button key={m.id} type="button" onClick={() => onOpen(m.id)}
          className="group relative overflow-hidden rounded-xl border border-border bg-card p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-md">
          <span className={`absolute inset-x-0 top-0 h-1 ${tierBar(m.internal ?? m.currentTier)}`} />
          <div className="flex items-center gap-3">
            <Avatar name={m.name} size="h-11 w-11 text-base" />
            <div className="min-w-0">
              <div className="font-semibold">{m.name}</div>
              <div className="truncate text-xs text-muted-foreground">{m.lolId ?? '롤 아이디 없음'}</div>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px]">{lanes(m)}</span>
            <Tier t={m.internal} label="내부" />
            <Tier t={soloOf(m)} label="솔랭" />
          </div>
          <div className="mt-3 grid grid-cols-3 gap-1 rounded-lg bg-muted/50 p-2 text-center">
            <div><div className="text-[10px] text-muted-foreground">내전</div><div className="text-sm font-semibold">{m.scrim?.games ?? 0}판</div></div>
            <div><div className="text-[10px] text-muted-foreground">승률</div><div className="text-sm font-semibold">{m.scrim ? `${m.scrim.winRate}%` : '-'}</div></div>
            <div><div className="text-[10px] text-muted-foreground">KDA</div><div className="text-sm font-semibold">{m.scrim?.kda ?? '-'}</div></div>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <Form form={m.scrim?.recentForm ?? ''} />
            <FeeBadge s={m.currentFee} />
          </div>
        </button>
      ))}
    </div>
  );
}

// ───────── 시안 C: 표 + 회비 보드 ─────────
type SortKey = 'name' | 'lane' | 'internal' | 'solo' | 'games' | 'winRate';
function VariantC({ list, onOpen }: { list: PreviewMember[]; onOpen: (id: number) => void }) {
  const [view, setView] = useState<'table' | 'board'>('table');
  const [sort, setSort] = useState<{ k: SortKey; desc: boolean }>({ k: 'name', desc: false });
  const val = (m: PreviewMember, k: SortKey): number | string => ({
    name: m.name, lane: laneRank(m.mainLane), internal: tierRank(m.internal), solo: tierRank(soloOf(m)),
    games: m.scrim?.games ?? -1, winRate: m.scrim?.winRate ?? -1,
  })[k];
  const rows = [...list].sort((a, b) => {
    const x = val(a, sort.k), y = val(b, sort.k);
    const r = typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number);
    return sort.desc ? -r : r;
  });
  const th = (k: SortKey, label: string, right = false) => (
    <th className={`cursor-pointer select-none px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground ${right ? 'text-right' : 'text-left'}`}
      onClick={() => setSort((s) => ({ k, desc: s.k === k ? !s.desc : k !== 'name' && k !== 'lane' }))}>
      {label}{sort.k === k ? (sort.desc ? ' ↓' : ' ↑') : ''}
    </th>
  );
  const columns: { key: string; title: string; pick: (m: PreviewMember) => boolean }[] = [
    { key: 'UNPAID', title: '미납', pick: (m) => m.currentFee === 'UNPAID' },
    { key: 'NONE', title: '기록 없음', pick: (m) => !m.currentFee },
    { key: 'PAID', title: '납부', pick: (m) => m.currentFee === 'PAID' },
    { key: 'ETC', title: '면제 · 기타', pick: (m) => !!m.currentFee && !['PAID', 'UNPAID'].includes(m.currentFee) },
  ];

  return (
    <div>
      <div className="mb-2 inline-flex rounded-md border border-border p-0.5 text-xs">
        <button type="button" onClick={() => setView('table')} className={`flex items-center gap-1 rounded px-2.5 py-1 ${view === 'table' ? 'bg-accent font-semibold' : 'text-muted-foreground'}`}><Table2 className="h-3.5 w-3.5" />표</button>
        <button type="button" onClick={() => setView('board')} className={`flex items-center gap-1 rounded px-2.5 py-1 ${view === 'board' ? 'bg-accent font-semibold' : 'text-muted-foreground'}`}><Columns3 className="h-3.5 w-3.5" />회비 보드</button>
      </div>

      {view === 'table' ? (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/40">
              <tr>{th('name', '이름')}{th('lane', '라인')}{th('internal', '내부티어')}{th('solo', '솔랭')}{th('games', '내전', true)}{th('winRate', '승률', true)}
                <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">최근 10판</th>
                <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">계정</th>
                <th className="px-3 py-2 text-right text-xs font-medium text-muted-foreground">이번 분기</th></tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} onClick={() => onOpen(m.id)} className="cursor-pointer border-b border-border last:border-0 hover:bg-accent/60">
                  <td className="px-3 py-2 font-medium">{m.name}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{lanes(m)}</td>
                  <td className="px-3 py-2"><Tier t={m.internal} /></td>
                  <td className="px-3 py-2"><Tier t={soloOf(m)} /></td>
                  <td className="px-3 py-2 text-right tabular-nums">{m.scrim?.games ?? '-'}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{m.scrim ? `${m.scrim.winRate}%` : '-'}</td>
                  <td className="px-3 py-2"><Form form={m.scrim?.recentForm ?? ''} /></td>
                  <td className="px-3 py-2 text-xs">{m.accounts.length ? `${m.accounts.length}개` : <span className="text-amber-600 dark:text-amber-400">미연결</span>}</td>
                  <td className="px-3 py-2 text-right"><FeeBadge s={m.currentFee} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-4">
          {columns.map((c) => {
            const items = list.filter(c.pick);
            return (
              <div key={c.key} className="rounded-xl bg-muted/40 p-2">
                <div className="mb-2 flex items-center justify-between px-1 text-xs font-semibold">{c.title}<span className="text-muted-foreground">{items.length}</span></div>
                <div className="space-y-1.5">
                  {items.map((m) => (
                    <button key={m.id} type="button" onClick={() => onOpen(m.id)} className="flex w-full items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-2 text-left hover:shadow-sm">
                      <Avatar name={m.name} size="h-7 w-7 text-[11px]" />
                      <span className="flex-1 truncate text-sm">{m.name}</span>
                      <span className="text-[11px] text-muted-foreground">{laneLabel(m.mainLane)}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ───────── 공통: 회원 카드 (옆 패널) ─────────
function DetailPanel({ m, onClose }: { m: PreviewMember; onClose: () => void }) {
  const d = (s: string | null) => (s ? s.slice(0, 10) : '-');
  const chats = [m.noticeChat && '공지방', m.recruitChat && '구인방', m.mainChat && '단톡방'].filter(Boolean).join(' · ') || '-';
  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/20" onClick={onClose} />
      <aside className="fixed inset-y-0 right-0 z-50 w-full max-w-md overflow-y-auto border-l border-border bg-background shadow-2xl">
        <div className={`h-1.5 ${tierBar(m.internal ?? m.currentTier)}`} />
        <div className="p-5">
          <div className="flex items-start gap-3">
            <Avatar name={m.name} size="h-14 w-14 text-lg" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-semibold">{m.name}</h2>
                {m.status === 'LEFT' && <span className="rounded bg-muted px-1.5 py-0.5 text-[11px]">탈퇴</span>}
              </div>
              <div className="truncate text-sm text-muted-foreground">{m.lolId ?? '롤 아이디 없음'}</div>
              <div className="mt-1 text-xs text-muted-foreground">{lanes(m)}{m.birthYear ? ` · ${m.birthYear}년생` : ''}{m.mbti ? ` · ${m.mbti}` : ''}</div>
            </div>
            <button type="button" onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-accent"><X className="h-4 w-4" /></button>
          </div>
          {m.intro && <p className="mt-3 rounded-lg bg-muted/50 px-3 py-2 text-sm">“{m.intro}”</p>}

          <div className="mt-4 grid grid-cols-3 gap-2">
            {[['내부티어', m.internal], ['솔랭', soloOf(m)], ['추천 티어', m.scrim?.suggestedTier ?? null]].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-border p-2 text-center">
                <div className="text-[10px] text-muted-foreground">{k}</div>
                <div className="mt-1"><Tier t={v} /></div>
              </div>
            ))}
          </div>

          <Section Icon={Swords} title="내전 성적">
            {m.scrim ? (
              <div>
                <div className="grid grid-cols-4 gap-2 text-center">
                  {[['판수', `${m.scrim.games}`], ['승률', `${m.scrim.winRate}%`], ['KDA', `${m.scrim.kda}`], ['MVP', `${m.scrim.mvp}`]].map(([k, v]) => (
                    <div key={k}><div className="text-[10px] text-muted-foreground">{k}</div><div className="font-semibold tabular-nums">{v}</div></div>
                  ))}
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                  <span>최근 10판 <Form form={m.scrim.recentForm} /></span>
                  <span>마지막 {d(m.scrim.lastPlayedAt)}</span>
                </div>
              </div>
            ) : <p className="text-sm text-muted-foreground">내전 기록 없음{m.accounts.length === 0 ? ' · 계정 연결 필요' : ''}</p>}
          </Section>

          <Section Icon={Link2} title={`연결 계정 ${m.accounts.length}`}>
            {m.accounts.length ? (
              <ul className="space-y-1">
                {m.accounts.map((a) => (
                  <li key={a.name} className="flex items-center justify-between text-sm">
                    <span className="truncate">{a.name}</span>
                    <span className="flex items-center gap-2"><Tier t={deeplolTierLabel(a.soloTier, a.soloLp)} /><span className="text-xs text-muted-foreground">{a.games}판</span></span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-amber-600 dark:text-amber-400">연결된 롤 계정 없음</p>}
          </Section>

          <Section Icon={Wallet} title="회비 (최근 4분기)">
            <div className="grid grid-cols-4 gap-1.5">
              {m.fees.map((f) => (
                <div key={f.period} className="rounded-lg border border-border p-1.5 text-center">
                  <div className="text-[10px] text-muted-foreground">{f.period.replace('Q', ' Q')}</div>
                  <div className="mt-1"><FeeBadge s={f.status} /></div>
                </div>
              ))}
            </div>
          </Section>

          <Section Icon={UserRound} title="기본 정보">
            <dl className="grid grid-cols-[5rem_1fr] gap-y-1 text-sm">
              <dt className="text-muted-foreground">가입일</dt><dd>{d(m.joinedAt)}</dd>
              {m.leftAt && <><dt className="text-muted-foreground">탈퇴일</dt><dd>{d(m.leftAt)}</dd></>}
              <dt className="text-muted-foreground">최고 티어</dt><dd>{m.peakTier ? normalizeTier(m.peakTier) : '-'}</dd>
              <dt className="text-muted-foreground">거주지</dt><dd>{m.address ?? '-'}</dd>
              <dt className="text-muted-foreground">단톡</dt><dd>{chats}</dd>
            </dl>
          </Section>

          <Link href={`/lolbugi/admin/members/${m.id}`} className="mt-5 flex items-center justify-center gap-1.5 rounded-md border border-border py-2 text-sm font-semibold hover:bg-accent">
            <Pencil className="h-3.5 w-3.5" /> 정보 수정
          </Link>
        </div>
      </aside>
    </>
  );
}

function Section({ Icon, title, children }: { Icon: React.ComponentType<{ className?: string }>; title: string; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><Icon className="h-3.5 w-3.5" /> {title}</h3>
      {children}
    </section>
  );
}
