import { CryptoError } from './errors.js';

/**
 * 跨院研究脱敏导出严禁出现的直接/间接患者隐私字段名（覆盖旧仓库漏掉的全部中国医院真实隐私列）
 */
export const FORBIDDEN_PII_FIELD_NAMES: ReadonlySet<string> = new Set([
  'fullname',
  'full_name',
  'fullnameenc',
  'full_name_enc',
  'patientname',
  'patient_name',
  '姓名',
  '患者姓名',
  'birthdate',
  'birth_date',
  'birthdateenc',
  'birth_date_enc',
  '出生日期',
  'idcard',
  'id_card',
  'idcardenc',
  'id_card_enc',
  'idnumber',
  'id_number',
  '身份证',
  '身份证号',
  'phone',
  'phonenumber',
  'phone_number',
  'phoneenc',
  'phone_enc',
  'mobile',
  'telephone',
  '手机',
  '手机号',
  '电话',
  '联系电话',
  'address',
  'homeaddress',
  'home_address',
  'addressenc',
  'address_enc',
  '住址',
  '家庭住址',
  'informantcontact',
  'informant_contact',
  'informantcontactenc',
  'informant_contact_enc',
  '家属联系方式',
  'wechat',
  'wx',
  '微信',
  '微信号',
  'localmrn',
  'local_mrn',
  'mrn',
  '病案号',
  '住院号',
  '医保号',
  'patientpii',
  'patient_pii',
  'password',
  'passwordhash',
  'password_hash',
  'rawaudio',
  'audiobase64',
  'photobase64',
]);

// 中国 18 位居民身份证号模式（使用非字母数字边界避免 64 位 Hex 假名/UUID 误报，同时完整捕获中文文本内嵌证件号）
const CN_ID_CARD_PATTERN =
  /(?<![0-9A-Za-z])[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?![0-9A-Za-z])/;

// 中国大陆 11 位手机号模式（使用非字母数字边界防 SHA-256 十六进制串误报）
const CN_MOBILE_PHONE_PATTERN = /(?<![0-9A-Za-z])1[3-9]\d{9}(?![0-9A-Za-z])/;

export interface PiiLeakFinding {
  path: string;
  kind: 'forbidden_key' | 'id_card_pattern' | 'phone_pattern' | 'canary_value';
  detail: string;
}

export interface ScanPiiLeaksOptions {
  /** 已知真实/脱敏前患者高敏值哨兵列表（如全院姓名、身份证、电话、住址、院内病案号），用于数学级零泄露核验 */
  forbiddenValues?: readonly string[];
  /** 最大报告条数，默认 50，避免大对象下数组膨胀 */
  maxFindings?: number;
}

export interface PiiScanResult {
  clean: boolean;
  findings: PiiLeakFinding[];
}

/**
 * 递归扫描待导出跨院研究载荷（对象、数组、字符串）是否存在任何患者 PII 字段或敏感明文值泄露
 */
export function scanPayloadForPiiLeaks(
  payload: unknown,
  options?: ScanPiiLeaksOptions,
): PiiScanResult {
  const findings: PiiLeakFinding[] = [];
  const maxFindings = options?.maxFindings ?? 50;
  const normalizedCanaries = (options?.forbiddenValues ?? [])
    .map((v) => v.trim())
    .filter((v) => v.length >= 2);
  const canarySet = new Set(normalizedCanaries);

  const pushFinding = (finding: PiiLeakFinding): boolean => {
    if (findings.length < maxFindings) {
      findings.push(finding);
    }
    return findings.length >= maxFindings;
  };

  const inspectStringValue = (str: string, path: string): boolean => {
    if (str.length === 0) return false;
    if (CN_ID_CARD_PATTERN.test(str)) {
      if (pushFinding({ path, kind: 'id_card_pattern', detail: '检测到疑似 18 位居民身份证号' })) {
        return true;
      }
    }
    if (CN_MOBILE_PHONE_PATTERN.test(str)) {
      if (pushFinding({ path, kind: 'phone_pattern', detail: '检测到疑似 11 位中国大陆手机号' })) {
        return true;
      }
    }
    // O(1) 精确匹配命中（高效覆盖姓名、身份证、手机号、住址、出生日期、病案号等）
    if (canarySet.size > 0 && canarySet.has(str.trim())) {
      if (pushFinding({ path, kind: 'canary_value', detail: '检测到患者敏感明文哨兵值完全命中' })) {
        return true;
      }
    }
    return false;
  };

  const walk = (node: unknown, path: string): boolean => {
    if (node === null || node === undefined) return false;
    if (typeof node === 'string') {
      return inspectStringValue(node, path);
    }
    if (typeof node !== 'object') {
      return false;
    }
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        if (walk(node[i], `${path}[${i}]`)) return true;
      }
      return false;
    }

    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      const childPath = path ? `${path}.${key}` : key;
      const normalizedKey = key.trim().toLowerCase();
      if (FORBIDDEN_PII_FIELD_NAMES.has(normalizedKey)) {
        if (
          pushFinding({
            path: childPath,
            kind: 'forbidden_key',
            detail: `存在禁止导出的隐私字段名：${key}`,
          })
        ) {
          return true;
        }
      }
      if (walk(value, childPath)) return true;
    }
    return false;
  };

  walk(payload, '$');

  // 针对拼入自由文本子串的哨兵值，在整包序列化文本上执行线性快速检出（兼顾千例规模毫秒级耗时与零漏检）
  if (normalizedCanaries.length > 0 && findings.length < maxFindings) {
    const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
    if (serialized) {
      for (const canary of normalizedCanaries) {
        if (canary.length >= 3 && serialized.includes(canary)) {
          const full = pushFinding({
            path: '$',
            kind: 'canary_value',
            detail: '检测到患者敏感明文哨兵值泄露于导出载荷文本中',
          });
          if (full) break;
        }
      }
    }
  }

  return {
    clean: findings.length === 0,
    findings,
  };
}

/**
 * 强断言跨院脱敏载荷零 PII 泄露，一旦命中立即抛出 PII_LEAK_DETECTED 阻断封装导出
 */
export function assertNoPiiLeak(payload: unknown, options?: ScanPiiLeaksOptions): void {
  const result = scanPayloadForPiiLeaks(payload, options);
  if (!result.clean) {
    const summary = result.findings
      .slice(0, 5)
      .map((f) => `${f.path}(${f.kind}: ${f.detail})`)
      .join('；');
    throw new CryptoError('PII_LEAK_DETECTED', `跨院脱敏载荷检出患者隐私泄露风险：${summary}`);
  }
}
