import {
  HttpStatus,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ALLOW_CROSS_HOSPITAL_KEY, PUBLIC_METADATA_KEY } from '../constants.js';
import { DomainException } from '../errors.js';
import type { AuthenticatedRequest } from '../types.js';

/**
 * 强租户院区隔离守卫：
 * - 始终以已签名 JWT 中的 hospitalId 作为唯一可信租户身份；
 * - 除显式标记 @AllowCrossHospital() 的多中心研究员/中心节点接口外，
 *   若客户端在 query/body 中试图传入他院 hospitalId，立即返回 403 Forbidden。
 */
@Injectable()
export class HospitalScopeGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_METADATA_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user) {
      throw new DomainException('UNAUTHORIZED', '用户未认证', HttpStatus.UNAUTHORIZED);
    }

    const allowCrossHospital = this.reflector.getAllAndOverride<boolean>(ALLOW_CROSS_HOSPITAL_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const queryHospitalId =
      typeof req.query['hospitalId'] === 'string' ? req.query['hospitalId'] : undefined;
    const bodyObj =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : undefined;
    const bodyHospitalId =
      bodyObj && typeof bodyObj['hospitalId'] === 'string' ? bodyObj['hospitalId'] : undefined;

    const requestedHospitalId = queryHospitalId ?? bodyHospitalId;
    if (
      requestedHospitalId &&
      requestedHospitalId !== req.user.hospitalId &&
      !(allowCrossHospital && (req.user.roleCode === 'researcher' || req.user.roleCode === 'admin'))
    ) {
      throw new DomainException(
        'FORBIDDEN',
        '严禁跨院区访问或指定他院 hospitalId',
        HttpStatus.FORBIDDEN,
      );
    }

    req.scopedHospitalId =
      allowCrossHospital && requestedHospitalId ? requestedHospitalId : req.user.hospitalId;
    return true;
  }
}
