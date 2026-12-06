import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // 샘플 회원 2명
  await prisma.member.upsert({
    where: { id: 1 },
    update: {},
    create: {
      name: '김건아',
      birthYear: 92,
      lolId: '고멘나사나이#kr1',
      mainLane: 'TOP',
      subLane: 'JUNGLE',
      peakTier: '마스터',
      currentTier: '다이아2',
      noticeChat: true,
      recruitChat: true,
      mainChat: true,
    },
  });

  await prisma.member.upsert({
    where: { id: 2 },
    update: {},
    create: {
      name: '이재영',
      birthYear: 91,
      mainLane: 'MID',
      currentTier: '에메2',
      mainChat: true,
    },
  });

  console.log('Done.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
