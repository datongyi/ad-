import { Module } from '@nestjs/common';
import { MediaChunkHelper } from './media-chunk.helper.js';
import { MediaController } from './media.controller.js';
import { MediaService } from './media.service.js';

@Module({
  controllers: [MediaController],
  providers: [MediaChunkHelper, MediaService],
  exports: [MediaService],
})
export class MediaModule {}
