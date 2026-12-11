import {
  IsInt,
  IsOptional,
  IsString,
  IsDateString,
  Min,
  Max,
  IsIn,
} from 'class-validator';
import { FEE_STATUSES } from './upsert-fee.dto';

export class UpdateFeeDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  amount?: number;

  @IsOptional()
  @IsString()
  @IsIn(FEE_STATUSES as unknown as string[])
  status?: string;

  @IsOptional()
  @IsDateString()
  paidAt?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
