import { IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateLeagueDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;
}

export class UpdateLeagueDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  // 화면 상태 한 덩어리 (선수·팀·경매·드래프트·대진표) — 모양은 화면(app/league/model.ts)이 정한다
  @IsOptional()
  @IsObject()
  data?: Record<string, unknown>;
}
