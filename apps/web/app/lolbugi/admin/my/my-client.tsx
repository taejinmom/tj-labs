'use client';

import { toast } from 'sonner';
import { useEffect, useState } from 'react';
import { PAGE_SIZES, usePrefs } from '@/lib/prefs';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

/** 구글 로그인 연결 — 아이디로 가입한 사람이 구글로도 들어오게, 계정이 따로 생기지 않게 (2026-12-23 박태진) */
function GoogleLink({ back }: { back: string }) {
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    fetch('/api/auth/me').then((r) => (r.ok ? r.json() : null)).then((d) => setEmail(d?.user?.email ?? null)).catch(() => setEmail(null));
    const sp = new URLSearchParams(window.location.search);
    const g = sp.get('google');
    if (g === 'linked') toast.success('구글 계정을 연결했습니다', { description: '이제 구글로도 로그인할 수 있어요' });
    if (g === 'taken') toast.error('그 구글 계정은 다른 계정에 연결돼 있어요', { description: '같은 분 계정이면 최고관리자에게 「계정 합치기」를 요청해 주세요' });
    if (g) window.history.replaceState({}, '', window.location.pathname);
  }, []);
  return (
    <section className="mt-5 rounded-lg border border-border bg-card p-4 sm:p-5">
      <h2 className="text-sm font-semibold">구글 로그인 연결</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {email === undefined ? '확인 중...' : email ? <>연결됨: <b className="text-foreground">{email}</b></> : '연결된 구글 계정이 없습니다. 연결하면 구글로도 이 계정에 로그인합니다.'}
      </p>
      <a href={`${API_URL}/api/auth/google?link=1&next=${encodeURIComponent(back)}`} className="btn-ghost mt-3 inline-flex min-h-10 border border-border">
        {email ? '다른 구글 계정으로 바꾸기' : '구글 계정 연결'}
      </a>
    </section>
  );
}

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

export default function MyClient({ back = '/lolbugi/admin/my' }: { back?: string }) {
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
    <GoogleLink back={back} />
    <LogoutAll />
    </>
  );
}
