import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  LoginRequestSchema,
  VerifyPasswordRequestSchema,
  type LoginRequest,
  type LoginResponse,
  type VerifyPasswordRequest,
  type VerifyPasswordResponse,
} from '@ad/shared-types';
import { APP_CONFIG, REFRESH_COOKIE_NAME } from '../../common/constants.js';
import { CurrentUser, Public, Roles } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedRequest, AuthenticatedUser } from '../../common/types.js';
import type { AppConfig } from '../../config/env.schema.js';
import { AuthService } from './auth.service.js';

@ApiTags('认证与权限')
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly authService: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '医护/管理员账号 Argon2id 口令登录（连续失败 5 次锁定 15 分钟）' })
  async login(
    @Body(new ZodValidationPipe(LoginRequestSchema)) dto: LoginRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const clientIp = req.ip ?? null;
    const issued = await this.authService.login(dto, clientIp);
    this.setRefreshCookie(res, issued.refreshToken);
    return issued.response;
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '使用 HttpOnly Refresh Cookie 轮换刷新访问令牌' })
  async refresh(
    @Req() req: Request,
    @Body() body: { refreshToken?: string } | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const cookies = req.cookies as Record<string, string | undefined> | undefined;
    const rawRefresh = cookies?.[REFRESH_COOKIE_NAME] ?? body?.refreshToken ?? '';
    const issued = await this.authService.refresh(rawRefresh);
    this.setRefreshCookie(res, issued.refreshToken);
    return issued.response;
  }

  @Post('logout')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '安全登出并将当前会话令牌加入吊销黑名单' })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ loggedOut: true }> {
    const cookies = req.cookies as Record<string, string | undefined> | undefined;
    const rawRefresh = cookies?.[REFRESH_COOKIE_NAME];
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
    return this.authService.logout(user, rawRefresh, req.ip ?? null);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取当前登录用户角色与所属院区信息' })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user);
  }

  @Post('verify-password')
  @ApiBearerAuth()
  @Roles('reviewer', 'dept_head', 'researcher', 'admin')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '复核签核、查阅高敏 PII 或跨院导出前二次输密认证' })
  async verifyPassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(VerifyPasswordRequestSchema)) dto: VerifyPasswordRequest,
    @Req() req: AuthenticatedRequest,
  ): Promise<VerifyPasswordResponse> {
    return this.authService.verifyPasswordForReauth(user, dto, req.ip ?? null);
  }

  private setRefreshCookie(res: Response, token: string): void {
    res.cookie(REFRESH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.nodeEnv === 'production',
      maxAge: this.config.jwt.refreshTtlSeconds * 1000,
      path: '/api/v1/auth',
    });
  }
}
