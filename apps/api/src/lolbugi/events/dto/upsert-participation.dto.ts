import {
  IsInt,
  IsOptional,
  IsString,
  IsDateString,
  Min,
  IsIn,
} from 'class-validator';

export const PARTICIPATION_STATUSES = ['PAID', 'UNPAID'] as const;

export class UpsertParticipationDto {
  @IsInt()
  memberId!: number;

  @IsInt()
  @Min(0)
  amount!: number;

  @IsOptional()
  @IsString()
  team?: string;

  @IsOptional()
  @IsString()
  @IsIn(PARTICIPATION_STATUSES as unknown as string[])
  status?: string;

  @IsOptional()
  @IsDateString()
  paidAt?: string;

  @IsOptional()
  @IsString()
  note?: string;
}

export class UpdateParticipationDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  amount?: number;

  @IsOptional()
  @IsString()
  team?: string;

  @IsOptional()
  @IsString()
  @IsIn(PARTICIPATION_STATUSES as unknown as string[])
  status?: string;

  @IsOptional()
  @IsDateString()
  paidAt?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
