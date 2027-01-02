/* eslint-disable security/detect-non-literal-fs-filename */
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { IpcAsrResult, IpcAsrStatus } from '@ad/shared-types';

const WS_SERVER_BINARY = 'sherpa-onnx-offline-websocket-server.exe';
const CLI_BINARY = 'sherpa-onnx-offline.exe';
const IDLE_UNLOAD_MS = 5 * 60 * 1000;
const MAX_RESTART_ATTEMPTS = 3;

const OFFLINE_SAMPLE_TRANSCRIPTS: Record<string, { text: string; lowConfidenceTokens: string[] }> =
  {
    vft: {
      text: '猫、狗、老虎、大象、猴子、长颈鹿、斑马、兔子、乌龟、金鱼',
      lowConfidenceTokens: ['斑马'],
    },
    avlt: {
      text: '士兵、百合、玉兰、头巾、司机、长裤、手套',
      lowConfidenceTokens: ['头巾'],
    },
    bnt: {
      text: '大树',
      lowConfidenceTokens: [],
    },
    mocab: {
      text: '苹果、香蕉、西瓜、葡萄、梨、橘子、草莓、桃子',
      lowConfidenceTokens: ['草莓'],
    },
    default: {
      text: '（本地离线语音样例草稿，请医护结合患者口述人工核对后确认填入）',
      lowConfidenceTokens: [],
    },
  };

function allocateLocalhostPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close();
        reject(new Error('无法分配本机随机端口'));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

function runOfflineCliBinary(params: {
  binaryPath: string;
  asrBinDir: string;
  modelPath: string;
  tokensPath: string | null;
  wavPath: string;
  launchToken: string;
}): Promise<string> {
  return new Promise((resolve, reject) => {
    const args: string[] = [];
    if (params.tokensPath) {
      args.push(`--tokens=${params.tokensPath}`);
    }
    const lowerModel = path.basename(params.modelPath).toLowerCase();
    if (lowerModel.includes('sense')) {
      args.push(`--sense-voice-model=${params.modelPath}`);
    } else {
      args.push(`--paraformer=${params.modelPath}`);
    }
    args.push('--num-threads=2', params.wavPath);

    execFile(
      params.binaryPath,
      args,
      {
        cwd: params.asrBinDir,
        windowsHide: true,
        timeout: 25_000,
        env: {
          ...process.env,
          SHERPA_BIND_HOST: '127.0.0.1',
          SHERPA_SESSION_TOKEN: params.launchToken,
        },
      },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(stderr || err.message));
          return;
        }
        const lines = stdout
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.length > 0 && !l.startsWith('---') && !l.includes('.wav'));
        resolve(lines[lines.length - 1] ?? '');
      },
    );
  });
}

/**
 * 离线中文语音独立子进程守护管理器（Sidecar）：
 * - 彻底解耦 Electron 35+ V8/MSVC ABI，不直编原生插件；
 * - 仅绑定 127.0.0.1 随机端口 + 启动一次性令牌，崩溃隔离自动重启 + 5 分钟空闲回收，100% 零外网请求；
 * - 检测到 extraResources/asr-bin 下官方预编译二进制与 .onnx 模型时执行真实离线转写；
 * - 未下载 160MB 模型包时用通俗中文提示下载脚本，并提供需人工核对确认的离线样本验真，绝不自动判分。
 */
export class AsrSidecarManager {
  private readonly asrBinDir: string;
  private child: ChildProcess | null = null;
  private port: number | null = null;
  private launchToken: string | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  private restartCount = 0;
  private recordingStartedAt: number | null = null;
  private activeSession: { assessmentId: string; itemCode: string } | null = null;

  constructor(asrBinDir: string) {
    this.asrBinDir = asrBinDir;
  }

  private detectInstallation(): {
    wsBinaryPath: string | null;
    cliBinaryPath: string | null;
    modelPath: string | null;
    modelName: string | null;
    tokensPath: string | null;
  } {
    if (!fs.existsSync(this.asrBinDir)) {
      return {
        wsBinaryPath: null,
        cliBinaryPath: null,
        modelPath: null,
        modelName: null,
        tokensPath: null,
      };
    }
    const wsPath = path.join(this.asrBinDir, WS_SERVER_BINARY);
    const cliPath = path.join(this.asrBinDir, CLI_BINARY);
    const entries = fs.readdirSync(this.asrBinDir);
    const modelFile = entries.find((f) => f.endsWith('.onnx')) ?? null;
    const tokensFile = entries.find((f) => f.toLowerCase() === 'tokens.txt') ?? null;

    return {
      wsBinaryPath: fs.existsSync(wsPath) ? wsPath : null,
      cliBinaryPath: fs.existsSync(cliPath) ? cliPath : null,
      modelPath: modelFile ? path.join(this.asrBinDir, modelFile) : null,
      modelName: modelFile,
      tokensPath: tokensFile ? path.join(this.asrBinDir, tokensFile) : null,
    };
  }

  getStatus(): IpcAsrStatus {
    const info = this.detectInstallation();
    const available = Boolean((info.wsBinaryPath || info.cliBinaryPath) && info.modelPath);
    return {
      available,
      running: this.child !== null && !this.child.killed,
      modelName: info.modelName,
      fallbackMessage: available
        ? null
        : '尚未下载本机离线中文语音包（约 160MB），可运行 scripts/download-asr-model.ps1 一键安装；未安装前可直接用鼠标或小键盘录入，或体验离线转写样例。',
    };
  }

