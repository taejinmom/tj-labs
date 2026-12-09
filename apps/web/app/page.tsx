import Link from 'next/link';
import { Settings2, Swords } from 'lucide-react';
import { serverFetch } from '@/lib/api';

export const dynamic = 'force-dynamic';

// 로그인 후 첫 화면 — 운영 관리와 내전을 처음부터 나눈다.
// 내전은 방송 화면에 그대로 띄우는 경우가 많아 관리 메뉴와 섞이지 않게 한다.
export default async function RootPage() {
  const res = await serverFetch('/api/auth/me').catch(() => null);
  const me = res?.ok ? (await res.json())?.user : null;
  const name: string | null = me?.name ?? me?.username ?? null;

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-12">
      <p className="text-sm text-muted-foreground">{name ? `${name}님` : '롤부기'}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">어디로 갈까요</h1>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Choice
          href="/scrim"
          Icon={Swords}
          accent="text-rose-400"
          title="내전"
          desc="팀 짜기 · 랭킹 · 선수 카드"
          note="방송 화면용"
        />
        <Choice
          href="/lolbugi/admin"
          Icon={Settings2}
          accent="text-sky-400"
          title="운영 관리"
          desc="회원 · 회비 · 이벤트 · 장부"
        />
      </div>
    </main>
  );
}

function Choice({
  href, Icon, accent, title, desc, note,
}: {
  href: string;
  Icon: React.ComponentType<{ className?: string }>;
  accent: string;
  title: string;
  desc: string;
  note?: string;
}) {
  return (
    <Link
      href={href}
      className="group rounded-xl border border-border bg-card p-6 transition-colors hover:border-foreground/30 hover:bg-accent/40"
    >
      <Icon className={`h-8 w-8 ${accent}`} />
      <div className="mt-4 flex items-baseline gap-2">
        <span className="text-xl font-semibold">{title}</span>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
    </Link>
  );
}
