'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Check, LogOut, Search, UserRound } from 'lucide-react';
import { forgetTabs } from '@/components/area-tabs';
import { useAsk } from '@/components/ui/ask-dialog';

type Cand = { id: number; name: string; lolId: string | null; mainLane: string | null };
const LANE: Record<string, string> = { TOP: '탑', JUNGLE: '정글', MID: '미드', ADC: '원딜', BOT: '원딜', SUPPORT: '서폿' };

export default function LinkMemberClient({ name, linked, next }: { name: string; linked: boolean; next: string }) {
  const router = useRouter();
  const { ask, askUi } = useAsk();
  const [cands, setCands] = useState<Cand[] | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [missingSent, setMissingSent] = useState(false);

  // 운영진이 이미 연결해 줬으면 토큰만 새로 받고 바로 넘어간다
  useEffect(() => {
    if (linked) { void fetch('/api/auth/me').then(() => { router.replace(next); router.refresh(); }); return; }
    fetch('/api/auth/me/member/candidates').then((r) => (r.ok ? r.json() : [])).then(setCands).catch(() => setCands([]));
  }, [linked, next, router]);

  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    const list = cands ?? [];
    // 이름이 같은 회원을 맨 위에
    const sorted = [...list].sort((a, b) => Number(b.name === name) - Number(a.name === name));
    return k ? sorted.filter((c) => c.name.toLowerCase().includes(k) || (c.lolId ?? '').toLowerCase().includes(k)) : sorted;
  }, [cands, q, name]);

  const pick = async (c: Cand) => {
    const ok = await ask({ title: `「${c.name}」 님이 맞나요?`, body: '한 번 연결하면 바꿀 때 운영진에게 요청해야 합니다.', ok: '맞아요, 연결' });
    if (ok === null) return;
    setBusy(true);
    try {
      const r = await fetch('/api/auth/me/member', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ memberId: c.id }) });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message || r.statusText);
      try { sessionStorage.removeItem('lolbugi.me'); } catch { /* 이름 칩이 다시 읽게 */ }
      toast.success(`${c.name} 님으로 연결했습니다`);
      router.replace(next);
      router.refresh();
    } catch (err) {
      toast.error('연결하지 못했습니다', { description: (err as Error).message });
      setBusy(false);
    }
  };

  const missing = async () => {
    setBusy(true);
    const r = await fetch('/api/auth/me/member/missing', { method: 'POST' }).catch(() => null);
    if (r?.ok) setMissingSent(true);
    else toast.error('알리지 못했습니다', { description: '잠시 뒤 다시 눌러 주세요' });
    setBusy(false);
  };

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    forgetTabs();
    router.push('/login');
    router.refresh();
  };

  return (
    <div className="scrim-theme min-h-screen">
      <main className="mx-auto max-w-lg px-4 py-8">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-white/55">{name} 님, 반가워요</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white">롤부기 회원 명단에서 본인을 골라 주세요</h1>
            <p className="mt-2 text-sm text-white/60">계정과 회원을 이어 두어야 전적·회비가 내 것으로 보입니다. 처음 한 번만 하면 돼요.</p>
          </div>
          <button type="button" onClick={logout} className="scrim-ghost !px-2.5 !py-1.5" title="로그아웃" aria-label="로그아웃"><LogOut className="h-3.5 w-3.5" /></button>
        </div>

        <label className="mt-6 flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3">
          <Search className="h-4 w-4 text-white/50" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름 또는 롤 아이디" className="h-11 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/40" autoFocus />
        </label>

        <ul className="mt-3 max-h-[55vh] overflow-auto rounded-lg border border-white/10 bg-white/[0.03]">
          {cands === null && <li className="px-4 py-6 text-center text-sm text-white/50">불러오는 중...</li>}
          {cands && shown.length === 0 && <li className="px-4 py-6 text-center text-sm text-white/50">{q ? '찾는 이름이 없어요' : '연결할 수 있는 회원이 없어요'}</li>}
          {shown.map((c) => (
            <li key={c.id} className="border-b border-white/[0.06] last:border-0">
              <button type="button" disabled={busy} onClick={() => void pick(c)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/[0.06] disabled:opacity-50">
                <UserRound className="h-5 w-5 shrink-0 text-white/45" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-white">{c.name}{c.name === name && <span className="ml-1.5 rounded bg-sky-400/15 px-1.5 py-0.5 text-[11px] font-medium text-sky-300">이름 같음</span>}</span>
                  <span className="block truncate text-xs text-white/50">{[c.lolId, c.mainLane ? LANE[c.mainLane] ?? c.mainLane : ''].filter(Boolean).join(' · ') || '—'}</span>
                </span>
                <Check className="h-4 w-4 shrink-0 text-white/30" />
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-6 rounded-lg border border-white/10 p-4">
          <p className="text-sm font-semibold text-white">명단에 내 이름이 없어요</p>
          {missingSent ? (
            <p className="mt-1 text-sm text-emerald-300">운영진에게 알렸어요. 소모임 가입이 확인되면 운영진이 연결해 드립니다. 연결되면 다시 들어와 주세요.</p>
          ) : (
            <>
              <p className="mt-1 text-sm text-white/60">아직 소모임 명단에 없는 경우예요. 운영진에게 알리면 확인 후 연결해 드립니다.</p>
              <button type="button" disabled={busy} onClick={() => void missing()} className="scrim-ghost mt-3 !py-2 text-sm">운영진에게 알리기</button>
            </>
          )}
        </div>
      </main>
      {askUi}
    </div>
  );
}
