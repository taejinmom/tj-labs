// 내전 화면 공통 부품 — 팀 짜기 · 통계가 같은 모양을 쓰도록

const TIER_TONE: [string, string][] = [
  ['챌린저', 'text-yellow-200 bg-yellow-300/10 ring-yellow-300/40'],
  ['그랜드마스터', 'text-red-300 bg-red-400/10 ring-red-400/40'],
  ['마스터', 'text-fuchsia-300 bg-fuchsia-400/10 ring-fuchsia-400/40'],
  ['다이아', 'text-sky-200 bg-sky-400/10 ring-sky-300/40'],
  ['에메랄드', 'text-emerald-300 bg-emerald-400/10 ring-emerald-400/40'],
  ['플래', 'text-teal-200 bg-teal-300/10 ring-teal-300/40'],
  ['골드', 'text-amber-200 bg-amber-300/10 ring-amber-300/40'],
  ['실버', 'text-zinc-200 bg-zinc-300/10 ring-zinc-300/30'],
  ['브론즈', 'text-orange-300 bg-orange-400/10 ring-orange-400/40'],
  ['아이언', 'text-stone-300 bg-stone-400/10 ring-stone-400/30'],
];

export function tierTone(tier: string | null | undefined): string {
  if (!tier) return 'text-white/50 bg-white/5 ring-white/10';
  return TIER_TONE.find(([k]) => tier.startsWith(k))?.[1] ?? 'text-white/70 bg-white/5 ring-white/15';
}

export function TierChip({ tier, size = 'sm', provisional = false }: { tier: string | null | undefined; size?: 'xs' | 'sm' | 'md'; provisional?: boolean }) {
  const s = size === 'md' ? 'px-2.5 py-1 text-sm' : size === 'xs' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]';
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full font-semibold ring-1 ring-inset ${s} ${tierTone(tier)}`}>
      {tier ?? '언랭'}
      {provisional && <span className="font-normal opacity-60">· 잠정</span>}
    </span>
  );
}

// 판수로 본 데이터 신뢰도 — 2판짜리 승률과 30판짜리 승률을 같은 무게로 보지 않게
export type Confidence = 'low' | 'mid' | 'high';
export function confidenceOf(games: number): Confidence {
  if (games >= 15) return 'high';
  if (games >= 5) return 'mid';
  return 'low';
}
const CONF_LABEL: Record<Confidence, string> = { low: '참고', mid: '보통', high: '확실' };
const CONF_TONE: Record<Confidence, string> = {
  low: 'text-white/45 ring-white/10',
  mid: 'text-sky-200 ring-sky-300/30',
  high: 'text-emerald-200 ring-emerald-300/40',
};

export function ConfidenceTag({ games, showGames = true }: { games: number; showGames?: boolean }) {
  const c = confidenceOf(games);
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-px text-[10px] ring-1 ring-inset ${CONF_TONE[c]}`}
      title={`${games}판 기준 · 5판 미만 참고 / 5~14판 보통 / 15판 이상 확실`}
    >
      <span className="flex gap-px">
        {[0, 1, 2].map((i) => (
          <span key={i} className={`h-1.5 w-[3px] rounded-sm ${i <= (c === 'low' ? 0 : c === 'mid' ? 1 : 2) ? 'bg-current' : 'bg-white/15'}`} />
        ))}
      </span>
      {showGames ? `${games}판 · ${CONF_LABEL[c]}` : CONF_LABEL[c]}
    </span>
  );
}

export function Panel({
  title, Icon, right, children, className = '', delay = 0, accent = 'text-white/60',
}: {
  title?: React.ReactNode;
  Icon?: React.ComponentType<{ className?: string }>;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  delay?: number;
  accent?: string;
}) {
  return (
    <section className={`scrim-panel scrim-rise p-4 sm:p-5 ${className}`} style={{ animationDelay: `${delay}ms` }}>
      {(title || right) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight text-white">
            {Icon && <Icon className={`h-4 w-4 ${accent}`} />}
            {title}
          </h2>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({
  kicker, title, sub, right,
}: {
  kicker: string;
  title: string;
  sub?: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <header className="scrim-rise mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/40">{kicker}</div>
        <h1 className="scrim-title mt-1 text-3xl font-black tracking-tight sm:text-4xl">{title}</h1>
        {sub && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-white/50">{sub}</div>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </header>
  );
}

export function Chip({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-white/60 ring-1 ring-inset ring-white/10 ${className}`}>
      {children}
    </span>
  );
}
