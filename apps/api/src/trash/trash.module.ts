import { Global, Module } from '@nestjs/common';
import { TrashController } from './trash.controller';
import { TrashService } from './trash.service';

@Global()
@Module({ controllers: [TrashController], providers: [TrashService], exports: [TrashService] })
export class TrashModule {}
