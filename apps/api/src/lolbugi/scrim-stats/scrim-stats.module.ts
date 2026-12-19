import { Module } from '@nestjs/common';
import { ScrimStatsController } from './scrim-stats.controller';
import { DiscordController } from './discord.controller';
import { DiscordService } from './discord.service';
import { ScrimScorecardService } from './scrim-scorecard.service';
import { ScrimStatsService } from './scrim-stats.service';
import { ScrimSyncService } from './scrim-sync.service';

@Module({
  controllers: [ScrimStatsController, DiscordController],
  providers: [ScrimStatsService, ScrimScorecardService, ScrimSyncService, DiscordService],
  exports: [DiscordService], // AccessRequests/Feedback 모듈에서 DM 알림용으로 쓴다
})
export class ScrimStatsModule {}
