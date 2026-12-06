import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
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
  @Min(0)
  amount!: number;

  @IsOptional()
  @IsString()
  description?: string;

  @IsDateString()
  occurredAt!: string;

  @IsOptional()
  @IsInt()
  memberId?: number;

  @IsOptional()
  @IsString()
  relatedTeam?: string;
}
