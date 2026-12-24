'use client';

import { PageHeader, Tabs, useUrlState } from '@/components/ui/admin-kit';
import AccessRequestsClient, { type AccessRequest } from './access-requests-client';
import { DiscordJoinsView, MemberApplicationsView, type DiscordJoin, type MemberApplication } from './member-applications-client';

// 가입 요청 = 회원 등록 신청(롤부기 명단) + 사이트 계정 신청(로그인) + 디스코드 입장 기록 (2026-12-24 박태진)
export default function RequestsShell({ requests, applications, joins, intent, isSuper }: {
  requests: AccessRequest[] | null; applications: MemberApplication[] | null; joins: DiscordJoin[] | null; intent: boolean; isSuper: boolean;
}) {
  const [kind, setKind] = useUrlState('kind', 'member');
  const pend = (xs: { status: string }[] | null) => xs?.filter((x) => x.status === 'PENDING').length ?? 0;
  const loose = joins?.filter((j) => !j.memberName && !j.application && !j.leftAt).length ?? 0;
  const fail = <p className="mt-3 text-sm text-destructive">불러오지 못했습니다</p>;
  return (
    <>
      <PageHeader title="가입 요청" sub={`회원 등록 대기 ${pend(applications)}건 · 사이트 계정 대기 ${pend(requests)}건`} />
      <div className="mb-4 border-b border-border pb-3">
        <Tabs label="요청 종류" value={kind} onChange={setKind} options={[
          { value: 'member', label: '회원 등록 신청', count: pend(applications) },
          { value: 'account', label: '사이트 계정 신청', count: pend(requests) },
          { value: 'joins', label: '디스코드 신규 입장', count: loose },
        ]} />
      </div>
      {kind === 'account' ? (requests ? <AccessRequestsClient requests={requests} isSuper={isSuper} /> : fail)
        : kind === 'joins' ? (joins ? <DiscordJoinsView rows={joins} intent={intent} /> : fail)
        : (applications ? <MemberApplicationsView rows={applications} isSuper={isSuper} /> : fail)}
    </>
  );
}
