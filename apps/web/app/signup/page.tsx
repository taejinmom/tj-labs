'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type MemberOpt = { id: number; name: string };

export default function SignupPage() {
  const router = useRouter();
  // 이미 로그인된 상태면 가입 페이지는 혼란만 — 바로 홈으로 돌려보냄
  useEffect(() => {
    fetch('/api/auth/me', { credentials: 'include' })
      .then((r) => { if (r.ok) router.replace('/'); })
      .catch(() => {});
  }, [router]);
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [memberId, setMemberId] = useState<string>('');
  const [members, setMembers] = useState<MemberOpt[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    fetch('/api/access-requests/member-names')
      .then((r) => (r.ok ? r.json() : []))
      .then((xs: MemberOpt[]) => setMembers(xs))
      .catch(() => {});
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== password2) { toast.error('비밀번호가 일치하지 않습니다'); return; }
    if (password.length < 8) { toast.error('비밀번호는 최소 8자'); return; }
    if (!/^[a-z0-9_.-]{3,30}$/.test(username.trim().toLowerCase())) { toast.error('아이디는 영문/숫자/_.- 3~30자'); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/access-requests/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim().toLowerCase(),
          name: name.trim(),
          password,
          memberId: memberId ? Number(memberId) : null,
        }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(Array.isArray(d.message) ? d.message.join(', ') : d.message || `${r.status}`);
      }
      setDone(true);
    } catch (err) {
      toast.error('가입 요청 실패', { description: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <main className="mx-auto max-w-md px-4 py-10">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><UserPlus className="h-5 w-5" /> 가입 요청 완료</CardTitle>
            <CardDescription>운영진이 승인하면 로그인하실 수 있습니다.</CardDescription>
          </CardHeader>
          <CardFooter>
            <Link href="/login" className="underline">로그인 화면으로</Link>
          </CardFooter>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><UserPlus className="h-5 w-5" /> 회원가입</CardTitle>
          <CardDescription>아이디·이름·비밀번호를 입력하면 운영진 승인 후 로그인할 수 있어요.</CardDescription>
        </CardHeader>
        <form onSubmit={submit}>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="username">아이디 (영문/숫자/_.-, 3~30자)</Label>
              <Input id="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="name">이름</Label>
              <Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">비밀번호 (최소 8자)</Label>
              <Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password2">비밀번호 확인</Label>
              <Input id="password2" type="password" autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="member">내 롤부기 회원 (선택)</Label>
              <select
                id="member"
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">— 매핑 안 함 (나중에 설정) —</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">이미 매핑된 회원은 리스트에 없어요</p>
            </div>
          </CardContent>
          <CardFooter className="flex items-center justify-between">
            <Link href="/login" className="text-sm text-muted-foreground hover:underline">이미 계정이 있나요? 로그인</Link>
            <Button type="submit" disabled={busy}>{busy ? '요청 중...' : '가입 요청'}</Button>
          </CardFooter>
        </form>
      </Card>
    </main>
  );
}
