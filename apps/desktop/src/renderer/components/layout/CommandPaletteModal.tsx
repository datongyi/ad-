import * as React from 'react';
import { Command } from 'cmdk';
import { ClipboardList, CornerDownLeft, Search, UserRound, Zap } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/Dialog';
import { cn } from '../ui/cn';

export interface CommandPaletteItem {
  id: string;
  group: 'patient' | 'scale' | 'action';
  title: string;
  subtitle?: string;
  keywords?: string[];
  badge?: string;
  onSelect: () => void;
}

export interface CommandPaletteModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: CommandPaletteItem[];
  placeholder?: string;
}

const GROUP_LABELS: Record<CommandPaletteItem['group'], string> = {
  patient: '患者档案',
  scale: '快速跳转量表',
  action: '常用操作',
};

/**
 * 不打断当前评估页面的 Apple Spotlight / Ctrl+K 全局命令面板
 */
export function CommandPaletteModal({
  open,
  onOpenChange,
  items,
  placeholder = '输入患者姓名、病案号、量表名称或快捷指令...',
}: CommandPaletteModalProps): React.JSX.Element {
  const patients = items.filter((item) => item.group === 'patient');
  const scales = items.filter((item) => item.group === 'scale');
  const actions = items.filter((item) => item.group === 'action');

  const handleSelect = (item: CommandPaletteItem): void => {
    onOpenChange(false);
    item.onSelect();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        hideCloseButton
        className="max-w-[580px] p-0 overflow-hidden bg-white/95 backdrop-blur-xl"
      >
        <DialogTitle className="sr-only">全局快捷检索</DialogTitle>
        <DialogDescription className="sr-only">
          无需离开当前评估页面，快速检索患者、量表或常用操作。
        </DialogDescription>

        <Command className="flex flex-col">
          <div className="flex items-center gap-2.5 border-b border-black/[0.08] px-4 py-3">
            <Search className="h-4 w-4 shrink-0 text-[#6E6E73]" aria-hidden="true" />
            <Command.Input
              placeholder={placeholder}
              className="flex-1 bg-transparent text-[15px] text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:outline-none"
            />
            <kbd className="rounded-[5px] bg-black/[0.05] px-1.5 py-0.5 text-[11px] text-[#6E6E73]">
              ESC
            </kbd>
          </div>

          <Command.List className="max-h-[360px] overflow-y-auto p-2">
            <Command.Empty className="py-10 text-center text-[13px] text-[#6E6E73]">
              未找到匹配的患者或量表
            </Command.Empty>

            {(
              [
                ['patient', patients, UserRound],
                ['scale', scales, ClipboardList],
                ['action', actions, Zap],
              ] as const
            ).map(([groupKey, groupItems, GroupIcon]) =>
              groupItems.length > 0 ? (
                <Command.Group
                  key={groupKey}
                  heading={GROUP_LABELS[groupKey]}
                  className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-[#6E6E73]"
                >
                  {groupItems.map((item) => (
                    <Command.Item
                      key={item.id}
                      value={[item.title, item.subtitle ?? '', ...(item.keywords ?? [])].join(' ')}
                      onSelect={() => handleSelect(item)}
                      className={cn(
                        'flex items-center justify-between gap-3 rounded-[10px] px-3 py-2.5 text-sm text-[#1D1D1F] cursor-pointer',
                        'data-[selected=true]:bg-[#0071E3]/[0.09] data-[selected=true]:text-[#0071E3]',
                      )}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <GroupIcon className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                        <span className="flex flex-col min-w-0">
                          <span className="truncate font-medium">{item.title}</span>
                          {item.subtitle ? (
                            <span className="truncate text-[12px] text-[#6E6E73]">
                              {item.subtitle}
                            </span>
                          ) : null}
                        </span>
                      </span>

                      {item.badge ? (
                        <span className="tabular-nums shrink-0 rounded-full bg-black/[0.05] px-2 py-0.5 text-[11px] text-[#6E6E73]">
                          {item.badge}
                        </span>
                      ) : null}
                    </Command.Item>
                  ))}
                </Command.Group>
              ) : null,
            )}
          </Command.List>

          <div className="flex items-center justify-between border-t border-black/[0.06] bg-[#F5F5F7]/70 px-4 py-2 text-[11px] text-[#6E6E73]">
            <span>检索操作不中断当前答题进度</span>
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
              回车直达
            </span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
