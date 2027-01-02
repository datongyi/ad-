import * as React from 'react';
import * as echarts from 'echarts';
import type { Assessment, AssessmentScore, Patient, Visit } from '@ad/shared-types';
import { SCALE_DEFINITIONS, getScaleDefinition, isScaleCode } from '@ad/scale-engine';
import {
  Badge,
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
  const [reportTab, setReportTab] = React.useState<'clinical' | 'family'>('clinical');
  const [selectedVisitId, setSelectedVisitId] = React.useState<string | null>(null);
  const [printToast, setPrintToast] = React.useState<string | null>(null);
  const [scoresByAssessmentId, setScoresByAssessmentId] = React.useState<
    Record<string, AssessmentScore | null>
  >({});
  const chartContainerRef = React.useRef<HTMLDivElement | null>(null);

  const formatVisitCodeDisplay = React.useCallback((code: string): string => {
    const trimmed = code.trim();
    if (trimmed.toLowerCase() === 'bl') return '基线 (BL)';
    return trimmed.toUpperCase();
  }, []);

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

  const scaleDistribution = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of filteredAssessments) {
      counts.set(a.scaleCode, (counts.get(a.scaleCode) ?? 0) + 1);
    }
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    return {
      totalDistinct: sorted.length,
      topEntries: sorted.slice(0, 6),
    };
  }, [filteredAssessments]);

  // ECharts 现代精密纤细分布图（降序 Top 6 零撞车 + 18px 渐变圆顶柱 + 浅轨 + 柱顶直显数字 + 零 innerHTML）
  React.useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;
    const chart = echarts.init(el);

    const entries = scaleDistribution.topEntries;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    chart.setOption({
      aria: { enabled: true },
      animation: !prefersReducedMotion,
      animationDuration: 360,
      animationEasing: 'cubicOut',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(0, 113, 227, 0.05)' } },
        backgroundColor: 'rgba(255, 255, 255, 0.96)',
        borderColor: 'rgba(15, 23, 42, 0.08)',
        borderWidth: 1,
        padding: [8, 12],
        textStyle: {
          color: '#16191F',
          fontSize: 12,
          fontFamily: "'Segoe UI Variable', 'Microsoft YaHei UI', sans-serif",
        },
        extraCssText:
          'border-radius: 8px; box-shadow: 0 6px 20px -4px rgba(15, 23, 42, 0.12); font-variant-numeric: tabular-nums;',
        formatter: (params: unknown) => {
          const first = Array.isArray(params) ? params[0] : params;
          if (!first || typeof first !== 'object') return '';
          const item = first as { name?: string; value?: number };
          return `${item.name ?? ''}：已完成 ${item.value ?? 0} 份`;
        },
      },
      grid: { left: 28, right: 14, top: 28, bottom: 26, containLabel: false },
      xAxis: {
        type: 'category',
        data: entries.map(([code]) =>
          isScaleCode(code)
            ? (getScaleDefinition(code)?.shortName ?? code.toUpperCase())
            : code.toUpperCase(),
        ),
        axisLine: { lineStyle: { color: 'rgba(15, 23, 42, 0.09)' } },
        axisTick: { show: false },
        axisLabel: {
          color: '#5A6270',
          fontSize: 12,
          margin: 10,
          interval: 0,
          formatter: (val: string) => (val.length > 5 ? `${val.slice(0, 4)}…` : val),
          fontFamily: "'Segoe UI Variable', 'Microsoft YaHei UI', sans-serif",
        },
      },
      yAxis: {
        type: 'value',
        min: 0,
        minInterval: 1,
        max: (val: { max: number }) => Math.max(2, Math.ceil(val.max * 1.28)),
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: 'rgba(15, 23, 42, 0.06)', type: [3, 3] } },
        axisLabel: {
          color: '#5A6270',
          fontSize: 12,
          fontFamily: "'Segoe UI Variable', 'Microsoft YaHei UI', sans-serif",
        },
      },
      series: [
        {
          name: '评估份数',
          type: 'bar',
          barMaxWidth: 18,
          barCategoryGap: '48%',
          showBackground: true,
          backgroundStyle: {
            color: 'rgba(15, 23, 42, 0.032)',
            borderRadius: [4, 4, 2, 2],
          },
          data: entries.map(([, cnt]) => cnt),
          label: {
            show: true,
            position: 'top',
            distance: 6,
            color: '#16191F',
            fontSize: 12,
            fontWeight: 600,
            fontFamily: "'Segoe UI Variable', 'Microsoft YaHei UI', sans-serif",
          },
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#1B86F2' },
              { offset: 1, color: '#0066CC' },
            ]),
            borderRadius: [4, 4, 2, 2],
          },
          emphasis: {
            focus: 'series',
            itemStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: '#2993FA' },
                { offset: 1, color: '#0071E3' },
              ]),
              shadowBlur: 10,
              shadowColor: 'rgba(0, 113, 227, 0.20)',
            },
          },
        },
      ],
    });

    const handleResize = (): void => chart.resize();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      chart.dispose();
    };
  }, [scaleDistribution]);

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
    <Tabs
      value={reportTab}
      onValueChange={(v) => setReportTab(v === 'family' ? 'family' : 'clinical')}
      className="mx-auto flex w-full max-w-[1200px] flex-col gap-4"
    >
      {/* 顶部标题行与右侧分段控制同行，实现下方两栏绝对像素顶齐 */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#16191F]">
            院内查询、统计与临床报告
          </h1>
          <p className="mt-1 text-[13px] text-[#4E5563]">
            按条件快速筛选记录，可一键复制摘要贴入电子病历，或打印评估单与家属备忘卡
          </p>
        </div>

        {activeVisit && activePatient ? (
          <TabsList>
            <TabsTrigger value="clinical">A4 临床评估摘要单</TabsTrigger>
            <TabsTrigger value="family">家属复诊照护备忘卡</TabsTrigger>
          </TabsList>
        ) : null}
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
      />

      {printToast ? (
        <div className="rounded-[8px] border border-[#16793B]/20 bg-[#ECF8F0] px-4 py-2.5 text-[13px] text-[#16793B]">
          {printToast}
        </div>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* 左侧：ECharts 现代纤细统计图 + 访视列表 */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <Card className="p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-[#16191F]">各量表评估完成分布</h2>
              <Badge tone="neutral" className="tabular-nums">
                {scaleDistribution.totalDistinct > 6
                  ? `前 6 项 · 共 ${filteredAssessments.length} 份`
                  : `共 ${filteredAssessments.length} 份`}
              </Badge>
            </div>
            <div ref={chartContainerRef} className="mt-2 h-[196px] w-full" />
          </Card>

          <Card className="flex flex-col gap-2.5 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-[#16191F]">访视记录</h2>
              <Badge tone="neutral" className="tabular-nums">
                {allVisits.length} 次
              </Badge>
            </div>
            {allVisits.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-[#4E5563]">暂无访视记录</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {allVisits.map((v) => {
                  const p = patients.find((x) => x.id === v.patientId);
                  const selected = activeVisit?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVisitId(v.id)}
                      className={`relative flex flex-col gap-1 rounded-[8px] border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#0071E3]/35 bg-[#EEF5FF]/70'
                          : 'border-[rgba(15,23,42,0.06)] bg-white hover:bg-[#F8FAFC] hover:border-[rgba(15,23,42,0.12)]'
                      }`}
                    >
                      {selected ? (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-[2px] bg-[#0071E3] shadow-[0_0_8px_rgba(0,113,227,0.36)]"
                        />
                      ) : null}
                      <div className="flex items-center justify-between text-[14px] font-semibold text-[#16191F]">
                        <span>{p ? (patientNames[p.id] ?? p.localMrn) : '受试者'}</span>
                        <span className="tabular-nums text-[12px] font-normal text-[#4E5563]">
                          {v.visitDate}
                        </span>
                      </div>
                      <span className="text-[12px] text-[#4E5563] tabular-nums">
                        病案号 {p?.localMrn ?? '—'} · 访视 {formatVisitCodeDisplay(v.visitCode)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {/* 右侧：Apple Health 风格 A4 临床报告 / 家属照护卡（与左栏绝对像素顶齐） */}
        <div className="lg:col-span-7">
          {activeVisit && activePatient ? (
            <>
              <TabsContent value="clinical" className="mt-0">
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
                />
              </TabsContent>

              <TabsContent value="family" className="mt-0">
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
            </>
          ) : (
            <Card className="flex flex-col items-center justify-center py-20 text-center">
              <p className="text-[15px] font-medium text-[#16191F]">暂无可预览的临床摘要单</p>
              <p className="mt-1 text-[13px] text-[#4E5563]">
                请先在「患者档案」建档并开始一次访视评估
              </p>
            </Card>
          )}
        </div>
      </div>
    </Tabs>
  );
}
