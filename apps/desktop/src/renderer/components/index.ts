// UI 基础原语（shadcn/ui + Radix UI + Apple 极简视觉规范）
export { cn } from './ui/cn';
export { Button, buttonVariants, type ButtonProps } from './ui/Button';
export {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  type CardProps,
} from './ui/Card';
export {
  Badge,
  badgeVariants,
  StatusPill,
  type BadgeProps,
  type SemanticStatusKind,
  type StatusPillProps,
} from './ui/Badge';
export {
  Input,
  Textarea,
  Label,
  type InputProps,
  type TextareaProps,
  type LabelProps,
} from './ui/Input';
export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  type DialogContentProps,
} from './ui/Dialog';
export { Tabs, TabsList, TabsTrigger, TabsContent } from './ui/Tabs';
export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectItem,
} from './ui/Select';
export { Switch } from './ui/Switch';
export { Progress, type ProgressProps } from './ui/Progress';
export { TooltipProvider, Tooltip, TooltipTrigger, TooltipContent } from './ui/Tooltip';
export { ScrollArea } from './ui/ScrollArea';

// 桌面主窗口外壳、融合标题栏与全局 Ctrl+K 命令面板
export { TitleBar, type TitleBarProps } from './layout/TitleBar';
export { AppShell, type AppShellProps, type NavItem } from './layout/AppShell';
export {
  CommandPaletteModal,
  type CommandPaletteModalProps,
  type CommandPaletteItem,
} from './layout/CommandPaletteModal';

// 首页工作台（KPI 概览、待评患者队列与 3 套临床预设套餐）
export {
  StatSummaryGrid,
  type StatSummaryGridProps,
  type DashboardStatFilter,
} from './workbench/StatSummaryGrid';
export {
  PatientQueueList,
  DashboardView,
  type PatientQueueListProps,
  type PatientQueueItem,
  type QueueStatusFilter,
  type DashboardViewProps,
} from './workbench/PatientQueueList';
export {
  BundleSelectorModal,
  DEFAULT_CLINICAL_BUNDLES,
  type BundleSelectorModalProps,
  type BundleOptionItem,
  type ScaleChipItem,
} from './workbench/BundleSelectorModal';

// 三栏专注医护施测外壳与多模态辅助控件
export {
  DelayedRecallBanner,
  type DelayedRecallBannerProps,
  type ActiveDelayedTimer,
} from './assessment/DelayedRecallBanner';
export { MissingStatusBar, type MissingStatusBarProps } from './assessment/MissingStatusBar';
export { VoiceDraftCard, type VoiceDraftCardProps } from './assessment/VoiceDraftCard';
export { KeypadHintBar, type KeypadHintBarProps } from './assessment/KeypadHintBar';
export {
  AssessmentWorkspaceShell,
  AssessmentShell,
  type AssessmentWorkspaceShellProps,
  type ScaleNavItem,
  type PatientHeaderContext,
  type ItemTimerDisplay,
} from './assessment/AssessmentWorkspaceShell';
export {
  formatCutoffFlagLabel,
  formatSubscoreLabel,
  formatSubscoreValue,
  formatItemChipLabel,
} from './assessment/clinical-labels';

// 患者独立适老屏（大字高对比、400ms 防手抖连点锁、正式画布合规管控、柔和弹层）
export {
  PatientScreenShell,
  type PatientScreenShellProps,
} from './patient-screen/PatientScreenShell';
export {
  PatientQuestionCard,
  type PatientQuestionCardProps,
  type PatientQuestionOption,
} from './patient-screen/PatientQuestionCard';
export {
  PatientStimulusFrame,
  type PatientStimulusFrameProps,
} from './patient-screen/PatientStimulusFrame';
export {
  PatientRestScreen,
  PatientConfirmDialog,
  PatientScreenView,
  type PatientRestScreenProps,
  type PatientConfirmDialogProps,
  type PatientScreenViewProps,
} from './patient-screen/PatientOverlays';

// 院内查询统计、Apple Health 风格 A4 临床评估单与家属照护备忘卡
export {
  FilterCapsuleBar,
  type FilterCapsuleBarProps,
  type ReportFilterValues,
  type SelectOptionItem,
} from './reports/FilterCapsuleBar';
export {
  ClinicalReportCard,
  ClinicalSummaryCard,
  type ClinicalReportCardProps,
  type ClinicalReportScaleRow,
} from './reports/ClinicalReportCard';
export { FamilyCareMemoCard, type FamilyCareMemoCardProps } from './reports/FamilyCareMemoCard';

// 38+ 清爽原创离线 SVG 视觉刺激图库（BNT-30、MMSE 五边形、MoCA-B、ADAS Q4）
export { BNT_SVG_METAS, type BntSvgMeta } from './stimuli/bnt-drawings';
export {
  StimulusSvg,
  STIMULUS_CATALOG,
  STIMULUS_ASSET_IDS,
  normalizeStimulusId,
  getStimulusMeta,
  hasStimulusAsset,
  type StimulusAssetMeta,
  type StimulusSvgProps,
} from './stimuli/StimulusSvgLibrary';

// 8 张高频核心量表专属互动临床组件
export {
  WordTrialMatrix,
  type WordTrialMatrixProps,
  type WordTrialItem,
  type WordTrialColumn,
} from './scales/WordTrialMatrix';
export {
  BntStimulusStage,
  type BntStimulusStageProps,
  type BntCardMetadata,
  type BntCardResponse,
} from './scales/BntStimulusStage';
export {
  DrawingCanvasCard,
  type DrawingCanvasCardProps,
  type DrawingStrokePoint,
  type DrawingStrokeRecord,
  type DrawingSnapshot,
} from './scales/DrawingCanvasCard';
export {
  CdrDualComparePanel,
  DEFAULT_CDR_DOMAINS,
  type CdrDualComparePanelProps,
  type CdrScoreValue,
  type CdrCompareTopic,
  type CdrDomainDefinition,
} from './scales/CdrDualComparePanel';
export {
  AdasRecognitionMatrix,
  type AdasRecognitionMatrixProps,
  type AdasRecognitionWord,
  type RecognitionChoice,
} from './scales/AdasRecognitionMatrix';
export { MmseSerialSevenCard, type MmseSerialSevenCardProps } from './scales/MmseSerialSevenCard';

// 家属独立填写配对弹窗与本机离线语音审核面板
export {
  FamilyPairingModal,
  type FamilyPairingModalProps,
} from './collaboration/FamilyPairingModal';
export {
  OfflineVoiceAssistPanel,
  type OfflineVoiceAssistPanelProps,
} from './collaboration/OfflineVoiceAssistPanel';
