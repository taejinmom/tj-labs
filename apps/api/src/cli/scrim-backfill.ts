/**
 * 30일보다 오래된 내전 채우기 (한 번만 실행, 다시 돌려도 이미 있는 판은 건너뜀)
 *   RIOT_API_KEY=RGAPI-... node dist/cli/scrim-backfill.js [시작일 YYYY-MM-DD]
 * 키는 https://developer.riotgames.com 에서 발급 (개발용 키는 24시간 뒤 만료 — 저장하지 않는다)
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { ScrimSyncService } from '../lolbugi/scrim-stats/scrim-sync.service';

async function main() {
  const key = process.env.RIOT_API_KEY;
  if (!key) throw new Error('RIOT_API_KEY 가 없습니다');
  const since = new Date(`${process.argv[2] ?? '2026-09-01'}T00:00:00+09:00`);
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const r = await app.get(ScrimSyncService).backfill(key, since, (s) => console.log(s));
    console.log(`완료 — 찾은 내전 ${r.found}판: 새로 저장 ${r.saved} · 이미 있음 ${r.known} · 다른 모임 ${r.otherClan} · 딥롤 내전 아님 ${r.notCustom} · 실패 ${r.failed}`);
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
