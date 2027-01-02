import type { Request } from 'express';
import type { RoleCode } from '@ad/shared-types';

export interface AuthenticatedUser {
  userId: string;
  hospitalId: string;
  hospitalCode: string;
  username: string;
  displayName: string;
  roleCode: RoleCode;
  jti: string;
  deviceId: string;
}

export interface JwtAccessPayload {
  sub: string;
  hid: string;
  hcode: string;
  uname: string;
  dname: string;
  role: RoleCode;
  jti: string;
  did: string;
  type: 'access';
}

export interface JwtRefreshPayload {
  sub: string;
  hid: string;
  jti: string;
  did: string;
  type: 'refresh';
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  requestId?: string;
  scopedHospitalId?: string;
}
