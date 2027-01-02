import { AuditHashInputSchema, type AuditHashInput } from '@ad/shared-types';
import { CryptoError } from './errors.js';
import { canonicalJson, sha256Hex, timingSafeEqualStrings } from './utils.js';

/**
 * 每个医院审计链首条记录使用的创世前驱哈希（64 个 0）
 */
export const GENESIS_AUDIT_HASH = '0'.repeat(64);

export interface AuditChainRecord extends AuditHashInput {
  id?: string;
  recordHash: string;
}

export interface AuditChainVerificationResult {
  valid: boolean;
  checkedCount: number;
  brokenAtIndex?: number;
  brokenRecordId?: string;
  reason?: string;
}

/**
 * 计算只增医疗审计日志（audit_logs）单条链式 SHA-256 哈希：
 * record_hash = SHA-256(`${prevHash}|${canonicalJson(payload)}`)
 */
export function computeAuditRecordHash(input: AuditHashInput): string {
  const parsed = AuditHashInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new CryptoError(
      'AUDIT_CHAIN_BROKEN',
      '审计哈希链输入不符合 AuditHashInputSchema',
      parsed.error,
    );
  }
  const { prevHash, ...body } = parsed.data;
  const normalizedPrev = prevHash.toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedPrev)) {
    throw new CryptoError('AUDIT_CHAIN_BROKEN', 'prevHash 必须为 64 位小写十六进制 SHA-256');
  }
  return sha256Hex(`${normalizedPrev}|${canonicalJson(body)}`);
}

/**
 * 顺序巡检单个医院的只增审计日志哈希链完整性，
 * 可即时检测绕过应用直接篡改、删除、插入或重排数据库记录的行为。
 */
export function verifyAuditChain(
  records: readonly AuditChainRecord[],
  expectedGenesisHash = GENESIS_AUDIT_HASH,
): AuditChainVerificationResult {
  let expectedPrevHash = expectedGenesisHash.toLowerCase();

  for (let idx = 0; idx < records.length; idx += 1) {
    const record = records[idx];
    if (!record) {
      continue;
    }

    if (!timingSafeEqualStrings(record.prevHash.toLowerCase(), expectedPrevHash)) {
      return {
        valid: false,
        checkedCount: idx + 1,
        brokenAtIndex: idx,
        ...(record.id !== undefined ? { brokenRecordId: record.id } : {}),
        reason: `第 ${idx} 条审计记录 prevHash 断链（疑似历史记录被删除、插入或重排）`,
      };
    }

    let recomputed: string;
    try {
      recomputed = computeAuditRecordHash({
        prevHash: record.prevHash,
        hospitalId: record.hospitalId,
        actorId: record.actorId,
        actionType: record.actionType,
        targetType: record.targetType,
        targetId: record.targetId,
        diffSummaryJson: record.diffSummaryJson,
        createdAt: record.createdAt,
      });
    } catch (err) {
      return {
        valid: false,
        checkedCount: idx + 1,
        brokenAtIndex: idx,
        ...(record.id !== undefined ? { brokenRecordId: record.id } : {}),
        reason: `第 ${idx} 条审计记录结构非法：${err instanceof Error ? err.message : String(err)}`,
      };
    }

    if (!timingSafeEqualStrings(recomputed, record.recordHash.toLowerCase())) {
      return {
        valid: false,
        checkedCount: idx + 1,
        brokenAtIndex: idx,
        ...(record.id !== undefined ? { brokenRecordId: record.id } : {}),
        reason: `第 ${idx} 条审计记录 recordHash 校验不匹配（疑似审计内容被篡改）`,
      };
    }

    expectedPrevHash = recomputed;
  }

  return {
    valid: true,
    checkedCount: records.length,
  };
}
