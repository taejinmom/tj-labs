import { Module } from '@nestjs/common';
import { FeedbackController } from './feedback.controller';
import { FeedbackService } from './feedback.service';
import { ScrimStatsModule } from '../lolbugi/scrim-stats/scrim-stats.module';

@Module({
  imports: [ScrimStatsModule], // 디스코드 DM 알림
  controllers: [FeedbackController],
  providers: [FeedbackService],
})
export class FeedbackModule {}
