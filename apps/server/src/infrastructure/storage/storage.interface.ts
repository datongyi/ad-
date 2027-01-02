export interface StorageAdapter {
  putObject(storageKey: string, data: Buffer, contentType?: string): Promise<void>;
  getObject(storageKey: string): Promise<Buffer | null>;
  deleteObject(storageKey: string): Promise<void>;
  healthCheck(): Promise<boolean>;
}
