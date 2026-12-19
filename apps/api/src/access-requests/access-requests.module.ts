import { Module } from '@nestjs/common';
import { AccessRequestsController } from './access-requests.controller';
import { AccessRequestsPublicController } from './access-requests-public.controller';
import { AccessRequestsService } from './access-requests.service';
import { ScrimStatsModule } from '../lolbugi/scrim-stats/scrim-stats.module';

@Module({
  imports: [ScrimStatsModule], // DiscordService 재사용
  controllers: [AccessRequestsController, AccessRequestsPublicController],
  providers: [AccessRequestsService],
})
export class AccessRequestsModule {}
