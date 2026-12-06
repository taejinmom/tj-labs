import {
  IsString,
  IsOptional,
  IsInt,
  IsDateString,
  Min,
  IsIn,
} from 'class-validator';

export const EVENT_TYPES = ['TOURNAMENT', 'SCRIM_LEAGUE', 'ETC'] as const;

export class CreateEventDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  @IsIn(EVENT_TYPES as unknown as string[])
  type?: string;

  @IsDateString()
  heldAt!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  feePerPerson?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  totalFee?: number;

  @IsOptional()
  @IsString()
  description?: string;
}
