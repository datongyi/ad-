import crypto from 'node:crypto';
import { CryptoError } from './errors.js';
import { timingSafeEqualStrings } from './utils.js';

export const MIN_PROJECT_SALT_BYTES = 16;

function normalizeProjectSalt(projectSalt: string | Buffer | Uint8Array): Buffer {
  const buf =
    typeof projectSalt === 'string'
      ? Buffer.from(projectSalt.trim(), 'utf8')
      : Buffer.from(projectSalt);

  if (buf.byteLength < MIN_PROJECT_SALT_BYTES) {
    throw new CryptoError(
      'INVALID_SALT',
      `项目假名盐值长度不得少于 ${MIN_PROJECT_SALT_BYTES} 字节，防止离线字典撞库反推`,
    );
  }
  return buf;
}

/**
 * 生成 256-bit 高熵项目专属假名盐值（64 位 Hex）
 */
export function generateProjectSaltHex(): string {
  return crypto.randomBytes(32).toString('hex');
}

export interface ResearchCodeParams {
  projectSalt: string | Buffer | Uint8Array;
  hospitalId: string;
  localMrn: string;
}

/**
 * 计算不可逆跨院研究假名：
 * research_code = HMAC-SHA256(project_salt, `${hospitalId}:${localMrn}`)（完整 64 位小写十六进制）
 */
export function generateResearchCode(params: ResearchCodeParams): string {
  const hospitalId = params.hospitalId.trim();
  const localMrn = params.localMrn.trim();
  if (!hospitalId || !localMrn) {
    throw new CryptoError('INVALID_SALT', 'hospitalId 与 localMrn 均不能为空');
  }
  const saltBuf = normalizeProjectSalt(params.projectSalt);
  return crypto
    .createHmac('sha256', saltBuf)
    .update(`${hospitalId}:${localMrn}`, 'utf8')
    .digest('hex');
}

/**
 * 常量时间核验研究假名是否匹配指定医院与院内病案号
 */
export function verifyResearchCode(
  params: ResearchCodeParams & { expectedResearchCode: string },
): boolean {
  const computed = generateResearchCode(params);
  return timingSafeEqualStrings(computed, params.expectedResearchCode.toLowerCase());
}
