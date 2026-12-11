'use client';

import { useCallback } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { ArrowLeft, MoreHorizontal } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { parseAmount } from '@/lib/periods';

// 관리 화면 공용 조각 — 회원·회비·행사·장부·운영 화면이 같은 모양을 쓴다

export const smBtn = 'inline-flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-border px-3 text-sm transition-colors hover:bg-accent disabled:opacity-40 md:h-8';
export const tableCls = 'w-full text-sm [&_th]:whitespace-nowrap [&_th]:px-3 [&_th]:py-2.5 [&_th]:text-left [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground [&_td]:px-3 [&_td]:py-2 [&_tbody_tr]:border-t [&_tbody_tr]:border-border [&_tbody_tr:hover]:bg-muted/30';
/** 표는 넓은 화면에서만, 휴대폰에서는 listCls 목록으로 보여 준다 */
export const tableBox = 'mt-3 hidden overflow-x-auto rounded-md border border-border bg-card md:block';
export const listCls = 'mt-3 divide-y divide-border rounded-md border border-border bg-card md:hidden';
export const cardBox = 'rounded-md border border-border bg-card p-4 sm:p-5';

/** 저장 요청 — 실패하면 서버 메시지를 담아 던진다. code 는 서버가 구분해 준 값 */
export async function api<T = unknown>(url: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('서버에 연결하지 못했습니다');
  }
  const data = await res.json().catch(() => null);
  if (res.ok) return data as T;
  const msg = Array.isArray(data?.message) ? data.message.join(', ') : data?.message;
  throw Object.assign(new Error(msg || `저장하지 못했습니다 (${res.status})`), { code: data?.code as string | undefined });
}

/** 주소에 남는 화면 상태 (필터 등). resetPage 를 주면 값이 바뀔 때 그 목록을 1쪽으로 돌린다 */
export function useUrlState(key: string, fallback: string, resetPage?: string): [string, (v: string) => void] {
  const pathname = usePathname();
  const value = useSearchParams().get(key) ?? fallback;
  const set = useCallback((v: string) => {
    const params = new URLSearchParams(window.location.search);
    if (v === fallback) params.delete(key);
    else params.set(key, v);
    if (resetPage) params.delete(`${resetPage}_page`);
    const qs = params.toString();
    window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname);
  }, [key, fallback, resetPage, pathname]);
  return [value, set];
}

export function PageHeader({ title, sub, children }: { title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="break-words text-xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function BackLink({ href }: { href: string }) {
  return (
    <a href={href} className="mb-2 inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground hover:text-foreground md:min-h-0">
      <ArrowLeft className="h-4 w-4" /> 목록으로
    </a>
  );
}

export function ErrorBox({ children }: { children: React.ReactNode }) {
  return <div className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{children}</div>;
}

export function Empty({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <div className="mt-3 flex flex-col items-center gap-3 rounded-md border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
      {text}
      {children}
    </div>
  );
}

/** 상태 표시 — 납부(good)·미납(bad)만 색을 쓴다 */
export function Tag({ tone = 'mute', children }: { tone?: 'good' | 'bad' | 'mute'; children: React.ReactNode }) {
  const cls = {
    good: 'border-emerald-600/40 text-emerald-700 dark:border-emerald-400/40 dark:text-emerald-400',
    bad: 'border-destructive/50 text-destructive',
    mute: 'border-border text-muted-foreground',
  }[tone];
  return <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded border px-1.5 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}

export function Tabs({ value, onChange, options, label }: {
  value: string; onChange: (v: string) => void; options: { value: string; label: string; count?: number }[]; label: string;
}) {
  return (
    <div className="flex max-w-full gap-1 overflow-x-auto" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`h-10 shrink-0 rounded-md border px-3 text-sm transition-colors md:h-9 ${
            value === o.value ? 'border-foreground font-semibold' : 'border-border text-muted-foreground hover:bg-accent'}`}
        >
          {o.label}{o.count != null && <span className="ml-1 tabular-nums">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** 숫자 카드. onClick 이 있으면 누르는 필터 */
export function Stat({ label, value, sub, tone, active, onClick }: {
  label: string; value: string; sub?: string; tone?: 'good' | 'bad'; active?: boolean; onClick?: () => void;
}) {
  const inner = (
    <>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 text-lg font-semibold tabular-nums ${
        tone === 'good' ? 'text-emerald-700 dark:text-emerald-400' : tone === 'bad' ? 'text-destructive' : ''}`}>{value}</div>
      {sub && <div className="text-xs tabular-nums text-muted-foreground">{sub}</div>}
    </>
  );
  const cls = `min-w-0 rounded-md border bg-card p-3 text-left ${active ? 'border-foreground' : 'border-border'}`;
  return onClick
    ? <button type="button" aria-pressed={!!active} onClick={onClick} className={`${cls} flex flex-col justify-start transition-colors hover:border-foreground/50`}>{inner}</button>
    : <div className={cls}>{inner}</div>;
}

export function MoreMenu({ label, items, disabled }: {
  label: string; disabled?: boolean; items: { label: string; onClick: () => void; danger?: boolean }[];
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`${label} 더보기`} disabled={disabled} className={`${smBtn} w-10 !px-0 md:w-8`}>
        <MoreHorizontal className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {items.map((it) => (
          <DropdownMenuItem key={it.label} onClick={it.onClick} variant={it.danger ? 'destructive' : 'default'} className="min-h-10 px-2.5 md:min-h-8">
            {it.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Field({ label, error, children, className = '' }: { label: string; error?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <span className="form-label">{label}</span>
      {children}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </label>
  );
}

/** 금액 입력칸 — 쉼표·원 허용, 벗어나면 천 단위로 다시 쓴다. 저장할 때는 parseAmount 로 읽는다 */
export function AmountInput({ value, onChange, onCommit, className = 'form-input', min = 0, ...rest }: {
  value: string; onChange: (v: string) => void; onCommit?: (v: string) => void; min?: number;
} & Omit<React.ComponentProps<'input'>, 'value' | 'onChange' | 'min'>) {
  const n = parseAmount(value);
  const bad = value.trim() !== '' && (n === null || n < min);
  return (
    <>
      <input
        {...rest}
        type="text"
        inputMode="numeric"
        value={value}
        aria-invalid={bad}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => { if (n !== null) onChange(n.toLocaleString('ko-KR')); onCommit?.(value); }}
        className={`${className} tabular-nums ${bad ? '!border-destructive' : ''}`}
      />
      {bad && <span className="text-xs text-destructive">{n === null ? '숫자만 입력 (예: 5,000)' : `${min.toLocaleString('ko-KR')}원 이상 입력`}</span>}
    </>
  );
}
