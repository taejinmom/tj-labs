import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export type AdminJwtPayload = {
  sub: number;
  username: string;
  name: string | null;
  role: string;
  /** 토큰 세대 (없으면 0) */
  tv?: number;
  iat?: number;
  exp?: number;
};

export const CurrentAdmin = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AdminJwtPayload => {
    const req = ctx.switchToHttp().getRequest();
    return req.admin as AdminJwtPayload;
  },
);
