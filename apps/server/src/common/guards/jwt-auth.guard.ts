import {
  HttpStatus,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { CACHE_ADAPTER, PUBLIC_METADATA_KEY, APP_CONFIG } from '../constants.js';
import { DomainException } from '../errors.js';
import type { AuthenticatedRequest, JwtAccessPayload } from '../types.js';
import type { CacheAdapter } from '../../infrastructure/cache/cache.interface.js';
import type { AppConfig } from '../../config/env.schema.js';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(JwtService) private readonly jwtService: JwtService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CACHE_ADAPTER) private readonly cache: CacheAdapter,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_METADATA_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new DomainException('UNAUTHORIZED', '缺少有效的访问令牌', HttpStatus.UNAUTHORIZED);
    }

    const token = authHeader.slice('Bearer '.length).trim();
    let payload: JwtAccessPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        secret: this.config.jwt.accessSecret,
      });
    } catch {
      throw new DomainException('UNAUTHORIZED', '访问令牌无效或已过期', HttpStatus.UNAUTHORIZED);
    }

    if (payload.type !== 'access' || !payload.sub || !payload.hid || !payload.jti) {
      throw new DomainException('UNAUTHORIZED', '令牌载荷格式非法', HttpStatus.UNAUTHORIZED);
    }

    const revoked = await this.cache.get(`jwt:revoked:${payload.jti}`);
    if (revoked) {
      throw new DomainException('UNAUTHORIZED', '会话已登出或被吊销', HttpStatus.UNAUTHORIZED);
    }

    req.user = {
      userId: payload.sub,
      hospitalId: payload.hid,
      hospitalCode: payload.hcode,
      username: payload.uname,
      displayName: payload.dname,
      roleCode: payload.role,
      jti: payload.jti,
      deviceId: payload.did,
    };
    return true;
  }
}
