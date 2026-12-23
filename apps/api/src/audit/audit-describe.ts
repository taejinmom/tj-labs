import { PrismaService } from '../common/prisma/prisma.service';
import { TrashService } from '../trash/trash.service';

// 활동기록의 「무엇을」을 사람이 읽는 문장으로 — 「회원 삭제 32번」 대신 「남자남자 회원 삭제」 (2026-12-23 박태진)
// 대상 이름은 요청을 처리하기 **전에** 읽는다 (지운 뒤엔 이름을 못 찾으므로)

type Body = Record<string, unknown>;
const won = (n: unknown) => (typeof n === 'number' ? `₩${n.toLocaleString()}` : '');
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

const FEE_STATUS: Record<string, string> = { PAID: '납부', UNPAID: '미납', EXEMPT: '면제', LEFT: '나감' };
const FEE_ACTION: Record<string, string> = { PAY: '납부 처리', AMOUNT: '금액 변경', UNPAID: '미납으로', EXEMPT: '면제', LEFT: '나감 처리', DELETE: '기록 지우기' };
const TX_TYPE: Record<string, string> = { INCOME: '수입', EXPENSE: '지출' };
const ROLE: Record<string, string> = { SUPER: '최고관리자', ADMIN: '운영자', USER: '일반 사용자' };
const FEEDBACK_STATUS: Record<string, string> = { OPEN: '접수', REVIEWING: '검토중', DONE: '반영완료', REJECTED: '반려' };
const MEMBER_FIELD: Record<string, string> = {
  name: '이름', birthYear: '출생연도', lolId: '롤 아이디', mainLane: '주 라인', subLane: '부 라인', peakTier: '최고 티어',
  currentTier: '현재 티어', noticeChat: '공지방', recruitChat: '구인방', mainChat: '단톡방', address: '거주지', mbti: 'MBTI',
  intro: '한마디', joinedAt: '가입일', leftAt: '나간 날', status: '상태',
};
const SETTING: Record<string, string> = {
  'menu-visibility': '메뉴 상태', 'menu-previewers': '미리보기 계정', 'menu-roles': '메뉴별 볼 수 있는 권한', 'stats-tabs': '통계 탭',
  'home-layout': '운영 홈 모양', 'start-style': '첫 화면 모양', 'session-days': '로그인 유지 기간', 'tier-grant-period': '티어 지정 권한 기간', permissions: '권한',
};

const clean = (path: string) => path.replace(/\?.*$/, '').replace(/^\/api/, '').replace(/^\/lolbugi/, '');

/** 처리 전에 대상의 이름을 읽어 둔다 */
export async function targetLabel(prisma: PrismaService, path: string): Promise<string | null> {
  const p = clean(path);
  let m: RegExpMatchArray | null;
  try {
    if ((m = p.match(/^\/trash\/(\w+)\/(\d+)\/restore$/))) return await new TrashService(prisma).label(m[1], +m[2]);
    if ((m = p.match(/^\/members\/(\d+)/))) return (await prisma.member.findUnique({ where: { id: +m[1] }, select: { name: true } }))?.name ?? null;
    if ((m = p.match(/^\/fees\/(\d+)/))) {
      const f = await prisma.fee.findUnique({ where: { id: +m[1] }, select: { year: true, quarter: true, status: true, amount: true, member: { select: { name: true } } } });
      return f ? `${f.member.name} ${f.year}년 ${f.quarter}분기 (${FEE_STATUS[f.status] ?? f.status} ${won(f.amount)})` : null;
    }
    if ((m = p.match(/^\/events\/(\d+)\/participations\/(\d+)/))) {
      const x = await prisma.eventParticipation.findUnique({ where: { id: +m[2] }, select: { event: { select: { name: true } }, member: { select: { name: true } } } });
      return x ? `${x.event.name} · ${x.member.name}` : null;
    }
    if ((m = p.match(/^\/events\/(\d+)/))) return (await prisma.event.findUnique({ where: { id: +m[1] }, select: { name: true } }))?.name ?? null;
    if ((m = p.match(/^\/transactions\/(\d+)/))) {
      const t = await prisma.transaction.findUnique({ where: { id: +m[1] }, select: { type: true, amount: true, description: true } });
      return t ? [TX_TYPE[t.type] ?? t.type, won(t.amount), t.description].filter(Boolean).join(' ') : null;
    }
    if ((m = p.match(/^\/leagues\/(\d+)/))) return (await prisma.league.findUnique({ where: { id: +m[1] }, select: { name: true } }))?.name ?? null;
    if ((m = p.match(/^\/admins\/(\d+)/))) {
      const a = await prisma.admin.findUnique({ where: { id: +m[1] }, select: { username: true, name: true } });
      return a ? (a.name && a.name !== a.username ? `${a.name}(${a.username})` : a.username) : null;
    }
    if ((m = p.match(/^\/access-requests\/(\d+)/))) {
      const r = await prisma.accessRequest.findUnique({ where: { id: +m[1] }, select: { name: true, username: true, email: true } });
      return r ? r.name || r.username || r.email : null;
    }
    if ((m = p.match(/^\/feedback\/(\d+)/))) {
      const f = await prisma.feedback.findUnique({ where: { id: +m[1] }, select: { title: true, body: true } });
      return f ? `「${(f.title || f.body).slice(0, 30)}」` : null;
    }
    if ((m = p.match(/^\/scrim-stats\/internal-tier\/(\d+)/))) return (await prisma.member.findUnique({ where: { id: +m[1] }, select: { name: true } }))?.name ?? null;
    if ((m = p.match(/^\/scrim-stats\/accounts\/([^/]+)/)) && m[1] !== 'auto-link') {
      const a = await prisma.lolAccount.findUnique({ where: { puuid: decodeURIComponent(m[1]) }, select: { riotName: true, riotTag: true } });
      return a ? `${a.riotName}#${a.riotTag}` : null;
    }
  } catch {
    /* 이름을 못 읽어도 기록은 남긴다 */
  }
  return null;
}

