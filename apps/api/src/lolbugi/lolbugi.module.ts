import { Module } from '@nestjs/common';
import { MembersModule } from './members/members.module';
import { FeesModule } from './fees/fees.module';
import { EventsModule } from './events/events.module';
import { TransactionsModule } from './transactions/transactions.module';
import { ScrimStatsModule } from './scrim-stats/scrim-stats.module';
import { LeagueModule } from './league/league.module';

@Module({
  imports: [MembersModule, FeesModule, EventsModule, TransactionsModule, ScrimStatsModule, LeagueModule],
})
export class LolbugiModule {}
