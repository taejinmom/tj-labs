import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { Public } from '../auth/public.decorator';
import { AccessRequestsService } from './access-requests.service';

class SignupDto {
  @IsString() @Length(3, 30) username!: string;
  @IsString() @Length(1, 30) name!: string;
  @IsString() @Length(8, 128) password!: string;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000) memberId?: number | null;
}

/** 로그인 전 공개 — 일반 회원가입 요청 · 가입 폼용 회원 이름 리스트 */
@Public()
@Controller('access-requests')
export class AccessRequestsPublicController {
  constructor(private readonly svc: AccessRequestsService) {}

  @Post('signup')
  signup(@Body() dto: SignupDto) {
    return this.svc.signup(dto);
  }

  // 로그인 전 화면이라 전체 명단은 주지 않는다 — 이름을 두 글자 이상 넣으면 맞는 사람만 (2026-12-23 박태진)
  @Get('member-names')
  memberNames(@Query('q') q?: string) {
    return this.svc.memberNames(q ?? '');
  }
}
