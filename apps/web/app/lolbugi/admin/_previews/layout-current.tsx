import Link from 'next/link';
import {
  Users, Wallet, Trophy, ChevronRight, Calendar, Plus, Minus, Activity,
} from 'lucide-react';
import type { HomeData } from './types';
import { TYPE_LABEL, CATEGORY_LABEL } from './types';

export default function LayoutCurrent({ data }: { data: HomeData }) {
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

      <section className="mt-6 grid gap-4 lg:grid-cols-[1fr,1.1fr]">
        {/* 메뉴 */}
        <div className="rounded-md border border-border bg-card p-4">
          <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
            <ChevronRight className="h-4 w-4 text-muted-foreground" /> 바로가기
          </h2>
          <ul className="space-y-1">
            {data.visibleMenus.map((m) => {
              const status = data.visibility[m.key] ?? 'PUBLIC';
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
                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        {/* 최근 활동 */}
        <div className="rounded-md border border-border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <Activity className="h-4 w-4 text-muted-foreground" /> 최근 활동
            </h2>
            <Link href="/lolbugi/admin/ledger" className="text-[11px] text-muted-foreground hover:text-foreground">장부 전체 →</Link>
          </div>
          {data.upcoming.length > 0 && (
            <div className="mb-3 space-y-1.5">
              {data.upcoming.map((e) => (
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
          {data.recent.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">아직 거래가 없어요.</p>
          ) : (
            <ul className="divide-y divide-border/50">
              {data.recent.map((t) => {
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
