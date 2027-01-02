import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { eq } from 'drizzle-orm';
import { SyncMapper, generateUuidV7, nowIso } from '@ad/db';
import { hospitals, users } from '@ad/db/pg';
import { generateOpaqueToken, hashOpaqueToken, verifyPassword } from '@ad/crypto';
import type {
  LoginRequest,
  LoginResponse,
  PublicUser,
  VerifyPasswordRequest,
  VerifyPasswordResponse,
} from '@ad/shared-types';
import { APP_CONFIG, CACHE_ADAPTER } from '../../common/constants.js';
import { DomainException } from '../../common/errors.js';
import type { AuthenticatedUser, JwtAccessPayload, JwtRefreshPayload } from '../../common/types.js';
import type { AppConfig } from '../../config/env.schema.js';
import type { CacheAdapter } from '../../infrastructure/cache/cache.interface.js';
import { DatabaseService } from '../../infrastructure/database/database.service.js';
import { AuditService } from '../audit/audit.service.js';

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_SECONDS = 15 * 60; // 15 min
const REAUTH_TTL_SECONDS = 5 * 60; // 5 min

interface StoredReauthToken {
  userId: string;
  hospitalId: string;
  purpose: VerifyPasswordRequest['purpose'];
}

export interface IssuedAuthBundle {
  response: LoginResponse;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(JwtService) private readonly jwtService: JwtService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CACHE_ADAPTER) private readonly cache: CacheAdapter,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async login(dto: LoginRequest, clientIp: string | null): Promise<IssuedAuthBundle> {
    const username = dto.username.trim();
    const failCacheKey = `auth:fail:${username}`;

    const lockedFlag = await this.cache.get(`auth:locked:${username}`);
    if (lockedFlag) {
      throw new DomainException(
        'RATE_LIMITED',
        '连续登录失败次数过多，账号已临时锁定 15 分钟',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const found = await this.database.withSystemBypassTx(async (tx) => {
      const rows = await tx.select().from(users).where(eq(users.username, username)).limit(1);
      const userRow = rows[0];
      if (!userRow) return null;
      const hospRows = await tx
        .select()
        .from(hospitals)
        .where(eq(hospitals.id, userRow.hospitalId))
        .limit(1);
      const hospRow = hospRows[0];
      if (!hospRow) return null;
      return {
        user: SyncMapper.userToDomain(userRow as unknown as Record<string, unknown>),
        hospital: SyncMapper.hospitalToDomain(hospRow as unknown as Record<string, unknown>),
      };
    });

    if (!found) {
      const attempts = await this.cache.incr(failCacheKey, LOCKOUT_DURATION_SECONDS);
      if (attempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
        await this.cache.set(`auth:locked:${username}`, '1', LOCKOUT_DURATION_SECONDS);
      }
      throw new DomainException('UNAUTHORIZED', '用户名或密码错误', HttpStatus.UNAUTHORIZED);
    }

    if (found.user.status === 'disabled' || found.hospital.status !== 'active') {
      throw new DomainException('FORBIDDEN', '账号或所属院区已停用', HttpStatus.FORBIDDEN);
    }

    if (found.user.lockedUntil && new Date(found.user.lockedUntil).getTime() > Date.now()) {
      throw new DomainException(
        'RATE_LIMITED',
        '账号处于安全锁定状态，请稍后再试',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const passwordOk = await verifyPassword(found.user.passwordHash, dto.password);
    if (!passwordOk) {
      const nextAttempts = found.user.failedAttempts + 1;
      const shouldLock = nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS;
      const lockedUntil = shouldLock
        ? new Date(Date.now() + LOCKOUT_DURATION_SECONDS * 1000).toISOString()
        : null;

      await this.cache.incr(failCacheKey, LOCKOUT_DURATION_SECONDS);
      if (shouldLock) {
        await this.cache.set(`auth:locked:${username}`, '1', LOCKOUT_DURATION_SECONDS);
      }

      await this.database.withHospitalTx(found.user.hospitalId, async (tx) => {
        await tx
          .update(users)
          .set({
            failedAttempts: nextAttempts,
            lockedUntil,
            status: shouldLock ? 'locked' : found.user.status,
            updatedAt: nowIso(),
          })
          .where(eq(users.id, found.user.id));

        await this.auditService.appendInTx(tx, {
          hospitalId: found.user.hospitalId,
          actorId: found.user.id,
          deviceId: dto.deviceId,
          actionType: 'auth.login_failed',
          targetType: 'user',
          targetId: found.user.id,
          diffSummaryJson: { failedAttempts: nextAttempts, locked: shouldLock },
          clientIp,
        });
      });

      if (shouldLock) {
        throw new DomainException(
          'RATE_LIMITED',
          '连续登录失败 5 次，账号已锁定 15 分钟',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new DomainException('UNAUTHORIZED', '用户名或密码错误', HttpStatus.UNAUTHORIZED);
    }

    // 登录成功：清零失败次数并记审计
    await this.cache.del(failCacheKey);
    await this.cache.del(`auth:locked:${username}`);

    await this.database.withHospitalTx(found.user.hospitalId, async (tx) => {
      await tx
        .update(users)
        .set({
          failedAttempts: 0,
          lockedUntil: null,
          status: 'active',
          updatedAt: nowIso(),
        })
        .where(eq(users.id, found.user.id));

      await this.auditService.appendInTx(tx, {
        hospitalId: found.user.hospitalId,
        actorId: found.user.id,
        deviceId: dto.deviceId,
        actionType: 'auth.login',
        targetType: 'user',
        targetId: found.user.id,
        diffSummaryJson: { deviceId: dto.deviceId },
        clientIp,
      });
    });

    const { passwordHash: _passwordHash, ...publicUser } = found.user;
    return this.issueTokens(publicUser, found.hospital, dto.deviceId);
  }

  async refresh(rawRefreshToken: string): Promise<IssuedAuthBundle> {
    if (!rawRefreshToken) {
      throw new DomainException('UNAUTHORIZED', '缺少刷新令牌', HttpStatus.UNAUTHORIZED);
    }
    let payload: JwtRefreshPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtRefreshPayload>(rawRefreshToken, {
        secret: this.config.jwt.refreshSecret,
      });
    } catch {
      throw new DomainException('UNAUTHORIZED', '刷新令牌无效或已过期', HttpStatus.UNAUTHORIZED);
    }

    if (payload.type !== 'refresh' || !payload.jti || !payload.sub) {
      throw new DomainException('UNAUTHORIZED', '刷新令牌载荷非法', HttpStatus.UNAUTHORIZED);
    }

    const activeOwner = await this.cache.get(`jwt:refresh:${payload.jti}`);
    if (!activeOwner || activeOwner !== payload.sub) {
      throw new DomainException('UNAUTHORIZED', '刷新令牌已被吊销或轮换', HttpStatus.UNAUTHORIZED);
    }

    // 立即作废旧 Refresh Token（强制单次轮换防盗用）
    await this.cache.del(`jwt:refresh:${payload.jti}`);

    const found = await this.database.withSystemBypassTx(async (tx) => {
      const userRows = await tx.select().from(users).where(eq(users.id, payload.sub)).limit(1);
      const userRow = userRows[0];
      if (!userRow) return null;
      const hospRows = await tx
        .select()
        .from(hospitals)
        .where(eq(hospitals.id, userRow.hospitalId))
        .limit(1);
      const hospRow = hospRows[0];
      if (!hospRow) return null;
      return {
        user: SyncMapper.userToDomain(userRow as unknown as Record<string, unknown>),
        hospital: SyncMapper.hospitalToDomain(hospRow as unknown as Record<string, unknown>),
      };
    });

    if (!found || found.user.status !== 'active' || found.hospital.status !== 'active') {
      throw new DomainException('UNAUTHORIZED', '用户或院区状态已失效', HttpStatus.UNAUTHORIZED);
    }

    const { passwordHash: _passwordHash, ...publicUser } = found.user;
    return this.issueTokens(publicUser, found.hospital, payload.did);
  }

  async logout(
    user: AuthenticatedUser,
    rawRefreshToken: string | undefined,
    clientIp: string | null,
  ): Promise<{ loggedOut: true }> {
    await this.cache.set(`jwt:revoked:${user.jti}`, '1', this.config.jwt.accessTtlSeconds);

    if (rawRefreshToken) {
      try {
        const refreshPayload = await this.jwtService.verifyAsync<JwtRefreshPayload>(
          rawRefreshToken,
          { secret: this.config.jwt.refreshSecret },
        );
        if (refreshPayload.jti) {
          await this.cache.del(`jwt:refresh:${refreshPayload.jti}`);
        }
      } catch {
        // 忽略已过期的 refresh cookie
      }
    }

    await this.auditService.appendStandalone({
      hospitalId: user.hospitalId,
      actorId: user.userId,
      deviceId: user.deviceId,
      actionType: 'auth.logout',
      targetType: 'user',
      targetId: user.userId,
      diffSummaryJson: null,
      clientIp,
    });

    return { loggedOut: true };
  }

  async getMe(user: AuthenticatedUser): Promise<{
    user: PublicUser;
    hospital: { id: string; code: string; name: string };
  }> {
    const result = await this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const userRows = await tx.select().from(users).where(eq(users.id, user.userId)).limit(1);
      const hospRows = await tx
        .select()
        .from(hospitals)
        .where(eq(hospitals.id, user.hospitalId))
        .limit(1);
      if (!userRows[0] || !hospRows[0]) return null;
      const fullUser = SyncMapper.userToDomain(userRows[0] as unknown as Record<string, unknown>);
      const { passwordHash: _passwordHash, ...publicUser } = fullUser;
      const hosp = SyncMapper.hospitalToDomain(hospRows[0] as unknown as Record<string, unknown>);
      return {
        user: publicUser,
        hospital: { id: hosp.id, code: hosp.code, name: hosp.name },
      };
    });

    if (!result) {
      throw new DomainException('NOT_FOUND', '当前用户信息不存在', HttpStatus.NOT_FOUND);
    }
    return result;
  }

  async verifyPasswordForReauth(
    user: AuthenticatedUser,
    dto: VerifyPasswordRequest,
    clientIp: string | null,
  ): Promise<VerifyPasswordResponse> {
    const userRow = await this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const rows = await tx.select().from(users).where(eq(users.id, user.userId)).limit(1);
      return rows[0] ?? null;
    });

    if (!userRow) {
      throw new DomainException('UNAUTHORIZED', '用户不存在', HttpStatus.UNAUTHORIZED);
    }

    const ok = await verifyPassword(userRow.passwordHash, dto.password);
    if (!ok) {
      throw new DomainException('UNAUTHORIZED', '二次验证口令不正确', HttpStatus.UNAUTHORIZED);
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashOpaqueToken(rawToken);
    const stored: StoredReauthToken = {
      userId: user.userId,
      hospitalId: user.hospitalId,
      purpose: dto.purpose,
    };
    await this.cache.set(`auth:reauth:${tokenHash}`, JSON.stringify(stored), REAUTH_TTL_SECONDS);

    await this.auditService.appendStandalone({
      hospitalId: user.hospitalId,
      actorId: user.userId,
      deviceId: user.deviceId,
      actionType: 'auth.reauth',
      targetType: 'user',
      targetId: user.userId,
      diffSummaryJson: { purpose: dto.purpose },
      clientIp,
    });

    return {
      reauthToken: rawToken,
      expiresAt: new Date(Date.now() + REAUTH_TTL_SECONDS * 1000).toISOString(),
    };
  }

  async verifyReauthToken(
    rawToken: string | undefined,
    user: AuthenticatedUser,
    expectedPurpose: VerifyPasswordRequest['purpose'],
  ): Promise<void> {
    if (!rawToken) {
      throw new DomainException(
        'REAUTH_REQUIRED',
        '该高敏操作需先完成二次口令验证',
        HttpStatus.FORBIDDEN,
      );
    }
    const tokenHash = hashOpaqueToken(rawToken);
    const raw = await this.cache.get(`auth:reauth:${tokenHash}`);
    if (!raw) {
      throw new DomainException(
        'REAUTH_REQUIRED',
        '二次验证凭证无效或已过期，请重新输入口令',
        HttpStatus.FORBIDDEN,
      );
    }
    const stored = JSON.parse(raw) as StoredReauthToken;
    if (
      stored.userId !== user.userId ||
      stored.hospitalId !== user.hospitalId ||
      stored.purpose !== expectedPurpose
    ) {
      throw new DomainException(
        'REAUTH_REQUIRED',
        '二次验证凭证用途或身份不匹配',
        HttpStatus.FORBIDDEN,
      );
    }
  }

  private async issueTokens(
    publicUser: PublicUser,
    hospital: { id: string; code: string; name: string },
    deviceId: string,
  ): Promise<IssuedAuthBundle> {
    const accessJti = generateUuidV7();
    const refreshJti = generateUuidV7();

    const accessPayload: JwtAccessPayload = {
      sub: publicUser.id,
      hid: hospital.id,
      hcode: hospital.code,
      uname: publicUser.username,
      dname: publicUser.displayName,
      role: publicUser.roleCode,
      jti: accessJti,
      did: deviceId,
      type: 'access',
    };

    const refreshPayload: JwtRefreshPayload = {
      sub: publicUser.id,
      hid: hospital.id,
      jti: refreshJti,
      did: deviceId,
      type: 'refresh',
    };

    const accessToken = await this.jwtService.signAsync(accessPayload, {
      secret: this.config.jwt.accessSecret,
      expiresIn: this.config.jwt.accessTtlSeconds,
    });
    const refreshToken = await this.jwtService.signAsync(refreshPayload, {
      secret: this.config.jwt.refreshSecret,
      expiresIn: this.config.jwt.refreshTtlSeconds,
    });

    await this.cache.set(
      `jwt:refresh:${refreshJti}`,
      publicUser.id,
      this.config.jwt.refreshTtlSeconds,
    );

    return {
      response: {
        accessToken,
        expiresInSeconds: this.config.jwt.accessTtlSeconds,
        user: publicUser,
        hospital: { id: hospital.id, code: hospital.code, name: hospital.name },
        offlineWindowDays: this.config.jwt.offlineWindowDays,
      },
      refreshToken,
    };
  }
}
