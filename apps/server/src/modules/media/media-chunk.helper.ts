import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { sha256Hex } from '@ad/crypto';
import type { MediaType } from '@ad/shared-types';
import { v7 as uuidv7 } from 'uuid';
import { CACHE_ADAPTER, STORAGE_ADAPTER } from '../../common/constants.js';
import { DomainException } from '../../common/errors.js';
import type { CacheAdapter } from '../../infrastructure/cache/cache.interface.js';
import type { StorageAdapter } from '../../infrastructure/storage/storage.interface.js';

export interface MediaUploadSession {
  uploadId: string;
  mediaFileId: string;
  hospitalId: string;
  assessmentId: string;
  itemCode: string;
  mediaType: MediaType;
  fileSize: number;
  expectedSha256: string;
  totalChunks: number;
  storageKey: string;
  createdAt: string;
}

const UPLOAD_TTL_SECONDS = 3600; // 1 hour
export const DEFAULT_CHUNK_SIZE_BYTES = 1024 * 1024; // 1 MiB

@Injectable()
export class MediaChunkHelper {
  constructor(
    @Inject(CACHE_ADAPTER) private readonly cache: CacheAdapter,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter,
  ) {}

  async initSession(params: {
    mediaFileId?: string;
    hospitalId: string;
    assessmentId: string;
    itemCode: string;
    mediaType: MediaType;
    fileSize: number;
    expectedSha256: string;
    totalChunks: number;
  }): Promise<MediaUploadSession> {
    const uploadId = uuidv7();
    const mediaFileId = params.mediaFileId ?? uuidv7();
    const ext =
      params.mediaType === 'audio' ? 'bin' : params.mediaType === 'paper_photo' ? 'img' : 'json';
    const storageKey = `${params.hospitalId}/${params.assessmentId}/${mediaFileId}.${ext}`;

    const session: MediaUploadSession = {
      uploadId,
      mediaFileId,
      hospitalId: params.hospitalId,
      assessmentId: params.assessmentId,
      itemCode: params.itemCode,
      mediaType: params.mediaType,
      fileSize: params.fileSize,
      expectedSha256: params.expectedSha256.toLowerCase(),
      totalChunks: params.totalChunks,
      storageKey,
      createdAt: new Date().toISOString(),
    };

    await this.cache.set(`media:upload:${uploadId}`, JSON.stringify(session), UPLOAD_TTL_SECONDS);
    return session;
  }

  async getSession(uploadId: string, hospitalId: string): Promise<MediaUploadSession> {
    const raw = await this.cache.get(`media:upload:${uploadId}`);
    if (!raw) {
      throw new DomainException('NOT_FOUND', '分片上传会话不存在或已过期', HttpStatus.NOT_FOUND);
    }
    const session = JSON.parse(raw) as MediaUploadSession;
    if (session.hospitalId !== hospitalId) {
      throw new DomainException('FORBIDDEN', '无权操作他院上传会话', HttpStatus.FORBIDDEN);
    }
    return session;
  }

  async putChunk(
    uploadId: string,
    hospitalId: string,
    chunkIndex: number,
    data: Buffer,
  ): Promise<{ receivedBytes: number; chunkIndex: number }> {
    const session = await this.getSession(uploadId, hospitalId);
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= session.totalChunks) {
      throw new DomainException(
        'VALIDATION_ERROR',
        `分片序号越界：应在 0..${session.totalChunks - 1} 之间`,
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    const chunkKey = `chunks/${session.hospitalId}/${uploadId}/${chunkIndex}.part`;
    await this.storage.putObject(chunkKey, data, 'application/octet-stream');
    return { receivedBytes: data.length, chunkIndex };
  }

  async assembleAndVerify(
    uploadId: string,
    hospitalId: string,
    confirmSha256: string,
  ): Promise<{ session: MediaUploadSession; totalBytes: number; sha256: string }> {
    const session = await this.getSession(uploadId, hospitalId);
    const buffers: Buffer[] = [];

    for (let i = 0; i < session.totalChunks; i += 1) {
      const chunkKey = `chunks/${session.hospitalId}/${uploadId}/${i}.part`;
      const chunk = await this.storage.getObject(chunkKey);
      if (!chunk) {
        throw new DomainException(
          'VALIDATION_ERROR',
          `缺少第 ${i} 个分片，无法完成合并`,
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
      buffers.push(chunk);
    }

    const merged = Buffer.concat(buffers);
    const computedSha256 = sha256Hex(merged).toLowerCase();
    const expected = confirmSha256.toLowerCase();

    if (computedSha256 !== expected || computedSha256 !== session.expectedSha256) {
      throw new DomainException(
        'VALIDATION_ERROR',
        '文件合并后 SHA-256 完整性校验不匹配，拒绝入库',
        HttpStatus.UNPROCESSABLE_ENTITY,
        { expected: session.expectedSha256, computed: computedSha256 },
      );
    }

    await this.storage.putObject(session.storageKey, merged);

    // 清理临时分片与上传会话
    for (let i = 0; i < session.totalChunks; i += 1) {
      const chunkKey = `chunks/${session.hospitalId}/${uploadId}/${i}.part`;
      await this.storage.deleteObject(chunkKey);
    }
    await this.cache.del(`media:upload:${uploadId}`);

    return {
      session,
      totalBytes: merged.length,
      sha256: computedSha256,
    };
  }
}
