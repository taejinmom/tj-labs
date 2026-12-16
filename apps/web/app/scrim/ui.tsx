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
  const s = size === 'md' ? 'px-2.5 py-1 text-sm' : size === 'xs' ? 'px-1.5 py-0.5 text-xs' : 'px-2 py-0.5 text-xs';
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
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-px text-xs ring-1 ring-inset ${CONF_TONE[c]}`}
      title={`${games}판 기준`}
    >
      <span className="flex gap-px">
        {[0, 1, 2].map((i) => (
          <span key={i} className={`h-1.5 w-[3px] rounded-sm ${i <= (c === 'low' ? 0 : c === 'mid' ? 1 : 2) ? 'bg-current' : 'bg-white/15'}`} />
        ))}
      </span>
      {showGames ? `${games}판` : ''}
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
  title, sub, right,
}: {
  title: string;
  sub?: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <header className="scrim-rise mb-4 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="scrim-title text-xl font-black tracking-tight sm:text-2xl">{title}</h1>
        {sub && <div className="mt-1 text-sm text-white/65">{sub}</div>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </header>
  );
}

/** 화면 맨 위 큰 제목 카드 — 팀장 뽑기·핀볼·리그 화면이 같은 틀을 쓴다 (아이콘 · 큰 제목 · 한 줄 설명 · 오른쪽 버튼) */
export function PageHero({
  icon, eyebrow, title, sub, right, tone = 'from-sky-500/15 via-indigo-500/10 to-transparent',
}: {
  icon?: React.ReactNode;
  eyebrow?: React.ReactNode;
  title: string;
  sub?: React.ReactNode;
  right?: React.ReactNode;
  tone?: string; // 오른쪽 위 은은한 빛 색
}) {
  return (
    <header className="scrim-rise relative mb-4 overflow-hidden rounded-2xl bg-white/[0.03] p-5 ring-1 ring-inset ring-white/10 sm:p-7">
      <div className={`pointer-events-none absolute inset-0 bg-gradient-to-bl ${tone}`} />
      <div className="relative flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {eyebrow && <div className="mb-1.5 text-xs font-bold tracking-wide text-white/55">{eyebrow}</div>}
          <h1 className="scrim-title flex items-center gap-2.5 text-2xl font-black tracking-tight sm:text-4xl">
            {icon && <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/10 text-white ring-1 ring-inset ring-white/15 sm:h-11 sm:w-11">{icon}</span>}
            {title}
          </h1>
          {sub && <div className="mt-2 text-sm text-white/70">{sub}</div>}
        </div>
        {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
      </div>
    </header>
  );
}

export function Chip({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1 text-xs text-white/60 ring-1 ring-inset ring-white/10 ${className}`}>
      {children}
    </span>
  );
}
