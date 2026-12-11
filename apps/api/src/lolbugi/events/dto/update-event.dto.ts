import { IsBoolean, IsOptional } from 'class-validator';
import { PartialType } from '@nestjs/mapped-types';
import { CreateEventDto } from './create-event.dto';

export class UpdateEventDto extends PartialType(CreateEventDto) {
  // 1인당 금액을 바꿀 때, 아직 안 낸 사람 금액도 함께 바꿀지 (낸 사람은 항상 그대로)
  @IsOptional()
  @IsBoolean()
  applyFeeToUnpaid?: boolean;
}
