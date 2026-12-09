// 2026 Q4 기준 회원 가입일 재계산 + Fee 조정
// 로직:
//   - 박창원 Q4 9000 → 5000
//   - Q4 5000 PAID → 가입일 2026-09-01
//   - Q4 3200 PAID → 가입일 2026-09-01 (9월 가입, 첫달 제외)
//   - Q4 1600 PAID → 가입일 2026-10-01 (10월 가입, 첫달 제외)
//   - Q4 0원 UNPAID → 가입일 2026-11-01 + status PAID
//   - Q4 레코드 없음 → 가입일 2026-11-01 + 0원 PAID 생성
//
// 실행 (서버):
//   cd ~/tj-labs && docker compose -f docker-compose.prod.yml exec api node /tmp/recompute-q4-2026.mjs
// 또는 호스트 pnpm:
//   pnpm --filter @tj-labs/api exec node /tmp/recompute-q4-2026.mjs

import { PrismaClient } from '@prisma/client';

const AMOUNT_TO_DATE = {
  5000: new Date(Date.UTC(2026, 8, 1)),
  3200: new Date(Date.UTC(2026, 8, 1)),
  1600: new Date(Date.UTC(2026, 9, 1)),
};
const NOV = new Date(Date.UTC(2026, 10, 1));

const p = new PrismaClient();

async function main() {
  // 1. 박창원 Q4 9000 → 5000
  const park = await p.member.findFirst({ where: { name: '박창원' } });
  if (park) {
    const f = await p.fee.findFirst({ where: { memberId: park.id, year: 2026, quarter: 4 } });
    if (f && f.amount !== 5000) {
      await p.fee.update({ where: { id: f.id }, data: { amount: 5000, status: 'PAID' } });
      console.log('✓ 박창원 Q4', f.amount, '→ 5000');
    }
  }

  // 2. 전 회원 Q4 상태 → 가입일 + Fee 조정
  const members = await p.member.findMany({ where: { status: { not: 'LEFT' } }, orderBy: { id: 'asc' } });
  const fees = await p.fee.findMany({ where: { year: 2026, quarter: 4 } });
  const feeByMember = new Map(fees.map((f) => [f.memberId, f]));
  const now = new Date();
  let joinedUpdated = 0, feeCreated = 0, feeFixed = 0, skipped = 0;

  for (const m of members) {
    const f = feeByMember.get(m.id);
    let joinedAt;

    if (!f) {
      joinedAt = NOV;
      await p.fee.create({
        data: { memberId: m.id, year: 2026, quarter: 4, amount: 0, status: 'PAID', paidAt: now, note: '첫달 제외 (11월 가입)' },
      });
      feeCreated++;
    } else if (AMOUNT_TO_DATE[f.amount]) {
      joinedAt = AMOUNT_TO_DATE[f.amount];
    } else if (f.amount === 0) {
      joinedAt = NOV;
      if (f.status !== 'PAID') {
        await p.fee.update({ where: { id: f.id }, data: { status: 'PAID', paidAt: now, note: '첫달 제외 (11월 가입)' } });
        feeFixed++;
      }
    } else {
      console.log('⚠ 예외:', m.name, 'amount', f.amount, '— 처리 안 함');
      skipped++;
      continue;
    }

    if (m.joinedAt.getTime() !== joinedAt.getTime()) {
      await p.member.update({ where: { id: m.id }, data: { joinedAt } });
      joinedUpdated++;
    }
  }

  console.log('');
  console.log('='.repeat(50));
  console.log('완료:');
  console.log('  가입일 변경:', joinedUpdated, '명');
  console.log('  Fee 생성 (0원 PAID):', feeCreated, '건');
  console.log('  Fee 상태 수정 (UNPAID→PAID):', feeFixed, '건');
  console.log('  예외 (수동 처리 필요):', skipped, '건');
  await p.$disconnect();
}

main().catch((e) => {
  console.error(e);
  p.$disconnect();
  process.exit(1);
});
