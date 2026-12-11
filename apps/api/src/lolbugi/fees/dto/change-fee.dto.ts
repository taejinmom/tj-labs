import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayNotEmpty, IsArray, IsDateString, IsIn, IsInt, IsOptional, IsString, Max, Min, ValidateNested,
} from 'class-validator';
import { FEE_STATUSES } from './upsert-fee.dto';

export const MAX_AMOUNT = 100_000_000;
export const FEE_ACTIONS = ['PAY', 'AMOUNT', 'UNPAID', 'EXEMPT', 'LEFT', 'DELETE'] as const;
export type FeeAction = (typeof FEE_ACTIONS)[number];

class PeriodDto {
  @IsInt() @Min(2020) @Max(2100)
  year!: number;

  @IsInt() @Min(1) @Max(4)
  quarter!: number;
}

/** 회비 상태 바꾸기 (한 명 또는 여러 명) */
export class ChangeFeeDto extends PeriodDto {
  @IsArray() @ArrayNotEmpty() @ArrayMaxSize(500) @IsInt({ each: true })
  memberIds!: number[];

  @IsIn(FEE_ACTIONS as unknown as string[])
  action!: FeeAction;

  // 없으면 회원마다 기준 금액(suggestFeeFor)
  @IsOptional() @IsInt() @Min(1) @Max(MAX_AMOUNT)
  amount?: number;
}

class FeeSnapshotDto {
  @IsInt()
  id!: number;

  @IsInt() @Min(0) @Max(MAX_AMOUNT)
  amount!: number;

  @IsIn(FEE_STATUSES as unknown as string[])
  status!: string;

  @IsOptional() @IsDateString()
  paidAt!: string | null;

  @IsOptional() @IsString()
  note!: string | null;

  @IsDateString()
  createdAt!: string;
}

export class UndoItemDto {
  @IsInt()
  memberId!: number;

  // 바꾸기 전 기록 (없었으면 null)
  @IsOptional() @ValidateNested() @Type(() => FeeSnapshotDto)
  before!: FeeSnapshotDto | null;

  // 바꾼 직후의 수정 시각 (지운 경우 null) — 그 사이 다른 사람이 바꿨는지 확인용
  @IsOptional() @IsDateString()
  afterUpdatedAt!: string | null;
}

export class UndoFeeDto extends PeriodDto {
  @IsArray() @ArrayNotEmpty() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => UndoItemDto)
  items!: UndoItemDto[];
}
