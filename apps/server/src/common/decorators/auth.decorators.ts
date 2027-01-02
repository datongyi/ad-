import { SetMetadata, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { RoleCode } from '@ad/shared-types';
import {
  ALLOW_CROSS_HOSPITAL_KEY,
  PUBLIC_METADATA_KEY,
  RAW_RESPONSE_METADATA_KEY,
  ROLES_METADATA_KEY,
} from '../constants.js';
import type { AuthenticatedRequest, AuthenticatedUser } from '../types.js';

export const Public = () => SetMetadata(PUBLIC_METADATA_KEY, true);

export const Roles = (...roles: RoleCode[]) => SetMetadata(ROLES_METADATA_KEY, roles);

export const RawResponse = () => SetMetadata(RAW_RESPONSE_METADATA_KEY, true);

export const AllowCrossHospital = () => SetMetadata(ALLOW_CROSS_HOSPITAL_KEY, true);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) {
      throw new Error('CurrentUser decorator invoked without authenticated user');
    }
    return request.user;
  },
);
