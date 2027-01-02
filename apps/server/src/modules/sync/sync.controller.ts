import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ResolveConflictRequestSchema,
  SyncPullQuerySchema,
  SyncPushRequestSchema,
  type ResolveConflictRequest,
  type SyncPullQuery,
  type SyncPushRequest,
} from '@ad/shared-types';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedRequest, AuthenticatedUser } from '../../common/types.js';
import { SyncService } from './sync.service.js';

@ApiTags('离线同步与冲突裁决')
@ApiBearerAuth()
@Controller('sync')
export class SyncController {
  constructor(@Inject(SyncService) private readonly syncService: SyncService) {}

  @Post('push')
  @Roles('rater', 'reviewer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '离线 Outbox 批量幂等推送（≤100 条/批，单条隔离，并发冲突入裁决队列）' })
  async push(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(SyncPushRequestSchema)) dto: SyncPushRequest,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.syncService.push(user, dto, req.ip ?? null);
  }

  @Get('pull')
  @Roles('rater', 'reviewer', 'dept_head')
  @ApiOperation({ summary: '按本院单调同步游标 sync_seq 分页拉取增量变更与冲突状态' })
  async pull(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(SyncPullQuerySchema)) query: SyncPullQuery,
  ) {
    return this.syncService.pull(user, query);
  }

  @Get('conflicts')
  @Roles('rater', 'reviewer', 'dept_head')
  @ApiOperation({ summary: '获取本院并发冲突双版本快照清单' })
  async listConflicts(
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: 'open' | 'resolved',
  ) {
    return this.syncService.listConflicts(user, status);
  }

  @Post('conflicts/:id/resolve')
  @Roles('reviewer', 'dept_head')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '复核医师人工裁决并发冲突（keep_local / keep_server / manual_merge）' })
  async resolveConflict(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ResolveConflictRequestSchema)) dto: ResolveConflictRequest,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.syncService.resolveConflict(user, id, dto, req.ip ?? null);
  }
}
