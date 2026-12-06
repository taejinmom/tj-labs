import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export type AdminJwtPayload = {
  sub: number;
  username: string;
  name: string | null;
  role: string;
};

export const CurrentAdmin = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AdminJwtPayload => {
    const req = ctx.switchToHttp().getRequest();
    return req.admin as AdminJwtPayload;
  },
);
