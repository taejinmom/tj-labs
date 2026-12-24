import { Module } from '@nestjs/common';
import { ScrimStatsModule } from '../lolbugi/scrim-stats/scrim-stats.module';
import { MemberApplicationsController, MemberApplicationsPublicController } from './member-applications.controller';
import { MemberApplicationsService } from './member-applications.service';

@Module({
  imports: [ScrimStatsModule], // DiscordService
  controllers: [MemberApplicationsPublicController, MemberApplicationsController],
  providers: [MemberApplicationsService],
  exports: [MemberApplicationsService],
})
export class MemberApplicationsModule {}
