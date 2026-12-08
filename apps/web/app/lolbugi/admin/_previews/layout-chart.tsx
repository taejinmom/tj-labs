import Link from 'next/link';
import { Users, Activity, Plus, Minus, TrendingUp } from 'lucide-react';
import type { HomeData } from './types';
import { CATEGORY_LABEL } from './types';

export default function LayoutChart({ data }: { data: HomeData }) {
  // 최근 거래를 월별로 그룹핑 (간이 월별 수입/지출)
  const byMonth = new Map<string, { income: number; expense: number }>();
  for (const t of data.recent) {
    const m = t.occurredAt.slice(0, 7);
    const row = byMonth.get(m) ?? { income: 0, expense: 0 };
    if (t.type === 'INCOME') row.income += t.amount;
    else row.expense += t.amount;
    byMonth.set(m, row);
  }
  const months = Array.from(byMonth.entries()).sort().slice(-6);
  const maxVal = Math.max(1, ...months.map(([, v]) => Math.max(v.income, v.expense)));

  return (
    <>
      {/* 상단: 작은 아이콘 메뉴 (전체 가로 1열) */}
      <section className="mb-5 flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-3">
        {data.visibleMenus.map((m) => (
          <Link
            key={m.href}
            href={m.href}
            className="group inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs transition-colors hover:bg-muted/40"
            title={m.description}
          >
            <m.Icon className={`h-3.5 w-3.5 ${m.accent}`} />
            <span>{m.title}</span>
          </Link>
        ))}
      </section>

      {/* 큰 지표 영역 */}
      <section className="mb-5 grid gap-3 sm:grid-cols-3">
        <BigNumber label="주머니" value={`₩${data.balance.toLocaleString()}`} color="text-emerald-400" href="/lolbugi/admin/ledger" />
        <BigNumber label="회원" value={`${data.memberCount}명`} color="text-sky-400" href="/lolbugi/admin/members" />
        <BigNumber label="이벤트" value={`${data.eventCount}개`} sub={data.upcoming[0] ? `다음: ${data.upcoming[0].name}` : '예정 없음'} color="text-amber-400" href="/lolbugi/admin/events" />
      </section>

      {/* 차트: 월별 수입/지출 */}
      <section className="mb-5 rounded-md border border-border bg-card p-4">
        <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
          <TrendingUp className="h-4 w-4 text-sky-400" /> 월별 수입 · 지출 (최근 6개월)
        </h2>
        {months.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">거래 기록 없음</p>
        ) : (
          <div className="flex items-end gap-4" style={{ height: 180 }}>
            {months.map(([m, v]) => (
              <div key={m} className="flex flex-1 flex-col items-center gap-1.5">
                <div className="flex w-full flex-1 items-end gap-1 px-1">
                  <div
                    className="flex-1 rounded-t bg-emerald-400/70 transition-all hover:bg-emerald-400"
                    style={{ height: `${(v.income / maxVal) * 100}%`, minHeight: v.income > 0 ? 4 : 0 }}
                    title={`수입 ₩${v.income.toLocaleString()}`}
                  />
                  <div
                    className="flex-1 rounded-t bg-rose-400/70 transition-all hover:bg-rose-400"
                    style={{ height: `${(v.expense / maxVal) * 100}%`, minHeight: v.expense > 0 ? 4 : 0 }}
                    title={`지출 ₩${v.expense.toLocaleString()}`}
                  />
                </div>
                <div className="text-[10px] text-muted-foreground tabular-nums">{m.slice(2)}</div>
              </div>
            ))}
          </div>
        )}
        <div className="mt-3 flex items-center justify-end gap-3 text-[10px] text-muted-foreground">
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded bg-emerald-400" /> 수입</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded bg-rose-400" /> 지출</span>
        </div>
      </section>

      {/* 하단 최근 활동 */}
      <section className="rounded-md border border-border bg-card p-4">
        <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
          <Activity className="h-4 w-4 text-muted-foreground" /> 최근 활동
        </h2>
        {data.recent.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">아직 거래가 없어요.</p>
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
      </section>
    </>
  );
}

function BigNumber({ label, value, sub, color, href }: { label: string; value: string; sub?: string; color: string; href: string }) {
  return (
    <Link href={href} className="rounded-md border border-border bg-card p-4 transition-colors hover:border-primary/40">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 truncate text-2xl font-bold tracking-tight ${color}`}>{value}</div>
      {sub && <div className="text-[10px] text-muted-foreground">{sub}</div>}
    </Link>
  );
}
