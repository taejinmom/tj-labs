'use client';

import { useEffect, useState } from 'react';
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

const PEAKS = ['챌린저', '그랜드마스터', '마스터', ...['다이아', '에메랄드', '플래티넘', '골드', '실버', '브론즈', '아이언'].flatMap((b) => [1, 2, 3, 4].map((d) => `${b}${d}`))];
const MBTIS = ['ISTJ', 'ISFJ', 'INFJ', 'INTJ', 'ISTP', 'ISFP', 'INFP', 'INTP', 'ESTP', 'ESFP', 'ENFP', 'ENTP', 'ESTJ', 'ESFJ', 'ENFJ', 'ENTJ'];
const selectCls = 'h-8 w-full rounded-md border border-input bg-background px-3 text-sm';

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
  const [more, setMore] = useState(false);
  const [birthYear, setBirthYear] = useState('');
  const [peakTier, setPeakTier] = useState('');
  const [address, setAddress] = useState('');
  const [mbti, setMbti] = useState('');
  const [open, setOpen] = useState<boolean | null>(null);
  // 롤 아이디 칸을 벗어나면 바로 조회 — 대소문자를 딥롤 표기로 맞추고 솔랭 티어를 보여 준다
  const [chk, setChk] = useState<{ state: 'idle' | 'loading' | 'ok' | 'bad' | 'slow'; text?: string }>({ state: 'idle' });
  const check = async () => {
    const v = riotId.trim();
    const [n, t] = v.split('#');
    if (!n?.trim() || !t || t.trim().length < 2) { setChk(v ? { state: 'bad', text: '「이름#태그」 형식으로 넣어 주세요 (예: 홍길동#KR1)' } : { state: 'idle' }); return; }
    setChk({ state: 'loading' });
    try {
      const r = await fetch(`/api/member-applications/public/check?riotId=${encodeURIComponent(v)}`).then((x) => x.json());
      if (r.found) { setRiotId(r.riotId); setChk({ state: 'ok', text: `${r.riotId} · ${r.tier ?? '솔랭 기록 없음'}` }); }
      else if (r.pending) setChk({ state: 'slow', text: '확인이 늦어요. 신청하면 다시 확인해요' });
      else setChk({ state: 'bad', text: '찾을 수 없어요. 이름과 #태그를 확인해 주세요' });
    } catch {
      setChk({ state: 'slow', text: '지금 확인할 수 없어요. 신청하면 다시 확인해요' });
    }
  };
  useEffect(() => {
    fetch('/api/member-applications/public/status').then((r) => (r.ok ? r.json() : { enabled: false })).then((x) => setOpen(!!x.enabled)).catch(() => setOpen(false));
  }, []);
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
        body: JSON.stringify({
          name: name.trim(), riotId: riotId.trim(), mainLane: mainLane || null, subLane: subLane || null,
          ...(more ? { birthYear: birthYear ? Number(birthYear) : null, peakTier: peakTier || null, address: address.trim() || null, mbti: mbti || null } : {}),
        }),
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

  if (open === false) {
    return (
      <main className="mx-auto max-w-md px-4 py-10">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><UserPlus className="h-5 w-5" /> 롤부기 회원 등록</CardTitle>
            <CardDescription>지금은 회원 등록 신청을 받지 않아요. 운영진에게 문의해 주세요.</CardDescription>
          </CardHeader>
        </Card>
      </main>
    );
  }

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
              <Input id="riot" placeholder="이름#태그 (예: 홍길동#KR1)" maxLength={40} value={riotId}
                onChange={(e) => { setRiotId(e.target.value); if (chk.state !== 'idle') setChk({ state: 'idle' }); }}
                onBlur={() => void check()} aria-describedby="riot-help" required />
              <p id="riot-help" aria-live="polite" className={`text-xs ${chk.state === 'ok' ? 'text-emerald-500' : chk.state === 'bad' ? 'text-destructive' : 'text-muted-foreground'}`}>
                {chk.state === 'loading' ? '확인 중…' : chk.state === 'ok' ? `✅ ${chk.text}` : chk.state === 'bad' ? `❌ ${chk.text}` : chk.state === 'slow' ? `⏳ ${chk.text}`
                  : '롤 클라이언트 오른쪽 위 내 이름에 마우스를 올리면 #태그까지 보여요'}
              </p>
            </div>
            <LanePick label="주 라인 (선택)" value={mainLane} onChange={(v) => { setMainLane(v); if (v && v === subLane) setSubLane(''); }} />
            {mainLane && <LanePick label="부 라인 (선택)" value={subLane} onChange={setSubLane} exclude={mainLane} />}
            <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="min-h-10 text-sm text-muted-foreground underline-offset-4 hover:underline">
              {more ? '− 추가 정보 접기' : '+ 추가 정보 입력 (선택) — 출생연도 · 최고 티어 · 거주지 · MBTI'}
            </button>
            {more && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="birth">출생연도</Label>
                  <Input id="birth" inputMode="numeric" placeholder="예: 1995" maxLength={4} value={birthYear} onChange={(e) => setBirthYear(e.target.value.replace(/\D/g, ''))} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="peak">최고 티어</Label>
                  <select id="peak" value={peakTier} onChange={(e) => setPeakTier(e.target.value)} className={selectCls}>
                    <option value="">선택 안 함</option>
                    {PEAKS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="addr">거주지</Label>
                  <Input id="addr" placeholder="예: 서울 강남" maxLength={30} value={address} onChange={(e) => setAddress(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="mbti">MBTI</Label>
                  <select id="mbti" value={mbti} onChange={(e) => setMbti(e.target.value)} className={selectCls}>
                    <option value="">선택 안 함</option>
                    {MBTIS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>
            )}
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="submit" disabled={busy || open !== true} className="min-h-10">{busy ? '확인 중...' : '신청하기'}</Button>
          </CardFooter>
        </form>
      </Card>
    </main>
  );
}
