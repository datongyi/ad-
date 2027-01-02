import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function readRepoFile(relativeFromThisFile: string): string {
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  return readFileSync(new URL(relativeFromThisFile, import.meta.url), 'utf8');
}

describe('Hospital Infrastructure, CI/CD & Security Baseline Validation', () => {
  it('verifies Docker Compose deploys PG 17, Redis 7, MinIO, Nginx 1.27, and NestJS API', () => {
    const compose = readRepoFile('../../infra/docker/docker-compose.yml');
    expect(compose).toContain('image: postgres:17-alpine');
    expect(compose).toContain('image: redis:7-alpine');
    expect(compose).toContain('image: minio/minio:');
    expect(compose).toContain('image: nginx:1.27-alpine');
    expect(compose).toContain('DB_DRIVER: pg');
    expect(compose).toContain('HOST: 0.0.0.0');
    expect(compose).toContain('JWT_ACCESS_SECRET:');
    expect(compose).toContain('PII_MASTER_KEY_BASE64:');
    expect(compose).toContain('DEPLOY_MODE: ${DEPLOY_MODE:-hospital}');
    expect(compose).toContain('/api/v1/health');
    expect(compose).toContain('archive_mode=on');
    expect(compose).toContain('MINIO_KMS_AUTO_ENCRYPTION');
    expect(compose).not.toContain('--demo');
  });

  it('verifies Dockerfile runs server as non-root user on Node 22 LTS', () => {
    const dockerfile = readRepoFile('../../infra/docker/Dockerfile.server');
    expect(dockerfile).toContain('FROM node:22-alpine');
    expect(dockerfile).toContain('USER adapp');
    expect(dockerfile).toContain('HEALTHCHECK');
    expect(dockerfile).toContain('pnpm install --prod --frozen-lockfile');
  });

  it('verifies Nginx enforces TLS 1.3/1.2 only, HSTS, CSP, WS dual-screen relay, and update feed', () => {
    const nginx = readRepoFile('../../infra/nginx/nginx.conf');
    expect(nginx).toContain('ssl_protocols TLSv1.3 TLSv1.2;');
    expect(nginx).not.toContain('TLSv1.0');
    expect(nginx).not.toContain('TLSv1.1');
    expect(nginx).toContain('Strict-Transport-Security');
    expect(nginx).toContain('Content-Security-Policy');
    expect(nginx).toContain('location ~ ^/ws/(hospital|dual-screen)$');
    expect(nginx).toContain('location /updates/');
    expect(nginx).toContain('location = /api/v1/metrics');
    expect(nginx).toContain('deny all;');
  });

  it('verifies Windows firewall script ONLY allows Domain/Private profiles and never Public', () => {
    const fwScript = readRepoFile('../../infra/windows/configure-firewall.ps1');
    expect(fwScript).toContain('profile=domain,private');
    expect(fwScript).not.toMatch(/profile=.*public/i);
    expect(fwScript).toContain('netsh advfirewall firewall add rule');
  });

  it('verifies backup and quarterly restore drill scripts enforce AES-256 encryption and 30m RTO', () => {
    const backup = readRepoFile('../../infra/scripts/backup-pg.sh');
    const drill = readRepoFile('../../infra/scripts/restore-drill.sh');
    expect(backup).toContain('openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000');
    expect(backup).toContain('sha256sum');
    expect(drill).toContain('postgres:17-alpine');
    expect(drill).toContain('pg_restore');
    expect(drill).toContain('ELAPSED > 1800');
  });

  it('verifies GitHub Actions CI & Release workflows cover lint, PG 17, Electron E2E, and Trivy', () => {
    const ci = readRepoFile('../../.github/workflows/ci.yml');
    const release = readRepoFile('../../.github/workflows/release.yml');
    const gitleaks = readRepoFile('../../.github/gitleaks.toml');
    expect(ci).toContain('postgres:17-alpine');
    expect(ci).toContain('pnpm lint');
    expect(ci).toContain('pnpm typecheck');
    expect(ci).toContain('gitleaks');
    expect(ci).toContain('playwright test --config tests/e2e/playwright.config.ts');
    expect(release).toContain('package:win');
    expect(release).toContain('trivy-action');
    expect(gitleaks).toContain('ad-plaintext-private-key-xml');
  });

  it('verifies Phase 1 ASR offline download script, .gitignore large-file guardrails, and electron-builder.yml', () => {
    const asrScript = readRepoFile('../../scripts/download-asr-model.ps1');
    const gitignore = readRepoFile('../../.gitignore');
    const builderYml = readRepoFile('../../apps/desktop/electron-builder.yml');
    const afterPack = readRepoFile('../../apps/desktop/resources/scripts/after-pack.cjs');

    expect(asrScript).toContain('apps\\desktop\\resources\\asr-bin');
    expect(asrScript).toContain('sensevoice');
    expect(asrScript).toContain('paraformer');
    expect(asrScript).toContain('LocalBinArchive');
    expect(asrScript).toContain('CheckOnly');

    expect(gitignore).toContain('*.exe');
    expect(gitignore).toContain('*.onnx');
    expect(gitignore).toContain('apps/desktop/release/');

    expect(builderYml).toContain('asarUnpack:');
    expect(builderYml).toContain('afterPack: resources/scripts/after-pack.cjs');
    expect(builderYml).toContain('extraResources:');
    expect(builderYml).toContain('resources/asr-bin');
    expect(builderYml).toContain('configure-firewall.ps1');
    expect(afterPack).toContain('better-sqlite3-multiple-ciphers');
    expect(afterPack).toContain('argon2');
  });
});
