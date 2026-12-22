'use client';

import { toast } from 'sonner';
import { useState } from 'react';
import { PAGE_SIZES, usePrefs } from '@/lib/prefs';

function LogoutAll() {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    const r = await fetch('/api/auth/logout-all', { method: 'POST' }).catch(() => null);
    if (r?.ok) window.location.href = '/login';
    else { toast.error('처리하지 못했습니다'); setBusy(false); }
  };
  return (
    <section className="mt-5 rounded-lg border border-border bg-card p-4 sm:p-5">
      <h2 className="text-sm font-semibold">모든 기기에서 로그아웃</h2>
      <p className="mt-1 text-sm text-muted-foreground">폰을 잃어버렸거나 다른 곳에 로그인을 켜 두고 왔을 때 씁니다. 이 기기를 포함해 모든 곳에서 로그아웃됩니다.</p>
      <button type="button" disabled={busy} onClick={run} className="btn-ghost mt-3 min-h-10 border border-border">{busy ? '처리 중...' : '모든 기기에서 로그아웃'}</button>
    </section>
  );
}

export default function MyClient() {
  const { prefs, save } = usePrefs();
  const [busy, setBusy] = useState(false);

  const pick = async (pageSize: number) => {
    if (busy || pageSize === prefs.pageSize) return;
    setBusy(true);
    if (await save({ pageSize })) toast.success(`이제 목록이 ${pageSize}개씩 나옵니다`);
    else toast.error('저장하지 못했습니다', { description: '잠시 후 다시 시도해 주세요' });
    setBusy(false);
  };

  return (
    <>
    <section className="mt-5 rounded-lg border border-border bg-card p-4 sm:p-5">
      <h2 className="text-sm font-semibold">목록 한 페이지에 보여줄 개수</h2>
      <p className="mt-1 text-sm text-muted-foreground">모든 목록에 똑같이 적용됩니다. 목록 아래에서 바꾸는 개수는 그때만 적용됩니다.</p>
      <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="한 페이지 개수">
        {PAGE_SIZES.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={prefs.pageSize === n}
            disabled={busy}
            onClick={() => void pick(n)}
            className={`h-10 min-w-[5rem] rounded-md border px-4 text-sm tabular-nums transition-colors disabled:opacity-60 ${
              prefs.pageSize === n ? 'border-foreground bg-foreground font-semibold text-background' : 'border-border hover:bg-accent'}`}
          >
            {n}개
          </button>
        ))}
      </div>
    </section>
    <LogoutAll />
    </>
  );
}
