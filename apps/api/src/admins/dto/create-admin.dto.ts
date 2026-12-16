import {
  IsEmail,
  IsOptional,
  IsString,
  MinLength,
  IsIn,
  Matches,
} from 'class-validator';

// SUPER 최고 관리자 · ADMIN 운영자 · USER 보기 전용(설정 → 메뉴에서 허용한 메뉴만, 입력은 서버가 막는다)
export const ADMIN_ROLES = ['ADMIN', 'SUPER', 'USER'] as const;

export class CreateAdminDto {
  @IsString()
  @MinLength(3)
  @Matches(/^[a-zA-Z0-9_.-]+$/, {
    message: 'username은 영문/숫자/_./- 만 사용 가능합니다',
  })
  username!: string;

  @IsString()
  @MinLength(4, { message: 'password must be at least 4 characters' })
  password!: string;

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
}
