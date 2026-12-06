import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from './roles.decorator';
import { AdminJwtPayload } from './current-admin.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const req = context.switchToHttp().getRequest();
    const admin = req.admin as AdminJwtPayload | undefined;
    if (!admin) throw new ForbiddenException('Unauthenticated');
    if (!required.includes(admin.role)) {
      throw new ForbiddenException(
        `This action requires one of roles: ${required.join(', ')}`,
      );
    }
    return true;
  }
}
