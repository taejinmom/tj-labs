'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { LogIn, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const ERROR_MESSAGES: Record<string, string> = {
  google_cancelled: 'Google 로그인이 취소됐습니다.',
  google_token_failed: 'Google 토큰 발급에 실패했습니다.',
  google_userinfo_failed: 'Google 사용자 정보 조회에 실패했습니다.',
  no_email: 'Google 계정에서 이메일 정보를 받지 못했습니다.',
  google_not_configured: 'Google OAuth가 서버에 설정되지 않았습니다.',
  google_callback_error: 'Google 로그인 처리 중 오류가 발생했습니다.',
  google_state_mismatch: '로그인 요청이 만료됐거나 올바르지 않습니다. 다시 시도해 주세요.',
};

function LoginFormInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const nextParam = sp.get('next') || '/';
  const errorParam = sp.get('error');
  const statusParam = sp.get('status');
  const emailParam = sp.get('email');

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // URL 파라미터 처리 (Google 콜백 후)
  useEffect(() => {
    if (sp.get('expired') === '1') {
      toast.info('로그인이 만료됐어요', { description: '다시 로그인하면 보던 화면으로 돌아갑니다.' });
      window.history.replaceState({}, '', '/login' + (nextParam !== '/' ? `?next=${encodeURIComponent(nextParam)}` : ''));
      return;
    }
    if (statusParam === 'requested') {
      toast.success('접근 요청이 전달되었습니다', {
        description: `관리자가 승인하면 로그인하실 수 있습니다.${emailParam ? ` (${emailParam})` : ''}`,
        duration: 6000,
      });
      window.history.replaceState({}, '', '/login');
      return;
    }
    if (errorParam) {
      const msg = ERROR_MESSAGES[errorParam] ?? '로그인 실패';
      const description = emailParam ? `이메일: ${emailParam}` : undefined;
      toast.error(msg, { description });
      window.history.replaceState({}, '', '/login' + (nextParam !== '/' ? `?next=${encodeURIComponent(nextParam)}` : ''));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorParam, statusParam]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          Array.isArray(data.message) ? data.message.join(', ') : data.message || '로그인 실패',
        );
      }
      toast.success('환영합니다', { description: data.user?.name ?? data.user?.username });
      router.push(nextParam);
      router.refresh();
    } catch (err) {
      toast.error('로그인 실패', { description: (err as Error).message });
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = () => {
    const url = `${API_URL}/api/auth/google?next=${encodeURIComponent(nextParam)}`;
    window.location.href = url;
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">tj-labs 관리자</h1>
          <p className="text-sm text-muted-foreground">로그인 후 이용해주세요.</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>로그인</CardTitle>
            <CardDescription>Google 계정 또는 아이디/비밀번호로 로그인하세요.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Google 로그인 */}
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={handleGoogleLogin}
              disabled={submitting}
            >
              <GoogleIcon className="mr-2 h-4 w-4" />
              Google로 로그인
            </Button>

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <Separator />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2 text-muted-foreground">또는</span>
              </div>
            </div>

            {/* 아이디/비밀번호 */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="username">아이디</Label>
                <Input
                  id="username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  disabled={submitting}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">비밀번호</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={submitting}
                />
              </div>
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? (
                  '로그인 중...'
                ) : (
                  <>
                    <LogIn className="mr-2 h-4 w-4" />
                    로그인
                  </>
                )}
              </Button>
            </form>
          </CardContent>
          <CardFooter className="flex-col gap-2 justify-center">
            <a href="/signup" className="text-sm text-foreground underline underline-offset-2 hover:text-foreground/80">계정이 없나요? 회원가입</a>
            <p className="text-xs text-muted-foreground">© tj-labs</p>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}

function GoogleIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...props}>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.99.66-2.25 1.06-3.71 1.06-2.85 0-5.27-1.92-6.13-4.5H2.18v2.84A10.996 10.996 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.87 14.13A6.613 6.613 0 0 1 5.52 12c0-.74.13-1.46.35-2.13V7.03H2.18A10.996 10.996 0 0 0 1 12c0 1.78.43 3.47 1.18 4.97l3.69-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.07.56 4.21 1.65l3.15-3.15C17.46 2.09 14.97 1 12 1A10.996 10.996 0 0 0 2.18 7.03l3.69 2.84C6.73 7.3 9.15 5.38 12 5.38Z"
      />
    </svg>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginFormInner />
    </Suspense>
  );
}
