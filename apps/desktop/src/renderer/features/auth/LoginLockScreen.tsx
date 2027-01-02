import * as React from 'react';
import { Activity, Lock, ShieldCheck } from 'lucide-react';
import type { IpcSessionState } from '@ad/shared-types';
import { Button, Card, Input, Label } from '../../components';
import { formatUserError } from '../../lib/clinical-labels';
import { getElectronClient } from '../../lib/electron-client';

export interface LoginLockScreenProps {
  session: IpcSessionState | null;
  onAuthenticated: (next: IpcSessionState, reauthToken?: string) => void;
}

/**
 * 标准企业登录与 15 分钟空闲锁屏解锁界面（零免密后门）：
 * - 联网优先验证院内后端并签发本机双层密钥槽（个人口令 KEK + Windows DPAPI）；
 * - 断网时须输入个人登录口令解锁本地 SQLCipher 4 加密库。
 */
export function LoginLockScreen({
  session,
  onAuthenticated,
}: LoginLockScreenProps): React.JSX.Element {
  const isLockedExisting = Boolean(session?.authenticated && session.locked && session.user);
  const [username, setUsername] = React.useState(session?.user?.username ?? '');
  const [password, setPassword] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setErrorMsg(null);
    if (!username.trim() || password.length < 8) {
      setErrorMsg('请输入账号和密码（密码不少于 8 位；首次离线使用请设满 10 位）');
      return;
    }

    setLoading(true);
    try {
      const client = getElectronClient();
      const next = isLockedExisting
        ? await client.auth.unlockOffline({ username: username.trim(), password })
        : await client.auth.login({
            username: username.trim(),
            password,
            deviceId: 'win11-desktop-client',
          });
      // 利用刚验证通过的个人密码换取短期会话令牌，供工作台在内存中安全还原加密患者姓名
      let reauthToken: string | undefined;
      try {
        const verified = await client.auth.verifyPassword(password);
        if (verified.ok) {
          reauthToken = verified.reauthToken;
        }
      } catch {
        // 不阻断主登录流程
      }
      setPassword('');
      onAuthenticated(next, reauthToken);
    } catch (err) {
      setErrorMsg(formatUserError(err, '登录失败，请检查账号和密码'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen w-screen flex-col items-center justify-center bg-[#F5F6F8] px-6 pb-[6vh] pt-8">
      <Card className="w-full max-w-[408px] p-8 flex flex-col gap-6">
        <div className="flex flex-col items-center text-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-gradient-to-b from-[#0074E8] to-[#0064CC] text-white ring-1 ring-inset ring-white/25 shadow-[0_4px_12px_rgba(0,113,227,0.24)]">
            {isLockedExisting ? (
              <Lock className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Activity className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#16191F]">
              {isLockedExisting ? '终端已锁定' : '知衡 AD 认知评估系统'}
            </h1>
            <p className="mt-1 text-[13px] text-[#4E5563]">
              {isLockedExisting
                ? '请输入您的登录密码，继续刚才的工作'
                : '记忆门诊认知评估工作台 · 离线可用'}
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="login-username">医护工号 / 账号</Label>
            <Input
              id="login-username"
              autoComplete="username"
              value={username}
              disabled={isLockedExisting}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="例如：dr.li"
              className="h-10"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="login-password">个人登录口令</Label>
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="请输入个人登录口令"
              className="h-10"
            />
          </div>

          {errorMsg ? (
            <div
              role="alert"
              className="rounded-[8px] border border-[#C81020]/20 bg-[#FEECEE] px-3.5 py-2.5 text-[13px] text-[#C81020]"
            >
              {errorMsg}
            </div>
          ) : null}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={loading}
            className="w-full mt-1"
          >
            {loading ? '正在验证登录...' : isLockedExisting ? '解锁继续' : '登录进入工作台'}
          </Button>
        </form>
      </Card>

      <p className="mt-5 inline-flex items-center gap-1.5 text-center text-[12px] text-[#4E5563]">
        <ShieldCheck className="h-3.5 w-3.5 text-[#16793B] shrink-0" aria-hidden="true" />
        <span>本机加密保护 · 病历不出院 · 断网可用 7 天</span>
      </p>
    </div>
  );
}
