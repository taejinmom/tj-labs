'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

// 선수·회원을 고르는 검색 상자 — 셀렉트박스 대신. 이름 일부나 초성(ㅂㅌㅈ)으로 찾는다.

export type SearchOption = { value: string; label: string; sub?: string };

const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
function choseong(s: string): string {
  return [...s].map((ch) => {
    const c = ch.charCodeAt(0) - 0xac00;
    return c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)] : ch;
  }).join('');
}
const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();

export function matches(label: string, q: string): boolean {
  const n = norm(q);
  if (!n) return true;
  const l = norm(label);
  if (l.includes(n)) return true;
  // 검색어가 전부 자음이면 초성으로 비교
  return /^[ㄱ-ㅎ]+$/.test(n) && choseong(l).includes(n);
}

export default function SearchSelect({
  options, value, onChange, placeholder = '이름 검색', emptyLabel, width = 'w-52', tone = 'normal', variant = 'dark',
}: {
  options: SearchOption[];
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  emptyLabel?: string; // 있으면 맨 위에 「전체」 같은 빈 선택지
  width?: string;
  tone?: 'normal' | 'warn';
  variant?: 'dark' | 'plain'; // plain = 관리 화면(밝은 테마)용
}) {
  const plain = variant === 'plain';
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const list = useMemo(() => {
    const filtered = options.filter((o) => matches(o.label, q) || (o.sub ? matches(o.sub, q) : false));
    return emptyLabel && !q ? [{ value: '', label: emptyLabel }, ...filtered] : filtered;
  }, [options, q, emptyLabel]);
  const current = options.find((o) => o.value === value);

  // 표 안(가로 스크롤 상자)에서도 잘리지 않게 목록은 화면 기준(fixed)으로 띄운다
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.max(r.width, 224);
      setPos({ top: r.bottom + 4, left: Math.min(r.right - width, window.innerWidth - width - 8), width });
    };
    place();
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const onScroll = (e: Event) => { if (!(e.target instanceof Node && box.current?.contains(e.target))) setOpen(false); };
    document.addEventListener('mousedown', close);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);
  useEffect(() => { setHi(0); }, [q, open]);

  const pick = (v: string) => { onChange(v); setOpen(false); setQ(''); };

  return (
    <div ref={box} className={`relative ${width}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={plain
          ? 'flex w-full items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-left text-sm'
          : `flex w-full items-center gap-1.5 rounded-lg border bg-black/40 px-2.5 py-1.5 text-left text-xs text-white transition-colors hover:border-white/25 ${
            tone === 'warn' && !value ? 'border-amber-300/40' : 'border-white/10'}`}
      >
        <span className={`min-w-0 flex-1 truncate ${current ? '' : plain ? 'text-muted-foreground' : 'text-white/45'}`}>
          {current ? current.label : emptyLabel ?? placeholder}
          {current?.sub && <span className="ml-1 text-white/35">{current.sub}</span>}
        </span>
        <ChevronDown className="h-3.5 w-3.5 flex-shrink-0 text-white/40" />
      </button>

      {open && pos && (
        <div className={plain
          ? 'fixed z-50 overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-xl'
          : 'scrim-pop fixed z-50 overflow-hidden rounded-xl border border-white/10 bg-[#11131b] shadow-2xl'}
          style={{ top: pos.top, left: Math.max(8, pos.left), width: pos.width }}>
          <div className={`relative border-b ${plain ? 'border-border' : 'border-white/[0.06]'}`}>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
            <input
              ref={input}
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, list.length - 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
                else if (e.key === 'Enter') { e.preventDefault(); if (list[hi]) pick(list[hi].value); }
                else if (e.key === 'Escape') setOpen(false);
              }}
              placeholder={`${placeholder} · 초성도 됨`}
              className={`w-full bg-transparent py-2 pl-8 pr-7 outline-none ${plain ? 'text-sm placeholder:text-muted-foreground' : 'text-xs text-white placeholder:text-white/30'}`}
            />
            {q && (
              <button type="button" onClick={() => setQ('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-white/40 hover:text-white">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <ul className="max-h-72 overflow-y-auto py-1">
            {list.length === 0 && <li className="px-3 py-3 text-center text-xs text-white/40">검색 결과 없음</li>}
            {list.map((o, i) => (
              <li key={o.value || '__empty'}>
                <button
                  type="button"
                  onMouseEnter={() => setHi(i)}
                  onClick={() => pick(o.value)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left ${plain ? 'text-sm' : 'text-xs'} ${
                    plain ? (i === hi ? 'bg-accent' : '') : i === hi ? 'bg-white/[0.08] text-white' : 'text-white/75'} ${o.value === value ? 'font-semibold' : ''}`}
                >
                  <span className="truncate">{o.label}</span>
                  {o.sub && <span className="flex-shrink-0 text-[11px] text-white/35">{o.sub}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
