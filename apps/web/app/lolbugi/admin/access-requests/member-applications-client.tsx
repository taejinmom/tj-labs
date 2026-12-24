'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { fmtDateTime } from '@/lib/periods';
import { Empty, MoreMenu, Tabs, Tag, api, smBtn, useUrlState } from '@/components/ui/admin-kit';
import { useAsk } from '@/components/ui/ask-dialog';

// 롤부기 회원 등록 신청 — /join 링크·디스코드 버튼으로 들어온 것. 승인하면 회원 명단에 들어간다 (2026-12-24 박태진)
export type MemberApplication = {
  id: number; name: string; riotName: string; riotTag: string; soloTier: string | null; soloLp: number | null;
  mainLane: string | null; subLane: string | null; source: string; discordName: string | null;
  kind: string; birthYear: number | null; peakTier: string | null; address: string | null; mbti: string | null;
  status: string; note: string | null; memberId: number | null; requestedAt: string; respondedAt: string | null;
  sameName: boolean; linkedTo: string | null; respondedByName: string | null;
};
export type DiscordJoin = {
  userId: string; username: string; firstJoinedAt: string; lastJoinedAt: string; joinCount: number; leftAt: string | null;
  memberName: string | null; application: { status: string; name: string } | null;
};

const LANE: Record<string, string> = { TOP: '탑', JUNGLE: '정글', MID: '미드', BOT: '원딜', SUPPORT: '서폿' };
const STATUS = [{ value: 'PENDING', label: '대기' }, { value: 'APPROVED', label: '등록됨' }, { value: 'REJECTED', label: '거절' }];
const label = (s: string) => STATUS.find((x) => x.value === s)?.label ?? s;

