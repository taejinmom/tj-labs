import {
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  MinLength,
  IsIn,
  Matches,
  ValidateIf,
} from 'class-validator';
import { ADMIN_ROLES } from './create-admin.dto';

export class UpdateAdminDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  @Matches(/^[a-zA-Z0-9_.-]+$/)
  username?: string;

  @IsOptional()
  @IsString()
  @MinLength(4)
  password?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsEmail({}, { message: '올바른 이메일 형식이 아닙니다' })
  email?: string;

  @IsOptional()
  @IsString()
  @IsIn(ADMIN_ROLES as unknown as string[])
  role?: string;

  // 운영-회원 매핑. null 로 보내면 해제
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  memberId?: number | null;
}
