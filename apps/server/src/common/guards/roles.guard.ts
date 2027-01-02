import {
  HttpStatus,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RoleCode } from '@ad/shared-types';
import { PUBLIC_METADATA_KEY, ROLES_METADATA_KEY } from '../constants.js';
import { DomainException } from '../errors.js';
import type { AuthenticatedRequest } from '../types.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_METADATA_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requiredRoles = this.reflector.getAllAndOverride<RoleCode[] | undefined>(
      ROLES_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredRoles || requiredRoles.length === 0) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user) {
      throw new DomainException('UNAUTHORIZED', '用户未认证', HttpStatus.UNAUTHORIZED);
    }
    if (!requiredRoles.includes(req.user.roleCode)) {
      throw new DomainException(
        'FORBIDDEN',
        `当前角色（${req.user.roleCode}）无权执行此操作`,
        HttpStatus.FORBIDDEN,
        { requiredRoles, actualRole: req.user.roleCode },
      );
    }
    return true;
  }
}
