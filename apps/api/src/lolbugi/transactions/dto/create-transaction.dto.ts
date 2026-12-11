import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export const TX_TYPES = ['INCOME', 'EXPENSE'] as const;

export class CreateTransactionDto {
  @IsString()
  @IsIn(TX_TYPES as unknown as string[])
  type!: string;

  @IsString()
  category!: string; // free text: REFUND | EVENT_COST | MISC | ...

  @IsInt()
  @Min(1)
  @Max(100_000_000)
  amount!: number;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsDateString()
  occurredAt!: string;

  @IsOptional()
  @IsInt()
  memberId?: number | null;

  // 행사에 쓴 돈일 때 (지출만)
  @IsOptional()
  @IsInt()
  eventId?: number | null;

  @IsOptional()
  @IsString()
  relatedTeam?: string | null;
}