export function MemberApplicationsView({ rows, isSuper }: { rows: MemberApplication[]; isSuper: boolean }) {
  const router = useRouter();
  const { ask, askUi } = useAsk();
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useUrlState('mstatus', 'PENDING');
  const count = (s: string) => rows.filter((r) => r.status === s).length;
  const list = filter === 'ALL' ? rows : rows.filter((r) => r.status === filter);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await fn(); toast.success(done); router.refresh(); }
    catch (e) { toast.error('처리하지 못했습니다', { description: (e as Error).message }); }
    finally { setBusy(false); }
  };
  const riot = (r: MemberApplication) => `${r.riotName}#${r.riotTag}`;
  const approve = async (r: MemberApplication) => {
    const warn = [r.sameName ? '⚠️ 같은 이름의 회원이 이미 있어요. 같은 사람이면 거절하고 기존 회원에 계정을 연결해 주세요.' : null].filter(Boolean).join('\n');
    const ok = await ask({ title: `${r.name} 을(를) 회원으로 등록할까요?`, body: `${riot(r)}${r.soloTier ? ` · ${r.soloTier}` : ''}${warn ? `\n\n${warn}` : ''}`, ok: '회원으로 등록' });
    if (ok !== null) await run(() => api(`/api/member-applications/${r.id}/approve`, 'POST'), `${r.name} 회원 등록됨`);
  };
  const reject = async (r: MemberApplication) => {
    const note = await ask({ title: `${r.name} 신청을 거절할까요?`, body: riot(r), ok: '거절', danger: true, input: { label: '사유 (선택)' } });
    if (note !== null) await run(() => api(`/api/member-applications/${r.id}/reject`, 'POST', { note: note.trim() || undefined }), '거절됨');
  };
  const remove = async (r: MemberApplication) => {
    const ok = await ask({ title: '이 신청 기록을 삭제할까요?', body: `${r.name} · ${riot(r)}`, ok: '삭제', danger: true });
    if (ok !== null) await run(() => api(`/api/member-applications/${r.id}`, 'DELETE'), '삭제됨');
  };

  return (
    <>
      <Tabs label="신청 상태" value={filter} onChange={setFilter}
        options={[...STATUS.map((s) => ({ ...s, count: count(s.value) })), { value: 'ALL', label: '전체', count: rows.length }]} />
      {list.length === 0 ? (
        <Empty text={filter === 'PENDING' ? '대기 중인 신청이 없습니다' : '신청이 없습니다'} />
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-card">
          {list.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium">{r.name}</span>
                  <Tag tone={r.status === 'APPROVED' ? 'good' : r.status === 'REJECTED' ? 'bad' : 'mute'}>{label(r.status)}</Tag>
                  <Tag>{r.source === 'DISCORD' ? '디스코드' : '링크'} · {r.kind === 'FULL' ? '정식' : '간편'}</Tag>
                  {r.sameName && <Tag tone="bad">같은 이름 회원 있음</Tag>}
                  {r.linkedTo && <Tag tone="bad">계정이 {r.linkedTo} 에 연결됨</Tag>}
                </div>
                <div className="mt-0.5 text-sm">
                  <span className="font-mono text-[13px]">{riot(r)}</span>
                  <span className="text-muted-foreground"> · {r.soloTier ? `${r.soloTier}${r.soloLp != null ? ` ${r.soloLp}LP` : ''}` : '솔랭 기록 없음'}</span>
                  {r.mainLane && <span className="text-muted-foreground"> · {[r.mainLane, r.subLane].filter(Boolean).map((l) => LANE[l!] ?? l).join(' / ')}</span>}
                </div>
                {(r.peakTier || r.birthYear || r.address || r.mbti) && (
                  <div className="text-xs text-muted-foreground">
                    {[r.peakTier ? `최고 ${r.peakTier}` : null, r.birthYear ? `${r.birthYear}년생` : null, r.address, r.mbti].filter(Boolean).join(' · ')}
                  </div>
                )}
                <div className="text-xs text-muted-foreground">
                  {fmtDateTime(r.requestedAt)}{r.discordName ? ` · 디스코드 ${r.discordName}` : ''}
                  {r.respondedByName && r.respondedAt ? ` · ${r.respondedByName} ${label(r.status)} ${fmtDateTime(r.respondedAt)}` : ''}
                  {r.note ? ` · 사유: ${r.note}` : ''}
                </div>
              </div>
              <div className="flex shrink-0 justify-end gap-1.5">
                {r.status === 'PENDING' ? (
                  <>
                    <button type="button" disabled={busy} onClick={() => approve(r)} className={`${smBtn} font-semibold`}>회원으로 등록</button>
                    <button type="button" disabled={busy} onClick={() => reject(r)} className={smBtn}>거절</button>
                  </>
                ) : r.status === 'APPROVED' && r.memberId ? (
                  <a href={`/lolbugi/admin/members/${r.memberId}`} className={smBtn}>회원 보기</a>
                ) : null}
                {isSuper && r.status !== 'PENDING' && <MoreMenu label={r.name} disabled={busy} items={[{ label: '기록 삭제', onClick: () => void remove(r), danger: true }]} />}
              </div>
            </li>
          ))}
        </ul>
      )}
      {askUi}
    </>
  );
}

/** 디스코드에 새로 들어온 사람 — 등록했는지 한눈에 (기록 시작 전부터 있던 사람은 빠짐) */
export function DiscordJoinsView({ rows, intent }: { rows: DiscordJoin[]; intent: boolean }) {
  return (
    <>
      {!intent && (
        <p className="mb-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          봇이 아직 서버 입장을 알 수 없어요. 디스코드 개발자 포털 → Bot → <b>Server Members Intent</b> 를 켜고 API 를 다시 켜면 기록이 시작돼요.
        </p>
      )}
      {rows.length === 0 ? <Empty text="최근 60일 동안 새로 들어온 사람이 없습니다" /> : (
        <ul className="divide-y divide-border rounded-md border border-border bg-card">
          {rows.map((j) => (
            <li key={j.userId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
              <span className="font-medium">{j.username}</span>
              {j.memberName ? <Tag tone="good">회원 {j.memberName}</Tag>
                : j.application ? <Tag>{j.application.status === 'PENDING' ? '신청함 · 대기' : j.application.status === 'REJECTED' ? '신청 거절됨' : '신청함'}</Tag>
                : <Tag tone="bad">아직 등록 안 함</Tag>}
              {j.joinCount > 1 && <Tag>{j.joinCount}번째 입장</Tag>}
              {j.leftAt && <Tag>나감</Tag>}
              <span className="ml-auto text-xs tabular-nums text-muted-foreground">처음 {fmtDateTime(j.firstJoinedAt)}{j.joinCount > 1 ? ` · 최근 ${fmtDateTime(j.lastJoinedAt)}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
