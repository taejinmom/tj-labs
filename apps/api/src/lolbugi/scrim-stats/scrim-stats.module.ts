import { Module } from '@nestjs/common';
import { ScrimStatsController } from './scrim-stats.controller';
import { ScrimScorecardService } from './scrim-scorecard.service';
import { ScrimStatsService } from './scrim-stats.service';
import { ScrimSyncService } from './scrim-sync.service';

@Module({
  controllers: [ScrimStatsController],
  providers: [ScrimStatsService, ScrimScorecardService, ScrimSyncService],
})
export class ScrimStatsModule {}
