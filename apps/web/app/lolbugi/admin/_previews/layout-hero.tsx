import Link from 'next/link';
import {
  Wallet, Users, Trophy, ReceiptText, Clock, CheckCircle2, AlertCircle,
  Calendar, ArrowRight,
} from 'lucide-react';
import type { HomeData } from './types';

export default function LayoutHero({ data }: { data: HomeData }) {
  const nextAction = data.upcoming[0];
  const now = new Date();
  const quarter = Math.floor(now.getMonth() / 3) + 1;
  const dDay = nextAction
    ? Math.ceil((new Date(nextAction.heldAt).getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    : null;

  return (
    <>
      {/* 히어로 */}
      <section
        className="mb-6 overflow-hidden rounded-xl border border-[var(--legacy-accent)]/30 bg-gradient-to-br from-emerald-500/10 via-background to-sky-500/10 p-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div>
            <div className="text-xs uppercase tracking-wider text-[var(--legacy-accent)]">2026 Q{quarter} · 롤부기</div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              {data.name ? `어서와요, ${data.name} 님` : '어서와요'}
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              회원 <b className="text-foreground">{data.memberCount}</b>명 · 주머니 <b className="text-foreground">₩{data.balance.toLocaleString()}</b> · 이벤트 기록 <b className="text-foreground">{data.eventCount}</b>건
            </p>
          </div>

          {nextAction && (
            <Link
              href={`/lolbugi/admin/events/${nextAction.id}`}
              className="group inline-flex items-center gap-3 rounded-lg border border-amber-400/40 bg-amber-400/10 px-4 py-3 transition-all hover:border-amber-400 hover:bg-amber-400/15"
            >
              <Calendar className="h-5 w-5 text-amber-400" />
              <div>
                <div className="text-[10px] uppercase tracking-wider text-amber-400">다음 할 일</div>
                <div className="text-sm font-semibold">{nextAction.name}</div>
                <div className="text-[11px] text-muted-foreground">
                  {new Date(nextAction.heldAt).toLocaleDateString('ko-KR')}
                  {dDay !== null && dDay >= 0 && ` · D-${dDay}`}
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </Link>
          )}
        </div>
      </section>

      {/* 3열 보드: To-Do / 대기 / 완료 */}
      <section className="mb-6 grid gap-3 md:grid-cols-3">
        <BoardColumn
          title="To-Do"
          Icon={AlertCircle}
          color="text-rose-400"
          accent="border-rose-400/30"
          items={[
            { label: `미납 회원 처리`, href: '/lolbugi/admin/fees', note: '회비 미납 체크' },
            { label: `접근 요청 승인`, href: '/lolbugi/admin/access-requests', note: '대기 중 확인' },
            { label: `스크림 티어 적용`, href: '/scrim/stats', note: '추천 → 내부티어' },
          ]}
        />
        <BoardColumn
          title="대기 / 예정"
          Icon={Clock}
          color="text-amber-400"
          accent="border-amber-400/30"
          items={
            data.upcoming.length > 0
              ? data.upcoming.map((e) => ({
                  label: e.name,
                  href: `/lolbugi/admin/events/${e.id}`,
                  note: new Date(e.heldAt).toLocaleDateString('ko-KR'),
                }))
              : [{ label: '예정된 이벤트 없음', href: '/lolbugi/admin/events', note: '새 이벤트 생성' }]
          }
        />
        <BoardColumn
          title="최근 완료"
          Icon={CheckCircle2}
          color="text-emerald-400"
          accent="border-emerald-400/30"
          items={data.recent.slice(0, 4).map((t) => ({
            label: t.description || t.category,
            href: '/lolbugi/admin/ledger',
            note: `${t.type === 'INCOME' ? '+' : '-'}₩${t.amount.toLocaleString()}`,
          }))}
        />
      </section>

      {/* 하단: 빠른 접근 (작은 타일) */}
      <section className="rounded-md border border-border bg-card p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">전체 메뉴</h2>
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {data.visibleMenus.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              className="group flex flex-col items-center gap-1.5 rounded-md border border-border p-3 transition-all hover:-translate-y-0.5 hover:border-primary/50"
            >
              <m.Icon className={`h-5 w-5 ${m.accent}`} strokeWidth={1.75} />
              <div className="text-xs font-medium">{m.title}</div>
            </Link>
          ))}
        </div>
      </section>

      {/* 추가 작은 지표 strip — 전부 클릭 가능 */}
      <section className="mt-4 grid gap-2 sm:grid-cols-4">
        <TinyStat label="잔액"      value={`₩${data.balance.toLocaleString()}`} Icon={Wallet} color="text-emerald-400" href="/lolbugi/admin/ledger"  />
        <TinyStat label="회원"      value={`${data.memberCount}명`}              Icon={Users}  color="text-sky-400"     href="/lolbugi/admin/members" />
        <TinyStat label="이벤트"    value={`${data.eventCount}개`}               Icon={Trophy} color="text-amber-400"   href="/lolbugi/admin/events"  />
        <TinyStat label="최근 거래" value={`${data.recent.length}건`}            Icon={ReceiptText} color="text-purple-400"  href="/lolbugi/admin/ledger"  />
      </section>
    </>
  );
}

function BoardColumn({
  title, Icon, color, accent, items,
}: {
  title: string;
  Icon: typeof Clock;
  color: string;
  accent: string;
  items: { label: string; href: string; note?: string }[];
}) {
  return (
    <div className={`rounded-md border ${accent} bg-card p-3`}>
      <div className={`mb-2 flex items-center gap-1.5 text-xs font-semibold ${color}`}>
        <Icon className="h-3.5 w-3.5" /> {title} <span className="text-muted-foreground font-normal">· {items.length}</span>
      </div>
      <ul className="space-y-1">
        {items.map((it, i) => (
          <li key={i}>
            <Link
              href={it.href}
              className="group flex items-center justify-between gap-2 rounded px-2 py-1.5 text-xs hover:bg-muted/40"
            >
              <span className="truncate font-medium">{it.label}</span>
              {it.note && <span className="text-[10px] text-muted-foreground">{it.note}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TinyStat({ label, value, Icon, color, href }: { label: string; value: string; Icon: typeof Clock; color: string; href: string }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 transition-colors hover:border-primary/40"
    >
      <Icon className={`h-4 w-4 ${color}`} />
      <div className="flex-1 min-w-0">
        <div className="text-[10px] text-muted-foreground">{label}</div>
        <div className="truncate text-sm font-semibold tabular-nums">{value}</div>
      </div>
    </Link>
  );
}
