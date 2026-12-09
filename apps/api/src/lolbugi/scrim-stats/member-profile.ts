import type { PrismaService } from '../../common/prisma/prisma.service';
import { tierName, tierScore } from './tier';

/**
 * 연결된 롤 계정 기준으로 회원 정보(롤 아이디 · 현재 티어)를 맞춘다.
 * - 롤 아이디: 연결 계정 중 내전을 가장 많이 한 계정 (같으면 딥롤 그룹 계정 → 먼저 연결된 순)
 *   닉네임을 바꿔도 계정(puuid)은 그대로라 다음 수집 때 새 닉네임으로 따라온다.
 * - 현재 티어: 연결 계정들의 솔랭 티어 중 가장 높은 것 (솔랭 기록이 없으면 그대로 둔다)
 * 연결 계정이 하나도 없으면 아무것도 바꾸지 않는다 (직접 입력한 값 보존).
 */
export async function syncMemberProfile(prisma: PrismaService, memberId: number) {
  const member = await prisma.member.findUnique({
    where: { id: memberId },
    select: {
      id: true, lolId: true, currentTier: true,
      lolAccounts: {
        select: { riotName: true, riotTag: true, inGroup: true, soloTier: true, soloLp: true, createdAt: true, _count: { select: { players: true } } },
      },
    },
  });
  if (!member || member.lolAccounts.length === 0) return null;

  const main = [...member.lolAccounts].sort((a, b) =>
    b._count.players - a._count.players ||
    Number(b.inGroup) - Number(a.inGroup) ||
    a.createdAt.getTime() - b.createdAt.getTime())[0];
  const lolId = `${main.riotName}#${main.riotTag}`;

  const solo = member.lolAccounts
    .map((a) => tierScore(a.soloTier, a.soloLp))
    .filter((x): x is number => x != null);
  const currentTier = solo.length ? tierName(Math.max(...solo)) : member.currentTier;

  const changed: { lolId?: [string | null, string]; currentTier?: [string | null, string | null] } = {};
  if (member.lolId !== lolId) changed.lolId = [member.lolId, lolId];
  if (member.currentTier !== currentTier) changed.currentTier = [member.currentTier, currentTier];
  if (Object.keys(changed).length > 0) {
    await prisma.member.update({ where: { id: memberId }, data: { lolId, currentTier } });
  }
  return changed;
}

/** 계정이 연결된 회원 전체를 맞춘다 (매일 수집 후) */
export async function syncAllMemberProfiles(prisma: PrismaService) {
  const ids = await prisma.lolAccount.findMany({
    where: { memberId: { not: null } },
    select: { memberId: true },
    distinct: ['memberId'],
  });
  let n = 0;
  for (const { memberId } of ids) {
    const c = await syncMemberProfile(prisma, memberId!);
    if (c && Object.keys(c).length > 0) n++;
  }
  return n;
}
