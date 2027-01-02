import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import {
  DualScreenWsEventSchema,
  type DualScreenRole,
  type DualScreenWsEvent,
  type HospitalWsEvent,
} from '@ad/shared-types';
import { APP_CONFIG, CACHE_ADAPTER } from '../../common/constants.js';
import type { JwtAccessPayload } from '../../common/types.js';
import type { AppConfig } from '../../config/env.schema.js';
import type { CacheAdapter } from '../cache/cache.interface.js';

interface DualScreenSocketMeta {
  sessionId: string;
  hospitalId: string;
  visitId: string;
  role: DualScreenRole | 'clinician';
}

export interface DualScreenTokenRecord {
  sessionId: string;
  hospitalId: string;
  visitId: string;
  assessmentId?: string;
  role: DualScreenRole;
  allowedScaleCodes?: string[];
  expiresAt: string;
}

/**
 * 双通道 WebSocket 实时网关（基于原生 ws noServer 挂载到同一 HTTP 端口）：
 * 1. /ws/hospital —— 院内业务协同（握手校验 JWT 并加入 hospital:<hospitalId> 房间）
 * 2. /ws/dual-screen —— 院内联网诊室双屏中继（握手校验短效会话令牌或医生 JWT，强制过滤患者敏感字段）
 */
@Injectable()
export class RealtimeService implements OnApplicationShutdown {
  private readonly hospitalWss = new WebSocketServer({ noServer: true });
  private readonly dualScreenWss = new WebSocketServer({ noServer: true });
  private readonly hospitalRooms = new Map<string, Set<WebSocket>>();
  private readonly dualScreenRooms = new Map<string, Map<WebSocket, DualScreenSocketMeta>>();
  private attachedServer?: HttpServer;

