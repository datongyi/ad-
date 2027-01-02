import { tinykeys } from 'tinykeys';

export type KeypadScoreAction =
  | { type: 'digit'; digit: number }
  | { type: 'half_point' }
  | { type: 'confirm_next' }
  | { type: 'go_prev' }
  | { type: 'toggle_missing_bar' }
  | { type: 'toggle_timer_or_push' }
  | { type: 'open_command_palette' };

export interface KeypadSchedulerOptions {
  enabled: boolean;
  allowHalfPoint?: boolean;
  onAction: (action: KeypadScoreAction) => void;
}

/**
 * 判断当前键盘焦点是否位于自由文本输入域或弹出层中：
 * 焦点进入输入框或命令面板时自动暂停数字打分热键，防止文字录入误触跳题或改分。
 */
export function isTextInputElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  if (target.closest('[cmdk-root]') || target.closest('[role="dialog"]')) {
    return true;
  }
  return false;
}

/**
 * 统一绑定标准键盘与免驱 USB 外接数字小键盘快捷键（基于 tinykeys）：
 * - 0–5 直接打分（兼容主键盘与 Numpad0–Numpad5）
 * - . 输入 0.5 分（CDR 专用，兼容 Period 与 NumpadDecimal）
 * - Enter 确认并推进下一题
 * - Backspace 回退修正
 * - Tab 唤起 10 态缺失状态快捷条
 * - Space 控制题级计时器或推图至患者屏
 * - Ctrl+K 随时唤起不离页全局命令面板
 */
export function attachKeypadScheduler(
  target: Window | HTMLElement,
  options: KeypadSchedulerOptions,
): () => void {
  const dispatchScoreAction = (event: KeyboardEvent, action: KeypadScoreAction): void => {
    if (!options.enabled) return;
    if (isTextInputElement(event.target)) return;
    event.preventDefault();
    options.onAction(action);
  };

  const bindings: Record<string, (event: KeyboardEvent) => void> = {
    '$mod+KeyK': (event) => {
      event.preventDefault();
      options.onAction({ type: 'open_command_palette' });
    },
    Digit0: (e) => dispatchScoreAction(e, { type: 'digit', digit: 0 }),
    Numpad0: (e) => dispatchScoreAction(e, { type: 'digit', digit: 0 }),
    Digit1: (e) => dispatchScoreAction(e, { type: 'digit', digit: 1 }),
    Numpad1: (e) => dispatchScoreAction(e, { type: 'digit', digit: 1 }),
    Digit2: (e) => dispatchScoreAction(e, { type: 'digit', digit: 2 }),
    Numpad2: (e) => dispatchScoreAction(e, { type: 'digit', digit: 2 }),
    Digit3: (e) => dispatchScoreAction(e, { type: 'digit', digit: 3 }),
    Numpad3: (e) => dispatchScoreAction(e, { type: 'digit', digit: 3 }),
    Digit4: (e) => dispatchScoreAction(e, { type: 'digit', digit: 4 }),
    Numpad4: (e) => dispatchScoreAction(e, { type: 'digit', digit: 4 }),
    Digit5: (e) => dispatchScoreAction(e, { type: 'digit', digit: 5 }),
    Numpad5: (e) => dispatchScoreAction(e, { type: 'digit', digit: 5 }),
    // Enter 按 event.key 同时覆盖主键盘回车与 USB 数字小键盘回车，避免重复触发
    Enter: (e) => dispatchScoreAction(e, { type: 'confirm_next' }),
    Backspace: (e) => dispatchScoreAction(e, { type: 'go_prev' }),
    Tab: (e) => dispatchScoreAction(e, { type: 'toggle_missing_bar' }),
    Space: (e) => dispatchScoreAction(e, { type: 'toggle_timer_or_push' }),
  };

  if (options.allowHalfPoint) {
    bindings['Period'] = (e) => dispatchScoreAction(e, { type: 'half_point' });
    bindings['NumpadDecimal'] = (e) => dispatchScoreAction(e, { type: 'half_point' });
  }

  return tinykeys(target, bindings);
}
