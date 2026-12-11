import {
  IsInt,
  IsOptional,
  IsString,
  IsDateString,
  Min,
  Max,
  IsIn,
} from 'class-validator';

export const FEE_STATUSES = ['PAID', 'UNPAID', 'EXEMPT', 'LEFT'] as const;

export class UpsertFeeDto {
  @IsInt()
  memberId!: number;

  @IsInt()
  @Min(2020)
  @Max(2100)
  year!: number;

  @IsInt()
  @Min(1)
  @Max(4)
  quarter!: number;

  @IsInt()
  @Min(0)
  @Max(100_000_000)
  amount!: number;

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
