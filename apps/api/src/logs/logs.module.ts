import { Module, Global } from '@nestjs/common';
import { LogBufferService } from './log-buffer.service';
import { LogsController } from './logs.controller';

@Global()
@Module({
  providers: [LogBufferService],
  controllers: [LogsController],
  exports: [LogBufferService],
})
export class LogsModule {}
