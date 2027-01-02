import * as React from 'react';
import * as echarts from 'echarts';
import type { Assessment, AssessmentScore, Patient, Visit } from '@ad/shared-types';
import { SCALE_DEFINITIONS, getScaleDefinition, isScaleCode } from '@ad/scale-engine';
import {
  Card,
  ClinicalReportCard,
  FamilyCareMemoCard,
  FilterCapsuleBar,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type ClinicalReportScaleRow,
  type ReportFilterValues,
} from '../../components';
import { formatCutoffLabel } from '../../lib/clinical-labels';
import { getElectronClient } from '../../lib/electron-client';
import { formatStructuredEmrSummary } from '../../lib/emr-formatter';

export interface AnalyticsReportsFeatureProps {
  hospitalName: string;
  clinicianName: string;
  patients: Patient[];
  patientNames: Record<string, string>;
  visitsByPatient: Record<string, Visit[]>;
  assessments: Assessment[];
}

export function AnalyticsReportsFeature({
  hospitalName,
  clinicianName,
  patients,
  patientNames,
  visitsByPatient,
  assessments,
}: AnalyticsReportsFeatureProps): React.JSX.Element {
  const [filters, setFilters] = React.useState<ReportFilterValues>({
    hospitalId: 'all',
    datePreset: '30d',
    scaleCode: 'all',
    status: 'all',
    minScore: '',
    maxScore: '',
    keyword: '',
  });
  const [selectedVisitId, setSelectedVisitId] = React.useState<string | null>(null);
  const [printToast, setPrintToast] = React.useState<string | null>(null);
  const [scoresByAssessmentId, setScoresByAssessmentId] = React.useState<
    Record<string, AssessmentScore | null>
  >({});
  const chartContainerRef = React.useRef<HTMLDivElement | null>(null);

  const allVisits = React.useMemo(() => Object.values(visitsByPatient).flat(), [visitsByPatient]);

  const activeVisit = React.useMemo(
    () => allVisits.find((v) => v.id === selectedVisitId) ?? allVisits[0] ?? null,
    [allVisits, selectedVisitId],
  );

  const activePatient = React.useMemo(
    () => (activeVisit ? (patients.find((p) => p.id === activeVisit.patientId) ?? null) : null),
    [activeVisit, patients],
  );

  const filteredAssessments = React.useMemo(() => {
    return assessments.filter((a) => {
      if (filters.scaleCode !== 'all' && a.scaleCode !== filters.scaleCode) return false;
      if (filters.status !== 'all' && a.status !== filters.status) return false;
      if (filters.keyword.trim()) {
        const p = patients.find((x) => x.id === a.patientId);
        const name = p ? (patientNames[p.id] ?? '') : '';
        const q = filters.keyword.trim().toLowerCase();
        if (
          !name.toLowerCase().includes(q) &&
          !(p?.localMrn.toLowerCase().includes(q) ?? false) &&
          !a.scaleCode.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [assessments, filters, patientNames, patients]);

  // ECharts 实时汇总分布图
  React.useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;
    const chart = echarts.init(el);

    const counts = new Map<string, number>();
    for (const a of filteredAssessments) {
      counts.set(a.scaleCode, (counts.get(a.scaleCode) ?? 0) + 1);
    }
    const entries = Array.from(counts.entries()).slice(0, 10);

    chart.setOption({
      tooltip: { trigger: 'axis' },
      grid: { left: 36, right: 16, top: 20, bottom: 28 },
      xAxis: {
        type: 'category',
        data: entries.map(([code]) =>
          isScaleCode(code)
            ? (getScaleDefinition(code)?.shortName ?? code.toUpperCase())
            : code.toUpperCase(),
        ),
        axisLine: { lineStyle: { color: 'rgba(0,0,0,0.12)' } },
        axisLabel: { color: '#6E6E73', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        splitLine: { lineStyle: { color: 'rgba(0,0,0,0.06)' } },
        axisLabel: { color: '#6E6E73', fontSize: 11 },
      },
      series: [
        {
          name: '评估份数',
          type: 'bar',
          barMaxWidth: 32,
          data: entries.map(([, cnt]) => cnt),
          itemStyle: { color: '#0071E3', borderRadius: [8, 8, 0, 0] },
        },
      ],
    });

    const handleResize = (): void => chart.resize();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      chart.dispose();
    };
  }, [filteredAssessments]);

  const visitAssessments = React.useMemo(
    () => (activeVisit ? assessments.filter((a) => a.visitId === activeVisit.id) : []),
    [activeVisit, assessments],
  );

  // 为当前选中访视加载真实 AssessmentScore，彻底避免报告页与病历摘要硬编码
  React.useEffect(() => {
    let mounted = true;
    if (visitAssessments.length === 0) {
      setScoresByAssessmentId({});
      return;
    }
    const client = getElectronClient();
    void Promise.all(
      visitAssessments.map(async (a) => {
        try {
          const detail = await client.db.getAssessment(a.id);
          return [a.id, detail.score] as const;
        } catch {
          return [a.id, null] as const;
        }
      }),
    ).then((pairs) => {
      if (!mounted) return;
      const map: Record<string, AssessmentScore | null> = {};
      for (const [id, score] of pairs) {
        map[id] = score;
      }
      setScoresByAssessmentId(map);
    });
    return () => {
      mounted = false;
    };
  }, [visitAssessments]);

  const scaleRows: ClinicalReportScaleRow[] = React.useMemo(
    () =>
      visitAssessments.map((a) => {
        const def = isScaleCode(a.scaleCode) ? getScaleDefinition(a.scaleCode) : null;
        const score = scoresByAssessmentId[a.id] ?? null;
        const cutoffLabel =
          formatCutoffLabel(score?.cutoffFlag) ??
          (a.scaleCode === 'mocab' ? '华山教育分层界值' : null);
        const flagLower = (score?.cutoffFlag ?? '').toLowerCase();
        const isAttention =
          flagLower.includes('below') ||
          flagLower.includes('impair') ||
          flagLower.includes('depression') ||
          flagLower.includes('possible');

        return {
          scaleCode: a.scaleCode,
          scaleName: def?.shortName ?? a.scaleCode.toUpperCase(),
          totalScore: score?.totalScore ?? null,
          maxScore: def?.maxScore ?? null,
          exactFraction: score?.exactFraction ?? null,
          cutoffLabel,
          tone:
            a.status === 'conflict' || score?.needsReview
              ? 'review'
              : isAttention
                ? 'attention'
                : 'normal',
          needsReview: Boolean(score?.needsReview || a.status === 'conflict'),
        };
      }),
    [scoresByAssessmentId, visitAssessments],
  );

  const emrSummary = React.useMemo(() => {
    if (!activeVisit || !activePatient) return '';
    return formatStructuredEmrSummary({
      patientName: patientNames[activePatient.id] ?? activePatient.localMrn,
      localMrn: activePatient.localMrn,
      gender: activePatient.gender,
      age: activeVisit.ageAtVisit,
      eduLevel: activePatient.eduLevel,
      eduYears: activePatient.eduYears,
      visitDate: activeVisit.visitDate,
      informantRelation: activeVisit.informantRelation,
      scaleRows,
    });
  }, [activePatient, activeVisit, patientNames, scaleRows]);

  const scaleFilterOptions = React.useMemo(
    () => SCALE_DEFINITIONS.map((s) => ({ value: s.scaleCode, label: s.shortName })),
    [],
  );

  return (
    <div className="mx-auto flex w-full max-w-[1220px] flex-col gap-5">
      <div>
        <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[#1D1D1F]">
          院内查询、统计与临床报告
        </h1>
        <p className="mt-1 text-[13px] text-[#6E6E73]">
          按条件快速筛选记录，可一键复制摘要贴入电子病历，或打印评估单与家属备忘卡
        </p>
      </div>

      <FilterCapsuleBar
        values={filters}
        onChange={setFilters}
        scales={scaleFilterOptions}
        onReset={() =>
          setFilters({
            hospitalId: 'all',
            datePreset: '30d',
            scaleCode: 'all',
            status: 'all',
            minScore: '',
            maxScore: '',
            keyword: '',
          })
        }
        onPrint={
          activeVisit
            ? () => {
                void getElectronClient()
                  .print.printClinicalReport(activeVisit.id)
                  .then((res) => {
                    setPrintToast(res.pdfPath ? `已导出 A4 PDF：${res.pdfPath}` : '已触发打印');
                  });
              }
            : undefined
        }
      />

      {printToast ? (
        <div className="rounded-[10px] border border-[#248A3D]/20 bg-[#EAF7EE] px-4 py-2.5 text-[13px] text-[#248A3D]">
          {printToast}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* 左侧：ECharts 统计图 + 访视列表 */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <Card className="p-4">
            <h2 className="text-[14px] font-semibold text-[#1D1D1F]">
              各量表评估完成分布（共 {filteredAssessments.length} 份）
            </h2>
            <div ref={chartContainerRef} className="mt-2 h-[210px] w-full" />
          </Card>

          <Card className="flex flex-col gap-2 p-4">
            <h2 className="text-[14px] font-semibold text-[#1D1D1F]">
              访视记录（{allVisits.length} 次）
            </h2>
            {allVisits.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-[#6E6E73]">暂无访视记录</p>
            ) : (
              <div className="flex flex-col gap-2">
                {allVisits.map((v) => {
                  const p = patients.find((x) => x.id === v.patientId);
                  const selected = activeVisit?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVisitId(v.id)}
                      className={`flex flex-col gap-1 rounded-[10px] border p-3 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#0071E3] bg-[#0071E3]/[0.06]'
                          : 'border-black/[0.08] bg-white hover:border-black/[0.18]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[14px] font-semibold text-[#1D1D1F]">
                        <span>{p ? (patientNames[p.id] ?? p.localMrn) : '受试者'}</span>
                        <span className="tabular-nums text-[12px] text-[#6E6E73]">
                          {v.visitDate}
                        </span>
                      </div>
                      <span className="text-[12px] text-[#6E6E73] tabular-nums">
                        病案号 {p?.localMrn ?? '—'} · 访视 {v.visitCode}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {/* 右侧：Apple Health 风格 A4 临床报告 / 家属照护卡切换 */}
        <div className="lg:col-span-7">
          {activeVisit && activePatient ? (
            <Tabs defaultValue="clinical">
              <TabsList className="mb-3">
                <TabsTrigger value="clinical">A4 临床评估摘要单</TabsTrigger>
                <TabsTrigger value="family">家属复诊照护备忘卡</TabsTrigger>
              </TabsList>

              <TabsContent value="clinical">
                <ClinicalReportCard
                  hospitalName={hospitalName}
                  visitDate={activeVisit.visitDate}
                  visitCode={activeVisit.visitCode}
                  patientName={patientNames[activePatient.id] ?? activePatient.localMrn}
                  localMrn={activePatient.localMrn}
                  gender={activePatient.gender}
                  age={activeVisit.ageAtVisit}
                  eduLevel={activePatient.eduLevel}
                  eduYears={activePatient.eduYears}
                  informantRelation={activeVisit.informantRelation}
                  scaleRows={scaleRows}
                  emrPlainSummary={emrSummary}
                  raterName={clinicianName}
                  onCopyEmrSummary={async (text) => {
                    await getElectronClient().print.copyEmrSummary(text);
                  }}
                  onPrintClinicalReport={() => {
                    void getElectronClient()
                      .print.printClinicalReport(activeVisit.id)
                      .then((res) =>
                        setPrintToast(
                          res.pdfPath ? `已生成 A4 临床单 PDF：${res.pdfPath}` : '已发送打印',
                        ),
                      );
                  }}
                  onPrintFamilyMemo={() => {
                    void getElectronClient()
                      .print.printFamilyMemo(activeVisit.id)
                      .then((res) =>
                        setPrintToast(
                          res.pdfPath ? `已生成家属照护卡 PDF：${res.pdfPath}` : '已发送打印',
                        ),
                      );
                  }}
                />
              </TabsContent>

              <TabsContent value="family">
                <FamilyCareMemoCard
                  hospitalName={hospitalName}
                  patientName={patientNames[activePatient.id] ?? activePatient.localMrn}
                  visitDate={activeVisit.visitDate}
                  completedItems={scaleRows.map((r) => r.scaleName)}
                  careReminders={[
                    '请按主治医师医嘱定期复诊，并携带近期用药清单与本备忘卡。',
                    '日常保持规律作息与温和陪伴交流，避免因遗忘问题责备长辈。',
                    '如发现睡眠异常、情绪低落或日常安全隐患，请在下次复诊时告知医生。',
                  ]}
                  clinicianName={clinicianName}
                  onPrint={() => {
                    void getElectronClient()
                      .print.printFamilyMemo(activeVisit.id)
                      .then((res) =>
                        setPrintToast(
                          res.pdfPath ? `已生成家属照护卡 PDF：${res.pdfPath}` : '已发送打印',
                        ),
                      );
                  }}
                />
              </TabsContent>
            </Tabs>
          ) : (
            <Card className="flex flex-col items-center justify-center py-20 text-center">
              <p className="text-[15px] font-medium text-[#1D1D1F]">暂无可预览的临床摘要单</p>
              <p className="mt-1 text-[13px] text-[#6E6E73]">
                请先在「患者档案」建档并开始一次访视评估
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