async function memberNames(prisma: PrismaService, ids: unknown): Promise<string> {
  if (!Array.isArray(ids) || ids.length === 0) return '';
  const rows = await prisma.member.findMany({ where: { id: { in: ids.filter((x): x is number => typeof x === 'number') } }, select: { name: true } }).catch(() => []);
  const names = rows.map((r) => r.name);
  return names.length > 5 ? `${names.slice(0, 5).join(', ')} 외 ${names.length - 5}명` : names.join(', ');
}

async function memberName(prisma: PrismaService, id: unknown): Promise<string | null> {
  if (typeof id !== 'number') return null;
  return (await prisma.member.findUnique({ where: { id }, select: { name: true } }).catch(() => null))?.name ?? null;
}

/** 처리 뒤에 한 문장으로 */
export async function describe(prisma: PrismaService, method: string, path: string, body: Body, label: string | null): Promise<string | null> {
  const p = clean(path);
  const who = label ?? '';
  try {
    // 로그인
    if (p === '/auth/login') return '로그인';
    if (p === '/auth/logout') return '로그아웃';
    if (/^\/trash\/\w+\/\d+\/restore$/.test(p)) return `되살리기: ${who}`;
    if (p === '/auth/logout-all') return '모든 기기에서 로그아웃';
    if (p === '/auth/me/member') return `내 계정에 회원 연결${typeof body.memberId === 'number' ? `: ${(await memberName(prisma, body.memberId)) ?? ''}` : ' 해제'}`;
    if (p === '/auth/me/member/missing') return '회원 명단에 없음 — 운영진에게 알림';

    // 회원
    if (p === '/members' && method === 'POST') return `회원 추가: ${str(body.name) ?? ''}`;
    if (/^\/members\/\d+$/.test(p) && method === 'PATCH') {
      if (body.status === 'LEFT') return `${who} 회원 탈퇴 처리`;
      if (body.status === 'ACTIVE') return `${who} 회원 복귀 처리`;
      const fields = Object.keys(body).map((k) => MEMBER_FIELD[k] ?? k).join(', ');
      return `${who} 회원 정보 수정${fields ? ` (${fields})` : ''}`;
    }
    if (/^\/members\/\d+$/.test(p) && method === 'DELETE') return `${who} 회원 삭제`;

    // 회비
    if (p === '/fees/change') {
      return `${body.year}년 ${body.quarter}분기 회비 ${FEE_ACTION[String(body.action)] ?? String(body.action)}${body.amount ? ` ${won(body.amount)}` : ''}: ${await memberNames(prisma, body.memberIds)}`;
    }
    if (p === '/fees/undo') return '회비 바꾸기 되돌리기';
    if (p === '/fees' && method === 'POST') {
      return `회비 추가: ${(await memberName(prisma, body.memberId)) ?? ''} ${body.year}년 ${body.quarter}분기 ${FEE_STATUS[String(body.status)] ?? ''} ${won(body.amount)}`.trim();
    }
    if (/^\/fees\/\d+$/.test(p) && method === 'PATCH') {
      const to = [body.status ? FEE_STATUS[String(body.status)] ?? body.status : null, body.amount !== undefined ? won(body.amount) : null].filter(Boolean).join(' ');
      return `회비 수정: ${who}${to ? ` → ${to}` : ''}`;
    }
    if (/^\/fees\/\d+$/.test(p) && method === 'DELETE') return `회비 삭제: ${who}`;

    // 행사
    if (p === '/events' && method === 'POST') return `행사 추가: ${str(body.name) ?? ''}`;
    if (/^\/events\/\d+$/.test(p) && method === 'PATCH') return `행사 수정: ${who}`;
    if (/^\/events\/\d+$/.test(p) && method === 'DELETE') return `행사 삭제: ${who}`;
    if (/^\/events\/\d+\/participations\/bulk$/.test(p)) {
      const ev = (await prisma.event.findUnique({ where: { id: +p.split('/')[2] }, select: { name: true } }).catch(() => null))?.name ?? '';
      return `행사 참가자 추가: ${ev} — ${await memberNames(prisma, body.memberIds)}`;
    }
    if (/^\/events\/\d+\/participations$/.test(p)) {
      const ev = (await prisma.event.findUnique({ where: { id: +p.split('/')[2] }, select: { name: true } }).catch(() => null))?.name ?? '';
      return `행사 참가자 추가: ${ev} — ${(await memberName(prisma, body.memberId)) ?? ''}`;
    }
    if (/^\/events\/\d+\/participations\/\d+$/.test(p)) {
      if (method === 'DELETE') return `행사 참가 취소: ${who}`;
      return `행사 참가 수정: ${who}${body.status ? ` → ${FEE_STATUS[String(body.status)] ?? body.status}` : ''}`;
    }

    // 장부
    if (p === '/transactions' && method === 'POST') return `장부 추가: ${[TX_TYPE[String(body.type)], won(body.amount), str(body.description)].filter(Boolean).join(' ')}`;
    if (/^\/transactions\/\d+$/.test(p)) return `장부 ${method === 'DELETE' ? '삭제' : '수정'}: ${who}`;

    // 리그
    if (p === '/leagues' && method === 'POST') return `리그 만들기: ${str(body.name) ?? ''}`;
    if (/^\/leagues\/\d+$/.test(p)) return `리그 ${method === 'DELETE' ? '삭제' : '수정'}: ${who}`;

    // 계정
    if (p === '/admins' && method === 'POST') return `계정 추가: ${str(body.username) ?? ''}${body.role ? ` (${ROLE[String(body.role)] ?? body.role})` : ''}`;
    if (/^\/admins\/\d+\/logout-all$/.test(p)) return `${who} 계정 모든 기기에서 로그아웃`;
    if (/^\/admins\/\d+\/merge$/.test(p)) {
      const f = typeof body.fromId === 'number' ? await prisma.admin.findFirst({ where: { id: body.fromId, deletedAt: undefined }, select: { username: true } }).catch(() => null) : null;
      return `계정 합치기: ${who} ← ${f?.username ?? ''} (없어짐)`;
    }
    if (/^\/admins\/\d+$/.test(p) && method === 'PATCH') {
      const parts = [
        body.role ? `권한 → ${ROLE[String(body.role)] ?? body.role}` : null,
        body.password ? '비밀번호 변경' : null,
        body.memberId !== undefined ? (body.memberId === null ? '회원 연결 해제' : `회원 연결 → ${(await memberName(prisma, body.memberId)) ?? ''}`) : null,
        body.email !== undefined ? '구글 이메일 변경' : null,
        body.name !== undefined ? '이름 변경' : null,
        body.discordUserId !== undefined ? '디스코드 ID 변경' : null,
      ].filter(Boolean);
      return `${who} 계정 수정${parts.length ? ` (${parts.join(', ')})` : ''}`;
    }
    if (/^\/admins\/\d+$/.test(p) && method === 'DELETE') return `${who} 계정 삭제`;

    // 가입 요청
    if (/^\/access-requests\/\d+\/approve$/.test(p)) return `가입 승인: ${who} (${ROLE[String(body.role ?? 'USER')] ?? body.role})`;
    if (/^\/access-requests\/\d+\/reject$/.test(p)) return `가입 거절: ${who}${str(body.note) ? ` — ${str(body.note)}` : ''}`;
    if (/^\/access-requests\/\d+$/.test(p) && method === 'DELETE') return `가입 요청 기록 삭제: ${who}`;
    if (p === '/access-requests/signup') return `가입 신청: ${str(body.name) ?? str(body.username) ?? ''}`;

    // 건의사항
    if (p === '/feedback' && method === 'POST') return `건의 작성: 「${(str(body.title) ?? str(body.body) ?? '').slice(0, 30)}」`;
    if (/^\/feedback\/\d+\/answer$/.test(p)) return `건의 처리: ${who} → ${FEEDBACK_STATUS[String(body.status)] ?? body.status}`;
    if (/^\/feedback\/\d+$/.test(p) && method === 'DELETE') return `건의 삭제: ${who}`;

    // 설정
    const s = p.match(/^\/settings\/([a-z-]+)$/);
    if (s) {
      const v = s[1] === 'session-days' && typeof body.days === 'number' ? ` → ${body.days}일`
        : s[1] === 'tier-grant-period' && typeof body.period === 'string' ? ` → ${body.period === 'nextMonth' ? '다음 달 1일~말일' : '이번 달 말일까지'}`
        : s[1] === 'start-style' && typeof body.style === 'string' ? ` → ${({ poster: '포스터', icons: '앱 아이콘', list: '큰 글씨 목록' } as Record<string, string>)[body.style] ?? body.style}`
        : '';
      const g = s[1] === 'permissions' && Array.isArray(body.groups) ? ` (권한 ${(body.groups as unknown[]).length}개 저장)` : '';
      return `설정 변경: ${SETTING[s[1]] ?? s[1]}${v}${g}`;
    }
    if (p === '/discord/config') return `설정 변경: 디스코드${body.enabled !== undefined ? (body.enabled ? ' 켜기' : ' 끄기') : ''}${body.channelId !== undefined ? ' 알림 채널' : ''}${body.opsChannelId !== undefined ? ' 운영진 채널' : ''}`;
    if (p === '/discord/teams') return '디스코드에 팀 올리기';

    // 내전 통계
    if (p === '/scrim-stats/sync') return '내전 기록 수집';
    if (p === '/scrim-stats/apply-tiers') return '내부티어 반영';
    if (p === '/scrim-stats/top-players/designated') {
      const ids = Array.isArray(body.memberIds) ? (body.memberIds as unknown[]).filter((x): x is number => typeof x === 'number') : [];
      const names = ids.length ? (await prisma.member.findMany({ where: { id: { in: ids } }, select: { name: true } })).map((m) => m.name) : [];
      return names.length ? `티어 지정 권한 ${names.length}명: ${names.join(', ')}` : '티어 지정 권한 비움';
    }
    if (/^\/scrim-stats\/internal-tier\/\d+$/.test(p)) return `내부티어 수정: ${who}${str(body.internalTier) ? ` → ${body.internalTier}` : ''}`;
    if (p === '/scrim-stats/accounts/auto-link') return '롤 계정 자동 연결';
    if (/^\/scrim-stats\/accounts\/[^/]+\/departed$/.test(p)) return `롤 계정 나감 표시: ${who}`;
    if (/^\/scrim-stats\/accounts\/[^/]+$/.test(p)) {
      return `롤 계정 연결: ${who}${typeof body.memberId === 'number' ? ` → ${(await memberName(prisma, body.memberId)) ?? ''}` : body.memberId === null ? ' 해제' : ''}`;
    }
  } catch {
    /* 문장을 못 만들어도 기록은 남긴다 */
  }
  return label;
}

/** 실패 사유 — 서버가 돌려준 메시지 */
export function errorText(err: unknown): string | null {
  const e = err as { response?: { message?: unknown }; message?: unknown };
  const m = e?.response?.message ?? e?.message;
  if (Array.isArray(m)) return m.join(', ').slice(0, 300);
  return typeof m === 'string' ? m.slice(0, 300) : null;
}
