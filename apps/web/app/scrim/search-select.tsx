'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, X } from 'lucide-react';
import { matches } from '@/lib/search';

// 선수·회원을 고르는 검색 상자 — 셀렉트박스 대신. 이름 일부나 초성(ㅂㅌㅈ)으로 찾는다.

export type SearchOption = { value: string; label: string; sub?: string };

export { matches };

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
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; width: number; listMax: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const list = useMemo(() => {
    const filtered = options.filter((o) => matches(o.label, q) || (o.sub ? matches(o.sub, q) : false));
    return emptyLabel && !q ? [{ value: '', label: emptyLabel }, ...filtered] : filtered;
  }, [options, q, emptyLabel]);
  const current = options.find((o) => o.value === value);

  // 표 안(가로 스크롤 상자)에서도 잘리지 않게 목록은 화면 기준(fixed)으로 띄운다
  useEffect(() => {
    if (!open) { setPos(null); return; }
    const place = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.max(r.width, 224);
      // 누른 칸이 화면 밖으로 나가면 닫고, 아니면 칸을 따라다닌다
      if (r.bottom < 0 || r.top > window.innerHeight) { setOpen(false); return; }
      // 아래가 좁으면 위로 펴고, 남은 높이를 넘지 않게
      const below = window.innerHeight - r.bottom, up = below < 340 && r.top > below;
      const listMax = Math.min(288, Math.max(120, (up ? r.top : below) - 60));
      setPos({ ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }), left: Math.min(r.right - width, window.innerWidth - width - 8), width, listMax });
    };
    place();
    const inside = (t: EventTarget | null) => t instanceof Node && (box.current?.contains(t) || popup.current?.contains(t));
    const close = (e: MouseEvent) => { if (!inside(e.target)) setOpen(false); };
    // 스크롤이 조금 움직였다고 닫으면 '눌렀는데 화면만 움직이는' 것처럼 보인다 — 닫지 않고 자리를 다시 잡는다
    const onScroll = (e: Event) => { if (!inside(e.target)) place(); };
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
  // 열자마자 입력. 화면이 따라 움직이지 않게 preventScroll, 휴대폰은 자판이 화면을 밀어 올리므로 직접 누를 때만
  const shown = pos != null;
  useEffect(() => {
    if (shown && !window.matchMedia('(pointer: coarse)').matches) input.current?.focus({ preventScroll: true });
  }, [shown]);

  const pick = (v: string) => { onChange(v); setOpen(false); setQ(''); };

  // 내전 화면의 유리판(backdrop-filter) 안에서는 fixed 가 그 판 기준이 되어 어긋나므로 화면 맨 위로 빼서 그린다
  const layer = (el: React.ReactElement) => (plain ? el : createPortal(el, document.body));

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

      {open && pos && layer(
        <div ref={popup} className={plain
          ? 'fixed z-50 overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-xl'
          : 'scrim-pop fixed z-50 overflow-hidden rounded-xl border border-white/10 bg-[#11131b] shadow-2xl'}
          style={{ top: pos.top, bottom: pos.bottom, left: Math.max(8, pos.left), width: pos.width }}>
          <div className={`relative border-b ${plain ? 'border-border' : 'border-white/[0.06]'}`}>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
            <input
              ref={input}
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
          <ul className="overflow-y-auto overscroll-contain py-1" style={{ maxHeight: pos.listMax }}>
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
