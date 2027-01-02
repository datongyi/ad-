import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CompleteMediaUploadRequestSchema,
  InitMediaUploadRequestSchema,
  type CompleteMediaUploadRequest,
  type InitMediaUploadRequest,
} from '@ad/shared-types';
import { CurrentUser, RawResponse, Roles } from '../../common/decorators/auth.decorators.js';
import { DomainException } from '../../common/errors.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedRequest, AuthenticatedUser } from '../../common/types.js';
import { MediaService } from './media.service.js';

@ApiTags('多媒体附件分片续传')
@ApiBearerAuth()
@Controller('media')
export class MediaController {
  constructor(@Inject(MediaService) private readonly mediaService: MediaService) {}

  @Post('uploads/init')
  @Roles('rater', 'reviewer')
  @ApiOperation({ summary: '初始化录音/纸笔照片/笔迹 JSON 分片上传会话' })
  async initUpload(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(InitMediaUploadRequestSchema)) dto: InitMediaUploadRequest,
  ) {
    return this.mediaService.initUpload(user, dto);
  }

  @Put('uploads/:uploadId/chunks/:index')
  @Roles('rater', 'reviewer')
  @ApiOperation({ summary: '上传单个二进制或 Base64 分片' })
  async uploadChunk(
    @CurrentUser() user: AuthenticatedUser,
    @Param('uploadId') uploadId: string,
    @Param('index') indexStr: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const chunkIndex = Number.parseInt(indexStr, 10);
    let data: Buffer;
    if (Buffer.isBuffer(req.body)) {
      data = req.body;
    } else if (
      typeof req.body === 'object' &&
      req.body !== null &&
      'chunkBase64' in req.body &&
      typeof (req.body as { chunkBase64?: unknown }).chunkBase64 === 'string'
    ) {
      data = Buffer.from((req.body as { chunkBase64: string }).chunkBase64, 'base64');
    } else {
      throw new DomainException(
        'VALIDATION_ERROR',
        '请以 application/octet-stream 二进制或 { chunkBase64 } 提交分片数据',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    return this.mediaService.uploadChunk(user, uploadId, chunkIndex, data);
  }

  @Post('uploads/:uploadId/complete')
  @Roles('rater', 'reviewer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '合并分片、核验 SHA-256 并回写 media_files' })
  async completeUpload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('uploadId') uploadId: string,
    @Body(new ZodValidationPipe(CompleteMediaUploadRequestSchema)) dto: CompleteMediaUploadRequest,
  ) {
    return this.mediaService.completeUpload(user, uploadId, dto);
  }

  @Get(':id/content')
  @Roles('rater', 'reviewer', 'dept_head')
  @RawResponse()
  @ApiOperation({ summary: '下载本院加密多媒体附件内容（物理禁止研究员访问原始音视频照片）' })
  async downloadMedia(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Res() res: Response,
  ): Promise<void> {
    const { buffer, mediaFile } = await this.mediaService.downloadMediaContent(user, id);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('X-Content-Sha256', mediaFile.sha256);
    res.send(buffer);
  }
}
