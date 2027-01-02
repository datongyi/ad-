import * as React from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Badge, StatusPill } from '../ui/Badge';
import { Button } from '../ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/Dialog';
import { cn } from '../ui/cn';

export interface FamilyPairingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientName?: string;
  /** 院内正规 HTTPS 链接或断网本地网关链接 */
  shareUrl: string;
  /** 6 位一次性配对数字码 */
  pairCode: string;
  /** 由上层用 qrcode 生成的 Data URL 图片 */
  qrCodeDataUrl?: string | null;
  channelMode: 'hospital_https' | 'local_lan';
  submitted: boolean;
  submittedScales?: readonly string[];
  submittedAtLabel?: string | null;
  onRefreshSession?: () => void;
  onCopyUrl?: (url: string) => Promise<void> | void;
}

function formatSixDigitCode(code: string): string {
  const clean = code.replace(/\s+/g, '');
  if (clean.length === 6) {
    return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  }
  return code;
}

/**
 * 家属独立填写配对弹窗（500px 均衡构图、AAA 绿底隐私条、无嵌套外框浅底配对区）
 */
export function FamilyPairingModal({
  open,
  onOpenChange,
  patientName,
  shareUrl,
  pairCode,
  qrCodeDataUrl,
  channelMode,
  submitted,
  submittedScales = [],
  submittedAtLabel,
  onRefreshSession,
  onCopyUrl,
}: FamilyPairingModalProps): React.JSX.Element {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async (): Promise<void> => {
    if (onCopyUrl) {
      await onCopyUrl(shareUrl);
    } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[500px]">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle>家属独立填写问卷</DialogTitle>
            <Badge tone={channelMode === 'hospital_https' ? 'info' : 'warning'}>
              {channelMode === 'hospital_https' ? (
                <>
                  <Wifi className="h-3 w-3" aria-hidden="true" />
                  院内加密通道
                </>
              ) : (
                <>
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  诊室离线直连
                </>
              )}
            </Badge>
          </div>
          <DialogDescription>
            {patientName
              ? `受试者：${patientName} · 请让家属在候诊区或隔桌扫码填写知情者问卷`
              : '请让家属在候诊区或隔桌用手机或平板扫码填写知情者问卷'}
          </DialogDescription>
        </DialogHeader>

        {/* AAA 对比度安心单向隔离提示 */}
        <div className="flex items-start gap-2.5 rounded-[8px] bg-[#ECF8F0] border border-[#16793B]/20 px-3.5 py-2.5 text-[12.5px] text-[#145C2E]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#16793B]" aria-hidden="true" />
          <p className="leading-relaxed">
            不用装软件、不用注册账号；家属填完后只会发给医生参考，
            <strong>绝不会出现在老人的屏幕上</strong>，交卷后链接自动失效。
          </p>
        </div>

        {/* 无外描边浅冷底配对区 */}
        <div className="mt-3.5 flex flex-col items-center gap-4 rounded-[10px] bg-[#F3F5F8] p-4">
          {submitted ? (
            <div className="flex flex-col items-center gap-2 text-center py-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#ECF8F0] text-[#16793B]">
                <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
              </div>
              <StatusPill status="completed" label="家属已提交" />
              <p className="text-[14px] font-medium text-[#16191F]">
                知情者观察记录已实时同步到医生端
                {submittedAtLabel ? `（${submittedAtLabel}）` : ''}
              </p>
              {submittedScales.length > 0 ? (
                <div className="mt-1 flex flex-wrap justify-center gap-1.5">
                  {submittedScales.map((s) => (
                    <Badge key={s} tone="success">
                      {s}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <>
              {/* 等高居中二维码 + 6 位配对码 */}
              <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-5">
                <div className="flex h-[144px] w-[144px] shrink-0 items-center justify-center rounded-[10px] border border-[rgba(15,23,42,0.08)] bg-white p-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  {qrCodeDataUrl ? (
                    <img
                      src={qrCodeDataUrl}
                      alt="家属填写一次性二维码"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-[#4E5563]">
                      <QrCode className="h-11 w-11 opacity-60" aria-hidden="true" />
                      <span className="text-[12px]">正在生成二维码</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-col items-center sm:items-start gap-2">
                  <span className="text-[12px] font-medium text-[#4E5563]">
                    或直接在浏览器输入 6 位配对码
                  </span>
                  <div
                    data-testid="family-pair-code"
                    className="rounded-[8px] bg-white border border-[rgba(15,23,42,0.10)] px-4 py-2 text-[26px] font-semibold tracking-[0.14em] text-[#16191F] tabular-nums"
                  >
                    {formatSixDigitCode(pairCode)}
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-[#005EC4]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    等待家属扫码填写中...（30 分钟有效）
                  </span>
                </div>
              </div>

              {/* 36px 紧凑复制链接行 */}
              <div className="flex h-9 w-full items-center gap-2 rounded-[8px] border border-[rgba(15,23,42,0.08)] bg-white px-3">
                <span className="flex-1 truncate font-mono text-[12px] text-[#4E5563]">
                  {shareUrl}
                </span>
                <Button
                  variant={copied ? 'subtle' : 'secondary'}
                  size="xs"
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>已复制</span>
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>复制链接</span>
                    </>
                  )}
                </Button>
              </div>
            </>
          )}
        </div>

        <DialogFooter className={cn('justify-between')}>
          <div>
            {onRefreshSession && !submitted ? (
              <Button variant="ghost" size="sm" onClick={onRefreshSession}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>重新生成新码</span>
              </Button>
            ) : null}
          </div>
          <Button variant="primary" size="sm" onClick={() => onOpenChange(false)}>
            {submitted ? '去查看家属记录' : '先最小化，继续评估'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