  constructor(
    @Inject(JwtService) private readonly jwtService: JwtService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CACHE_ADAPTER) private readonly cache: CacheAdapter,
  ) {}

  attachToServer(server: HttpServer): void {
    if (this.attachedServer === server) return;
    this.attachedServer = server;
    server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      void this.handleUpgrade(request, socket, head);
    });
  }

  private async handleUpgrade(
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): Promise<void> {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');

    if (url.pathname === '/ws/hospital') {
      const token = this.extractBearerOrQueryToken(request, url);
      if (!token) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      try {
        const payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
          secret: this.config.jwt.accessSecret,
        });
        const revoked = await this.cache.get(`jwt:revoked:${payload.jti}`);
        if (payload.type !== 'access' || revoked) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }
        this.hospitalWss.handleUpgrade(request, socket, head, (ws) => {
          this.registerHospitalSocket(payload.hid, ws);
        });
      } catch {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
      }
      return;
    }

    if (url.pathname === '/ws/dual-screen') {
      const sessionToken = url.searchParams.get('sessionToken');
      const sessionId = url.searchParams.get('sessionId');
      const jwtToken = this.extractBearerOrQueryToken(request, url);

      if (sessionToken) {
        const raw = await this.cache.get(`dual_screen:token:${sessionToken}`);
        if (!raw) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }
        const record = JSON.parse(raw) as DualScreenTokenRecord;
        this.dualScreenWss.handleUpgrade(request, socket, head, (ws) => {
          this.registerDualScreenSocket(ws, {
            sessionId: record.sessionId,
            hospitalId: record.hospitalId,
            visitId: record.visitId,
            role: record.role,
          });
        });
        return;
      }

      if (jwtToken && sessionId) {
        try {
          const payload = await this.jwtService.verifyAsync<JwtAccessPayload>(jwtToken, {
            secret: this.config.jwt.accessSecret,
          });
          const rawSession = await this.cache.get(`dual_screen:session:${sessionId}`);
          if (!rawSession) {
            socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
            socket.destroy();
            return;
          }
          const session = JSON.parse(rawSession) as DualScreenTokenRecord;
          if (session.hospitalId !== payload.hid) {
            socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
            socket.destroy();
            return;
          }
          this.dualScreenWss.handleUpgrade(request, socket, head, (ws) => {
            this.registerDualScreenSocket(ws, {
              sessionId: session.sessionId,
              hospitalId: session.hospitalId,
              visitId: session.visitId,
              role: 'clinician',
            });
          });
          return;
        } catch {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }
      }

      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    socket.destroy();
  }

  private extractBearerOrQueryToken(request: IncomingMessage, url: URL): string | null {
    const auth = request.headers.authorization;
    if (auth && auth.startsWith('Bearer ')) {
      return auth.slice('Bearer '.length).trim();
    }
    return url.searchParams.get('token');
  }

  private registerHospitalSocket(hospitalId: string, ws: WebSocket): void {
    let room = this.hospitalRooms.get(hospitalId);
    if (!room) {
      room = new Set();
      this.hospitalRooms.set(hospitalId, room);
    }
    room.add(ws);
    ws.on('close', () => {
      room.delete(ws);
      if (room.size === 0) {
        this.hospitalRooms.delete(hospitalId);
      }
    });
  }

  private registerDualScreenSocket(ws: WebSocket, meta: DualScreenSocketMeta): void {
    let room = this.dualScreenRooms.get(meta.sessionId);
    if (!room) {
      room = new Map();
      this.dualScreenRooms.set(meta.sessionId, room);
    }
    room.set(ws, meta);

    ws.on('message', (rawData) => {
      try {
        const parsed = DualScreenWsEventSchema.safeParse(JSON.parse(rawData.toString('utf8')));
        if (!parsed.success) return;
        this.routeDualScreenEvent(meta, parsed.data);
      } catch {
        // 忽略非法 JSON 帧
      }
    });

    ws.on('close', () => {
      room.delete(ws);
      if (room.size === 0) {
        this.dualScreenRooms.delete(meta.sessionId);
      }
    });
  }

  /**
   * 信息防火墙：
   * - 医护下发的 pushStep / pause 只路由至 patient/informant 端，且经 DualScreenStepPayloadSchema 白名单裁剪，不含分值与参考答案；
   * - 患者/家属回传的答卷与手写笔迹仅路由至 clinician 端，绝不互传或向患者泄露家属填写内容。
   */
  private routeDualScreenEvent(sender: DualScreenSocketMeta, event: DualScreenWsEvent): void {
    const room = this.dualScreenRooms.get(sender.sessionId);
    if (!room) return;

    const serialized = JSON.stringify(event);
    for (const [peer, peerMeta] of room.entries()) {
      if (peer.readyState !== WebSocket.OPEN) continue;

      if (sender.role === 'clinician' && peerMeta.role !== 'clinician') {
        if (event.type === 'dualScreen.pushStep' || event.type === 'dualScreen.pause') {
          peer.send(serialized);
        }
      } else if (sender.role !== 'clinician' && peerMeta.role === 'clinician') {
        if (
          event.type === 'dualScreen.patientAnswer' ||
          event.type === 'dualScreen.strokeComplete'
        ) {
          peer.send(serialized);
        }
      }
    }
  }

  emitHospitalEvent(event: HospitalWsEvent): void {
    const room = this.hospitalRooms.get(event.hospitalId);
    if (!room || room.size === 0) return;
    const serialized = JSON.stringify(event);
    for (const ws of room) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  }

  /**
   * 仅向同一双屏会话的医护端连接定向发送实时事件（绝不发送给患者端连接）
   */
  emitDualScreenClinicianEvent(sessionId: string, event: Record<string, unknown>): void {
    const room = this.dualScreenRooms.get(sessionId);
    if (!room || room.size === 0) return;
    const serialized = JSON.stringify(event);
    for (const [peer, peerMeta] of room.entries()) {
      if (peerMeta.role === 'clinician' && peer.readyState === WebSocket.OPEN) {
        peer.send(serialized);
      }
    }
  }

  closeDualScreenSession(sessionId: string): void {
    const room = this.dualScreenRooms.get(sessionId);
    if (!room) return;
    for (const ws of room.keys()) {
      ws.close(1000, 'Session closed');
    }
    this.dualScreenRooms.delete(sessionId);
  }

  async onApplicationShutdown(): Promise<void> {
    for (const room of this.hospitalRooms.values()) {
      for (const ws of room) ws.close();
    }
    this.hospitalRooms.clear();
    for (const room of this.dualScreenRooms.values()) {
      for (const ws of room.keys()) ws.close();
    }
    this.dualScreenRooms.clear();
    this.hospitalWss.close();
    this.dualScreenWss.close();
  }
}
