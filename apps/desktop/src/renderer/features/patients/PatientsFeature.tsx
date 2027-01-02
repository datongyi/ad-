import * as React from 'react';
import { ArrowRight, Plus, Search, Shield, UserPlus } from 'lucide-react';
import type { Assessment, ClinicalBundleCode, GenderCode, Patient, Visit } from '@ad/shared-types';
import { SCALE_DEFINITIONS } from '@ad/scale-engine';
import {
  Badge,
  BundleSelectorModal,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components';
import { formatUserError } from '../../lib/clinical-labels';
import { getElectronClient } from '../../lib/electron-client';

export interface PatientsFeatureProps {
  patients: Patient[];
  patientNames: Record<string, string>;
  onPatientCreated: (patient: Patient, displayName: string) => void;
  onStartVisitAssessment: (params: {
    patient: Patient;
    visit: Visit;
    assessments: Assessment[];
  }) => void;
  createModalOpen: boolean;
  onCreateModalOpenChange: (open: boolean) => void;
}

export function PatientsFeature({
  patients,
  patientNames,
  onPatientCreated,
  onStartVisitAssessment,
  createModalOpen,
  onCreateModalOpenChange,
}: PatientsFeatureProps): React.JSX.Element {
  const [keyword, setKeyword] = React.useState('');
  const [bundleTargetPatient, setBundleTargetPatient] = React.useState<Patient | null>(null);

  // 新建患者表单状态（姓名与完整生日存入 patient_pii 字段级 AES-256-GCM 加密表）
  const [fullName, setFullName] = React.useState('');
  const [localMrn, setLocalMrn] = React.useState('');
  const [gender, setGender] = React.useState<GenderCode>('male');
  const [birthDate, setBirthDate] = React.useState('1954-05-12');
  const [eduYears, setEduYears] = React.useState('9');
  const [informantRelation, setInformantRelation] = React.useState('配偶');
  const [phone, setPhone] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    const q = keyword.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter((p) => {
      const name = (patientNames[p.id] ?? '').toLowerCase();
      return p.localMrn.toLowerCase().includes(q) || name.includes(q);
    });
  }, [keyword, patientNames, patients]);

  const handleCreatePatient = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setFormError(null);
    if (!fullName.trim() || !localMrn.trim()) {
      setFormError('请填写患者姓名与院内病案号');
      return;
    }
    setSubmitting(true);
    try {
      const created = await getElectronClient().db.createPatient({
        localMrn: localMrn.trim(),
        gender,
        eduYears: Math.max(0, Math.min(30, Number(eduYears) || 0)),
        defaultInformantRelation: informantRelation.trim() || null,
        consentResearch: true,
        pii: {
          fullName: fullName.trim(),
          birthDate,
          phone: phone.trim() || null,
        },
      });
      onPatientCreated(created, fullName.trim());
      setFullName('');
      setLocalMrn('');
      setPhone('');
      onCreateModalOpenChange(false);
      setBundleTargetPatient(created);
    } catch (err) {
      setFormError(formatUserError(err, '建档失败，请检查病案号是否重复'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmBundle = async (selection: {
    bundleCode: ClinicalBundleCode;
    scaleCodes: string[];
  }): Promise<void> => {
    if (!bundleTargetPatient) return;
    const today = new Date().toISOString().slice(0, 10);
    const created = await getElectronClient().db.createVisit(bundleTargetPatient.id, {
      visitDate: today,
      bundleCode: selection.bundleCode,
      scaleCodes: selection.scaleCodes,
      informantRelation: bundleTargetPatient.defaultInformantRelation,
    });
    const target = bundleTargetPatient;
    setBundleTargetPatient(null);
    onStartVisitAssessment({
      patient: target,
      visit: created.visit,
      assessments: created.assessments,
    });
  };

  const availableScales = React.useMemo(
    () =>
      SCALE_DEFINITIONS.map((s) => ({
        scaleCode: s.scaleCode,
        shortName: s.shortName,
      })),
    [],
  );

  return (
    <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#16191F]">
            患者档案管理
          </h1>
          <p className="mt-1 text-[13px] text-[#4E5563]">
            基本信息只填一次，26 张量表自动带入；隐私信息加密保存
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-[260px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#646C79]"
              aria-hidden="true"
            />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索姓名或院内病案号..."
              className="h-9 pl-9"
            />
          </div>
          <Button variant="primary" size="md" onClick={() => onCreateModalOpenChange(true)}>
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>新建患者档案</span>
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <p className="text-[15px] font-medium text-[#16191F]">暂无匹配患者档案</p>
          <p className="text-[13px] text-[#4E5563]">
            点击右上角「新建患者档案」，建档后可直接选择 3 套临床预设套餐开始评估
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((p) => (
            <Card key={p.id} interactive className="flex items-center justify-between gap-4 p-5">
              <div className="flex flex-col gap-1.5 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[15px] font-semibold text-[#16191F] truncate">
                    {patientNames[p.id] ?? `患者 ${p.localMrn}`}
                  </span>
                  <Badge tone="neutral" className="tabular-nums">
                    {p.localMrn}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#6E6E73] tabular-nums">
                  <span>
                    {p.gender === 'male' ? '男' : p.gender === 'female' ? '女' : '未注明'}
                  </span>
                  <span>·</span>
                  <span>出生年份 {p.birthYear}</span>
                  <span>·</span>
                  <span>受教育 {p.eduYears} 年</span>
                  <span>·</span>
                  <span>知情者：{p.defaultInformantRelation ?? '待确认'}</span>
                </div>
              </div>

              <Button
                variant="subtle"
                size="sm"
                onClick={() => setBundleTargetPatient(p)}
                className="shrink-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>新建访视</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </Card>
          ))}
        </div>
      )}

      {/* 新建患者建档弹窗 */}
      <Dialog open={createModalOpen} onOpenChange={onCreateModalOpenChange}>
        <DialogContent className="max-w-[540px]">
          <DialogHeader>
            <DialogTitle>新建患者档案</DialogTitle>
            <DialogDescription>姓名、生日和电话加密保存，断网时也能立刻建档。</DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleCreatePatient(e)} className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="p-name">患者姓名（加密存隐私表）</Label>
                <Input
                  id="p-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="例如：张建国"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="p-mrn">院内病案号</Label>
                <Input
                  id="p-mrn"
                  value={localMrn}
                  onChange={(e) => setLocalMrn(e.target.value)}
                  placeholder="例如：A-20260418"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label>性别</Label>
                <Select value={gender} onValueChange={(v) => setGender(v as GenderCode)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="male">男</SelectItem>
                    <SelectItem value="female">女</SelectItem>
                    <SelectItem value="unknown">未注明</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="p-birth">出生日期</Label>
                <Input
                  id="p-birth"
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="p-edu">受教育年限（年）</Label>
                <Input
                  id="p-edu"
                  type="number"
                  min={0}
                  max={30}
                  value={eduYears}
                  onChange={(e) => setEduYears(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="p-inf">常用知情者关系</Label>
                <Input
                  id="p-inf"
                  value={informantRelation}
                  onChange={(e) => setInformantRelation(e.target.value)}
                  placeholder="配偶 / 子女 / 无知情者"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="p-phone">联系电话（可选，加密存储）</Label>
                <Input
                  id="p-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="仅本院复诊随访使用"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-[10px] bg-[#F5F5F7] px-3 py-2 text-[12px] text-[#6E6E73]">
              <Shield className="h-4 w-4 shrink-0 text-[#0071E3]" aria-hidden="true" />
              <span>系统会按受教育年限自动匹配参考界值，后续量表无需重复填写。</span>
            </div>

            {formError ? (
              <p role="alert" className="text-[13px] text-[#D70015]">
                {formError}
              </p>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => onCreateModalOpenChange(false)}
              >
                取消
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? '正在加密建档...' : '确认建档并选套餐'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 3 套临床量表组合套餐选择弹窗 */}
      <BundleSelectorModal
        open={bundleTargetPatient !== null}
        onOpenChange={(open) => {
          if (!open) setBundleTargetPatient(null);
        }}
        patientLabel={
          bundleTargetPatient
            ? `${patientNames[bundleTargetPatient.id] ?? bundleTargetPatient.localMrn}（${bundleTargetPatient.localMrn}）`
            : undefined
        }
        availableScales={availableScales}
        onConfirm={(selection) => void handleConfirmBundle(selection)}
      />
    </div>
  );
}
