'use client';

import { Search, X } from 'lucide-react';

// 모든 목록이 함께 쓰는 검색창. variant: plain = 관리 화면, dark = 내전 화면
export function SearchBox({
  value, onChange, placeholder = '이름 검색 · 초성도 됨', count, variant = 'plain', className = '',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  count?: number; // 검색 중일 때 보여줄 결과 수
  variant?: 'plain' | 'dark';
  className?: string;
}) {
  const dark = variant === 'dark';
  const icon = dark ? 'text-white/40' : 'text-muted-foreground';
  return (
    <div className={`flex min-w-0 items-center gap-2 ${className}`}>
      <div className="relative w-full min-w-0 max-w-sm">
        <Search className={`pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 ${icon}`} />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') onChange(''); }}
          placeholder={placeholder}
          aria-label={placeholder}
          className={dark
            ? 'h-10 w-full rounded-lg border border-white/10 bg-black/40 pl-8 pr-8 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/30'
            : 'h-10 w-full rounded-md border border-border bg-background pl-8 pr-8 text-sm outline-none focus:border-foreground/40'}
        />
        {value && (
          <button type="button" onClick={() => onChange('')} aria-label="검색어 지우기" className={`absolute right-1 top-1/2 -translate-y-1/2 p-1.5 ${icon}`}>
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {value && count != null && (
        <span className={`shrink-0 text-xs tabular-nums ${dark ? 'text-white/55' : 'text-muted-foreground'}`}>{count}건</span>
      )}
    </div>
  );
}
