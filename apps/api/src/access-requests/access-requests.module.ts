import { Module } from '@nestjs/common';
import { AccessRequestsController } from './access-requests.controller';
import { AccessRequestsPublicController } from './access-requests-public.controller';
import { AccessRequestsService } from './access-requests.service';

@Module({
  controllers: [AccessRequestsController, AccessRequestsPublicController],
  providers: [AccessRequestsService],
})
export class AccessRequestsModule {}
