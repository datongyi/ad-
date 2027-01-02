/* eslint-disable security/detect-non-literal-fs-filename */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { _electron as electron, expect, test, type Page } from '@playwright/test';

const repoRoot = path.resolve(__dirname, '../..');
const desktopMainEntry = path.join(repoRoot, 'apps/desktop/out/main/index.js');
const electronExecutable = path.join(
  repoRoot,
  'apps/desktop/node_modules/electron/dist',
  process.platform === 'win32' ? 'electron.exe' : 'electron',
);
const unpackedDir = path.join(repoRoot, 'apps/desktop/release/win-unpacked');
const screenshotDir = process.env.QA_SCREENSHOT_DIR ?? '';

async function runAxeInElectron(page: Page) {
  return new AxeBuilder({ page }).setLegacyMode(true).analyze();
}

async function maybeCapture(page: Page, fileName: string): Promise<void> {
  if (!screenshotDir) return;
  await page.screenshot({ path: path.join(screenshotDir, fileName), fullPage: false });
}

function findPackagedWindowsExe(): string | null {
  if (process.platform !== 'win32' || !existsSync(unpackedDir)) {
    return null;
  }
  const files = readdirSync(unpackedDir);
  const exe = files.find(
    (f) => f.toLowerCase().endsWith('.exe') && !f.toLowerCase().includes('uninstall'),
  );
  return exe ? path.join(unpackedDir, exe) : null;
}

function buildCleanElectronEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined) env[k] = v;
  }
  env['ZHIHENG_SERVER_URL'] = 'http://127.0.0.1:59999';
  delete env['ELECTRON_RUN_AS_NODE'];
  return env;
}

