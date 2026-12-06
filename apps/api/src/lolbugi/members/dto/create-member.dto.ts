import {
  IsOptional,
  IsString,
  IsInt,
  Min,
  Max,
  IsBoolean,
} from 'class-validator';

export class CreateMemberDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(99)
  birthYear?: number;

  @IsOptional()
  @IsString()
  lolId?: string;

  @IsOptional()
  @IsString()
  mainLane?: string;

  @IsOptional()
  @IsString()
  subLane?: string;

  @IsOptional()
  @IsString()
  peakTier?: string;

  @IsOptional()
  @IsString()
  currentTier?: string;

  @IsOptional()
  @IsBoolean()
  noticeChat?: boolean;

  @IsOptional()
  @IsBoolean()
  recruitChat?: boolean;

  @IsOptional()
  @IsBoolean()
  mainChat?: boolean;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  mbti?: string;

  @IsOptional()
  @IsString()
  intro?: string;

  @IsOptional()
  @IsString()
  internalTier?: string;
}