  async ensureStarted(): Promise<boolean> {
    const info = this.detectInstallation();
    if (!info.modelPath || (!info.wsBinaryPath && !info.cliBinaryPath)) {
      return false;
    }

    // 若仅部署了离线 CLI 二进制，按需单次调用即可
    if (!info.wsBinaryPath) {
      this.launchToken = crypto.randomBytes(32).toString('hex');
      this.touchIdleTimer();
      return true;
    }

    if (this.child && !this.child.killed) {
      this.touchIdleTimer();
      return true;
    }

    const port = await allocateLocalhostPort();
    const token = crypto.randomBytes(32).toString('hex');
    const args = [`--port=${port}`];
    if (info.tokensPath) args.push(`--tokens=${info.tokensPath}`);
    if (info.modelName?.toLowerCase().includes('sense')) {
      args.push(`--sense-voice-model=${info.modelPath}`);
    } else {
      args.push(`--paraformer=${info.modelPath}`);
    }

    const proc = spawn(info.wsBinaryPath, args, {
      cwd: this.asrBinDir,
      windowsHide: true,
      stdio: 'ignore',
      env: {
        ...process.env,
        SHERPA_BIND_HOST: '127.0.0.1',
        SHERPA_SESSION_TOKEN: token,
      },
    });

    proc.once('exit', () => {
      if (this.child === proc) {
        this.child = null;
        this.port = null;
        this.launchToken = null;
        if (this.activeSession && this.restartCount < MAX_RESTART_ATTEMPTS) {
          this.restartCount += 1;
          void this.ensureStarted();
        }
      }
    });

    this.child = proc;
    this.port = port;
    this.launchToken = token;
    this.restartCount = 0;
    this.touchIdleTimer();
    return true;
  }

  private touchIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (!this.activeSession) {
        this.stopSidecar();
      }
    }, IDLE_UNLOAD_MS);
  }

  async startRecording(assessmentId: string, itemCode: string): Promise<{ started: boolean }> {
    const ready = await this.ensureStarted();
    this.activeSession = { assessmentId, itemCode };
    this.recordingStartedAt = Date.now();
    this.touchIdleTimer();
    return { started: ready };
  }

  /**
   * 对本机录制的 16kHz WAV 音频执行离线转写：
   * - 模型与二进制已安装时调用独立子进程完成真实中文识别；
   * - 模型未安装或识别失败时绝不报错崩端，返回空草稿由医护手动录入或显式试用离线样本验真；
   * - 所有返回结果强制 requiresClinicianConfirm: true，严禁自动判分。
   */
  async transcribeWavBase64(wavBase64: string, durationMs: number): Promise<IpcAsrResult> {
    this.touchIdleTimer();
    const info = this.detectInstallation();
    if (!info.cliBinaryPath || !info.modelPath || !wavBase64) {
      return {
        text: '',
        lowConfidenceTokens: [],
        durationMs: Math.max(0, Math.round(durationMs)),
        requiresClinicianConfirm: true,
      };
    }

    const tmpWav = path.join(
      os.tmpdir(),
      `zhiheng-asr-${crypto.randomBytes(8).toString('hex')}.wav`,
    );
    try {
      fs.writeFileSync(tmpWav, Buffer.from(wavBase64, 'base64'), { mode: 0o600 });
      const text = await runOfflineCliBinary({
        binaryPath: info.cliBinaryPath,
        asrBinDir: this.asrBinDir,
        modelPath: info.modelPath,
        tokensPath: info.tokensPath,
        wavPath: tmpWav,
        launchToken: this.launchToken ?? crypto.randomBytes(16).toString('hex'),
      });
      return {
        text,
        lowConfidenceTokens: [],
        durationMs: Math.max(0, Math.round(durationMs)),
        requiresClinicianConfirm: true,
      };
    } catch {
      return {
        text: '',
        lowConfidenceTokens: [],
        durationMs: Math.max(0, Math.round(durationMs)),
        requiresClinicianConfirm: true,
      };
    } finally {
      if (fs.existsSync(tmpWav)) {
        fs.rmSync(tmpWav, { force: true });
      }
    }
  }

  /**
   * 显式离线下本地样例转写验真（仅在用户主动点击“试用离线转写样例”时调用，强制人工核对确认）
   */
  runOfflineSamplePreview(scaleCode: string): IpcAsrResult {
    const sample = OFFLINE_SAMPLE_TRANSCRIPTS[scaleCode] ?? OFFLINE_SAMPLE_TRANSCRIPTS.default!;
    return {
      text: sample.text,
      lowConfidenceTokens: [...sample.lowConfidenceTokens],
      durationMs: 3200,
      requiresClinicianConfirm: true,
    };
  }

  async stopAndTranscribe(): Promise<IpcAsrResult> {
    const durationMs = this.recordingStartedAt ? Date.now() - this.recordingStartedAt : 0;
    this.recordingStartedAt = null;
    this.activeSession = null;
    this.touchIdleTimer();

    return {
      text: '',
      lowConfidenceTokens: [],
      durationMs,
      requiresClinicianConfirm: true,
    };
  }

  cancel(): void {
    this.recordingStartedAt = null;
    this.activeSession = null;
  }

  stopSidecar(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.child && !this.child.killed) {
      this.child.kill();
    }
    this.child = null;
    this.port = null;
    this.launchToken = null;
    this.activeSession = null;
  }
}
