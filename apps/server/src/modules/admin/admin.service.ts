import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { SyncMapper, generateUuidV7, nowIso } from '@ad/db';
import { hospitals, users } from '@ad/db/pg';
import { hashPassword, validatePasswordStrength } from '@ad/crypto';
import type {
  CreateHospitalRequest,
  CreateUserRequest,
  Hospital,
  PublicUser,
} from '@ad/shared-types';
import { DomainException } from '../../common/errors.js';
import type { AuthenticatedUser } from '../../common/types.js';
import { DatabaseService } from '../../infrastructure/database/database.service.js';
import { AuditService } from '../audit/audit.service.js';

@Injectable()
export class AdminService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async listUsers(user: AuthenticatedUser): Promise<PublicUser[]> {
    return this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const rows = await tx
        .select()
        .from(users)
        .where(eq(users.hospitalId, user.hospitalId))
        .orderBy(desc(users.createdAt));

      return rows.map((r) => {
        const domain = SyncMapper.userToDomain(r as unknown as Record<string, unknown>);
        const { passwordHash: _pw, ...pub } = domain;
        return pub;
      });
    });
  }

  async createUser(
    actor: AuthenticatedUser,
    dto: CreateUserRequest,
    clientIp: string | null,
  ): Promise<PublicUser> {
    const strength = validatePasswordStrength(dto.password);
    if (!strength.valid) {
      throw new DomainException(
        'VALIDATION_ERROR',
        `密码不符合安全强度要求：${strength.reasons.join('；')}`,
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const targetHospitalId = dto.hospitalId ?? actor.hospitalId;
    const passwordHash = await hashPassword(dto.password);
    const id = generateUuidV7();
    const now = nowIso();

    const created = await this.database.withSystemBypassTx(async (tx) => {
      const dup = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, dto.username.trim()))
        .limit(1);
      if (dup[0]) {
        throw new DomainException('CONFLICT', '用户名已存在', HttpStatus.CONFLICT);
      }

      await tx.insert(users).values({
        id,
        hospitalId: targetHospitalId,
        username: dto.username.trim(),
        passwordHash,
        displayName: dto.displayName.trim(),
        roleCode: dto.roleCode,
        failedAttempts: 0,
        lockedUntil: null,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });

      const pub: PublicUser = {
        id,
        hospitalId: targetHospitalId,
        username: dto.username.trim(),
        displayName: dto.displayName.trim(),
        roleCode: dto.roleCode,
        failedAttempts: 0,
        lockedUntil: null,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };

      await this.auditService.appendInTx(tx, {
        hospitalId: actor.hospitalId,
        actorId: actor.userId,
        deviceId: actor.deviceId,
        actionType: 'admin.user_manage',
        targetType: 'user',
        targetId: id,
        diffSummaryJson: {
          username: pub.username,
          roleCode: pub.roleCode,
          targetHospitalId,
        },
        clientIp,
      });

      return pub;
    });

    return created;
  }

  async listHospitals(): Promise<Hospital[]> {
    return this.database.withSystemBypassTx(async (tx) => {
      const rows = await tx.select().from(hospitals).orderBy(desc(hospitals.createdAt));
      return rows.map((r) => SyncMapper.hospitalToDomain(r as unknown as Record<string, unknown>));
    });
  }

  async createHospital(
    actor: AuthenticatedUser,
    dto: CreateHospitalRequest,
    clientIp: string | null,
  ): Promise<Hospital> {
    const id = generateUuidV7();
    const now = nowIso();
    const code = dto.code.trim().toUpperCase();

    return this.database.withSystemBypassTx(async (tx) => {
      const dup = await tx
        .select({ id: hospitals.id })
        .from(hospitals)
        .where(eq(hospitals.code, code))
        .limit(1);
      if (dup[0]) {
        throw new DomainException('CONFLICT', `院区编码 ${code} 已存在`, HttpStatus.CONFLICT);
      }

      await tx.insert(hospitals).values({
        id,
        code,
        name: dto.name.trim(),
        publicKey: dto.publicKey ?? null,
        rsaPublicKey: dto.rsaPublicKey ?? null,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });

      const created: Hospital = {
        id,
        code,
        name: dto.name.trim(),
        publicKey: dto.publicKey ?? null,
        rsaPublicKey: dto.rsaPublicKey ?? null,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };

      await this.auditService.appendInTx(tx, {
        hospitalId: actor.hospitalId,
        actorId: actor.userId,
        deviceId: actor.deviceId,
        actionType: 'admin.hospital_manage',
        targetType: 'hospital',
        targetId: id,
        diffSummaryJson: {
          code,
          name: created.name,
          hasEd25519Key: Boolean(created.publicKey),
          hasRsaKey: Boolean(created.rsaPublicKey),
        },
        clientIp,
      });

      return created;
    });
  }
}
