import { Client as MinioClient } from 'minio';
import type { StorageAdapter } from './storage.interface.js';

export interface MinioStorageConfig {
  endpoint: string;
  port: number;
  useSsl: boolean;
  accessKey: string;
  secretKey: string;
  bucket: string;
}

export class MinioStorageAdapter implements StorageAdapter {
  private readonly client: MinioClient;
  private readonly bucket: string;
  private bucketReady = false;

  constructor(config: MinioStorageConfig) {
    this.client = new MinioClient({
      endPoint: config.endpoint,
      port: config.port,
      useSSL: config.useSsl,
      accessKey: config.accessKey,
      secretKey: config.secretKey,
    });
    this.bucket = config.bucket;
  }

  private async ensureBucket(): Promise<void> {
    if (this.bucketReady) return;
    const exists = await this.client.bucketExists(this.bucket);
    if (!exists) {
      await this.client.makeBucket(this.bucket);
    }
    this.bucketReady = true;
  }

  async putObject(
    storageKey: string,
    data: Buffer,
    contentType = 'application/octet-stream',
  ): Promise<void> {
    await this.ensureBucket();
    await this.client.putObject(this.bucket, storageKey, data, data.length, {
      'Content-Type': contentType,
    });
  }

  async getObject(storageKey: string): Promise<Buffer | null> {
    try {
      await this.ensureBucket();
      const stream = await this.client.getObject(this.bucket, storageKey);
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    } catch {
      return null;
    }
  }

  async deleteObject(storageKey: string): Promise<void> {
    await this.ensureBucket();
    await this.client.removeObject(this.bucket, storageKey);
  }

  async healthCheck(): Promise<boolean> {
    try {
      await this.client.bucketExists(this.bucket);
      return true;
    } catch {
      return false;
    }
  }
}
