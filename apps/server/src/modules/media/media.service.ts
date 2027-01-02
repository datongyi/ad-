import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { SyncMapper, nowIso } from '@ad/db';
import { assessments, mediaFiles } from '@ad/db/pg';
import type {
  CompleteMediaUploadRequest,
  InitMediaUploadRequest,
  InitMediaUploadResponse,
  MediaFile,
} from '@ad/shared-types';
import { STORAGE_ADAPTER } from '../../common/constants.js';
import { DomainException } from '../../common/errors.js';
import type { AuthenticatedUser } from '../../common/types.js';
import { DatabaseService } from '../../infrastructure/database/database.service.js';
import type { StorageAdapter } from '../../infrastructure/storage/storage.interface.js';
import { DEFAULT_CHUNK_SIZE_BYTES, MediaChunkHelper } from './media-chunk.helper.js';

@Injectable()
export class MediaService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(MediaChunkHelper) private readonly chunkHelper: MediaChunkHelper,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter,
  ) {}

  async initUpload(
    user: AuthenticatedUser,
    dto: InitMediaUploadRequest,
  ): Promise<InitMediaUploadResponse> {
    const session = await this.chunkHelper.initSession({
      mediaFileId: dto.id,
      hospitalId: user.hospitalId,
      assessmentId: dto.assessmentId,
      itemCode: dto.itemCode,
      mediaType: dto.mediaType,
      fileSize: dto.fileSize,
      expectedSha256: dto.sha256,
      totalChunks: dto.totalChunks,
    });

    await this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const aRows = await tx
        .select({ id: assessments.id })
        .from(assessments)
        .where(
          and(eq(assessments.hospitalId, user.hospitalId), eq(assessments.id, dto.assessmentId)),
        )
        .limit(1);
      if (!aRows[0]) {
        throw new DomainException('NOT_FOUND', '附件所属评估记录不存在', HttpStatus.NOT_FOUND);
      }

      await tx
        .insert(mediaFiles)
        .values({
          id: session.mediaFileId,
          hospitalId: user.hospitalId,
          assessmentId: dto.assessmentId,
          itemCode: dto.itemCode,
          mediaType: dto.mediaType,
          storageKey: session.storageKey,
          fileSize: dto.fileSize,
          sha256: session.expectedSha256,
          uploadStatus: 'uploading',
          createdAt: nowIso(),
        })
        .onConflictDoUpdate({
          target: mediaFiles.id,
          set: {
            storageKey: session.storageKey,
            fileSize: dto.fileSize,
            sha256: session.expectedSha256,
            uploadStatus: 'uploading',
          },
        });
    });

    return {
      uploadId: session.uploadId,
      mediaFileId: session.mediaFileId,
      chunkSizeBytes: DEFAULT_CHUNK_SIZE_BYTES,
    };
  }

  async uploadChunk(
    user: AuthenticatedUser,
    uploadId: string,
    chunkIndex: number,
    chunkBuffer: Buffer,
  ): Promise<{ receivedBytes: number; chunkIndex: number }> {
    return this.chunkHelper.putChunk(uploadId, user.hospitalId, chunkIndex, chunkBuffer);
  }

  async completeUpload(
    user: AuthenticatedUser,
    uploadId: string,
    dto: CompleteMediaUploadRequest,
  ): Promise<MediaFile> {
    const assembled = await this.chunkHelper.assembleAndVerify(
      uploadId,
      user.hospitalId,
      dto.sha256,
    );

    return this.database.withHospitalTx(user.hospitalId, async (tx) => {
      await tx
        .update(mediaFiles)
        .set({
          fileSize: assembled.totalBytes,
          sha256: assembled.sha256,
          uploadStatus: 'uploaded',
        })
        .where(
          and(
            eq(mediaFiles.hospitalId, user.hospitalId),
            eq(mediaFiles.id, assembled.session.mediaFileId),
          ),
        );

      const rows = await tx
        .select()
        .from(mediaFiles)
        .where(
          and(
            eq(mediaFiles.hospitalId, user.hospitalId),
            eq(mediaFiles.id, assembled.session.mediaFileId),
          ),
        )
        .limit(1);
      if (!rows[0]) {
        throw new DomainException('NOT_FOUND', '媒体元数据记录丢失', HttpStatus.NOT_FOUND);
      }
      const domain = SyncMapper.mediaFileToDomain(rows[0] as unknown as Record<string, unknown>);

      await this.database.recordSyncReceipt(tx, {
        hospitalId: user.hospitalId,
        entityType: 'media_file',
        entityId: domain.id,
        assessmentId: domain.assessmentId,
        itemCode: domain.itemCode,
        baseVersion: 1,
        payload: domain as unknown as Record<string, unknown>,
      });

      return domain;
    });
  }

  async downloadMediaContent(
    user: AuthenticatedUser,
    mediaFileId: string,
  ): Promise<{ buffer: Buffer; mediaFile: MediaFile }> {
    const mediaFile = await this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const rows = await tx
        .select()
        .from(mediaFiles)
        .where(and(eq(mediaFiles.hospitalId, user.hospitalId), eq(mediaFiles.id, mediaFileId)))
        .limit(1);
      if (!rows[0]) {
        throw new DomainException('NOT_FOUND', '多媒体附件不存在', HttpStatus.NOT_FOUND);
      }
      return SyncMapper.mediaFileToDomain(rows[0] as unknown as Record<string, unknown>);
    });

    const buffer = await this.storage.getObject(mediaFile.storageKey);
    if (!buffer) {
      throw new DomainException('NOT_FOUND', '对象存储中未找到对应附件文件', HttpStatus.NOT_FOUND);
    }
    return { buffer, mediaFile };
  }
}
