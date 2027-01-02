import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AsrSidecarManager } from '../../apps/desktop/src/main/asr/sidecar-manager.js';
import {
  OfflineLanDualScreenGateway,
  sanitizePatientStepPayload,
  type InformantSubmissionEvent,
} from '../../apps/desktop/src/main/dual-screen/lan-gateway.js';

describe('Phase 1 Offline ASR Sidecar Isolation & Local LAN Informant Gateway', () => {
  it('degrades gracefully when offline ASR model is missing and always requires clinician confirmation', async () => {
    const emptyAsrDir = mkdtempSync(path.join(os.tmpdir(), 'zhiheng-qa-asr-empty-'));
    const manager = new AsrSidecarManager(emptyAsrDir);

    try {
      const status = manager.getStatus();
      expect(status.available).toBe(false);
      expect(status.running).toBe(false);
      expect(status.fallbackMessage).toBeTruthy();

      // Transcribing without model MUST NOT crash and MUST require manual confirmation
      const emptyDraft = await manager.transcribeWavBase64(
        Buffer.from('RIFF0000WAVE').toString('base64'),
        1500,
      );
      expect(emptyDraft.text).toBe('');
      expect(emptyDraft.requiresClinicianConfirm).toBe(true);

      // Offline sample preview for AVLT/BNT/VFT always flags requiresClinicianConfirm=true
      const sample = manager.runOfflineSamplePreview('avlt');
      expect(sample.text.length).toBeGreaterThan(0);
      expect(sample.requiresClinicianConfirm).toBe(true);

      manager.stopSidecar();
      expect(manager.getStatus().running).toBe(false);
    } finally {
      manager.stopSidecar();
      rmSync(emptyAsrDir, { recursive: true, force: true });
    }
  });

  it('serves offline /informant web portal, delivers family submission to clinician, burns token, and strips patient leaks', async () => {
    const receivedSubmissions: InformantSubmissionEvent[] = [];
    const gateway = new OfflineLanDualScreenGateway(
      () => undefined,
      (ev) => receivedSubmissions.push(ev),
    );

    try {
      const visitId = '01960000-0000-7000-8800-000000000001';
      const started = await gateway.start(visitId);
      expect(started.pairCode).toMatch(/^\d{6}$/);
      expect(started.informantUrl).toContain('/informant');
      expect(started.qrDataUrl).toContain('data:image/png;base64,');

      // 1. Offline /informant HTML has clear privacy notice & zero forbidden words / innerHTML
      const origin = new URL(started.informantUrl).origin;
      const pageRes = await fetch(`${origin}/informant`);
      expect(pageRes.status).toBe(200);
      const html = await pageRes.text();
      expect(html).toContain('不会出现在老人的屏幕上');
      expect(html).not.toContain('痴呆');
      expect(html).not.toContain('innerHTML');

      // 2. Pair as informant with 6-digit code
      const pairRes = await fetch(`${origin}/lan/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pairCode: started.pairCode, role: 'informant' }),
      });
      expect(pairRes.status).toBe(200);
      const pairBody = (await pairRes.json()) as { token: string };
      expect(pairBody.token.length).toBeGreaterThan(16);

      // 3. Submit CDR informant observation -> clinician callback receives immediately
      const submitRes = await fetch(`${origin}/lan/informant-submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionToken: pairBody.token,
          scaleCode: 'cdr',
          answers: [
            {
              itemCode: 'cdr_inf_memory_note',
              answerStatus: 'answered',
              rawValue: '最近常忘记刚说过的话',
            },
          ],
        }),
      });
      expect(submitRes.status).toBe(200);
      expect(receivedSubmissions).toHaveLength(1);
      expect(receivedSubmissions[0]?.visitId).toBe(visitId);
      expect(receivedSubmissions[0]?.scaleCode).toBe('cdr');

      // 4. Reusing burned informant token MUST be rejected
      const replayRes = await fetch(`${origin}/lan/informant-submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionToken: pairBody.token,
          scaleCode: 'faq',
          answers: [{ itemCode: 'q1', answerStatus: 'answered', rawValue: 2 }],
        }),
      });
      expect(replayRes.status).toBeGreaterThanOrEqual(400);

      // 5. Patient payload sanitizer strips any extraneous/score/family keys
      const sanitized = sanitizePatientStepPayload({
        assessmentId: '01960000-0000-7000-8800-000000000002',
        scaleCode: 'bnt',
        itemCode: 'card_01',
        promptText: '请说出图中物品的名称',
        inputType: 'single_choice',
        stimulusAssetId: 'bnt-01',
        allowCanvasUndo: false,
        paused: false,
        ...({ totalScore: 28, informantNote: '机密家属记录' } as Record<string, unknown>),
      });
      const sanitizedStr = JSON.stringify(sanitized);
      expect(sanitizedStr).not.toContain('totalScore');
      expect(sanitizedStr).not.toContain('机密家属记录');
    } finally {
      await gateway.stop();
    }
  });
});
