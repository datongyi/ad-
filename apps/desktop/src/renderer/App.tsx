import * as React from 'react';
import {
  AlertTriangle,
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  Settings,
  Users,
} from 'lucide-react';
import type { Assessment, IpcDashboardStats, Patient, Visit } from '@ad/shared-types';
import { SCALE_DEFINITIONS, getScaleDefinition, isScaleCode } from '@ad/scale-engine';
import {
  AppShell,
  Card,
  CommandPaletteModal,
  DashboardView,
  Switch,
  type CommandPaletteItem,
  type NavItem,
  type PatientQueueItem,
  type QueueStatusFilter,
} from './components';
import { formatLocalHHMM } from './lib/clinical-labels';
import { getElectronClient, isElectronRuntime } from './lib/electron-client';
import { useAppStore, type DesktopNavId } from './lib/stores/useAppStore';
import { LoginLockScreen } from './features/auth/LoginLockScreen';
import { PatientScreenFeature } from './features/dual-screen/PatientScreenFeature';
import { PatientsFeature } from './features/patients/PatientsFeature';
import { ScaleRunnerFeature } from './features/scale-runner/ScaleRunnerFeature';
import { AnalyticsReportsFeature } from './features/reports/AnalyticsReportsFeature';
import { ConflictsFeature } from './features/sync/ConflictsFeature';

function isPatientRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hash.startsWith('#/patient');
}

export function App(): React.JSX.Element {
  // 外接副屏患者窗口（#/patient）物理隔离，绝不挂载医护壳或分值引擎
  if (isPatientRoute()) {
    return <PatientScreenFeature />;
  }
  return <ClinicianDesktopApp />;
}

