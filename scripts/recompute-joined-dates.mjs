// 회원 가입일을 "처음 회비 낸 분기"의 시작일로 재설정
//
// 사용:
//   DATABASE_URL="file:./packages/db/prisma/dev.db" node scripts/recompute-joined-dates.mjs            # 미리보기 (dry-run)
//   DATABASE_URL="file:./packages/db/prisma/dev.db" node scripts/recompute-joined-dates.mjs --apply   # 실제 적용
//
// 분기 시작일 (롤부기 기준):
//   Q1 = 전년 12/01  (12·1·2월)
//   Q2 = 당해 03/01  (3·4·5월)
//   Q3 = 당해 06/01  (6·7·8월)
//   Q4 = 당해 09/01  (9·10·11월)

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');

function quarterStart(year, quarter) {
  if (quarter === 1) return new Date(Date.UTC(year - 1, 11, 1)); // 전년 12월
  const month = (quarter - 1) * 3 - 1; // Q2=3월, Q3=6월, Q4=9월 (월은 0부터)
  return new Date(Date.UTC(year, month, 1));
}

function fmt(d) {
  return `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`;
}

async function main() {
  const members = await prisma.member.findMany({
    select: { id: true, name: true, joinedAt: true, status: true },
    orderBy: { id: 'asc' },
  });
  const fees = await prisma.fee.findMany({
    select: { memberId: true, year: true, quarter: true, amount: true, status: true },
  });

  // 회원별 가장 이른 분기 (status 상관없이 기록 자체가 있으면 반영)
  const earliest = new Map(); // memberId → {year, quarter}
  for (const f of fees) {
    const cur = earliest.get(f.memberId);
    if (!cur || f.year < cur.year || (f.year === cur.year && f.quarter < cur.quarter)) {
      earliest.set(f.memberId, { year: f.year, quarter: f.quarter });
    }
  }

  const rows = [];
  for (const m of members) {
    const e = earliest.get(m.id);
    if (!e) {
      rows.push({ id: m.id, name: m.name, before: fmt(m.joinedAt), after: '-', quarter: '(회비 기록 없음)', changed: false });
      continue;
    }
    const newDate = quarterStart(e.year, e.quarter);
    const changed = m.joinedAt.getTime() !== newDate.getTime();
    rows.push({
      id: m.id,
      name: m.name,
      before: fmt(m.joinedAt),
      after: fmt(newDate),
      quarter: `${e.year} Q${e.quarter}`,
      changed,
      newDate,
    });
  }

  // 출력
  console.log('');
  console.log(`회원 ${members.length}명 · 회비 기록 ${fees.length}건`);
  console.log(`가입일 바뀌는 회원: ${rows.filter((r) => r.changed).length}명`);
  console.log(`회비 기록 없어 유지: ${rows.filter((r) => !r.quarter.includes('Q')).length}명`);
  console.log('');

  const w = (s, n) => String(s).padEnd(n, ' ');
  console.log(w('ID', 5) + w('이름', 12) + w('현재', 14) + '→ ' + w('새 가입일', 14) + w('기준 분기', 12) + '변경');
  console.log('─'.repeat(80));
  for (const r of rows) {
    const mark = !r.quarter.includes('Q') ? '  ─' : r.changed ? '  ✓' : '  ·';
    console.log(w(r.id, 5) + w(r.name, 12) + w(r.before, 14) + '→ ' + w(r.after, 14) + w(r.quarter, 12) + mark);
  }

  if (!APPLY) {
    console.log('');
    console.log('미리보기 모드. 실제 적용하려면 --apply 추가.');
    await prisma.$disconnect();
    return;
  }

  // 적용
  console.log('');
  console.log('적용 중...');
  let updated = 0;
  for (const r of rows) {
    if (!r.changed || !r.newDate) continue;
    await prisma.member.update({
      where: { id: r.id },
      data: { joinedAt: r.newDate },
    });
    updated++;
  }
  console.log(`${updated}명 가입일 업데이트 완료.`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  prisma.$disconnect();
  process.exit(1);
});
