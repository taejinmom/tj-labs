import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export type AdminJwtPayload = {
  sub: number;
  username: string;
  name: string | null;
  role: string;
  /** 토큰 세대 (없으면 0) */
  tv?: number;
  /** 운영 회원과 연결됐는지 — 화면이 「회원 연결」 페이지로 보낼지 정한다 (없으면 모름) */
  mb?: boolean;
  iat?: number;
  exp?: number;
};

export const CurrentAdmin = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AdminJwtPayload => {
    const req = ctx.switchToHttp().getRequest();
    return req.admin as AdminJwtPayload;
  },
);
