import { Transform } from 'class-transformer';
import {
  IsString,
  IsOptional,
  IsInt,
  IsDateString,
  Min,
  IsIn,
  IsNotEmpty,
  Max,
} from 'class-validator';

export const EVENT_TYPES = ['TOURNAMENT', 'SCRIM_LEAGUE', 'ETC'] as const;

export class CreateEventDto {
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty({ message: '행사 이름을 입력해 주세요' })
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
  @Max(100_000_000)
  feePerPerson?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  totalFee?: number;

  @IsOptional()
  @IsString()
  description?: string | null;
}
