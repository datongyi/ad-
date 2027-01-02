import * as React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Coffee,
  Monitor,
  PanelRightClose,
  PanelRightOpen,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  SCALE_CATEGORY_LABELS,
  type EduLevelCode,
  type ScaleCategory,
  type ScaleEvaluationResult,
} from '@ad/shared-types';
import { Badge, StatusPill } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Progress } from '../ui/Progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/Tabs';
import { cn } from '../ui/cn';
import { DelayedRecallBanner, type ActiveDelayedTimer } from './DelayedRecallBanner';
import {
  formatCutoffFlagLabel,
  formatItemChipLabel,
  formatSubscoreLabel,
  formatSubscoreValue,
} from './clinical-labels';

export interface ScaleNavItem {
  scaleCode: string;
  shortName: string;
  category: ScaleCategory;
  progressPercent: number;
  status: 'not_started' | 'in_progress' | 'completed' | 'needs_review';
  scoreLabel?: string | null;
}

export interface PatientHeaderContext {
  displayName: string;
  localMrn: string;
  age: number;
  eduLevel: EduLevelCode;
  eduYears?: number;
  informantRelation?: string | null;
}

export interface ItemTimerDisplay {
  label: string;
  elapsedSeconds: number;
  limitSeconds?: number;
  running: boolean;
  onToggle: () => void;
  onReset: () => void;
}

export interface AssessmentWorkspaceShellProps {
  patientContext: PatientHeaderContext;
  scaleNavItems: ScaleNavItem[];
  activeScaleCode: string;
  onSelectScale: (scaleCode: string) => void;
  currentScaleTitle: string;
  currentStepLabel?: string;
  progressPercent?: number;
  /** 自动保存状态文案，如 "已自动保存 14:22:08" */
  saveState: 'saved' | 'saving' | 'unsaved';
  lastSavedAt?: string | null;
  delayedTimers?: ActiveDelayedTimer[];
  onJumpToDelayedTimer?: (timer: ActiveDelayedTimer) => void;
  isPaused?: boolean;
  onTogglePause?: () => void;
  dualScreenActive?: boolean;
  dualScreenModeLabel?: string;
  onPushToPatientScreen?: () => void;
  onBackToWorkbench: () => void;
  /** 右侧参考/实时计分栏数据 */
  evaluation?: ScaleEvaluationResult | null;
  cutoffHint?: string | null;
  sopGuideText?: string | null;
  sourcePageRef?: string | null;
  sourceInspectorSlot?: React.ReactNode;
  itemTimer?: ItemTimerDisplay | null;
  onJumpToMissingItem?: (itemCode: string) => void;
  /** 中央聚焦答题区 */
  children: React.ReactNode;
  onPrevStep?: () => void;
  onNextStep?: () => void;
  canGoPrev?: boolean;
  canGoNext?: boolean;
  onSubmitScale?: () => void;
  canSubmitScale?: boolean;
}

const EDU_SHORT_LABELS: Record<EduLevelCode, string> = {
  illiterate_or_primary: '小学及以下',
  middle_or_high: '中学',
  college_plus: '大学及以上',
};

function formatTimerClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * 三栏专注医护量表施测外壳（左模块导航 + 中央聚焦答题卡 + 右侧可折叠计分/SOP 栏）
 * 彻底消除旧仓库顶部 105 颗按钮海与逐题手点“保存此项”
 */
