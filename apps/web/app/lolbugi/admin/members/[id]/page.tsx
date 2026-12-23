import { notFound } from 'next/navigation';
import Link from 'next/link';
import { serverFetch } from '@/lib/api';
import { BackLink, PageHeader, Tag } from '@/components/ui/admin-kit';
import { safeReturn } from '@/components/ui/safe-return';
import { fmtDate, periodLabel, won } from '@/lib/periods';
import EditForm from './edit-form';
import { ReadOnlyBadge } from '@/components/perm-context';
import type { Member } from '../member-form';
import { TierChangeLog } from '@/components/tier-change-log';

type Detail = Member & {
  eventParticipations: {
    id: number; amount: number; status: string; team: string | null;
    event: { id: number; name: string; heldAt: string };
  }[];
};
type FeeRow = { year: number; quarter: number; status: string; amount: number };

async function getMember(id: string): Promise<Detail | null> {
  const res = await serverFetch(`/api/lolbugi/members/${id}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed: ${res.status}`);
  return res.json();
}

async function getFees(id: string): Promise<FeeRow[]> {
  const res = await serverFetch(`/api/lolbugi/fees/member/${id}`);
  return res.ok ? res.json() : [];
}

export default async function MemberDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { return?: string };
}) {
  const [member, fees] = await Promise.all([getMember(params.id), getFees(params.id)]);
  if (!member) notFound();

  const returnUrl = safeReturn(searchParams.return, '/lolbugi/admin/members');
  const events = [...member.eventParticipations].sort((a, b) => b.event.heldAt.localeCompare(a.event.heldAt));

  return (
    <main className="mx-auto max-w-5xl">
      <BackLink href={returnUrl} />
      <PageHeader
        title={member.name}
        sub={`가입 ${fmtDate(member.joinedAt)}${member.leftAt ? ` · 탈퇴 ${fmtDate(member.leftAt)}` : ''}`}
      >
        <ReadOnlyBadge />
      </PageHeader>

      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-md border border-border bg-card p-4">
          <h2 className="text-sm font-semibold">최근 회비</h2>
          <ul className="mt-2 divide-y divide-border text-sm">
            {fees.length === 0 && <li className="py-2 text-muted-foreground">기록 없음</li>}
            {fees.map((f) => (
              <li key={`${f.year}Q${f.quarter}`} className="flex items-center justify-between gap-2 py-1.5">
                <span>{periodLabel(f)}</span>
                <span className="flex items-center gap-2 tabular-nums">
                  {f.status === 'PAID' && won(f.amount)}
                  <PayTag status={f.status} />
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-md border border-border bg-card p-4">
          <h2 className="text-sm font-semibold">행사 참가</h2>
          <ul className="mt-2 divide-y divide-border text-sm">
            {events.length === 0 && <li className="py-2 text-muted-foreground">기록 없음</li>}
            {events.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-1.5">
                <span className="min-w-0">
                  <Link href={`/lolbugi/admin/events/${p.event.id}`} className="block truncate hover:underline">{p.event.name}</Link>
                  <span className="text-xs text-muted-foreground">{[fmtDate(p.event.heldAt), p.team].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2 tabular-nums">{won(p.amount)}<PayTag status={p.status} /></span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="mt-3">
        <TierChangeLog memberId={member.id} limit={10} title="내부 티어 변경 기록" />
      </div>

      <EditForm member={member} returnUrl={returnUrl} />
    </main>
  );
}

function PayTag({ status }: { status: string }) {
  if (status === 'PAID') return <Tag tone="good">납부</Tag>;
  if (status === 'EXEMPT') return <Tag>면제</Tag>;
  if (status === 'LEFT') return <Tag>나감</Tag>;
  return <Tag tone="bad">미납</Tag>;
}
