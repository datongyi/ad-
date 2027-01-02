import { v7 as uuidv7 } from 'uuid';

/**
 * 生成全局有序 UUID v7（端云统一主键与同步幂等键）
 */
export function generateUuidV7(): string {
  return uuidv7();
}

/**
 * 返回标准 UTC ISO-8601 时间字符串
 */
export function nowIso(): string {
  return new Date().toISOString();
}
