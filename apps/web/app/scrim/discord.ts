'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';

// 디스코드 봇이 켜져 있을 때만 「디스코드로 보내기」 버튼을 보인다 (로컬·봇 미설정이면 숨김)
let cached: boolean | null = null;
export function useDiscord(): boolean {
  const [on, setOn] = useState(cached ?? false);
  useEffect(() => {
    if (cached != null) return;
    fetch('/api/lolbugi/discord/status')
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((d: { enabled: boolean }) => { cached = d.enabled; setOn(d.enabled); })
      .catch(() => undefined);
  }, []);
  return on;
}

export type TeamPost = { title: string; blue: { name: string; lane?: string }[]; red: { name: string; lane?: string }[] };

export async function sendTeams(post: TeamPost) {
  const r = await fetch('/api/lolbugi/discord/teams', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(post) }).catch(() => null);
  if (r?.ok) toast.success('디스코드에 올렸어요');
  else toast.error('디스코드에 올리지 못했어요');
}
