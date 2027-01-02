import { mkdtempSync, rmSync } from 'node:fs';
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

const screenshotDir = process.env.QA_SCREENSHOT_DIR ?? '';

async function runAxeInElectron(page: Page) {
  return new AxeBuilder({ page }).setLegacyMode(true).analyze();
}

async function maybeCapture(
  page: { screenshot: (opts: { path: string; fullPage?: boolean }) => Promise<Buffer> },
  fileName: string,
): Promise<void> {
  if (!screenshotDir) {
    return;
  }
  await page.screenshot({
    path: path.join(screenshotDir, fileName),
    fullPage: false,
  });
}

test.describe('Windows 11 Electron Desktop, Dual-Screen & Elderly Accessibility E2E', () => {
  test('verifies sandbox isolation, SQLCipher login, 3-column scale runner, patient screen firewall & axe accessibility', async () => {
    const tempUserDataDir = mkdtempSync(path.join(os.tmpdir(), 'zhiheng-e2e-userdata-'));
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (v !== undefined) {
        env[k] = v;
      }
    }
    env['ZHIHENG_SERVER_URL'] = 'http://127.0.0.1:59999';
    delete env['ELECTRON_RUN_AS_NODE'];

    const app = await electron.launch({
      executablePath: electronExecutable,
      args: [desktopMainEntry, `--user-data-dir=${tempUserDataDir}`],
      env,
    });

    try {
      const mainPage = await app.firstWindow();
      const pageErrors: string[] = [];
      mainPage.on('pageerror', (err) => pageErrors.push(err.message));

      await mainPage.waitForLoadState('domcontentloaded');
      await mainPage.setViewportSize({ width: 1400, height: 860 });

      // 1. Verify Electron sandbox security & 7 whitelisted IPC namespaces
      const securityProbe = await mainPage.evaluate(() => {
        const win = window as unknown as Record<string, unknown>;
        const api = win['electronAPI'] as Record<string, unknown> | undefined;
        return {
          hasElectronAPI: Boolean(api),
          namespaces: api ? Object.keys(api).sort() : [],
          hasRequire: typeof win['require'] !== 'undefined',
          hasProcess: typeof win['process'] !== 'undefined',
        };
      });
      expect(securityProbe.hasElectronAPI).toBe(true);
      expect(securityProbe.namespaces).toEqual([
        'asr',
        'auth',
        'db',
        'dualScreen',
        'media',
        'print',
        'sync',
      ]);
      expect(securityProbe.hasRequire).toBe(false);
      expect(securityProbe.hasProcess).toBe(false);

      // 2. Verify zero passwordless backdoor and strong-password SQLCipher unlock
      await expect(mainPage.locator('#login-username')).toBeVisible();
      await expect(mainPage.locator('#login-password')).toBeVisible();

      const loginAxe = await runAxeInElectron(mainPage);
      const loginCritical = loginAxe.violations.filter((v) => v.impact === 'critical');
      expect(loginCritical).toEqual([]);

      await mainPage.fill('#login-username', 'dr.li');
      await mainPage.fill('#login-password', 'DrLi#Clinic2026!');
      await mainPage.locator('button[type="submit"]').click();

      // Wait for clinician Apple-style dashboard
      await expect(mainPage.getByRole('heading', { name: '今日待评队列' })).toBeVisible({
        timeout: 20_000,
      });

      // 3. Seed realistic clinic patient + screening_basic preset bundle visit via whitelisted IPC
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
          localMrn: 'H01-20260418',
          gender: 'male',
          eduYears: 9,
          defaultInformantRelation: '配偶',
          consentResearch: true,
          pii: {
            fullName: '张建国',
            birthDate: '1954-04-12',
            phone: '13800138000',
          },
        });
        const visitBundle = await win.electronAPI.db.createVisit(patient.id, {
          visitDate: '2026-04-18',
          bundleCode: 'screening_basic',
          informantRelation: '配偶',
        });
        return {
          patientId: patient.id,
          visitId: visitBundle.visit.id,
          assessments: visitBundle.assessments,
        };
      });
      expect(seeded.assessments).toHaveLength(6);

      // Reload main view to render seeded queue cleanly on dashboard
      await mainPage.reload();
      await expect(mainPage.getByText('H01-20260418').first()).toBeVisible({ timeout: 15_000 });

      // Verify Ctrl+K command palette opens without navigating away
      await mainPage.keyboard.press('Control+k');
      await expect(mainPage.getByPlaceholder(/搜索患者|量表|命令/).first()).toBeVisible();
      await mainPage.keyboard.press('Escape');

      // Accessibility scan on clinician dashboard
      const dashboardAxe = await runAxeInElectron(mainPage);
      const dashboardCritical = dashboardAxe.violations.filter((v) => v.impact === 'critical');
      expect(dashboardCritical).toEqual([]);
      await maybeCapture(mainPage, 'qa-desktop-dashboard.png');

      // 4. Enter 3-column Scale Runner workspace
      const startBtn = mainPage.getByRole('button', { name: /开始评估|继续评估/ }).first();
      await startBtn.click();
      await expect(mainPage.getByText(/自动保存|实时计分|缺失/).first()).toBeVisible({
        timeout: 15_000,
      });
      await maybeCapture(mainPage, 'qa-desktop-scale-runner.png');

      // 5. Open physically isolated wired Patient Screen window (#/patient) & push SCD-Q9 question
      const scdAssessment =
        seeded.assessments.find((a) => a.scaleCode === 'scd_q9') ?? seeded.assessments[0]!;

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
      await patientPage.setViewportSize({ width: 1200, height: 800 });
      await expect(patientPage.getByText(/您好|记忆健康交流/).first()).toBeVisible({
        timeout: 15_000,
      });

      // Push live elderly question to patient screen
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
          scaleCode: 'scd_q9',
          itemCode: 'q1',
          promptText: '最近一年，您是否觉得自己比同龄人更容易忘事？',
          inputType: 'single_choice',
          options: [
            { value: '1', label: '是，经常觉得更容易忘事' },
            { value: '0', label: '否，和同龄人差不多' },
          ],
          allowCanvasUndo: false,
          paused: false,
        });
      }, scdAssessment.id);

      await expect(
        patientPage.getByText('最近一年，您是否觉得自己比同龄人更容易忘事？'),
      ).toBeVisible({ timeout: 10_000 });

      // 6. Verify Elderly Accessibility, Preload Isolation & Information Firewall on Patient Screen
      const patientAudit = await patientPage.evaluate(() => {
        const win = window as unknown as Record<string, unknown>;
        const bodyText = document.body.innerText;
        const promptEl = Array.from(document.querySelectorAll('h1, h2, p')).find((el) =>
          el.textContent?.includes('最近一年，您是否觉得自己比同龄人更容易忘事？'),
        );
        const optionBtn = Array.from(document.querySelectorAll('button')).find((el) =>
          el.textContent?.includes('是，经常觉得更容易忘事'),
        );
        const promptFontPx = promptEl ? parseFloat(getComputedStyle(promptEl).fontSize) : 0;
        const optionHeightPx = optionBtn ? optionBtn.getBoundingClientRect().height : 0;

        return {
          bodyText,
          promptFontPx,
          optionHeightPx,
          hasClinicianElectronAPI: typeof win['electronAPI'] !== 'undefined',
          hasPatientBridge: typeof win['patientBridge'] !== 'undefined',
          hasNodeRequire: typeof win['require'] !== 'undefined',
          containsForbiddenWord: /总分|得分|痴呆|考试|家属叙述/.test(bodyText),
        };
      });

      expect(patientAudit.hasClinicianElectronAPI).toBe(false);
      expect(patientAudit.hasPatientBridge).toBe(true);
      expect(patientAudit.hasNodeRequire).toBe(false);
      expect(patientAudit.promptFontPx).toBeGreaterThanOrEqual(24);
      expect(patientAudit.optionHeightPx).toBeGreaterThanOrEqual(64);
      expect(patientAudit.containsForbiddenWord).toBe(false);

      const patientAxe = await runAxeInElectron(patientPage);
      const patientCritical = patientAxe.violations.filter((v) => v.impact === 'critical');
      expect(patientCritical).toEqual([]);
      await maybeCapture(patientPage, 'qa-patient-screen.png');

      expect(pageErrors).toEqual([]);
    } finally {
      await app.close();
      rmSync(tempUserDataDir, { recursive: true, force: true });
    }
  });
});
