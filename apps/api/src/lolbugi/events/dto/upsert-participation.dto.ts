import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsDateString,
  Min,
  Max,
  IsIn,
} from 'class-validator';

export const PARTICIPATION_STATUSES = ['PAID', 'UNPAID'] as const;

export class UpsertParticipationDto {
  @IsInt()
  memberId!: number;

  @IsInt()
  @Min(0)
  @Max(100_000_000)
  amount!: number;

  @IsOptional()
  @IsString()
  team?: string | null;

  @IsOptional()
  @IsString()
  @IsIn(PARTICIPATION_STATUSES as unknown as string[])
  status?: string;

  @IsOptional()
  @IsDateString()
  paidAt?: string | null;

  @IsOptional()
  @IsString()
  note?: string;
}

export class UpdateParticipationDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  amount?: number;

  @IsOptional()
  @IsString()
  team?: string | null;

  @IsOptional()
  @IsString()
  @IsIn(PARTICIPATION_STATUSES as unknown as string[])
  status?: string;

  @IsOptional()
  @IsDateString()
  paidAt?: string | null;

  @IsOptional()
  @IsString()
  note?: string;
}

/** 참석자 여러 명 한 번에 */
export class BulkParticipationDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @IsInt({ each: true })
  memberIds!: number[];

  @IsInt()
  @Min(0)
  @Max(100_000_000)
  amount!: number;

  @IsIn(PARTICIPATION_STATUSES as unknown as string[])
  status!: string;

  @IsOptional()
  @IsString()
  team?: string | null;
}
