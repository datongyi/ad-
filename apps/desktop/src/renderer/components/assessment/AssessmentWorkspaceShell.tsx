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
  /** 置于底部「上一题/下一题」动作条下方画布上的轻量微提示插槽（如无框 KeypadHintBar） */
  footerHintSlot?: React.ReactNode;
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

const DEFAULT_VISIBLE_MISSING_CHIPS = 6;

function formatTimerClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * 三栏专注医护量表施测外壳（224px 实色量表导航 + 60.6% 黄金中栏聚焦卡 + 288px 三段式右检查器）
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
  footerHintSlot,
  onPrevStep,
  onNextStep,
  canGoPrev = false,
  canGoNext = false,
  onSubmitScale,
  canSubmitScale = false,
}: AssessmentWorkspaceShellProps): React.JSX.Element {
  const [inspectorOpen, setInspectorOpen] = React.useState(true);
  const [collapsedCategories, setCollapsedCategories] = React.useState<Record<string, boolean>>({});
  const [showAllMissingChips, setShowAllMissingChips] = React.useState(false);

  React.useEffect(() => {
    setShowAllMissingChips(false);
  }, [activeScaleCode]);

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

  const missingItems = evaluation?.completion.missingRequiredItems ?? [];
  const visibleMissingItems = showAllMissingChips
    ? missingItems
    : missingItems.slice(0, DEFAULT_VISIBLE_MISSING_CHIPS);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#F5F6F8]">
      {/* 44px 紧凑施测上下文顶栏（承接返回、患者摘要、双屏/暂停控制、延时提醒与自动保存） */}
      <div className="no-print flex min-h-[44px] flex-wrap items-center justify-between gap-2.5 border-b border-[rgba(15,23,42,0.07)] bg-white px-4 py-1.5">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <Button variant="ghost" size="xs" onClick={onBackToWorkbench}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>返回工作台</span>
          </Button>

          <span className="h-4 w-px bg-[rgba(15,23,42,0.10)]" aria-hidden="true" />

          <div className="flex flex-wrap items-center gap-2 text-[13px] min-w-0">
            <span className="font-semibold text-[#16191F]">{patientContext.displayName}</span>
            <span className="text-[#4E5563] tabular-nums">
              {patientContext.age}岁 · {EDU_SHORT_LABELS[patientContext.eduLevel]}
              {typeof patientContext.eduYears === 'number' ? `(${patientContext.eduYears}年)` : ''}
            </span>
            <Badge tone="neutral" className="tabular-nums">
              {patientContext.localMrn}
            </Badge>
            {patientContext.informantRelation ? (
              <span className="text-[12px] text-[#4E5563]">
                知情者：{patientContext.informantRelation}
              </span>
            ) : null}
          </div>
        </div>

        {/* 右侧 3 逻辑组：① 双屏/暂停/延时胶囊 ② 静默自动保存 ③ 折叠右栏 */}
        <div className="flex flex-wrap items-center gap-2">
          {delayedTimers.length > 0 && onJumpToDelayedTimer ? (
            <DelayedRecallBanner timers={delayedTimers} onJumpToTimer={onJumpToDelayedTimer} />
          ) : null}

          {onPushToPatientScreen ? (
            <Button
              variant={dualScreenActive ? 'subtle' : 'secondary'}
              size="xs"
              onClick={onPushToPatientScreen}
            >
              <Monitor className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {dualScreenActive
                  ? `患者屏已连${dualScreenModeLabel ? ` · ${dualScreenModeLabel}` : ''}`
                  : '推送至患者屏'}
              </span>
            </Button>
          ) : null}

          {onTogglePause ? (
            <Button variant={isPaused ? 'primary' : 'secondary'} size="xs" onClick={onTogglePause}>
              {isPaused ? (
                <>
                  <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>恢复评估与计时</span>
                </>
              ) : (
                <>
                  <Coffee className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>发休息提示 / 暂停</span>
                </>
              )}
            </Button>
          ) : null}

          <span className="h-4 w-px bg-[rgba(15,23,42,0.08)]" aria-hidden="true" />

          <span
            role="status"
            className="inline-flex items-center gap-1.5 text-[12px] text-[#4E5563] tabular-nums"
          >
            {saveState === 'saving' ? (
              <>
                <Clock className="h-3.5 w-3.5 text-[#005EC4]" aria-hidden="true" />
                <span>自动保存中...</span>
              </>
            ) : saveState === 'saved' ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#16793B]" aria-hidden="true" />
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
              <PanelRightClose className="h-4 w-4 text-[#4E5563]" aria-hidden="true" />
            ) : (
              <PanelRightOpen className="h-4 w-4 text-[#4E5563]" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>

      {/* 三栏主体 */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* 左栏：224px 实色纯量表导航（100% 纵高，绝不与主侧栏叠磨砂，无底部遮挡） */}
        <aside
          aria-label="本次访视量表导航"
          className="no-print flex w-[224px] shrink-0 flex-col border-r border-[rgba(15,23,42,0.07)] bg-[#FAFBFD]"
        >
          <div className="flex-1 overflow-y-auto px-2.5 py-3">
            <div className="mb-2 flex items-center justify-between px-2 text-[12px] font-semibold text-[#4E5563]">
              <span>本次评估导航</span>
              <span className="tabular-nums text-[#646C79]">{scaleNavItems.length} 张表</span>
            </div>

            <div className="flex flex-col gap-2">
              {groupedScales.map(([category, items]) => {
                const collapsed = Boolean(collapsedCategories[category]);
                return (
                  <div key={category} className="flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => toggleCategory(category)}
                      className="flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-[12px] font-semibold text-[#4E5563] hover:bg-[rgba(15,23,42,0.04)] cursor-pointer"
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
                                'relative flex items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] transition-colors cursor-pointer',
                                isActive
                                  ? 'bg-[#0071E3]/[0.085] text-[#005EC4] font-semibold'
                                  : 'text-[#16191F] hover:bg-[rgba(15,23,42,0.04)]',
                              )}
                            >
                              {isActive ? (
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute left-0 top-1/2 h-3.5 w-[3px] -translate-y-1/2 rounded-[2px] bg-[#0071E3] shadow-[0_0_8px_rgba(0,113,227,0.36)]"
                                />
                              ) : null}

                              <span className="flex items-center gap-2 min-w-0">
                                <span
                                  className={cn(
                                    'h-2 w-2 shrink-0 rounded-full',
                                    scale.status === 'completed'
                                      ? 'bg-[#16793B]'
                                      : scale.status === 'needs_review'
                                        ? 'bg-[#9A4800]'
                                        : scale.status === 'in_progress'
                                          ? 'bg-[#0071E3]'
                                          : 'bg-[rgba(15,23,42,0.18)]',
                                  )}
                                  aria-hidden="true"
                                />
                                <span className="truncate">{scale.shortName}</span>
                              </span>

                              <span
                                className={cn(
                                  'tabular-nums shrink-0 text-[12px]',
                                  isActive ? 'text-[#005EC4]' : 'text-[#646C79]',
                                )}
                              >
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
        </aside>

        {/* 中栏：黄金比例聚焦答题舞台 */}
        <section
          aria-label="当前量表答题区"
          className="flex flex-1 min-w-0 flex-col overflow-y-auto px-6 py-5"
        >
          <div className="mx-auto flex w-full max-w-[820px] flex-col gap-3.5">
            {/* 中途疲劳暂停横幅 */}
            {isPaused ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#9A4800]/20 bg-[#FFF5E6] px-4 py-3 text-[#9A4800]"
              >
                <div className="flex items-center gap-2 text-[13px] font-medium">
                  <Coffee className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>已暂停评估，计时器已停表，稍后可接着这一题继续</span>
                </div>
                {onTogglePause ? (
                  <Button variant="primary" size="xs" onClick={onTogglePause}>
                    恢复施测
                  </Button>
                ) : null}
              </div>
            ) : null}

            {/* 当前量表标题与纤细 4px 进度条 */}
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h1 className="text-[19px] font-semibold tracking-[-0.015em] text-[#16191F] leading-[1.35]">
                  {currentScaleTitle}
                </h1>
                {currentStepLabel ? (
                  <span className="tabular-nums text-[13px] font-medium text-[#4E5563]">
                    {currentStepLabel}
                  </span>
                ) : null}
              </div>
              <Progress
                value={progressPercent}
                tone={progressPercent === 100 ? 'success' : 'brand'}
                className="h-1"
              />
            </div>

            {/* 聚焦纯白答题卡 */}
            <Card className="p-5 flex flex-col gap-4">{children}</Card>

            {/* 底部切题与提交动作条 */}
            <div className="no-print flex items-center justify-between gap-3 pt-0.5">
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

            {/* 底部画布轻量辅助提示插槽（如无外框 KeypadHintBar） */}
            {footerHintSlot ? <div className="no-print">{footerHintSlot}</div> : null}
          </div>
        </section>

        {/* 右栏：288px 严格 3 段 Flex 实时计分与原卷 SOP 栏（顶固定 + 中滚动 + 底固定 52px 计时） */}
        {inspectorOpen ? (
          <aside
            aria-label="实时计分与临床指导语参考栏"
            className="no-print flex h-full w-[288px] shrink-0 flex-col overflow-hidden border-l border-[rgba(15,23,42,0.07)] bg-white"
          >
            <Tabs defaultValue="scoring" className="flex flex-1 min-h-0 flex-col overflow-hidden">
              {/* 顶段：分段控制 */}
              <div className="shrink-0 border-b border-[rgba(15,23,42,0.06)] px-3.5 pt-3.5 pb-2.5">
                <TabsList className="w-full grid grid-cols-2">
                  <TabsTrigger value="scoring">实时计分</TabsTrigger>
                  <TabsTrigger value="sop">SOP / 原卷</TabsTrigger>
                </TabsList>
              </div>

              {/* 中段：独立滚动区 */}
              <TabsContent
                value="scoring"
                className="mt-0 flex-1 min-h-0 overflow-y-auto px-3.5 py-3 flex flex-col gap-3"
              >
                {evaluation ? (
                  <>
                    {/* 紧凑自动总分凹槽 */}
                    <div className="rounded-[10px] bg-[#F3F5F8] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-medium text-[#4E5563]">自动计算总分</span>
                        {evaluation.cutoffFlag ? (
                          <Badge tone="info">{formatCutoffFlagLabel(evaluation.cutoffFlag)}</Badge>
                        ) : null}
                      </div>

                      <div className="mt-1.5 flex items-baseline gap-2">
                        <span className="tabular-nums text-[24px] font-semibold text-[#16191F] leading-none">
                          {evaluation.totalScore ?? '—'}
                        </span>
                        {evaluation.exactFraction ? (
                          <span className="tabular-nums text-[12px] text-[#4E5563]">
                            精确分数 {evaluation.exactFraction}
                          </span>
                        ) : null}
                      </div>

                      {cutoffHint ? (
                        <p className="mt-1.5 text-[12px] text-[#4E5563] leading-relaxed">
                          {cutoffHint}
                        </p>
                      ) : null}
                    </div>

                    {/* CDR 临床歧义人工裁决提示 */}
                    {evaluation.needsReview ? (
                      <div className="rounded-[10px] border border-[#9A4800]/20 bg-[#FFF5E6] p-3 text-[12px] text-[#9A4800]">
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

                    {/* 无外描边细线分项维度 */}
                    {Object.keys(evaluation.subscores).length > 0 ? (
                      <div className="flex flex-col gap-1">
                        <h3 className="text-[12px] font-semibold text-[#4E5563]">分项维度预览</h3>
                        <div className="divide-y divide-[rgba(15,23,42,0.05)]">
                          {Object.entries(evaluation.subscores).map(([domain, val]) => (
                            <div
                              key={domain}
                              className="flex items-center justify-between py-1.5 text-[13px]"
                            >
                              <span className="text-[#4E5563] truncate pr-2">
                                {formatSubscoreLabel(domain)}
                              </span>
                              <span className="tabular-nums font-semibold text-[#16191F] shrink-0">
                                {formatSubscoreValue(val)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {/* 未填必答题跳转（不裁切；默认展示前 6 颗完整芯片，超出可展开） */}
                    {missingItems.length > 0 ? (
                      <div className="flex flex-col gap-2 pt-1 border-t border-[rgba(15,23,42,0.06)]">
                        <div className="flex items-center justify-between gap-2">
                          <StatusPill
                            status="warning"
                            label="尚有未填必答题"
                            count={missingItems.length}
                          />
                          {missingItems.length > DEFAULT_VISIBLE_MISSING_CHIPS ? (
                            <button
                              type="button"
                              onClick={() => setShowAllMissingChips((prev) => !prev)}
                              className="text-[12px] font-medium text-[#005EC4] hover:underline cursor-pointer"
                            >
                              {showAllMissingChips ? '收起' : `查看全部 ${missingItems.length} 项`}
                            </button>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {visibleMissingItems.map((itemCode) => (
                            <button
                              key={itemCode}
                              type="button"
                              onClick={() => onJumpToMissingItem?.(itemCode)}
                              className="rounded-[6px] border border-[rgba(15,23,42,0.10)] bg-[#F3F5F8] px-2 py-1 text-[12px] text-[#16191F] hover:border-[#0071E3] hover:text-[#005EC4] transition-colors cursor-pointer"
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
                  <p className="rounded-[10px] bg-[#F3F5F8] p-3.5 text-[13px] text-[#4E5563]">
                    填完题目后这里会自动算出各分项和总分，不用手算。
                  </p>
                )}
              </TabsContent>

              <TabsContent
                value="sop"
                className="mt-0 flex-1 min-h-0 overflow-y-auto px-3.5 py-3 flex flex-col gap-3"
              >
                <div className="rounded-[10px] bg-[#F3F5F8] p-3.5 text-[13px] leading-relaxed text-[#16191F]">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#4E5563]">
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

            {/* 底段：固定 52px 紧凑单行计时条（永不被挤出视口） */}
            {itemTimer ? (
              <div className="shrink-0 flex h-[52px] items-center justify-between gap-2 border-t border-[rgba(15,23,42,0.07)] bg-[#FAFBFD] px-3.5">
                <div className="flex flex-col leading-tight min-w-0">
                  <span className="text-[12px] font-medium text-[#4E5563] truncate">
                    {itemTimer.label}
                  </span>
                  {itemTimer.limitSeconds ? (
                    <span className="tabular-nums text-[12px] text-[#646C79]">
                      限时 {itemTimer.limitSeconds}s
                    </span>
                  ) : null}
                </div>

                <span className="tabular-nums text-[20px] font-semibold text-[#16191F] leading-none">
                  {formatTimerClock(itemTimer.elapsedSeconds)}
                </span>

                <div className="flex items-center gap-1 shrink-0">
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
                    <RotateCcw className="h-3.5 w-3.5 text-[#4E5563]" aria-hidden="true" />
                  </Button>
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
