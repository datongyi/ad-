import * as React from 'react';
import { AlertTriangle, CheckCircle2, Clock, ShieldCheck, Users } from 'lucide-react';
import type { AmbiguityCandidate } from '@ad/shared-types';
import { Badge, StatusPill } from '../ui/Badge';
import { Textarea } from '../ui/Input';
import { cn } from '../ui/cn';

export type CdrScoreValue = 0 | 0.5 | 1 | 2 | 3;

export interface CdrCompareTopic {
  topicId: string;
  label: string;
  informantNote: string | null;
  patientAnswer: string;
}

export interface CdrDomainDefinition {
  domainKey: string;
  label: string;
  anchors: Record<CdrScoreValue, string>;
}

export const DEFAULT_CDR_DOMAINS: readonly CdrDomainDefinition[] = [
  {
    domainKey: 'memory',
    label: '记忆（核心域）',
    anchors: {
      0: '无明显记忆减退，或偶有轻微健忘',
      0.5: '持续轻度健忘，能回忆部分事件',
      1: '中度近事遗忘，已影响日常活动',
      2: '重度记忆障碍，仅记得早年深刻往事',
      3: '极重度记忆丧失，仅留零星片段',
    },
  },
  {
    domainKey: 'orientation',
    label: '定向力',
    anchors: {
      0: '时间、地点完全清楚',
      0.5: '时间偶有轻度偏差，地点清楚',
      1: '时间定向有困难，熟悉地点偶迷糊',
      2: '时间多不清楚，地点常混淆',
      3: '仅能辨认人物，时间地点均不清',
    },
  },
  {
    domainKey: 'judgment',
    label: '判断与解决问题',
    anchors: {
      0: '处理日常事务与财务判断正常',
      0.5: '处理较复杂问题略有吃力',
      1: '解决问题中度困难，社会判断力尚可',
      2: '处理问题严重受损，判断力明显下降',
      3: '完全无法作出判断或解决问题',
    },
  },
  {
    domainKey: 'community',
    label: '社会事务',
    anchors: {
      0: '独立工作、购物与社交正常',
      0.5: '此类活动轻度效率下降',
      1: '无法完全独立处理，外观尚可应付',
      2: '离家后无法独立活动，看似能外出',
      3: '明显无法独自离家参与社会活动',
    },
  },
  {
    domainKey: 'home_hobbies',
    label: '家庭生活与爱好',
    anchors: {
      0: '家务、兴趣爱好保持良好',
      0.5: '复杂家务或兴趣略有减退',
      1: '放弃较难家务与复杂爱好',
      2: '仅能做极简单家务，兴趣非常局限',
      3: '家中已无明显独立生活功能',
    },
  },
  {
    domainKey: 'personal_care',
    label: '个人生活照料',
    anchors: {
      0: '穿衣洗漱饮食完全自理',
      0.5: '完全自理（个人照料无 0.5 档）',
      1: '偶需提醒穿衣或整理个人卫生',
      2: '穿衣、洗漱与物品整理需他人协助',
      3: '个人照料高度依赖他人，常伴失禁',
    },
  },
] as const;

const CDR_LEVELS: readonly CdrScoreValue[] = [0, 0.5, 1, 2, 3];

export interface CdrDualComparePanelProps {
  informantSubmitted: boolean;
  informantRelation?: string | null;
  compareTopics: readonly CdrCompareTopic[];
  onPatientAnswerChange: (topicId: string, value: string) => void;
  domains?: readonly CdrDomainDefinition[];
  domainScores: Record<string, CdrScoreValue | null>;
  onDomainScoreChange: (domainKey: string, score: CdrScoreValue) => void;
  /** 隐藏标题旁重复的家属提交状态徽章（外层顶部栏已展示时传 true） */
  hideDuplicateStatusBadge?: boolean;
  /** 命中 AMB-01 规则冲突时展示双候选值供复核医师确认 */
  needsReview?: boolean;
  ambiguityCandidates?: readonly AmbiguityCandidate[];
  selectedCandidateScore?: string | null;
  onSelectAmbiguityCandidate?: (candidateScore: string) => void;
  className?: string;
}

/**
 * CDR 双路对照面板（扁平化整体 2 列细线对照表 + 2 列紧凑六域锚点 + AMB-01 冲突确认）
 */
