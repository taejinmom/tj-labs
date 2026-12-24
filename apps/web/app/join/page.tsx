'use client';

import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

// 롤부기 회원 등록 신청 — 로그인 없이. 운영진이 승인하면 회원 명단에 들어간다 (2026-12-24 박태진)
const LANES = [
  { value: 'TOP', label: '탑' }, { value: 'JUNGLE', label: '정글' }, { value: 'MID', label: '미드' },
  { value: 'BOT', label: '원딜' }, { value: 'SUPPORT', label: '서폿' },
];

function LanePick({ value, onChange, exclude, label }: { value: string; onChange: (v: string) => void; exclude?: string; label: string }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {LANES.filter((l) => l.value !== exclude).map((l) => (
          <button
            key={l.value}
            type="button"
            role="radio"
            aria-checked={value === l.value}
            onClick={() => onChange(value === l.value ? '' : l.value)}
            className={`min-h-10 rounded-md border px-3.5 text-sm ${value === l.value ? 'border-primary bg-primary text-primary-foreground' : 'border-input'}`}
          >
            {l.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function JoinPage() {
  const [name, setName] = useState('');
  const [riotId, setRiotId] = useState('');
  const [mainLane, setMainLane] = useState('');
  const [subLane, setSubLane] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ name: string; riotId: string; soloTier: string | null } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!riotId.includes('#')) { toast.error('롤 아이디는 「이름#태그」 형식으로 넣어 주세요', { description: '예: 홍길동#KR1' }); return; }
    setBusy(true);
    try {
      const res = await fetch('/api/member-applications/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), riotId: riotId.trim(), mainLane: mainLane || null, subLane: subLane || null }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = Array.isArray(body?.message) ? body.message[0] : body?.message;
        toast.error('신청하지 못했어요', { description: msg ?? `오류 ${res.status}` });
        return;
      }
      setDone(body);
    } catch {
      toast.error('신청하지 못했어요', { description: '잠시 뒤 다시 시도해 주세요' });
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <main className="mx-auto max-w-md px-4 py-10">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><UserPlus className="h-5 w-5" /> 신청했어요</CardTitle>
            <CardDescription>
              <b className="text-foreground">{done.name}</b> · {done.riotId}{done.soloTier ? ` · 솔랭 ${done.soloTier}` : ''}
              <br />운영진이 확인하면 롤부기 회원으로 등록돼요. 내전 전적은 그때부터 자동으로 쌓여요.
            </CardDescription>
          </CardHeader>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><UserPlus className="h-5 w-5" /> 롤부기 회원 등록</CardTitle>
          <CardDescription>이름과 롤 아이디를 넣으면 운영진 확인 후 회원으로 등록돼요.</CardDescription>
        </CardHeader>
        <form onSubmit={submit}>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="name">이름 (소모임에서 쓰는 이름)</Label>
              <Input id="name" autoComplete="name" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="riot">롤 아이디</Label>
              <Input id="riot" placeholder="이름#태그 (예: 홍길동#KR1)" maxLength={40} value={riotId} onChange={(e) => setRiotId(e.target.value)} required />
              <p className="text-xs text-muted-foreground">롤 클라이언트 오른쪽 위 내 이름에 마우스를 올리면 #태그까지 보여요</p>
            </div>
            <LanePick label="주 라인 (선택)" value={mainLane} onChange={(v) => { setMainLane(v); if (v && v === subLane) setSubLane(''); }} />
            {mainLane && <LanePick label="부 라인 (선택)" value={subLane} onChange={setSubLane} exclude={mainLane} />}
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="submit" disabled={busy} className="min-h-10">{busy ? '확인 중...' : '신청하기'}</Button>
          </CardFooter>
        </form>
      </Card>
    </main>
  );
}