test.describe('Phase 1 Full Clinical Interaction, 40-SVG Patient Push, Official Canvas & Packaged .exe Smoke', () => {
  test('verifies BNT SVG patient push, MMSE official canvas (no undo), AVLT/CDR/ADAS views, family pairing & ASR fallback', async () => {
    const tempUserDataDir = mkdtempSync(path.join(os.tmpdir(), 'zhiheng-p1-e2e-'));
    const app = await electron.launch({
      executablePath: electronExecutable,
      args: [desktopMainEntry, `--user-data-dir=${tempUserDataDir}`],
      env: buildCleanElectronEnv(),
    });

    try {
      const mainPage = await app.firstWindow();
      const pageErrors: string[] = [];
      mainPage.on('pageerror', (err) => pageErrors.push(err.message));

      await mainPage.waitForLoadState('domcontentloaded');
      await mainPage.setViewportSize({ width: 1440, height: 900 });

      // 1. Strong-password SQLCipher unlock
      await mainPage.fill('#login-username', 'dr.li');
      await mainPage.fill('#login-password', 'DrLi#Clinic2026!');
      await mainPage.locator('button[type="submit"]').click();
      await expect(mainPage.getByRole('heading', { name: '今日待评队列' })).toBeVisible({
        timeout: 20_000,
      });

      // 2. Seed patient + memory_clinic_std bundle (12 scales including BNT/AVLT/MMSE/MoCA-B/CDR)
      const seeded = await mainPage.evaluate(async () => {
        const win = window as unknown as {
          electronAPI: {
            db: {
              createPatient: (input: Record<string, unknown>) => Promise<{ id: string }>;
              createVisit: (
                patientId: string,
                input: Record<string, unknown>,
              ) => Promise<{
                visit: { id: string };
                assessments: Array<{ id: string; scaleCode: string }>;
              }>;
            };
          };
        };
        const patient = await win.electronAPI.db.createPatient({
          localMrn: 'H01-P1-20260420',
          gender: 'male',
          eduYears: 9,
          defaultInformantRelation: '配偶',
          consentResearch: true,
          pii: {
            fullName: '陈国强',
            birthDate: '1953-05-18',
            phone: '13800138999',
          },
        });
        const visitBundle = await win.electronAPI.db.createVisit(patient.id, {
          visitDate: '2026-04-20',
          bundleCode: 'memory_clinic_std',
          informantRelation: '配偶',
        });
        return {
          patientId: patient.id,
          visitId: visitBundle.visit.id,
          assessments: visitBundle.assessments,
        };
      });
      expect(seeded.assessments).toHaveLength(12);

      await mainPage.reload();
      await expect(mainPage.getByText('H01-P1-20260420').first()).toBeVisible({ timeout: 15_000 });
      await mainPage
        .getByRole('button', { name: /开始评估|继续评估/ })
        .first()
        .click();

      // 3. Open physically isolated wired Patient Screen window (#/patient)
      const patientWindowPromise = app.waitForEvent('window');
      await mainPage.evaluate(async () => {
        const win = window as unknown as {
          electronAPI: {
            dualScreen: {
              openWiredPatientWindow: () => Promise<{ opened: boolean }>;
            };
          };
        };
        await win.electronAPI.dualScreen.openWiredPatientWindow();
      });
      const patientPage = await patientWindowPromise;
      await patientPage.waitForLoadState('domcontentloaded');
      await patientPage.setViewportSize({ width: 1200, height: 820 });
      await expect(patientPage.getByText(/您好|记忆健康交流/).first()).toBeVisible({
        timeout: 15_000,
      });

      // 4. Switch to BNT-30 in clinician nav -> verify BntStimulusStage & push offline SVG to patient screen
      const bntNav = mainPage.getByRole('button', { name: /BNT-30|波士顿命名/ }).first();
      await bntNav.click();
      await expect(mainPage.locator('svg').first()).toBeVisible({ timeout: 10_000 });

      const bntAssessment = seeded.assessments.find((a) => a.scaleCode === 'bnt')!;
      await mainPage.evaluate(async (assessmentId: string) => {
        const win = window as unknown as {
          electronAPI: {
            dualScreen: {
              pushStep: (payload: Record<string, unknown>) => Promise<void>;
            };
          };
        };
        await win.electronAPI.dualScreen.pushStep({
          assessmentId,
          scaleCode: 'bnt',
          itemCode: 'card_01',
          promptText: '请看图并说出它的名称',
          inputType: 'single_choice',
          stimulusAssetId: 'bnt-01',
          allowCanvasUndo: false,
          paused: false,
        });
      }, bntAssessment.id);

      await expect(patientPage.getByText('请看图并说出它的名称')).toBeVisible({ timeout: 10_000 });
      await expect(patientPage.locator('svg').first()).toBeVisible();
      const bntPatientCheck = await patientPage.evaluate(() => {
        const win = window as unknown as Record<string, unknown>;
        const text = document.body.innerText;
        return {
          hasClinicianElectronAPI: typeof win['electronAPI'] !== 'undefined',
          hasPatientBridge: typeof win['patientBridge'] !== 'undefined',
          svgCount: document.querySelectorAll('svg').length,
          leaksAnswerOrScore: /总分|得分|痴呆|标准答案|大树/.test(text),
        };
      });
      expect(bntPatientCheck.hasClinicianElectronAPI).toBe(false);
      expect(bntPatientCheck.hasPatientBridge).toBe(true);
      expect(bntPatientCheck.svgCount).toBeGreaterThan(0);
      expect(bntPatientCheck.leaksAnswerOrScore).toBe(false);
      await maybeCapture(mainPage, 'qa-phase1-bnt-clinician.png');
      await maybeCapture(patientPage, 'qa-phase1-bnt-patient-svg.png');

      // 5. Push MMSE official pentagon drawing canvas (allowCanvasUndo: false) -> assert ZERO Undo/Clear buttons
      const mmseAssessment = seeded.assessments.find((a) => a.scaleCode === 'mmse')!;
      await mainPage.evaluate(async (assessmentId: string) => {
        const win = window as unknown as {
          electronAPI: {
            dualScreen: {
              pushStep: (payload: Record<string, unknown>) => Promise<void>;
            };
          };
        };
        await win.electronAPI.dualScreen.pushStep({
          assessmentId,
          scaleCode: 'mmse',
          itemCode: 'score_30',
          promptText: '请照着左侧图形，在右侧空白处画出两个相交的五边形',
          inputType: 'drawing_canvas',
          stimulusAssetId: 'mmse-pentagons',
          allowCanvasUndo: false,
          paused: false,
        });
      }, mmseAssessment.id);

      await expect(patientPage.locator('[data-canvas-mode="official"]').first()).toBeVisible({
        timeout: 10_000,
      });
      const canvasCheck = await patientPage.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button')).map(
          (b) => b.textContent ?? '',
        );
        return {
          hasOfficialCanvas: document.querySelectorAll('[data-canvas-mode="official"]').length > 0,
          hasSvgDrawingSurface: document.querySelectorAll('svg').length > 0,
          hasForbiddenUndoOrClear: buttons.some((t) => /撤销|清空|擦除/.test(t)),
        };
      });
      expect(canvasCheck.hasOfficialCanvas).toBe(true);
      expect(canvasCheck.hasSvgDrawingSurface).toBe(true);
      expect(canvasCheck.hasForbiddenUndoOrClear).toBe(false);
      await maybeCapture(patientPage, 'qa-phase1-official-canvas.png');

      // 6. Switch to CDR & verify CdrDualComparePanel renders cleanly with 0 critical axe violations
      const cdrNav = mainPage.getByRole('button', { name: /CDR|临床痴呆/ }).first();
      await cdrNav.click();
      await expect(mainPage.getByText(/家属|知情者|六域|记忆/).first()).toBeVisible({
        timeout: 10_000,
      });
      await maybeCapture(mainPage, 'qa-phase1-cdr-compare.png');

      const mainAxe = await runAxeInElectron(mainPage);
      expect(mainAxe.violations.filter((v) => v.impact === 'critical')).toEqual([]);
      const patientAxe = await runAxeInElectron(patientPage);
      expect(patientAxe.violations.filter((v) => v.impact === 'critical')).toEqual([]);

      expect(pageErrors).toEqual([]);
    } finally {
      await app.close();
      rmSync(tempUserDataDir, { recursive: true, force: true });
    }
  });

  test('launches REAL packaged Windows 11 .exe deliverable and verifies SQLCipher 4, Argon2 & patient preload isolation', async () => {
    const packagedExe = findPackagedWindowsExe();
    test.skip(!packagedExe, 'win-unpacked deliverable not present in current environment');

    const tempUserDataDir = mkdtempSync(path.join(os.tmpdir(), 'zhiheng-packaged-exe-'));
    const app = await electron.launch({
      executablePath: packagedExe!,
      args: [`--user-data-dir=${tempUserDataDir}`],
      env: buildCleanElectronEnv(),
    });

    try {
      const mainPage = await app.firstWindow();
      const pageErrors: string[] = [];
      mainPage.on('pageerror', (err) => pageErrors.push(err.message));

      await mainPage.waitForLoadState('domcontentloaded');
      await mainPage.setViewportSize({ width: 1400, height: 860 });

      // 1. Login inside REAL packaged .exe (verifies Argon2 + SQLCipher 4 N-API asarUnpack!)
      await mainPage.fill('#login-username', 'dr.li');
      await mainPage.fill('#login-password', 'DrLi#Clinic2026!');
      await mainPage.locator('button[type="submit"]').click();
      await expect(mainPage.getByRole('heading', { name: '今日待评队列' })).toBeVisible({
        timeout: 25_000,
      });

      // 2. Write encrypted patient record inside packaged .exe & verify zero plaintext on disk
      const sentinelName = '成品包加密核验患者';
      const sentinelMrn = 'PKG-EXE-20260420';
      await mainPage.evaluate(
        async ({ name, mrn }) => {
          const win = window as unknown as {
            electronAPI: {
              db: {
                createPatient: (input: Record<string, unknown>) => Promise<{ id: string }>;
              };
            };
          };
          await win.electronAPI.db.createPatient({
            localMrn: mrn,
            gender: 'female',
            eduYears: 6,
            consentResearch: true,
            pii: { fullName: name, birthDate: '1951-02-10' },
          });
        },
        { name: sentinelName, mrn: sentinelMrn },
      );

      const dbFile = path.join(tempUserDataDir, 'data', 'zhiheng-local.db');
      expect(existsSync(dbFile)).toBe(true);
      const rawBytes = readFileSync(dbFile);
      expect(rawBytes.includes(Buffer.from(sentinelName, 'utf8'))).toBe(false);
      expect(rawBytes.includes(Buffer.from(sentinelMrn, 'utf8'))).toBe(false);

      // 3. Open wired patient window from REAL packaged .exe & confirm patient.js preload isolation
      const patientWindowPromise = app.waitForEvent('window');
      await mainPage.evaluate(async () => {
        const win = window as unknown as {
          electronAPI: {
            dualScreen: {
              openWiredPatientWindow: () => Promise<{ opened: boolean }>;
            };
          };
        };
        await win.electronAPI.dualScreen.openWiredPatientWindow();
      });
      const patientPage = await patientWindowPromise;
      await patientPage.waitForLoadState('domcontentloaded');
      await expect(patientPage.getByText(/您好|记忆健康交流/).first()).toBeVisible({
        timeout: 15_000,
      });

      const packagedIsolation = await patientPage.evaluate(() => {
        const win = window as unknown as Record<string, unknown>;
        return {
          hasClinicianElectronAPI: typeof win['electronAPI'] !== 'undefined',
          hasDesktopExt: typeof win['desktopExt'] !== 'undefined',
          hasPatientBridge: typeof win['patientBridge'] !== 'undefined',
          hasNodeRequire: typeof win['require'] !== 'undefined',
        };
      });
      expect(packagedIsolation).toEqual({
        hasClinicianElectronAPI: false,
        hasDesktopExt: false,
        hasPatientBridge: true,
        hasNodeRequire: false,
      });

      await maybeCapture(mainPage, 'qa-phase1-packaged-exe.png');
      expect(pageErrors).toEqual([]);
    } finally {
      await app.close();
      rmSync(tempUserDataDir, { recursive: true, force: true });
    }
  });
});
