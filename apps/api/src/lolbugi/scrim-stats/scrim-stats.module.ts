import { Module } from '@nestjs/common';
import { ScrimStatsController } from './scrim-stats.controller';
import { ScrimStatsService } from './scrim-stats.service';
import { ScrimSyncService } from './scrim-sync.service';

@Module({
  controllers: [ScrimStatsController],
  providers: [ScrimStatsService, ScrimSyncService],
})
export class ScrimStatsModule {}