function ClinicianDesktopApp(): React.JSX.Element {
  const {
    session,
    syncStatus,
    activeNav,
    commandPaletteOpen,
    lowSpecFallback,
    activePatientId,
    activeVisitId,
    activeAssessmentId,
    setSession,
    setSyncStatus,
    setActiveNav,
    setCommandPaletteOpen,
    setLowSpecFallback,
    openAssessmentSession,
    tickDelayedTimers,
  } = useAppStore();

  const [booting, setBooting] = React.useState(true);
  const [stats, setStats] = React.useState<IpcDashboardStats>({
    todayQueueCount: 0,
    inProgressCount: 0,
    pendingReviewCount: 0,
    pendingSyncCount: 0,
  });
  const [patients, setPatients] = React.useState<Patient[]>([]);
  const [patientNames, setPatientNames] = React.useState<Record<string, string>>({});
  const [visitsByPatient, setVisitsByPatient] = React.useState<Record<string, Visit[]>>({});
  const [assessments, setAssessments] = React.useState<Assessment[]>([]);
  const [queueTab, setQueueTab] = React.useState<QueueStatusFilter>('all');
  const [createPatientModalOpen, setCreatePatientModalOpen] = React.useState(false);
  const [sidebarOverride, setSidebarOverride] = React.useState<boolean | null>(null);
  const sessionReauthTokenRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    setSidebarOverride(null);
  }, [activeNav]);

  const collapsedSidebar = sidebarOverride ?? activeNav === 'assessment';

  const refreshWorkspaceData = React.useCallback(
    async (explicitReauthToken?: string) => {
      if (explicitReauthToken) {
        sessionReauthTokenRef.current = explicitReauthToken;
      }
      const client = getElectronClient();
      const [nextStats, nextPatients, nextAssessments, nextSync] = await Promise.all([
        client.db.getDashboardStats(),
        client.db.getPatients(),
        client.db.searchAssessments({ page: 1, pageSize: 100 }),
        client.sync.getStatus(),
      ]);
      setStats(nextStats);
      setPatients(nextPatients);
      setAssessments(nextAssessments);
      setSyncStatus(nextSync);

      const visitsMap: Record<string, Visit[]> = {};
      await Promise.all(
        nextPatients.map(async (p) => {
          visitsMap[p.id] = await client.db.getVisits(p.id);
        }),
      );
      setVisitsByPatient(visitsMap);

      // 冷重启登录后用当次认证令牌安全恢复本院加密患者姓名至内存（锁屏自动清空）
      const token = explicitReauthToken ?? sessionReauthTokenRef.current;
      if (token && nextPatients.length > 0) {
        const pairs = await Promise.all(
          nextPatients.map(async (p) => {
            try {
              const pii = await client.db.getPatientPii(p.id, token);
              return [p.id, pii.fullName] as const;
            } catch {
              return null;
            }
          }),
        );
        setPatientNames((prev) => {
          const merged = { ...prev };
          for (const entry of pairs) {
            if (entry) merged[entry[0]] = entry[1];
          }
          return merged;
        });
      }
    },
    [setSyncStatus],
  );

  // 初始化会话检查与同步事件订阅
  React.useEffect(() => {
    let mounted = true;
    const client = getElectronClient();
    void client.auth
      .getSession()
      .then(async (s) => {
        if (!mounted) return;
        setSession(s);
        if (s.authenticated && !s.locked) {
          await refreshWorkspaceData();
        }
      })
      .finally(() => {
        if (mounted) setBooting(false);
      });

    const unsubSync = client.sync.onStatusChanged((status) => {
      setSyncStatus(status);
    });
    return () => {
      mounted = false;
      unsubSync();
    };
  }, [refreshWorkspaceData, setSession, setSyncStatus]);

  // 全局 1 秒延时回忆倒计时节拍（跨页面持续运行，绝不丢提醒）
  React.useEffect(() => {
    const timer = setInterval(() => tickDelayedTimers(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [tickDelayedTimers]);

  // 全局 Ctrl+K 快捷键监听（捕获阶段注册，确保在报告/筛选/图表任意页面均稳定弹出）
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyK' || e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        e.stopPropagation();
        setCommandPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [setCommandPaletteOpen]);

  const queueItems: PatientQueueItem[] = React.useMemo(() => {
    const list: PatientQueueItem[] = [];
    for (const p of patients) {
      const pVisits = visitsByPatient[p.id] ?? [];
      for (const v of pVisits) {
        const vAssessments = assessments.filter((a) => a.visitId === v.id);
        const completedCount = vAssessments.filter(
          (a) => a.status === 'submitted' || a.status === 'signed',
        ).length;
        const pausedItem = vAssessments.find((a) => Boolean(a.pausedAt));
        const inProgressItem =
          pausedItem ??
          vAssessments.find((a) => a.status === 'in_progress') ??
          vAssessments.find((a) => a.status === 'draft');

        const queueStatus: PatientQueueItem['queueStatus'] =
          completedCount > 0 && completedCount === vAssessments.length
            ? 'pending_review'
            : vAssessments.some((a) => a.status === 'in_progress')
              ? 'in_progress'
              : 'scheduled';

        list.push({
          visitId: v.id,
          patientId: p.id,
          displayName: patientNames[p.id] ?? `患者 ${p.localMrn}`,
          localMrn: p.localMrn,
          age: v.ageAtVisit,
          gender: p.gender,
          eduLevel: p.eduLevel,
          bundleCode: v.bundleCode,
          completedScaleCount: completedCount,
          totalScaleCount: vAssessments.length,
          informantRelation: v.informantRelation,
          queueStatus,
          lastSyncedLabel: formatLocalHHMM(v.updatedAt),
          resumeBreakpointLabel: inProgressItem
            ? isScaleCode(inProgressItem.scaleCode)
              ? (getScaleDefinition(inProgressItem.scaleCode)?.shortName ??
                inProgressItem.scaleCode.toUpperCase())
              : inProgressItem.scaleCode.toUpperCase()
            : null,
          isPaused: Boolean(pausedItem),
        });
      }
    }
    return list;
  }, [assessments, patientNames, patients, visitsByPatient]);

  const commandPaletteItems: CommandPaletteItem[] = React.useMemo(() => {
    const items: CommandPaletteItem[] = [
      {
        id: 'act-new-patient',
        group: 'action',
        title: '新建患者档案',
        subtitle: '基本信息只填一次，26 张量表自动带入',
        onSelect: () => {
          setActiveNav('patients');
          setCreatePatientModalOpen(true);
        },
      },
      {
        id: 'act-trigger-sync',
        group: 'action',
        title: '立即同步数据',
        subtitle: '上传本机暂存记录并拉取最新数据',
        onSelect: () => {
          void getElectronClient()
            .sync.triggerSync()
            .then((s) => setSyncStatus(s));
        },
      },
      {
        id: 'act-open-patient-screen',
        group: 'action',
        title: '打开患者副屏',
        subtitle: '在外接屏幕上显示大字作答界面，不显示分数',
        onSelect: () => {
          void getElectronClient().dualScreen.openWiredPatientWindow();
        },
      },
    ];

    for (const p of patients.slice(0, 20)) {
      items.push({
        id: `pat-${p.id}`,
        group: 'patient',
        title: patientNames[p.id] ?? `患者 ${p.localMrn}`,
        subtitle: `病案号 ${p.localMrn} · 出生年份 ${p.birthYear}`,
        keywords: [p.localMrn],
        onSelect: () => setActiveNav('patients'),
      });
    }

    for (const s of SCALE_DEFINITIONS) {
      items.push({
        id: `scale-${s.scaleCode}`,
        group: 'scale',
        title: `${s.shortName} · ${s.scaleName}`,
        subtitle: `预计 ${s.estimatedMinutes} 分钟`,
        keywords: [s.scaleCode, s.shortName],
        badge: `${s.items.length}题`,
        onSelect: () => {
          const matching = assessments.find((a) => a.scaleCode === s.scaleCode);
          if (matching) {
            openAssessmentSession({
              patientId: matching.patientId,
              visitId: matching.visitId,
              assessmentId: matching.id,
              scaleCode: matching.scaleCode,
              lastItemCode: matching.lastItemCode,
            });
          } else {
            setActiveNav('patients');
          }
        },
      });
    }
    return items;
  }, [assessments, openAssessmentSession, patientNames, patients, setActiveNav, setSyncStatus]);

  if (booting) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#F5F5F7] text-[14px] text-[#6E6E73]">
        正在安全启动知衡 AD 认知评估系统...
      </div>
    );
  }

  if (!session?.authenticated || session.locked) {
    return (
      <LoginLockScreen
        session={session}
        onAuthenticated={(next, reauthToken) => {
          setSession(next);
          void refreshWorkspaceData(reauthToken);
        }}
      />
    );
  }

  const navItems: NavItem[] = [
    { id: 'workbench', label: '今日工作台', icon: LayoutDashboard },
    { id: 'patients', label: '患者档案', icon: Users, badgeCount: patients.length },
    {
      id: 'assessment',
      label: '量表施测',
      icon: ClipboardList,
      disabled: !activeAssessmentId,
    },
    { id: 'reports', label: '查询与报告', icon: BarChart3 },
    {
      id: 'conflicts',
      label: '同步与冲突',
      icon: AlertTriangle,
      badgeCount: syncStatus?.openConflictCount ?? 0,
      badgeTone: 'danger',
    },
    { id: 'settings', label: '系统与显示', icon: Settings },
  ];

  const activePatient = patients.find((p) => p.id === activePatientId) ?? null;
  const activeVisit = activePatient
    ? ((visitsByPatient[activePatient.id] ?? []).find((v) => v.id === activeVisitId) ?? null)
    : null;
  const activeVisitAssessments = activeVisit
    ? assessments.filter((a) => a.visitId === activeVisit.id)
    : [];

  return (
    <>
      <AppShell
        titleBarProps={{
          appName: '知衡 AD 认知评估',
          hospitalName: session.hospitalName,
          clinicianName: session.user?.displayName,
          clinicianRole: session.user?.roleCode,
          syncStatus,
          hasNativeOverlay: isElectronRuntime(),
          onOpenCommandPalette: () => setCommandPaletteOpen(true),
          onSyncClick: () => setActiveNav('conflicts'),
          onNewPatient: () => {
            setActiveNav('patients');
            setCreatePatientModalOpen(true);
          },
          onLockScreen: () => {
            sessionReauthTokenRef.current = null;
            setPatientNames({});
            void getElectronClient()
              .auth.lock()
              .then(() => setSession({ ...session, locked: true }));
          },
        }}
        navItems={navItems}
        activeNavId={activeNav}
        onSelectNav={(id) => setActiveNav(id as DesktopNavId)}
        collapsedSidebar={collapsedSidebar}
        onToggleSidebar={() => setSidebarOverride((prev) => !(prev ?? activeNav === 'assessment'))}
        lowSpecFallback={lowSpecFallback}
        fullBleed={activeNav === 'assessment'}
      >
        {activeNav === 'workbench' ? (
          <DashboardView
            stats={stats}
            queueItems={queueItems}
            activeQueueTab={queueTab}
            onQueueTabChange={setQueueTab}
            onStatCardClick={(filter) => {
              if (filter === 'pending_sync') {
                setActiveNav('conflicts');
              } else if (filter === 'in_progress') {
                setQueueTab('in_progress');
              } else if (filter === 'pending_review') {
                setQueueTab('pending_review');
              } else {
                setQueueTab('all');
              }
            }}
            onResumeOrStart={(item) => {
              const targetList = assessments.filter((a) => a.visitId === item.visitId);
              const preferred =
                targetList.find((a) => Boolean(a.pausedAt)) ??
                targetList.find((a) => a.status === 'in_progress') ??
                targetList.find((a) => a.status === 'draft') ??
                targetList[0];
              if (preferred) {
                openAssessmentSession({
                  patientId: item.patientId,
                  visitId: item.visitId,
                  assessmentId: preferred.id,
                  scaleCode: preferred.scaleCode,
                  lastItemCode: preferred.lastItemCode,
                });
              }
            }}
            onNewVisit={() => setActiveNav('patients')}
          />
        ) : activeNav === 'patients' ? (
          <PatientsFeature
            patients={patients}
            patientNames={patientNames}
            createModalOpen={createPatientModalOpen}
            onCreateModalOpenChange={setCreatePatientModalOpen}
            onPatientCreated={(patient, displayName) => {
              setPatientNames((prev) => ({ ...prev, [patient.id]: displayName }));
              void refreshWorkspaceData();
            }}
            onStartVisitAssessment={({ patient, visit, assessments: createdList }) => {
              void refreshWorkspaceData();
              const first = createdList[0];
              if (first) {
                openAssessmentSession({
                  patientId: patient.id,
                  visitId: visit.id,
                  assessmentId: first.id,
                  scaleCode: first.scaleCode,
                  lastItemCode: first.lastItemCode,
                });
              }
            }}
          />
        ) : activeNav === 'assessment' && activePatient && activeVisit && activeAssessmentId ? (
          <ScaleRunnerFeature
            patient={activePatient}
            patientDisplayName={patientNames[activePatient.id] ?? `患者 ${activePatient.localMrn}`}
            visit={activeVisit}
            visitAssessments={activeVisitAssessments}
            activeAssessmentId={activeAssessmentId}
            onSelectAssessment={(id, scaleCode, lastItemCode) => {
              openAssessmentSession({
                patientId: activePatient.id,
                visitId: activeVisit.id,
                assessmentId: id,
                scaleCode,
                lastItemCode,
              });
            }}
            onBackToWorkbench={() => {
              void refreshWorkspaceData();
              setActiveNav('workbench');
            }}
            onAssessmentUpdated={() => void refreshWorkspaceData()}
          />
        ) : activeNav === 'reports' ? (
          <AnalyticsReportsFeature
            hospitalName={session.hospitalName ?? '本院区'}
            clinicianName={session.user?.displayName ?? '临床医师'}
            patients={patients}
            patientNames={patientNames}
            visitsByPatient={visitsByPatient}
            assessments={assessments}
          />
        ) : activeNav === 'conflicts' ? (
          <ConflictsFeature syncStatus={syncStatus} onSyncUpdated={setSyncStatus} />
        ) : (
          <div className="mx-auto flex w-full max-w-[760px] flex-col gap-4">
            <div>
              <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#16191F]">
                系统与显示设置
              </h1>
              <p className="mt-1 text-[13px] text-[#4E5563]">
                调整诊室电脑显示性能与本机离线辅助能力
              </p>
            </div>
            <Card className="flex items-center justify-between gap-4 p-5">
              <div>
                <p className="text-[15px] font-semibold text-[#16191F]">老电脑流畅模式</p>
                <p className="mt-0.5 text-[13px] text-[#4E5563]">
                  关闭侧边栏半透明效果，让老旧门诊电脑操作更顺畅
                </p>
              </div>
              <Switch checked={lowSpecFallback} onCheckedChange={setLowSpecFallback} />
            </Card>
            <Card className="flex flex-col gap-2.5 p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[15px] font-semibold text-[#16191F]">
                  本机离线中文语音包（可选）
                </p>
                <span className="rounded-[6px] bg-[#EEF0F4] px-2 py-0.5 text-[12px] font-medium text-[#4E5563]">
                  断网可用 · 音频不出院
                </span>
              </div>
              <p className="text-[13px] leading-relaxed text-[#4E5563]">
                默认无需安装即可正常开展全部 26
                张量表评估。如需在言语流畅性、词汇回忆题开启本机离线语音转文字，可由医院信息科运行配套脚本安装到本地：
              </p>
              <code className="rounded-[8px] border border-[rgba(15,23,42,0.08)] bg-[#F3F5F8] px-3 py-2 font-mono text-[12px] text-[#16191F]">
                powershell -ExecutionPolicy Bypass -File .\scripts\download-asr-model.ps1
              </code>
            </Card>
          </div>
        )}
      </AppShell>

      <CommandPaletteModal
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
        items={commandPaletteItems}
      />
    </>
  );
}