export function CdrDualComparePanel({
  informantSubmitted,
  informantRelation,
  compareTopics,
  onPatientAnswerChange,
  domains = DEFAULT_CDR_DOMAINS,
  domainScores,
  onDomainScoreChange,
  hideDuplicateStatusBadge = false,
  needsReview = false,
  ambiguityCandidates = [],
  selectedCandidateScore = null,
  onSelectAmbiguityCandidate,
  className,
}: CdrDualComparePanelProps): React.JSX.Element {
  return (
    <div className={cn('flex flex-col gap-5', className)}>
      {/* 顶部双路状态说明 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#005EC4]" aria-hidden="true" />
          <h3 className="text-[15px] font-semibold text-[#16191F]">家属与受试者双路核对</h3>
          {!hideDuplicateStatusBadge ? (
            informantSubmitted ? (
              <StatusPill
                status="completed"
                label={`家属（${informantRelation ?? '知情者'}）已提交`}
              />
            ) : (
              <StatusPill status="warning" label="等待家属独立填写" />
            )
          ) : null}
        </div>
        <span className="inline-flex items-center gap-1 text-[12px] text-[#4E5563]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#16793B]" aria-hidden="true" />
          左栏家属描述仅医生可见，不会显示在老人屏幕上
        </span>
      </div>

      {/* 扁平化整体 2 列细线对照表（终结 3 层套盒） */}
      <div className="rounded-[10px] border border-[rgba(15,23,42,0.08)] overflow-hidden divide-y divide-[rgba(15,23,42,0.06)]">
        {/* 共享表头行 */}
        <div className="hidden md:grid md:grid-cols-[44%_56%] bg-[#F3F5F8] px-4 py-2 text-[12px] font-semibold text-[#4E5563]">
          <span>家属独立叙述（仅医生可见）</span>
          <span className="pl-4">老人当面核对（空白独立记录）</span>
        </div>

        {compareTopics.map((topic) => (
          <div
            key={topic.topicId}
            className="grid grid-cols-1 md:grid-cols-[44%_56%] divide-y md:divide-y-0 md:divide-x divide-[rgba(15,23,42,0.06)]"
          >
            <div className="flex flex-col gap-1 bg-[#FAFBFD] px-4 py-3">
              <span className="text-[12px] font-semibold text-[#005EC4]">{topic.label}</span>
              <p className="text-[13px] leading-relaxed text-[#16191F] whitespace-pre-line">
                {topic.informantNote ? (
                  topic.informantNote
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#646C79]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    暂未收到家属填写记录
                  </span>
                )}
              </p>
            </div>

            <div className="flex flex-col gap-1.5 bg-white px-4 py-2.5">
              <label htmlFor={`cdr-patient-${topic.topicId}`} className="sr-only">
                老人当面核对 · {topic.label}
              </label>
              <Textarea
                id={`cdr-patient-${topic.topicId}`}
                value={topic.patientAnswer}
                onChange={(e) => onPatientAnswerChange(topic.topicId, e.target.value)}
                placeholder={`请直接提问老人核对「${topic.label}」并记录回答`}
                className="min-h-[56px] text-[13px]"
              />
            </div>
          </div>
        ))}
      </div>

      {/* 六域评分紧凑 2 列网格 */}
      <div className="flex flex-col gap-2.5">
        <h4 className="text-[14px] font-semibold text-[#16191F]">
          六大领域评分（点击分值查看通俗说明）
        </h4>
        <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
          {domains.map((domain) => {
            const currentScore = domainScores[domain.domainKey] ?? null;
            const anchorText =
              currentScore !== null
                ? domain.anchors[currentScore]
                : '请结合上方双路核对选择最符合的分档';

            return (
              <div
                key={domain.domainKey}
                className="flex flex-col gap-2 rounded-[10px] border border-[rgba(15,23,42,0.08)] bg-white p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[14px] font-semibold text-[#16191F]">{domain.label}</span>

                  <div
                    role="group"
                    aria-label={`${domain.label}评分`}
                    className="flex flex-wrap items-center gap-1"
                  >
                    {CDR_LEVELS.map((level) => {
                      if (domain.domainKey === 'personal_care' && level === 0.5) {
                        return null;
                      }
                      const active = currentScore === level;
                      return (
                        <button
                          key={level}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onDomainScoreChange(domain.domainKey, level)}
                          className={cn(
                            'min-w-[38px] rounded-[6px] border px-2 py-1 text-[13px] font-semibold tabular-nums transition-colors cursor-pointer',
                            active
                              ? 'border-[#0071E3] bg-[#0071E3] text-white'
                              : 'border-[rgba(15,23,42,0.10)] bg-[#F3F5F8] text-[#16191F] hover:border-[rgba(15,23,42,0.22)]',
                          )}
                        >
                          {level}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <p className="text-[12px] text-[#4E5563] leading-relaxed">{anchorText}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* AMB-01 规则冲突双候选确认卡 */}
      {needsReview ? (
        <div
          role="region"
          aria-label="CDR 规则冲突复核确认"
          className="flex flex-col gap-3 rounded-[10px] border border-[#9A4800]/25 bg-[#FFF5E6] p-4"
        >
          <div className="flex items-start gap-2 text-[#9A4800]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-[14px] font-semibold">
                当前六域分值同时符合多条 CDR 总体分期条款（AMB-01），请医师人工确认
              </p>
              <p className="mt-0.5 text-[12px]">
                系统已保留完整六域分与 CDR-SB 框总分，不会擅自替代医生选定最终总体分期。
              </p>
            </div>
          </div>

          {ambiguityCandidates.length > 0 ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ambiguityCandidates.map((cand) => {
                const picked = selectedCandidateScore === cand.candidateScore;
                return (
                  <button
                    key={`${cand.ruleId}-${cand.candidateScore}`}
                    type="button"
                    aria-pressed={picked}
                    onClick={() => onSelectAmbiguityCandidate?.(cand.candidateScore)}
                    className={cn(
                      'flex flex-col items-start gap-1 rounded-[8px] border p-3 text-left transition-all cursor-pointer',
                      picked
                        ? 'border-[#0071E3] bg-white ring-2 ring-[#0071E3]/20'
                        : 'border-[#9A4800]/20 bg-white/90 hover:bg-white',
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-[14px] font-semibold text-[#16191F] tabular-nums">
                        候选 CDR {cand.candidateScore}
                      </span>
                      {picked ? (
                        <CheckCircle2 className="h-4 w-4 text-[#005EC4]" aria-hidden="true" />
                      ) : (
                        <Badge tone="warning">{cand.label}</Badge>
                      )}
                    </div>
                    <span className="text-[12px] text-[#4E5563] leading-relaxed">
                      {cand.explanation}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