export function AssessmentWorkspaceShell({
  patientContext,
  scaleNavItems,
  activeScaleCode,
  onSelectScale,
  currentScaleTitle,
  currentStepLabel,
  progressPercent = 0,
  saveState,
  lastSavedAt,
  delayedTimers = [],
  onJumpToDelayedTimer,
  isPaused = false,
  onTogglePause,
  dualScreenActive = false,
  dualScreenModeLabel,
  onPushToPatientScreen,
  onBackToWorkbench,
  evaluation,
  cutoffHint,
  sopGuideText,
  sourcePageRef,
  sourceInspectorSlot,
  itemTimer,
  onJumpToMissingItem,
  children,
  onPrevStep,
  onNextStep,
  canGoPrev = false,
  canGoNext = false,
  onSubmitScale,
  canSubmitScale = false,
}: AssessmentWorkspaceShellProps): React.JSX.Element {
  const [inspectorOpen, setInspectorOpen] = React.useState(true);
  const [collapsedCategories, setCollapsedCategories] = React.useState<Record<string, boolean>>({});

  // 按 7 大临床模块分组
  const groupedScales = React.useMemo(() => {
    const map = new Map<ScaleCategory, ScaleNavItem[]>();
    for (const item of scaleNavItems) {
      const existing = map.get(item.category);
      if (existing) {
        existing.push(item);
      } else {
        map.set(item.category, [item]);
      }
    }
    return Array.from(map.entries());
  }, [scaleNavItems]);

  const toggleCategory = (cat: ScaleCategory): void => {
    setCollapsedCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#F5F5F7]">
      {/* 施测页顶部信息与延时提醒条 */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.08] bg-white px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <Button variant="ghost" size="sm" onClick={onBackToWorkbench}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>返回工作台</span>
          </Button>

          <span className="h-4 w-px bg-black/[0.1]" aria-hidden="true" />

          {/* 自动带入的患者主档摘要（零重复填表） */}
          <div className="flex flex-wrap items-center gap-2 text-[13px] min-w-0">
            <span className="font-semibold text-[#1D1D1F]">{patientContext.displayName}</span>
            <span className="text-[#6E6E73] tabular-nums">
              {patientContext.age}岁 · {EDU_SHORT_LABELS[patientContext.eduLevel]}
              {typeof patientContext.eduYears === 'number' ? `(${patientContext.eduYears}年)` : ''}
            </span>
            <Badge tone="neutral" className="tabular-nums">
              {patientContext.localMrn}
            </Badge>
            {patientContext.informantRelation ? (
              <span className="text-[12px] text-[#6E6E73]">
                知情者：{patientContext.informantRelation}
              </span>
            ) : null}
          </div>
        </div>

        {/* 跨表延时回忆提醒胶囊 + 自动保存态 + 折叠右侧栏 */}
        <div className="flex flex-wrap items-center gap-2.5">
          {delayedTimers.length > 0 && onJumpToDelayedTimer ? (
            <DelayedRecallBanner timers={delayedTimers} onJumpToTimer={onJumpToDelayedTimer} />
          ) : null}

          <span
            role="status"
            className="inline-flex items-center gap-1.5 text-[12px] text-[#6E6E73] tabular-nums"
          >
            {saveState === 'saving' ? (
              <>
                <Clock className="h-3.5 w-3.5 text-[#0071E3]" aria-hidden="true" />
                <span>自动保存中...</span>
              </>
            ) : saveState === 'saved' ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#248A3D]" aria-hidden="true" />
                <span>已自动保存{lastSavedAt ? ` ${lastSavedAt}` : ''}</span>
              </>
            ) : (
              <span>待保存</span>
            )}
          </span>

          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => setInspectorOpen((prev) => !prev)}
            title={inspectorOpen ? '收起右侧计分与指导语栏' : '展开右侧计分与指导语栏'}
            aria-label={inspectorOpen ? '收起右侧计分与指导语栏' : '展开右侧计分与指导语栏'}
          >
            {inspectorOpen ? (
              <PanelRightClose className="h-4 w-4 text-[#6E6E73]" aria-hidden="true" />
            ) : (
              <PanelRightOpen className="h-4 w-4 text-[#6E6E73]" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>

      {/* 三栏主体 */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* 左栏：7 大模块量表导航 + 双屏/休息动作 */}
        <aside
          aria-label="本次访视量表导航"
          className="no-print flex w-[248px] shrink-0 flex-col justify-between border-r border-black/[0.08] bg-white/80"
        >
          <div className="flex-1 overflow-y-auto px-3 py-3">
            <div className="mb-2 flex items-center justify-between px-2 text-[11px] font-semibold text-[#6E6E73]">
              <span>本次评估导航</span>
              <span className="tabular-nums">{scaleNavItems.length} 张表</span>
            </div>

            <div className="flex flex-col gap-2">
              {groupedScales.map(([category, items]) => {
                const collapsed = Boolean(collapsedCategories[category]);
                return (
                  <div key={category} className="flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => toggleCategory(category)}
                      className="flex items-center gap-1.5 rounded-[8px] px-2 py-1 text-[12px] font-semibold text-[#6E6E73] hover:bg-black/[0.04] cursor-pointer"
                    >
                      {collapsed ? (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate">{SCALE_CATEGORY_LABELS[category]}</span>
                    </button>

                    {!collapsed
                      ? items.map((scale) => {
                          const isActive = scale.scaleCode === activeScaleCode;
                          return (
                            <button
                              key={scale.scaleCode}
                              type="button"
                              onClick={() => onSelectScale(scale.scaleCode)}
                              aria-current={isActive ? 'true' : undefined}
                              className={cn(
                                'flex items-center justify-between gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] transition-colors cursor-pointer',
                                isActive
                                  ? 'bg-[#0071E3]/[0.1] text-[#0071E3] font-semibold'
                                  : 'text-[#1D1D1F] hover:bg-black/[0.045]',
                              )}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span
                                  className={cn(
                                    'h-2 w-2 shrink-0 rounded-full',
                                    scale.status === 'completed'
                                      ? 'bg-[#248A3D]'
                                      : scale.status === 'needs_review'
                                        ? 'bg-[#B25000]'
                                        : scale.status === 'in_progress'
                                          ? 'bg-[#0071E3]'
                                          : 'bg-black/[0.18]',
                                  )}
                                  aria-hidden="true"
                                />
                                <span className="truncate">{scale.shortName}</span>
                              </span>

                              <span className="tabular-nums shrink-0 text-[11px] text-[#6E6E73]">
                                {scale.scoreLabel ?? `${scale.progressPercent}%`}
                              </span>
                            </button>
                          );
                        })
                      : null}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 左侧底部：双屏推送与中途休息暂停 */}
          <div className="flex flex-col gap-2 border-t border-black/[0.08] p-3 bg-white">
            {onPushToPatientScreen ? (
              <Button
                variant={dualScreenActive ? 'subtle' : 'secondary'}
                size="sm"
                className="w-full justify-start"
                onClick={onPushToPatientScreen}
              >
                <Monitor className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {dualScreenActive
                    ? `患者屏已连${dualScreenModeLabel ? ` · ${dualScreenModeLabel}` : ''}`
                    : '推送至患者屏'}
                </span>
              </Button>
            ) : null}

            {onTogglePause ? (
              <Button
                variant={isPaused ? 'primary' : 'secondary'}
                size="sm"
                className="w-full justify-start"
                onClick={onTogglePause}
              >
                {isPaused ? (
                  <>
                    <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>恢复评估与计时</span>
                  </>
                ) : (
                  <>
                    <Coffee className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>发休息提示 / 暂停</span>
                  </>
                )}
              </Button>
            ) : null}
          </div>
        </aside>

        {/* 中栏：聚焦答题舞台 */}
        <section
          aria-label="当前量表答题区"
          className="flex flex-1 min-w-0 flex-col overflow-y-auto px-6 py-6"
        >
          <div className="mx-auto flex w-full max-w-[820px] flex-col gap-4">
            {/* 中途疲劳暂停横幅 */}
            {isPaused ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#B25000]/25 bg-[#FFF4E5] px-5 py-3.5 text-[#B25000]"
              >
                <div className="flex items-center gap-2.5 text-[14px] font-medium">
                  <Coffee className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>已暂停评估，计时器已停表，稍后可接着这一题继续</span>
                </div>
                {onTogglePause ? (
                  <Button variant="primary" size="sm" onClick={onTogglePause}>
                    恢复施测
                  </Button>
                ) : null}
              </div>
            ) : null}

            {/* 当前量表标题与柔和进度条 */}
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-[#1D1D1F]">
                  {currentScaleTitle}
                </h1>
                {currentStepLabel ? (
                  <span className="tabular-nums text-[13px] font-medium text-[#6E6E73]">
                    {currentStepLabel}
                  </span>
                ) : null}
              </div>
              <Progress
                value={progressPercent}
                tone={progressPercent === 100 ? 'success' : 'brand'}
              />
            </div>

            {/* 聚焦纯白答题卡 */}
            <Card className="p-6 flex flex-col gap-5">{children}</Card>

            {/* 底部切题与提交动作条 */}
            <div className="no-print flex items-center justify-between gap-3 pt-1">
              <Button variant="secondary" size="md" disabled={!canGoPrev} onClick={onPrevStep}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>上一题</span>
              </Button>

              <div className="flex items-center gap-2.5">
                {onSubmitScale ? (
                  <Button
                    variant={canSubmitScale ? 'primary' : 'secondary'}
                    size="md"
                    disabled={!canSubmitScale}
                    onClick={onSubmitScale}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>提交本表复核</span>
                  </Button>
                ) : null}

                {onNextStep ? (
                  <Button variant="primary" size="md" disabled={!canGoNext} onClick={onNextStep}>
                    <span>下一题</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        {/* 右栏：可折叠实时计分与原卷 SOP 栏 */}
        {inspectorOpen ? (
          <aside
            aria-label="实时计分与临床指导语参考栏"
            className="no-print flex w-[316px] shrink-0 flex-col justify-between border-l border-black/[0.08] bg-white px-4 py-4 overflow-y-auto"
          >
            <Tabs defaultValue="scoring" className="flex flex-col">
              <TabsList className="w-full grid grid-cols-2">
                <TabsTrigger value="scoring">实时计分</TabsTrigger>
                <TabsTrigger value="sop">SOP / 原卷</TabsTrigger>
              </TabsList>

              <TabsContent value="scoring" className="flex flex-col gap-4">
                {evaluation ? (
                  <>
                    {/* 自动只读总分卡 */}
                    <div className="rounded-[12px] bg-[#F5F5F7] p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] font-medium text-[#6E6E73]">自动计算总分</span>
                        {evaluation.cutoffFlag ? (
                          <Badge tone="info">{formatCutoffFlagLabel(evaluation.cutoffFlag)}</Badge>
                        ) : null}
                      </div>

                      <div className="mt-1.5 flex items-baseline gap-2">
                        <span className="tabular-nums text-[28px] font-semibold text-[#1D1D1F] leading-none">
                          {evaluation.totalScore ?? '—'}
                        </span>
                        {evaluation.exactFraction ? (
                          <span className="tabular-nums text-[12px] text-[#6E6E73]">
                            精确分数 {evaluation.exactFraction}
                          </span>
                        ) : null}
                      </div>

                      {cutoffHint ? (
                        <p className="mt-2 text-[12px] text-[#6E6E73]">{cutoffHint}</p>
                      ) : null}
                    </div>

                    {/* CDR 临床歧义人工裁决提示 */}
                    {evaluation.needsReview ? (
                      <div className="rounded-[12px] border border-[#B25000]/25 bg-[#FFF4E5] p-3.5 text-[12px] text-[#B25000]">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>存在多种分期可能，请复核医师人工确认</span>
                        </div>
                        {evaluation.ambiguityCandidates.length > 0 ? (
                          <ul className="mt-2 flex flex-col gap-1 pl-4 list-disc">
                            {evaluation.ambiguityCandidates.map((cand) => (
                              <li key={cand.ruleId}>
                                <span className="font-semibold">{cand.label}</span>（候选{' '}
                                <span className="tabular-nums">{cand.candidateScore}</span>）：
                                {cand.explanation}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    ) : null}

                    {/* 分项维度只读列表 */}
                    {Object.keys(evaluation.subscores).length > 0 ? (
                      <div className="flex flex-col gap-1.5">
                        <h3 className="text-[12px] font-semibold text-[#6E6E73]">分项维度预览</h3>
                        <div className="divide-y divide-black/[0.06] rounded-[12px] border border-black/[0.08] bg-white">
                          {Object.entries(evaluation.subscores).map(([domain, val]) => (
                            <div
                              key={domain}
                              className="flex items-center justify-between px-3 py-2 text-[13px]"
                            >
                              <span className="text-[#6E6E73] truncate">
                                {formatSubscoreLabel(domain)}
                              </span>
                              <span className="tabular-nums font-semibold text-[#1D1D1F]">
                                {formatSubscoreValue(val)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {/* 精简未答必选项跳转（绝不堆在答题区上方） */}
                    {evaluation.completion.missingRequiredItems.length > 0 ? (
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <StatusPill
                            status="warning"
                            label="尚有未填必答题"
                            count={evaluation.completion.missingRequiredItems.length}
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5 max-h-[120px] overflow-y-auto">
                          {evaluation.completion.missingRequiredItems.map((itemCode) => (
                            <button
                              key={itemCode}
                              type="button"
                              onClick={() => onJumpToMissingItem?.(itemCode)}
                              className="rounded-[7px] border border-black/[0.1] bg-[#F5F5F7] px-2.5 py-1 text-[12px] text-[#1D1D1F] hover:border-[#0071E3] hover:text-[#0071E3] cursor-pointer"
                            >
                              {formatItemChipLabel(itemCode)}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <StatusPill status="completed" label="适用必答题已全部完成" />
                    )}
                  </>
                ) : (
                  <p className="rounded-[12px] bg-[#F5F5F7] p-4 text-[13px] text-[#6E6E73]">
                    填完题目后这里会自动算出各分项和总分，不用手算。
                  </p>
                )}
              </TabsContent>

              <TabsContent value="sop" className="flex flex-col gap-3">
                <div className="rounded-[12px] bg-[#F5F5F7] p-4 text-[13px] leading-relaxed text-[#1D1D1F]">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#6E6E73]">
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      标准施测指导语
                    </span>
                    {sourcePageRef ? <Badge tone="neutral">{sourcePageRef}</Badge> : null}
                  </div>
                  <p className="whitespace-pre-line">
                    {sopGuideText ?? '当前题项请按纸质原件规范指导语自然提问，保持温和语速。'}
                  </p>
                </div>
                {sourceInspectorSlot}
              </TabsContent>
            </Tabs>

            {/* 右侧底部：题级计时器（暂停休息时自动冻结） */}
            {itemTimer ? (
              <div className="mt-4 rounded-[12px] border border-black/[0.08] bg-[#F5F5F7] p-3.5">
                <div className="flex items-center justify-between text-[12px] text-[#6E6E73]">
                  <span className="font-medium">{itemTimer.label}</span>
                  {itemTimer.limitSeconds ? (
                    <span className="tabular-nums">限时 {itemTimer.limitSeconds}s</span>
                  ) : null}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="tabular-nums text-[24px] font-semibold text-[#1D1D1F] leading-none">
                    {formatTimerClock(itemTimer.elapsedSeconds)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant={itemTimer.running ? 'secondary' : 'primary'}
                      size="xs"
                      disabled={isPaused}
                      onClick={itemTimer.onToggle}
                    >
                      {itemTimer.running ? '暂停' : '开始'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="iconSm"
                      onClick={itemTimer.onReset}
                      aria-label="重置本题计时器"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-[#6E6E73]" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}
          </aside>
        ) : null}
      </div>
    </div>
  );
}

/** 别名导出，便于不同模块语义化引用 */
export const AssessmentShell = AssessmentWorkspaceShell;
