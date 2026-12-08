import Link from 'next/link';
import {
  Users, Wallet, Trophy, ChevronRight, Calendar, Plus, Minus, Activity,
  Swords, TrendingUp,
} from 'lucide-react';
import type { HomeData } from './types';
import { TYPE_LABEL, CATEGORY_LABEL } from './types';

export default function LayoutDashboard({ data }: { data: HomeData }) {
  return (
    <>
      {/* 상단 지표 */}
      <section className="grid gap-3 sm:grid-cols-3">
        <MetricCard label="주머니" value={`₩${data.balance.toLocaleString()}`} Icon={Wallet} accent="text-emerald-400" href="/lolbugi/admin/ledger" />
        <MetricCard label="회원" value={`${data.memberCount}명`} Icon={Users} accent="text-sky-400" href="/lolbugi/admin/members" />
        <MetricCard
          label={data.upcoming[0] ? '다가올 이벤트' : '이벤트'}
          value={data.upcoming[0] ? data.upcoming[0].name : data.eventCount > 0 ? `${data.eventCount}개 기록` : '없음'}
          sub={data.upcoming[0] ? new Date(data.upcoming[0].heldAt).toLocaleDateString('ko-KR') : undefined}
          Icon={Trophy}
          accent="text-amber-400"
          href="/lolbugi/admin/events"
        />
      </section>

      {/* 2x2 요약 카드 그리드 (공간 채우기) */}
      <section className="mt-6 grid gap-3 sm:grid-cols-2">
        <SummaryCard
          title="회비 (이번 분기)"
          Icon={Wallet}
          color="text-emerald-400"
          href="/lolbugi/admin/fees"
          body={
            <div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold">
                  {/* 회비 요약 API 없어서 recent에서 FEE_INCOME 건수만 */}
                  {data.recent.filter((t) => t.category === 'FEE_INCOME').length}
                </span>
                <span className="text-xs text-muted-foreground">최근 수금 건</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted/40">
                <div className="h-full bg-emerald-400" style={{ width: `${Math.min(100, (data.memberCount ? data.recent.filter((t) => t.category === 'FEE_INCOME').length / data.memberCount * 100 : 0))}%` }} />
              </div>
            </div>
          }
        />
        <SummaryCard
          title="다가올 이벤트"
          Icon={Trophy}
          color="text-amber-400"
          href="/lolbugi/admin/events"
          body={
            data.upcoming.length > 0 ? (
              <ul className="space-y-1">
                {data.upcoming.map((e) => (
                  <li key={e.id} className="flex items-center justify-between text-xs">
                    <span className="truncate">{e.name}</span>
                    <span className="text-muted-foreground">
                      {new Date(e.heldAt).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">예정 없음</p>
            )
          }
        />
        <SummaryCard
          title="내전 통계"
          Icon={Swords}
          color="text-rose-400"
          href="/lolbugi/admin/stats"
          body={<p className="text-xs text-muted-foreground">통계 페이지에서 확인</p>}
        />
        <SummaryCard
          title="장부"
          Icon={TrendingUp}
          color="text-violet-400"
          href="/lolbugi/admin/ledger"
          body={
            <div>
              <div className="text-2xl font-bold tabular-nums">₩{data.balance.toLocaleString()}</div>
              <div className="text-[11px] text-muted-foreground">총 잔액</div>
            </div>
          }
        />
      </section>

      {/* 하단 메뉴 + 활동 */}
      <section className="mt-6 grid gap-4 lg:grid-cols-[1fr,1.1fr]">
        <MenuCard menus={data.visibleMenus} visibility={data.visibility} />
        <RecentCard upcoming={data.upcoming} recent={data.recent} />
      </section>
    </>
  );
}

function MetricCard({ label, value, sub, Icon, accent, href }: { label: string; value: string; sub?: string; Icon: typeof Users; accent: string; href: string }) {
  return (
    <Link href={href} className="group flex items-center gap-3 rounded-md border border-border bg-card p-4 transition-colors hover:border-primary/40">
      <div className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-md bg-muted/40 ${accent}`}>
        <Icon className="h-5 w-5" strokeWidth={1.75} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-[11px] text-muted-foreground">{label}</div>
        <div className="truncate text-lg font-semibold tracking-tight">{value}</div>
        {sub && <div className="text-[10px] text-muted-foreground">{sub}</div>}
      </div>
    </Link>
  );
}

function SummaryCard({ title, Icon, color, body, href }: { title: string; Icon: typeof Users; color: string; body: React.ReactNode; href: string }) {
  return (
    <Link href={href} className="group rounded-md border border-border bg-card p-4 transition-colors hover:border-primary/40">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <Icon className={`h-4 w-4 ${color}`} /> {title}
        </div>
        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
      </div>
      {body}
    </Link>
  );
}

function MenuCard({ menus, visibility }: { menus: HomeData['visibleMenus']; visibility: HomeData['visibility'] }) {
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
        <ChevronRight className="h-4 w-4 text-muted-foreground" /> 바로가기
      </h2>
      <ul className="space-y-1">
        {menus.map((m) => {
          const status = visibility[m.key] ?? 'PUBLIC';
          return (
            <li key={m.href}>
              <Link href={m.href} className="group flex items-center gap-3 rounded-md px-3 py-2.5 transition-colors hover:bg-muted/40">
                <m.Icon className={`h-4 w-4 flex-shrink-0 ${m.accent}`} strokeWidth={1.75} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-medium">{m.title}</span>
                    {status === 'PREVIEW' && <span className="rounded border border-amber-400/60 bg-amber-400/10 px-1 py-0.5 text-[9px] font-semibold text-amber-400">미리보기</span>}
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">{m.description}</div>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RecentCard({ upcoming, recent }: { upcoming: HomeData['upcoming']; recent: HomeData['recent'] }) {
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold">
          <Activity className="h-4 w-4 text-muted-foreground" /> 최근 활동
        </h2>
        <Link href="/lolbugi/admin/ledger" className="text-[11px] text-muted-foreground hover:text-foreground">장부 전체 →</Link>
      </div>
      {upcoming.length > 0 && (
        <div className="mb-3 space-y-1.5">
          {upcoming.map((e) => (
            <Link key={e.id} href={`/lolbugi/admin/events/${e.id}`} className="flex items-center gap-2 rounded-md border border-amber-400/30 bg-amber-400/5 px-2.5 py-2 text-xs hover:border-amber-400/60">
              <Calendar className="h-3.5 w-3.5 flex-shrink-0 text-amber-400" />
              <div className="flex-1 min-w-0">
                <div className="truncate font-medium">{e.name}</div>
                <div className="text-[10px] text-muted-foreground">{TYPE_LABEL[e.type] ?? e.type} · {new Date(e.heldAt).toLocaleDateString('ko-KR')} · {e._count.participations}명</div>
              </div>
            </Link>
          ))}
        </div>
      )}
      {recent.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">아직 거래가 없어요.</p>
      ) : (
        <ul className="divide-y divide-border/50">
          {recent.map((t) => {
            const isIncome = t.type === 'INCOME';
            const Icon = isIncome ? Plus : Minus;
            return (
              <li key={t.id} className="flex items-center gap-2.5 py-2 text-xs">
                <Icon className={`h-3.5 w-3.5 flex-shrink-0 ${isIncome ? 'text-emerald-400' : 'text-rose-400'}`} />
                <div className="flex-1 min-w-0">
                  <div className="truncate">
                    <span className="font-medium">{t.description || CATEGORY_LABEL[t.category] || t.category}</span>
                    {t.member && <span className="ml-1 text-muted-foreground">· {t.member.name}</span>}
                  </div>
                  <div className="text-[10px] text-muted-foreground">{new Date(t.occurredAt).toLocaleDateString('ko-KR')}</div>
                </div>
                <div className={`font-semibold tabular-nums ${isIncome ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {isIncome ? '+' : '-'}₩{t.amount.toLocaleString()}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
