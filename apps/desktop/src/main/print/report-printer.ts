/* eslint-disable security/detect-non-literal-fs-filename */
import fs from 'node:fs';
import path from 'node:path';
import { BrowserWindow, clipboard } from 'electron';
import type { Assessment, AssessmentScore, Patient, Visit } from '@ad/shared-types';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface VisitReportInput {
  hospitalName: string;
  clinicianName: string;
  patient: Patient;
  visit: Visit;
  items: Array<{ assessment: Assessment; score: AssessmentScore | null }>;
}

export function buildClinicalReportHtml(data: VisitReportInput): string {
  const rows = data.items
    .map(({ assessment, score }) => {
      const scoreText = score?.totalScore ?? '待完成';
      const flag = score?.cutoffFlag ? escapeHtml(score.cutoffFlag) : '常规记录';
      const reviewNote = score?.needsReview ? '（存在规则歧义，需医师复核确认）' : '';
      return `<tr>
        <td>${escapeHtml(assessment.scaleCode.toUpperCase())}</td>
        <td class="num">${escapeHtml(scoreText)}${escapeHtml(reviewNote)}</td>
        <td>${flag}</td>
        <td>${escapeHtml(assessment.status)}</td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  body { font-family: "Segoe UI Variable", "Microsoft YaHei UI", sans-serif; color: #1D1D1F; margin: 28px; line-height: 1.6; }
  h1 { font-size: 20px; margin: 0 0 6px; font-weight: 600; }
  .meta { color: #6E6E73; font-size: 12px; border-bottom: 1px solid #E5E5EA; padding-bottom: 12px; margin-bottom: 18px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid #E5E5EA; }
  th { color: #6E6E73; font-weight: 600; background: #F5F5F7; }
  .num { font-variant-numeric: tabular-nums; font-weight: 600; }
  .sign { margin-top: 32px; display: flex; justify-content: space-between; font-size: 13px; color: #6E6E73; }
</style>
</head>
<body>
  <h1>${escapeHtml(data.hospitalName)} · 认知评估临床摘要单</h1>
  <div class="meta">
    病案号：${escapeHtml(data.patient.localMrn)} ｜ 性别：${escapeHtml(data.patient.gender)} ｜
    访视年龄：${escapeHtml(String(data.visit.ageAtVisit))} 岁 ｜ 教育年限：${escapeHtml(String(data.patient.eduYears))} 年（${escapeHtml(data.patient.eduLevel)}）｜
    访视日期：${escapeHtml(data.visit.visitDate)}
  </div>
  <table>
    <thead><tr><th>量表代码</th><th>自动计分结果</th><th>参考界值 / 说明</th><th>状态</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="sign">
    <span>主试评估员：${escapeHtml(data.clinicianName)}</span>
    <span>复核医师签字：____________________</span>
    <span>打印日期：${escapeHtml(new Date().toISOString().slice(0, 10))}</span>
  </div>
</body>
</html>`;
}

export function buildFamilyMemoHtml(data: VisitReportInput): string {
  const completedList = data.items
    .map(({ assessment }) => `<li>${escapeHtml(assessment.scaleCode.toUpperCase())}</li>`)
    .join('');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  body { font-family: "Segoe UI Variable", "Microsoft YaHei UI", sans-serif; color: #1D1D1F; margin: 32px; line-height: 1.8; }
  .card { border: 1px solid #E5E5EA; border-radius: 14px; padding: 24px; background: #FFFFFF; }
  h1 { font-size: 20px; margin: 0 0 8px; color: #0071E3; }
  p, li { font-size: 14px; color: #1D1D1F; }
  .note { background: #F5F5F7; border-radius: 10px; padding: 14px; font-size: 13px; color: #6E6E73; margin-top: 16px; }
</style>
</head>
<body>
  <div class="card">
    <h1>复诊与居家照护备忘卡</h1>
    <p>就诊院区：${escapeHtml(data.hospitalName)} ｜ 访视日期：${escapeHtml(data.visit.visitDate)}</p>
    <p>本次已完成认知与生活能力评估项目（共 ${escapeHtml(String(data.items.length))} 项）：</p>
    <ul>${completedList}</ul>
    <div class="note">
      温馨提示：本备忘卡仅供家属记录本次就诊与随访安排，不作为最终临床诊断结论。请按主治医师医嘱定期复诊，日常多陪伴长辈保持规律作息与温和沟通。
    </div>
  </div>
</body>
</html>`;
}

export async function renderHtmlToPdfFile(
  html: string,
  outputPath: string,
): Promise<{ ok: boolean; pdfPath: string }> {
  const win = new BrowserWindow({
    show: false,
    width: 820,
    height: 1120,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    const pdfBuffer = await win.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 },
    });
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, pdfBuffer);
    return { ok: true, pdfPath: outputPath };
  } finally {
    win.destroy();
  }
}

export function copyPlainTextToClipboard(plainText: string): { copied: boolean } {
  clipboard.writeText(plainText);
  return { copied: true };
}
