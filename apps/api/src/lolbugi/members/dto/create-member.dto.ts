import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsInt,
  Min,
  Max,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsDateString,
  ValidateIf,
} from 'class-validator';

export const MEMBER_STATUSES = ['ACTIVE', 'LEFT'] as const;

export class CreateMemberDto {
  // 탈퇴는 삭제가 아니라 상태로 남긴다 — 회비·참가비 기록과 잔액이 보존되도록
  @IsOptional()
  @IsIn(MEMBER_STATUSES as unknown as string[])
  status?: string;

  @IsOptional()
  @IsDateString()
  joinedAt?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsDateString()
  leftAt?: string | null;

  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty({ message: '이름을 입력해 주세요' })
  name!: string;

  // 같은 이름이 있어도 저장 (화면에서 확인을 받은 경우)
  @IsOptional()
  @IsBoolean()
  allowSameName?: boolean;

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

  // false = 운영진이 정한 값으로 고정(매일 자동 갱신 안 함), true = 내전 기록으로 매일 자동 갱신
  @IsOptional()
  @IsBoolean()
  internalTierAuto?: boolean;
}
