'use client';

import { useCallback, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { AmountInput } from '@/components/ui/admin-kit';
import { parseAmount } from '@/lib/periods';

type AskOptions = {
  title: string;
  body?: string;
  ok?: string;
  danger?: boolean;
  /** 값을 받을 때. amount = 금액(1원 이상) */
  input?: { label: string; initial?: string; kind?: 'text' | 'amount' };
};

/**
 * 확인창·입력창 하나로 — const { ask, askUi } = useAsk(); 화면 안에 {askUi} 를 둔다.
 * 확인하면 입력값(입력이 없으면 ''), 취소하면 null.
 */
export function useAsk() {
  const [opts, setOpts] = useState<AskOptions | null>(null);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const done = useRef<((v: string | null) => void) | null>(null);

  const ask = useCallback((o: AskOptions) => new Promise<string | null>((resolve) => {
    done.current?.(null);
    done.current = resolve;
    setValue(o.input?.initial ?? '');
    setOpts(o);
    setOpen(true);
  }), []);

  const finish = (v: string | null) => {
    setOpen(false);
    done.current?.(v);
    done.current = null;
  };
  const bad = opts?.input?.kind === 'amount' && !parseAmount(value);

  const askUi = (
    <Dialog open={open} onOpenChange={(o) => { if (!o) finish(null); }}>
      <DialogContent showCloseButton={false} className="p-5">
        <form className="contents" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (!bad) finish(value); }}>
          <DialogTitle render={<div />} className="leading-snug">{opts?.title}</DialogTitle>
          {opts?.body && <p className="max-h-[50vh] overflow-y-auto whitespace-pre-line text-sm text-muted-foreground">{opts.body}</p>}
          {opts?.input && (
            <label className="flex flex-col gap-1">
              <span className="form-label">{opts.input.label}</span>
              {opts.input.kind === 'amount'
                ? <AmountInput value={value} onChange={setValue} autoFocus min={1} />
                : <input className="form-input" value={value} autoFocus onChange={(e) => setValue(e.target.value)} />}
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost min-h-10" onClick={() => finish(null)}>취소</button>
            <button type="submit" disabled={bad} className={`${opts?.danger ? 'btn-danger' : 'btn-primary'} min-h-10`}>{opts?.ok ?? '확인'}</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
  return { ask, askUi };
}
