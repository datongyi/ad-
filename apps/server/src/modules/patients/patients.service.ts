import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { SyncMapper, generateUuidV7, nowIso } from '@ad/db';
import { patientPii, patients } from '@ad/db/pg';
import { decryptPatientPii, encryptPatientPii, generateResearchCode } from '@ad/crypto';
import {
  deriveEduLevel,
  type CreatePatientRequest,
  type Patient,
  type PatientPiiPlain,
  type UpdatePatientRequest,
} from '@ad/shared-types';
import { APP_CONFIG } from '../../common/constants.js';
import { DomainException } from '../../common/errors.js';
import type { AuthenticatedUser } from '../../common/types.js';
import type { AppConfig } from '../../config/env.schema.js';
import { DatabaseService } from '../../infrastructure/database/database.service.js';
import { RealtimeService } from '../../infrastructure/realtime/realtime.service.js';
import { AuditService } from '../audit/audit.service.js';

export interface PatientWithOptionalPii {
  patient: Patient;
  pii?: PatientPiiPlain;
}

@Injectable()
export class PatientsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  private buildKeyRing(): Readonly<Record<number, Buffer>> {
    return { [this.config.crypto.piiKeyVersion]: this.config.crypto.piiKeyBuffer };
  }

  async createPatient(
    user: AuthenticatedUser,
    dto: CreatePatientRequest,
    clientIp: string | null,
  ): Promise<PatientWithOptionalPii> {
    const patientId = dto.id ?? generateUuidV7();
    const birthYear = Number.parseInt(dto.pii.birthDate.slice(0, 4), 10);
    const eduLevel = dto.eduLevel ?? deriveEduLevel(dto.eduYears);
    const researchCode = generateResearchCode({
      projectSalt: this.config.crypto.projectPseudonymSalt,
      hospitalId: user.hospitalId,
      localMrn: dto.localMrn,
    });

    const now = nowIso();
    const encryptedPii = encryptPatientPii(dto.pii, {
      patientId,
      hospitalId: user.hospitalId,
      keyRing: this.buildKeyRing(),
      activeKeyVersion: this.config.crypto.piiKeyVersion,
      updatedAt: now,
    });

    const { patient, syncSeq } = await this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const dup = await tx
        .select({ id: patients.id })
        .from(patients)
        .where(
          and(eq(patients.hospitalId, user.hospitalId), eq(patients.localMrn, dto.localMrn.trim())),
        )
        .limit(1);
      if (dup[0]) {
        throw new DomainException(
          'CONFLICT',
          `本院已存在相同病案号（${dto.localMrn}），请核实是否重复建档`,
          HttpStatus.CONFLICT,
          { existingPatientId: dup[0].id },
        );
      }

      await tx.insert(patients).values({
        id: patientId,
        hospitalId: user.hospitalId,
        localMrn: dto.localMrn.trim(),
        researchCode,
        gender: dto.gender,
        birthYear,
        eduYears: dto.eduYears,
        eduLevel,
        defaultInformantRelation: dto.defaultInformantRelation ?? null,
        consentResearch: dto.consentResearch,
        consentWithdrawnAt: dto.consentResearch ? null : now,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });

      await tx.insert(patientPii).values({
        patientId: encryptedPii.patientId,
        hospitalId: encryptedPii.hospitalId,
        fullNameEnc: encryptedPii.fullNameEnc,
        birthDateEnc: encryptedPii.birthDateEnc,
        idCardEnc: encryptedPii.idCardEnc,
        phoneEnc: encryptedPii.phoneEnc,
        addressEnc: encryptedPii.addressEnc,
        informantContactEnc: encryptedPii.informantContactEnc,
        keyVersion: encryptedPii.keyVersion,
        updatedAt: encryptedPii.updatedAt,
      });

      const created: Patient = {
        id: patientId,
        hospitalId: user.hospitalId,
        localMrn: dto.localMrn.trim(),
        researchCode,
        gender: dto.gender,
        birthYear,
        eduYears: dto.eduYears,
        eduLevel,
        defaultInformantRelation: dto.defaultInformantRelation ?? null,
        consentResearch: dto.consentResearch,
        consentWithdrawnAt: dto.consentResearch ? null : now,
        version: 1,
        createdAt: now,
        updatedAt: now,
      };

      const seq = await this.database.recordSyncReceipt(tx, {
        hospitalId: user.hospitalId,
        entityType: 'patient',
        entityId: patientId,
        baseVersion: 0,
        payload: {
          ...created,
          piiEncrypted: encryptedPii,
        },
      });

      await this.auditService.appendInTx(tx, {
        hospitalId: user.hospitalId,
        actorId: user.userId,
        deviceId: user.deviceId,
        actionType: 'patient.create',
        targetType: 'patient',
        targetId: patientId,
        diffSummaryJson: { localMrn: created.localMrn, eduLevel: created.eduLevel },
        clientIp,
      });

      return { patient: created, syncSeq: seq };
    });

    this.realtime.emitHospitalEvent({
      type: 'sync.available',
      hospitalId: user.hospitalId,
      latestSyncSeq: syncSeq,
    });

    return { patient, pii: dto.pii };
  }

  async listPatients(
    user: AuthenticatedUser,
    keyword: string | undefined,
    page = 1,
    pageSize = 20,
  ): Promise<{ items: Array<{ patient: Patient; displayName?: string }>; total: number }> {
    const canViewPii = user.roleCode !== 'researcher';
    const keyRing = this.buildKeyRing();

    return this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const rows = await tx
        .select()
        .from(patients)
        .where(eq(patients.hospitalId, user.hospitalId))
        .orderBy(desc(patients.updatedAt));

      const piiByPatientId = new Map<string, PatientPiiPlain>();
      if (canViewPii && rows.length > 0) {
        const piiRows = await tx
          .select()
          .from(patientPii)
          .where(eq(patientPii.hospitalId, user.hospitalId));
        for (const piiRow of piiRows) {
          const domainPii = SyncMapper.patientPiiToDomain(
            piiRow as unknown as Record<string, unknown>,
          );
          piiByPatientId.set(domainPii.patientId, decryptPatientPii(domainPii, keyRing));
        }
      }

      const kw = keyword?.trim().toLowerCase();
      const matched = rows
        .map((r) => SyncMapper.patientToDomain(r as unknown as Record<string, unknown>))
        .filter((pat) => {
          if (!kw) return true;
          if (pat.localMrn.toLowerCase().includes(kw)) return true;
          if (pat.researchCode.toLowerCase().includes(kw)) return true;
          const plain = piiByPatientId.get(pat.id);
          if (plain && plain.fullName.toLowerCase().includes(kw)) return true;
          return false;
        });

      const total = matched.length;
      const offset = (page - 1) * pageSize;
      const items = matched.slice(offset, offset + pageSize).map((patient) => {
        const plain = piiByPatientId.get(patient.id);
        return {
          patient,
          ...(plain ? { displayName: plain.fullName } : {}),
        };
      });

      return { items, total };
    });
  }

  async getPatientById(
    user: AuthenticatedUser,
    patientId: string,
    includePii: boolean,
    clientIp: string | null,
  ): Promise<PatientWithOptionalPii> {
    if (includePii && user.roleCode === 'researcher') {
      throw new DomainException(
        'FORBIDDEN',
        '研究员角色物理禁止访问 patient_pii 明文隐私表',
        HttpStatus.FORBIDDEN,
      );
    }

    return this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const rows = await tx
        .select()
        .from(patients)
        .where(and(eq(patients.hospitalId, user.hospitalId), eq(patients.id, patientId)))
        .limit(1);
      if (!rows[0]) {
        throw new DomainException('NOT_FOUND', '患者主档不存在', HttpStatus.NOT_FOUND);
      }
      const patient = SyncMapper.patientToDomain(rows[0] as unknown as Record<string, unknown>);

      if (!includePii) {
        return { patient };
      }

      const piiRows = await tx
        .select()
        .from(patientPii)
        .where(and(eq(patientPii.hospitalId, user.hospitalId), eq(patientPii.patientId, patientId)))
        .limit(1);
      const piiRow = piiRows[0];
      const pii = piiRow
        ? decryptPatientPii(
            SyncMapper.patientPiiToDomain(piiRow as unknown as Record<string, unknown>),
            this.buildKeyRing(),
          )
        : undefined;

      await this.auditService.appendInTx(tx, {
        hospitalId: user.hospitalId,
        actorId: user.userId,
        deviceId: user.deviceId,
        actionType: 'patient_pii.view',
        targetType: 'patient_pii',
        targetId: patientId,
        diffSummaryJson: { fieldsAccessed: pii ? ['fullName', 'birthDate', 'contact'] : [] },
        clientIp,
      });

      return { patient, ...(pii ? { pii } : {}) };
    });
  }

  async updatePatient(
    user: AuthenticatedUser,
    patientId: string,
    dto: UpdatePatientRequest,
    clientIp: string | null,
  ): Promise<PatientWithOptionalPii> {
    const now = nowIso();

    const { patient, pii, syncSeq } = await this.database.withHospitalTx(
      user.hospitalId,
      async (tx) => {
        const rows = await tx
          .select()
          .from(patients)
          .where(and(eq(patients.hospitalId, user.hospitalId), eq(patients.id, patientId)))
          .limit(1);
        if (!rows[0]) {
          throw new DomainException('NOT_FOUND', '患者主档不存在', HttpStatus.NOT_FOUND);
        }
        const current = SyncMapper.patientToDomain(rows[0] as unknown as Record<string, unknown>);
        if (current.version !== dto.baseVersion) {
          throw new DomainException(
            'CONFLICT',
            `患者主档版本冲突：期望 ${dto.baseVersion}，当前为 ${current.version}`,
            HttpStatus.CONFLICT,
            { currentVersion: current.version },
          );
        }

        let updatedPlainPii: PatientPiiPlain | undefined;
        let nextBirthYear = current.birthYear;
        if (dto.pii) {
          const piiRows = await tx
            .select()
            .from(patientPii)
            .where(
              and(eq(patientPii.hospitalId, user.hospitalId), eq(patientPii.patientId, patientId)),
            )
            .limit(1);
          const existingPlain = piiRows[0]
            ? decryptPatientPii(
                SyncMapper.patientPiiToDomain(piiRows[0] as unknown as Record<string, unknown>),
                this.buildKeyRing(),
              )
            : null;
          if (!existingPlain) {
            throw new DomainException('NOT_FOUND', '患者隐私扩展记录不存在', HttpStatus.NOT_FOUND);
          }

          updatedPlainPii = {
            fullName: dto.pii.fullName ?? existingPlain.fullName,
            birthDate: dto.pii.birthDate ?? existingPlain.birthDate,
            idCard: dto.pii.idCard !== undefined ? dto.pii.idCard : existingPlain.idCard,
            phone: dto.pii.phone !== undefined ? dto.pii.phone : existingPlain.phone,
            address: dto.pii.address !== undefined ? dto.pii.address : existingPlain.address,
            informantContact:
              dto.pii.informantContact !== undefined
                ? dto.pii.informantContact
                : existingPlain.informantContact,
          };
          nextBirthYear = Number.parseInt(updatedPlainPii.birthDate.slice(0, 4), 10);

          const reencrypted = encryptPatientPii(updatedPlainPii, {
            patientId,
            hospitalId: user.hospitalId,
            keyRing: this.buildKeyRing(),
            activeKeyVersion: this.config.crypto.piiKeyVersion,
            updatedAt: now,
          });
          await tx
            .update(patientPii)
            .set({
              fullNameEnc: reencrypted.fullNameEnc,
              birthDateEnc: reencrypted.birthDateEnc,
              idCardEnc: reencrypted.idCardEnc,
              phoneEnc: reencrypted.phoneEnc,
              addressEnc: reencrypted.addressEnc,
              informantContactEnc: reencrypted.informantContactEnc,
              keyVersion: reencrypted.keyVersion,
              updatedAt: now,
            })
            .where(
              and(eq(patientPii.hospitalId, user.hospitalId), eq(patientPii.patientId, patientId)),
            );
        }

        const nextEduYears = dto.eduYears ?? current.eduYears;
        const nextEduLevel = dto.eduLevel ?? deriveEduLevel(nextEduYears);
        const nextConsent =
          dto.consentResearch !== undefined ? dto.consentResearch : current.consentResearch;
        const withdrewNow = current.consentResearch && !nextConsent;
        const nextWithdrawnAt = withdrewNow ? now : nextConsent ? null : current.consentWithdrawnAt;
        const nextVersion = current.version + 1;

        await tx
          .update(patients)
          .set({
            gender: dto.gender ?? current.gender,
            birthYear: nextBirthYear,
            eduYears: nextEduYears,
            eduLevel: nextEduLevel,
            defaultInformantRelation:
              dto.defaultInformantRelation !== undefined
                ? dto.defaultInformantRelation
                : current.defaultInformantRelation,
            consentResearch: nextConsent,
            consentWithdrawnAt: nextWithdrawnAt,
            version: nextVersion,
            updatedAt: now,
          })
          .where(and(eq(patients.hospitalId, user.hospitalId), eq(patients.id, patientId)));

        const updated: Patient = {
          ...current,
          gender: dto.gender ?? current.gender,
          birthYear: nextBirthYear,
          eduYears: nextEduYears,
          eduLevel: nextEduLevel,
          defaultInformantRelation:
            dto.defaultInformantRelation !== undefined
              ? dto.defaultInformantRelation
              : current.defaultInformantRelation,
          consentResearch: nextConsent,
          consentWithdrawnAt: nextWithdrawnAt,
          version: nextVersion,
          updatedAt: now,
        };

        const seq = await this.database.recordSyncReceipt(tx, {
          hospitalId: user.hospitalId,
          entityType: 'patient',
          entityId: patientId,
          baseVersion: current.version,
          payload: updated as unknown as Record<string, unknown>,
        });

        await this.auditService.appendInTx(tx, {
          hospitalId: user.hospitalId,
          actorId: user.userId,
          deviceId: user.deviceId,
          actionType: withdrewNow ? 'consent.withdraw' : 'patient.update',
          targetType: 'patient',
          targetId: patientId,
          diffSummaryJson: {
            version: nextVersion,
            consentResearch: nextConsent,
            piiUpdated: Boolean(dto.pii),
          },
          clientIp,
        });

        return { patient: updated, pii: updatedPlainPii, syncSeq: seq };
      },
    );

    this.realtime.emitHospitalEvent({
      type: 'sync.available',
      hospitalId: user.hospitalId,
      latestSyncSeq: syncSeq,
    });

    return { patient, ...(pii ? { pii } : {}) };
  }

  /**
   * 仅供院内业务模块（如访视精准算龄）在事务内读取解密后的出生日期
   */
  decryptBirthDateFromPiiRow(row: Record<string, unknown>): string {
    const domain = SyncMapper.patientPiiToDomain(row);
    const plain = decryptPatientPii(domain, this.buildKeyRing());
    return plain.birthDate;
  }
}
