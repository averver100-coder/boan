import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  FileUp,
  Loader2,
  Monitor,
  Pencil,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  StudentZoneMasterRecord,
  StudentZoneRecord,
  TeacherCheckStatus,
  TeacherMasterRecord,
  TeacherRecord,
} from '../types/boan';
import {
  extractMastersFromResponse,
  extractTeachersFromResponse,
  extractZonesFromResponse,
  gasGet,
  gasPost,
  getGasUrl,
  hasTeachersInResponse,
  hasZonesInResponse,
} from '../utils/api.js';
import {
  downloadStudentSampleCsv,
  downloadTeacherSampleCsv,
  readCsvFileText,
  resolveTeacherIp,
} from '../utils/importParser';
import {
  type ImportMergeMode,
  StudentBulkImportPanel,
  type TeacherBulkApplyPayload,
  TeacherBulkImportPanel,
  type UploadedCsvPayload,
} from './RosterBulkImportPanel';

interface RosterManageModalProps {
  open: boolean;
  initialTab?: 'teacher' | 'student';
  month: string;
  quarter: string;
  currentTeachers: TeacherRecord[];
  currentZones: StudentZoneRecord[];
  onClose: () => void;
  onSyncedTeachers: (teachers: TeacherRecord[], message: string) => void;
  onSyncedZones: (zones: StudentZoneRecord[], message: string) => void;
  onSelectStudentIpMasterFile?: (file: File) => void;
  onNotify: (message: string, tone?: 'default' | 'error') => void;
}

export const RosterManageModal: React.FC<RosterManageModalProps> = ({
  open,
  initialTab = 'teacher',
  month,
  quarter,
  currentTeachers,
  currentZones,
  onClose,
  onSyncedTeachers,
  onSyncedZones,
  onSelectStudentIpMasterFile,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'teacher' | 'student'>(initialTab);
  const [loading, setLoading] = useState(false);

  // Tab 1: Teacher Master State (IP 주소 + 이름 중심)
  const [teacherMasters, setTeacherMasters] = useState<TeacherMasterRecord[]>([]);
  const [newTIp, setNewTIp] = useState('');
  const [newTName, setNewTName] = useState('');
  const [newTStatus, setNewTStatus] = useState<TeacherCheckStatus>('미이행');
  const [newTMemo, setNewTMemo] = useState('');
  const [teacherSearch, setTeacherSearch] = useState('');
  const [teacherStatusFilter, setTeacherStatusFilter] = useState<'전체' | '미이행' | '제외'>('전체');
  const [renamingTeacherId, setRenamingTeacherId] = useState<string | null>(null);
  const [renamingDraft, setRenamingDraft] = useState('');
  const [teacherImportOpen, setTeacherImportOpen] = useState(false);
  const [uploadedTeacherCsv, setUploadedTeacherCsv] = useState<UploadedCsvPayload | null>(null);
  const [overwriteMonth, setOverwriteMonth] = useState(false);
  const teacherCsvInputRef = useRef<HTMLInputElement | null>(null);

  // Tab 2: Student Master State (담당 실무사 + 실습실명 + PC 수 중심)
  const [studentMasters, setStudentMasters] = useState<StudentZoneMasterRecord[]>([]);
  const [newSAssignee, setNewSAssignee] = useState('');
  const [newSZoneName, setNewSZoneName] = useState('');
  const [newSTotalCount, setNewSTotalCount] = useState('30');
  const [studentSearch, setStudentSearch] = useState('');
  const [studentStaffFilter, setStudentStaffFilter] = useState<string>('전체');
  const [studentImportOpen, setStudentImportOpen] = useState(false);
  const [uploadedStudentCsv, setUploadedStudentCsv] = useState<UploadedCsvPayload | null>(null);
  const [overwriteQuarter, setOverwriteQuarter] = useState(false);
  const studentCsvInputRef = useRef<HTMLInputElement | null>(null);
  const studentIpMasterInputRef = useRef<HTMLInputElement | null>(null);

  const [showAddTeacherForm, setShowAddTeacherForm] = useState(false);
  const [showAddStudentForm, setShowAddStudentForm] = useState(false);

  // Action states
  const [savingMasters, setSavingMasters] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [dirtyTeacher, setDirtyTeacher] = useState(false);
  const [dirtyStudent, setDirtyStudent] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{
    kind: 'warning' | 'error' | 'success';
    tab: 'teacher' | 'student';
    title: string;
    detail?: string;
    showInitCta?: boolean;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setTeacherImportOpen(false);
    setStudentImportOpen(false);
    setShowAddTeacherForm(false);
    setShowAddStudentForm(false);
    setUploadedTeacherCsv(null);
    setUploadedStudentCsv(null);
    setTeacherSearch('');
    setTeacherStatusFilter('전체');
    setStudentSearch('');
    setStudentStaffFilter('전체');
    setRenamingTeacherId(null);
    setRenamingDraft('');
    setOverwriteMonth(false);
    setOverwriteQuarter(false);
    setDirtyTeacher(false);
    setDirtyStudent(false);
    setSaveFeedback(null);

    let cancelled = false;
    const loadMasters = async () => {
      setLoading(true);
      try {
        const res = await gasGet('getAllData', { month, quarter });
        if (cancelled) return;
        const { rawTeachers: rawTeacherMasters, rawZones: rawStudentMasters } =
          extractMastersFromResponse(res);

        const tList: TeacherMasterRecord[] = rawTeacherMasters
          ? rawTeacherMasters.map((m: Record<string, unknown>, i: number) => {
              const rawIp = String(m.ip || m.ipAddress || m.pcInfo || '').trim();
              const resolvedIp =
                rawIp ||
                resolveTeacherIp({
                  ipAddress: String(m.ipAddress || ''),
                  pcInfo: String(m.pcInfo || ''),
                });
              const resolvedName = String(m.name || m.teacherName || '').trim();
              const rawStatus = String(m.status || m.defaultStatus || '미이행').trim();
              const resolvedStatus: TeacherCheckStatus =
                rawStatus === '제외' ? '제외' : '미이행';
              return {
                id: String(m.id || `T${String(i + 1).padStart(3, '0')}`),
                ipAddress: resolvedIp,
                name: resolvedName,
                department: String(m.department || '').trim(),
                position: String(m.position || '').trim(),
                pcInfo: String(m.pcInfo || resolvedIp).trim(),
                defaultStatus: resolvedStatus,
                memo: String(m.memo || '').trim(),
              };
            })
          : currentTeachers.map((t) => {
              const resolvedIp = resolveTeacherIp(t);
              return {
                id: t.id,
                ipAddress: resolvedIp,
                name: t.name,
                department: t.department || '',
                position: t.position || '',
                pcInfo: t.pcInfo || resolvedIp,
                defaultStatus: t.status === '제외' ? '제외' : '미이행',
                memo: t.status === '제외' ? t.memo || '' : '',
              };
            });

        const sList: StudentZoneMasterRecord[] = rawStudentMasters
          ? rawStudentMasters.map((z: Record<string, unknown>, i: number) => ({
              id: String(z.id || z.zoneId || z['구역ID'] || `Z${String(i + 1).padStart(2, '0')}`),
              assignee: String(
                z.assignee || z.managerName || z.staffName || z['담당 실무사'] || z['담당실무사'] || ''
              ).trim(),
              name: String(
                z.name || z.zoneName || z.labName || z['실습실 이름'] || z['실습실명'] || ''
              ).trim(),
              building: String(z.building || z['건물'] || '').trim(),
              totalCount: Math.max(0, Number(z.totalCount ?? z.pcCount ?? z['총대수'] ?? z['PC수']) || 0),
              memo: String(z.memo || z['메모'] || '').trim(),
            }))
          : currentZones.map((z) => ({
              id: z.id,
              assignee: z.assignee,
              name: z.name,
              building: z.building || '',
              totalCount: z.totalCount,
              memo: '',
            }));

        setTeacherMasters(tList);
        setStudentMasters(sList);
      } catch {
        if (cancelled) return;
        setTeacherMasters(
          currentTeachers.map((t) => {
            const resolvedIp = resolveTeacherIp(t);
            return {
              id: t.id,
              ipAddress: resolvedIp,
              name: t.name,
              department: t.department || '',
              position: t.position || '',
              pcInfo: t.pcInfo || resolvedIp,
              defaultStatus: t.status === '제외' ? '제외' : '미이행',
              memo: t.status === '제외' ? t.memo || '' : '',
            };
          })
        );
        setStudentMasters(
          currentZones.map((z) => ({
            id: z.id,
            assignee: z.assignee,
            name: z.name,
            building: z.building || '',
            totalCount: z.totalCount,
            memo: '',
          }))
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadMasters();
    return () => {
      cancelled = true;
    };
  }, [open, initialTab, month, quarter, currentTeachers, currentZones]);

  /* ----------------------------- Derived Memo Data ------------------------- */

  const teacherMasterStats = useMemo(() => {
    const excludedCount = teacherMasters.filter((m) => m.defaultStatus === '제외').length;
    const activeCount = Math.max(0, teacherMasters.length - excludedCount);
    return { total: teacherMasters.length, activeCount, excludedCount };
  }, [teacherMasters]);

  const filteredTeacherMasters = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    return teacherMasters.filter((m) => {
      if (teacherStatusFilter === '제외' && m.defaultStatus !== '제외') return false;
      if (teacherStatusFilter === '미이행' && m.defaultStatus === '제외') return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.ipAddress || '').toLowerCase().includes(q) ||
        (m.memo || '').toLowerCase().includes(q) ||
        (m.department || '').toLowerCase().includes(q)
      );
    });
  }, [teacherMasters, teacherSearch, teacherStatusFilter]);

  const existingMasterForNewIp = useMemo(() => {
    const cleanedIp = newTIp.trim();
    if (!cleanedIp) return null;
    return teacherMasters.find((m) => resolveTeacherIp(m) === cleanedIp) || null;
  }, [teacherMasters, newTIp]);

  const totalStudentPcs = useMemo(
    () => studentMasters.reduce((sum, z) => sum + (Number(z.totalCount) || 0), 0),
    [studentMasters]
  );

  const uniqueAssignees = useMemo(
    () =>
      Array.from(
        new Set(studentMasters.map((z) => z.assignee.trim()).filter(Boolean))
      ),
    [studentMasters]
  );

  const filteredStudentMasters = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return studentMasters.filter((z) => {
      if (studentStaffFilter !== '전체' && z.assignee.trim() !== studentStaffFilter) {
        return false;
      }
      if (!q) return true;
      return (
        z.assignee.toLowerCase().includes(q) ||
        z.name.toLowerCase().includes(q) ||
        (z.building || '').toLowerCase().includes(q)
      );
    });
  }, [studentMasters, studentSearch, studentStaffFilter]);

  const filteredStudentPcs = useMemo(
    () => filteredStudentMasters.reduce((sum, z) => sum + (Number(z.totalCount) || 0), 0),
    [filteredStudentMasters]
  );

  if (!open) return null;

  /* ---------------------- Direct Top-Bar CSV Uploads ----------------------- */

  const handleTopTeacherCsvChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await readCsvFileText(file);
      setUploadedTeacherCsv({ text, fileName: file.name, nonce: Date.now() });
      setTeacherImportOpen(true);
    } catch {
      onNotify('교사망 CSV 파일을 읽는 중 오류가 발생했습니다.', 'error');
    } finally {
      if (teacherCsvInputRef.current) teacherCsvInputRef.current.value = '';
    }
  };

  const handleTopStudentCsvChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await readCsvFileText(file);
      setUploadedStudentCsv({ text, fileName: file.name, nonce: Date.now() });
      setStudentImportOpen(true);
    } catch {
      onNotify('학생망 CSV 파일을 읽는 중 오류가 발생했습니다.', 'error');
    } finally {
      if (studentCsvInputRef.current) studentCsvInputRef.current.value = '';
    }
  };

  /* ------------------------ Teacher Master Handlers ------------------------ */

  const handleAddTeacher = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = newTName.trim();
    const cleanedIp = newTIp.trim();
    if (!cleanedName) return;

    const nextId = `T${String(Date.now()).slice(-6)}`;
    setTeacherMasters((prev) => [
      {
        id: nextId,
        ipAddress: cleanedIp,
        name: cleanedName,
        department: '',
        pcInfo: cleanedIp,
        defaultStatus: newTStatus,
        memo: newTMemo.trim(),
      },
      ...prev,
    ]);
    setNewTIp('');
    setNewTName('');
    setNewTStatus('미이행');
    setNewTMemo('');
    setDirtyTeacher(true);
  };

  const handleQuickRenameExistingIp = () => {
    if (!existingMasterForNewIp || !newTName.trim()) return;
    const oldName = existingMasterForNewIp.name;
    const updatedName = newTName.trim();
    setTeacherMasters((prev) =>
      prev.map((m) =>
        m.id === existingMasterForNewIp.id
          ? {
              ...m,
              name: updatedName,
              defaultStatus: newTStatus,
              memo: newTMemo.trim() || m.memo,
            }
          : m
      )
    );
    setNewTIp('');
    setNewTName('');
    setNewTMemo('');
    setDirtyTeacher(true);
    onNotify(
      `IP ${existingMasterForNewIp.ipAddress} 이름을 '${oldName}' → '${updatedName}'(으)로 변경했습니다.`
    );
  };

  const handleStartRename = (m: TeacherMasterRecord) => {
    setRenamingTeacherId(m.id);
    setRenamingDraft(m.name);
  };

  const handleCommitRename = (id: string) => {
    const trimmed = renamingDraft.trim();
    if (trimmed) {
      setTeacherMasters((prev) =>
        prev.map((m) => (m.id === id ? { ...m, name: trimmed } : m))
      );
      setDirtyTeacher(true);
    }
    setRenamingTeacherId(null);
    setRenamingDraft('');
  };

  const handleCancelRename = () => {
    setRenamingTeacherId(null);
    setRenamingDraft('');
  };

  const handleUpdateTeacherField = <K extends keyof TeacherMasterRecord>(
    id: string,
    field: K,
    value: TeacherMasterRecord[K]
  ) => {
    setTeacherMasters((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;
        if (field === 'ipAddress') {
          const nextIp = String(value || '');
          return {
            ...m,
            ipAddress: nextIp,
            pcInfo: !m.pcInfo || m.pcInfo === m.ipAddress ? nextIp : m.pcInfo,
          };
        }
        return { ...m, [field]: value };
      })
    );
    setDirtyTeacher(true);
  };

  const handleRemoveTeacher = (id: string) => {
    setTeacherMasters((prev) => prev.filter((m) => m.id !== id));
    if (renamingTeacherId === id) {
      setRenamingTeacherId(null);
      setRenamingDraft('');
    }
    setDirtyTeacher(true);
  };

  /* --------------------- Unified Master Save & Payload --------------------- */

  const serializeTeacherMastersForGas = (list: TeacherMasterRecord[]) =>
    list.map((m) => {
      const resolvedIp = (m.ipAddress || '').trim() || resolveTeacherIp(m);
      const cleanName = (m.name || '').trim();
      const resolvedStatus: TeacherCheckStatus =
        m.defaultStatus === '제외' ? '제외' : '미이행';
      return {
        id: m.id,
        ip: resolvedIp,
        ipAddress: resolvedIp,
        pcInfo: (m.pcInfo || '').trim() || resolvedIp,
        name: cleanName,
        teacherName: cleanName,
        department: (m.department || '').trim(),
        position: (m.position || '').trim(),
        status: resolvedStatus,
        defaultStatus: resolvedStatus,
        memo: (m.memo || '').trim(),
      };
    });

  const serializeStudentMastersForGas = (list: StudentZoneMasterRecord[]) =>
    list.map((z) => {
      const count = Math.max(0, Number(z.totalCount) || 0);
      const assignee = (z.assignee || '').trim();
      const zoneName = (z.name || '').trim();
      return {
        id: z.id,
        assignee,
        managerName: assignee,
        name: zoneName,
        zoneName,
        labName: zoneName,
        building: (z.building || '').trim(),
        totalCount: count,
        pcCount: count,
        memo: (z.memo || '').trim(),
      };
    });

  const persistMasters = async (
    targetTab: 'teacher' | 'student',
    nextTeacherList: TeacherMasterRecord[],
    nextStudentList: StudentZoneMasterRecord[],
    extraSummary?: string
  ): Promise<{ savedToSheet: boolean; localOnly: boolean }> => {
    const gasUrl = getGasUrl();
    const masterTeachers = serializeTeacherMastersForGas(nextTeacherList);
    const masterZones = serializeStudentMastersForGas(nextStudentList);
    const nextStudentTotalPcs = masterZones.reduce((sum, z) => sum + z.totalCount, 0);

    const payload = {
      masterTeachers,
      masterZones,
      actor: '관리자',
    };

    setSavingMasters(true);
    setSaveFeedback(null);

    try {
      const res = await gasPost('saveMasters', payload);

      // 1) GAS URL 미설정(로컬 데모 모드) → 시트 저장 성공으로 위장하지 않고 명확히 경고
      if (!gasUrl) {
        if (targetTab === 'teacher') setDirtyTeacher(false);
        else setDirtyStudent(false);

        const warningTitle =
          'GAS 웹 앱 URL이 설정되지 않아 로컬 화면에만 반영되었습니다.';
        const warningDetail =
          '실제 Google Sheets(Teachers_Master / StudentZones_Master)에 저장하려면 상단 [관리자 설정]에서 GAS 웹 앱 URL을 먼저 연결해 주세요.';
        setSaveFeedback({
          kind: 'warning',
          tab: targetTab,
          title: warningTitle,
          detail: warningDetail,
          showInitCta: true,
        });
        onNotify(warningTitle, 'error');
        return { savedToSheet: false, localOnly: true };
      }

      // 2) 실제 GAS 응답 엄격 검증: 반드시 status === 'ok'여야 저장 성공 인정
      if (!res || res.status !== 'ok') {
        const reason =
          (typeof res?.message === 'string' && res.message) ||
          (typeof res?.error === 'string' && res.error) ||
          `Google Sheets 저장 응답이 정상(status: "ok")이 아닙니다. (수신 status: ${String(
            res?.status ?? '없음'
          )})`;
        throw new Error(reason);
      }

      // 3) 실제 Google Sheets 저장 성공
      if (targetTab === 'teacher') {
        setDirtyTeacher(false);
        const title = `Google Sheets(Teachers_Master)에 ${masterTeachers.length}건 저장되었습니다.${
          extraSummary ? ` (${extraSummary})` : ''
        }`;
        const detail = `이제 아래 [${month} 점검 명단 생성]을 눌러 이번 달 점검표에 바로 반영할 수 있습니다.`;
        setSaveFeedback({
          kind: 'success',
          tab: 'teacher',
          title,
          detail,
          showInitCta: true,
        });
        onNotify(title);
      } else {
        setDirtyStudent(false);
        const title = `Google Sheets(StudentZones_Master)에 ${masterZones.length}개 구역(총 ${nextStudentTotalPcs}대)이 저장되었습니다.`;
        const detail = `이제 아래 [${quarter} 구역 생성]을 눌러 이번 분기 점검표에 바로 반영할 수 있습니다.`;
        setSaveFeedback({
          kind: 'success',
          tab: 'student',
          title,
          detail,
          showInitCta: true,
        });
        onNotify(title);
      }

      return { savedToSheet: true, localOnly: false };
    } catch (err) {
      // 실패 시 절대 성공 처리하지 않고 dirty 상태 유지 + 원문 에러 그대로 노출
      if (targetTab === 'teacher') setDirtyTeacher(true);
      else setDirtyStudent(true);

      const errMessage =
        err instanceof Error
          ? err.message
          : 'Google Sheets 저장 중 알 수 없는 네트워크 오류가 발생했습니다.';
      setSaveFeedback({
        kind: 'error',
        tab: targetTab,
        title: `${
          targetTab === 'teacher' ? 'Teachers_Master' : 'StudentZones_Master'
        } 저장 실패`,
        detail: errMessage,
        showInitCta: false,
      });
      onNotify(`저장 실패: ${errMessage}`, 'error');
      return { savedToSheet: false, localOnly: false };
    } finally {
      setSavingMasters(false);
    }
  };

  const handleApplyTeacherBulkImport = async (
    payload: TeacherBulkApplyPayload,
    saveImmediately: boolean
  ) => {
    let nextList: TeacherMasterRecord[];
    let summaryText = '';

    if (payload.mode === 'replace') {
      nextList = payload.replacementRows;
      summaryText = `전체 덮어쓰기 ${nextList.length}건`;
    } else {
      const renameMap = new Map(payload.renames.map((r) => [r.masterId, r]));
      const updatedExisting = teacherMasters.map((m) => {
        const rename = renameMap.get(m.id);
        if (!rename) return m;
        return {
          ...m,
          ipAddress: rename.ipAddress || m.ipAddress,
          pcInfo: rename.ipAddress || m.pcInfo || m.ipAddress,
          name: rename.newName,
          defaultStatus: rename.defaultStatus || m.defaultStatus,
          memo: rename.memo !== '' ? rename.memo : m.memo,
        };
      });
      nextList = [...updatedExisting, ...payload.additions];
      summaryText = `이름 변경 ${payload.renames.length}건 · 신규 추가 ${payload.additions.length}건`;
    }

    setTeacherMasters(nextList);

    if (!saveImmediately) {
      setDirtyTeacher(true);
      setTeacherImportOpen(false);
      onNotify(
        `교사망 마스터에 반영했습니다 (${summaryText}). 하단 [마스터 저장]으로 Google Sheets에 저장하세요.`
      );
      return;
    }

    const result = await persistMasters('teacher', nextList, studentMasters, summaryText);
    if (result.savedToSheet || result.localOnly) {
      setTeacherImportOpen(false);
    }
  };

  /* ------------------------ Student Master Handlers ------------------------ */

  const handleAddStudentZone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSAssignee.trim() || !newSZoneName.trim()) return;
    const count = Math.max(1, Number(newSTotalCount) || 1);
    const nextId = `Z${String(Date.now()).slice(-5)}`;
    setStudentMasters((prev) => [
      {
        id: nextId,
        assignee: newSAssignee.trim(),
        name: newSZoneName.trim(),
        building: '',
        totalCount: count,
      },
      ...prev,
    ]);
    setNewSZoneName('');
    setNewSTotalCount('30');
    setDirtyStudent(true);
  };

  const handleUpdateStudentField = <K extends keyof StudentZoneMasterRecord>(
    id: string,
    field: K,
    value: StudentZoneMasterRecord[K]
  ) => {
    setStudentMasters((prev) =>
      prev.map((z) => (z.id === id ? { ...z, [field]: value } : z))
    );
    setDirtyStudent(true);
  };

  const handleRemoveStudentZone = (id: string) => {
    setStudentMasters((prev) => prev.filter((z) => z.id !== id));
    setDirtyStudent(true);
  };

  const handleApplyStudentBulkImport = async (
    rows: StudentZoneMasterRecord[],
    mode: ImportMergeMode,
    saveImmediately: boolean,
    alsoResetCurrentQuarter: boolean
  ) => {
    const nextList = mode === 'replace' ? rows : [...studentMasters, ...rows];
    setStudentMasters(nextList);

    if (!saveImmediately) {
      setDirtyStudent(true);
      setStudentImportOpen(false);
      onNotify(
        mode === 'replace'
          ? `학생망 ${rows.length}개 구역으로 덮어썼습니다. 하단 [마스터 저장]으로 Google Sheets에 저장하세요.`
          : `학생망 ${rows.length}개 구역을 추가했습니다. 하단 [마스터 저장]으로 Google Sheets에 저장하세요.`
      );
      return;
    }

    const result = await persistMasters('student', teacherMasters, nextList);
    if (!result.savedToSheet && !result.localOnly) {
      return;
    }

    setStudentImportOpen(false);

    if (alsoResetCurrentQuarter) {
      setInitializing(true);
      try {
        const res = await gasPost('initQuarterFromMaster', {
          quarter,
          overwrite: true,
          actor: '관리자',
        });
        if (getGasUrl() && res?.status && res.status !== 'ok') {
          throw new Error(res?.message || res?.error || '분기 구역표 초기화에 실패했습니다.');
        }
        let syncedZones = hasZonesInResponse(res)
          ? extractZonesFromResponse(res, quarter)
          : [];
        if (syncedZones.length === 0) {
          const refreshed = await gasGet('getAllData', { month, quarter });
          syncedZones = extractZonesFromResponse(refreshed, quarter);
        }
        onSyncedZones(
          syncedZones,
          `StudentZones_Master 저장 및 ${quarter} 구역표(${syncedZones.length}곳 · 완료 0대) 초기화가 완료되었습니다.`
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : '분기 구역표 초기화 중 오류가 발생했습니다.';
        setSaveFeedback({
          kind: 'error',
          tab: 'student',
          title: `${quarter} 구역표 초기화 실패`,
          detail: msg,
        });
        onNotify(msg, 'error');
      } finally {
        setInitializing(false);
      }
    }
  };

  /* --------------------------- Save & Init APIs ---------------------------- */

  const handleSaveMasters = async () => {
    await persistMasters(activeTab, teacherMasters, studentMasters);
  };

  const handleInitMonthFromMaster = async () => {
    if (dirtyTeacher) {
      const saveResult = await persistMasters('teacher', teacherMasters, studentMasters);
      if (!saveResult.savedToSheet && !saveResult.localOnly) {
        return;
      }
    }

    setInitializing(true);
    try {
      const res = await gasPost('initMonthFromMaster', {
        month,
        overwrite: overwriteMonth,
        actor: '관리자',
      });
      if (getGasUrl() && res?.status && res.status !== 'ok') {
        throw new Error(
          res?.message || res?.error || `${month} 점검 명단 생성 응답이 정상이 아닙니다.`
        );
      }
      let nextTeachers = hasTeachersInResponse(res)
        ? extractTeachersFromResponse(res, month)
        : [];
      if (nextTeachers.length === 0) {
        const refreshed = await gasGet('getAllData', { month, quarter });
        nextTeachers = extractTeachersFromResponse(refreshed, month);
      }
      onSyncedTeachers(
        nextTeachers,
        `${month} 교사망 점검 명단이 마스터 기준으로 생성·동기화되었습니다. (${nextTeachers.length}건)`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '이번 달 명단 생성에 실패했습니다.';
      setSaveFeedback({
        kind: 'error',
        tab: 'teacher',
        title: `${month} 점검 명단 생성 실패`,
        detail: msg,
      });
      onNotify(msg, 'error');
    } finally {
      setInitializing(false);
    }
  };

  const handleInitQuarterFromMaster = async () => {
    if (dirtyStudent) {
      const saveResult = await persistMasters('student', teacherMasters, studentMasters);
      if (!saveResult.savedToSheet && !saveResult.localOnly) {
        return;
      }
    }

    setInitializing(true);
    try {
      const res = await gasPost('initQuarterFromMaster', {
        quarter,
        overwrite: overwriteQuarter,
        preserveExisting: !overwriteQuarter,
        actor: '관리자',
      });
      if (getGasUrl() && res?.status && res.status !== 'ok') {
        throw new Error(
          res?.message || res?.error || `${quarter} 구역 생성 응답이 정상이 아닙니다.`
        );
      }
      let nextZones = hasZonesInResponse(res)
        ? extractZonesFromResponse(res, quarter)
        : [];
      if (nextZones.length === 0) {
        const refreshed = await gasGet('getAllData', { month, quarter });
        nextZones = extractZonesFromResponse(refreshed, quarter);
      }
      onSyncedZones(
        nextZones,
        `${quarter} 학생망 구역 점검표가 마스터 기준으로 생성·동기화되었습니다. (${nextZones.length}개 구역)`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '이번 분기 구역 생성에 실패했습니다.';
      setSaveFeedback({
        kind: 'error',
        tab: 'student',
        title: `${quarter} 구역 생성 실패`,
        detail: msg,
      });
      onNotify(msg, 'error');
    } finally {
      setInitializing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="roster-modal-title"
    >
      <div className="w-[94vw] max-w-5xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200 shrink-0 bg-white">
          <div>
            <h2 id="roster-modal-title" className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
              기준 관리
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              교사망 기준 명단({month})과 학생망 IP 기준표({quarter})를 분리하여 관리합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Top Tab Switcher: 교사망 기준 명단 | 학생망 IP 기준표 */}
        <div className="px-5 sm:px-6 py-2.5 border-b border-slate-200 bg-slate-50/80 shrink-0">
          <div
            className="inline-flex items-center gap-1.5 p-1 rounded-xl bg-slate-200/70 border border-slate-200/90 max-w-full overflow-x-auto"
            role="tablist"
            aria-label="기준 관리 대상 선택"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'teacher'}
              onClick={() => setActiveTab('teacher')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-[13px] font-bold transition-all whitespace-nowrap cursor-pointer tabular-nums ${
                activeTab === 'teacher'
                  ? 'bg-[#2563EB] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              <UserCheck className="w-4 h-4 shrink-0" />
              <span>교사망 기준 명단 ({teacherMasters.length}명)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'student'}
              onClick={() => setActiveTab('student')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-[13px] font-bold transition-all whitespace-nowrap cursor-pointer tabular-nums ${
                activeTab === 'student'
                  ? 'bg-[#059669] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              <Monitor className="w-4 h-4 shrink-0" />
              <span>
                학생망 IP 기준표 ({studentMasters.length}구역 · {totalStudentPcs}대)
              </span>
            </button>
          </div>
        </div>

        {/* Hidden Direct CSV File Inputs */}
        <input
          ref={teacherCsvInputRef}
          type="file"
          accept=".csv,text/csv,text/plain"
          onChange={handleTopTeacherCsvChange}
          className="hidden"
        />
        <input
          ref={studentCsvInputRef}
          type="file"
          accept=".csv,text/csv,text/plain"
          onChange={handleTopStudentCsvChange}
          className="hidden"
        />
        <input
          ref={studentIpMasterInputRef}
          type="file"
          accept=".xlsx,.xls"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file && onSelectStudentIpMasterFile) {
              onClose();
              onSelectStudentIpMasterFile(file);
            }
          }}
          className="hidden"
          aria-label="실습실 IP 기준표 엑셀 파일 선택"
        />

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Live Saving Spinner Banner */}
          {savingMasters && (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900"
            >
              <Loader2 className="w-4 h-4 animate-spin text-[#1D4ED8] shrink-0" />
              <span className="font-semibold">
                {getGasUrl()
                  ? `Google Sheets(${
                      activeTab === 'teacher' ? 'Teachers_Master' : 'StudentZones_Master'
                    })에 저장 요청을 전송하고 있습니다...`
                  : '로컬 화면에 마스터 변경 사항을 반영하고 있습니다...'}
              </span>
            </div>
          )}

          {/* Save Result Feedback Banner (Warning / Error / Success + Next Step CTA) */}
          {!savingMasters && saveFeedback && saveFeedback.tab === activeTab && (
            <div
              role={saveFeedback.kind === 'error' ? 'alert' : 'status'}
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
                saveFeedback.kind === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : saveFeedback.kind === 'warning'
                    ? 'border-amber-200 bg-amber-50 text-amber-950'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-950'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {saveFeedback.kind === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                ) : saveFeedback.kind === 'warning' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold">{saveFeedback.title}</div>
                  {saveFeedback.detail && (
                    <div className="text-[11px] opacity-90 break-words">
                      {saveFeedback.detail}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {saveFeedback.showInitCta && (
                  <button
                    type="button"
                    disabled={initializing || savingMasters}
                    onClick={
                      activeTab === 'teacher'
                        ? handleInitMonthFromMaster
                        : handleInitQuarterFromMaster
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {initializing
                      ? '생성 중...'
                      : activeTab === 'teacher'
                        ? `${month} 점검 명단 생성`
                        : `${quarter} 구역 생성`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSaveFeedback(null)}
                  className="p-1 rounded text-current opacity-60 hover:opacity-100 cursor-pointer"
                  aria-label="안내 닫기"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="space-y-3 py-8 animate-pulse">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-9 w-full bg-slate-100 rounded-lg" />
              ))}
            </div>
          ) : activeTab === 'teacher' ? (
            /* ===================== TAB 1: MONTHLY TEACHER MASTER ===================== */
            <>
              {/* Summary + Action Bar */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/75 px-4 py-3 space-y-2.5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 min-w-0">
                    <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                      총 {teacherMasterStats.total}명
                    </span>
                    <span className="text-xs font-medium text-slate-500 tabular-nums">
                      점검대상 {teacherMasterStats.activeCount}명 · 제외 {teacherMasterStats.excludedCount}명
                    </span>
                    <span className="text-[11px] text-slate-400">
                      ※ 학기 초 또는 교원 변동 시에만 업로드해 주세요.
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => teacherCsvInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-blue-200 bg-blue-50/80 px-3 text-xs font-bold text-[#1D4ED8] hover:bg-[#2563EB] hover:text-white hover:border-[#2563EB] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 shrink-0" />
                      CSV 업로드 (.csv)
                    </button>
                    <button
                      type="button"
                      onClick={downloadTeacherSampleCsv}
                      className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      양식 다운로드
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddTeacherForm((v) => !v)}
                      className={`inline-flex items-center gap-1 h-8 rounded-lg border px-3 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                        showAddTeacherForm
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      개별 추가
                    </button>
                  </div>
                </div>

                {/* Secondary Month Sync Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={overwriteMonth}
                        onChange={(e) => setOverwriteMonth(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-[#1D4ED8]"
                      />
                      <span>기존 {month} 점검 기록을 마스터 기본상태로 초기화</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setTeacherImportOpen((v) => !v)}
                      className="text-[11px] font-semibold text-[#1D4ED8] hover:underline underline-offset-2 cursor-pointer"
                    >
                      {teacherImportOpen ? 'CSV 미리보기 접기' : '텍스트 붙여넣기 · 이전 월 불러오기'}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={initializing || savingMasters}
                    onClick={handleInitMonthFromMaster}
                    className="inline-flex items-center justify-center gap-1.5 h-7 rounded-lg bg-[#2563EB] px-3 text-[11px] font-bold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3 shrink-0" />
                    {initializing ? '생성 중...' : `${month} 점검 명단 생성`}
                  </button>
                </div>
              </div>

              {/* CSV Upload & Comparison Preview Panel */}
              {teacherImportOpen && (
                <TeacherBulkImportPanel
                  month={month}
                  existingMasters={teacherMasters}
                  uploadedCsv={uploadedTeacherCsv}
                  saving={savingMasters}
                  onClose={() => setTeacherImportOpen(false)}
                  onApply={handleApplyTeacherBulkImport}
                />
              )}

              {/* Collapsible Individual Add Teacher Form */}
              {showAddTeacherForm && (
                <div className="rounded-xl border border-blue-200/80 bg-blue-50/35 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      교원 개별 추가 (IP 주소 · 이름 · 기본상태 · 메모)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAddTeacherForm(false)}
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      닫기
                    </button>
                  </div>

                  <form
                    onSubmit={handleAddTeacher}
                    className="grid grid-cols-2 sm:grid-cols-12 gap-2"
                  >
                    <input
                      type="text"
                      value={newTIp}
                      onChange={(e) => setNewTIp(e.target.value)}
                      placeholder="IP 주소 (예: 10.65.77.1)"
                      aria-label="새 교원 IP 주소"
                      className="col-span-2 sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono-tabular tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newTName}
                      onChange={(e) => setNewTName(e.target.value)}
                      placeholder="이름 / 사용자·용도 *"
                      aria-label="새 교원 이름"
                      required
                      className="col-span-2 sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                    />
                    <select
                      value={newTStatus}
                      onChange={(e) =>
                        setNewTStatus(e.target.value as TeacherCheckStatus)
                      }
                      aria-label="기본상태"
                      className="col-span-1 sm:col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none cursor-pointer"
                    >
                      <option value="미이행">미이행 (대상)</option>
                      <option value="제외">제외</option>
                    </select>
                    <input
                      type="text"
                      value={newTMemo}
                      onChange={(e) => setNewTMemo(e.target.value)}
                      placeholder="메모 (선택: 공용, 병가 등)"
                      aria-label="새 교원 메모"
                      className="col-span-1 sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>추가</span>
                    </button>
                  </form>

                  {existingMasterForNewIp && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-900">
                      <span>
                        IP <strong className="font-mono-tabular tabular-nums">{existingMasterForNewIp.ipAddress}</strong>는 이미{' '}
                        <strong>{existingMasterForNewIp.name}</strong>(으)로 등록되어 있습니다.
                      </span>
                      {newTName.trim() && newTName.trim() !== existingMasterForNewIp.name && (
                        <button
                          type="button"
                          onClick={handleQuickRenameExistingIp}
                          className="inline-flex items-center gap-1 rounded-md bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap"
                        >
                          <Pencil className="w-3 h-3" />
                          &lsquo;{newTName.trim()}&rsquo;(으)로 이름 변경
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Search & Filter Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 text-xs w-fit">
                  {(
                    [
                      { id: '전체', label: '전체', count: teacherMasterStats.total },
                      { id: '미이행', label: '점검대상', count: teacherMasterStats.activeCount },
                      { id: '제외', label: '제외', count: teacherMasterStats.excludedCount },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTeacherStatusFilter(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        teacherStatusFilter === tab.id
                          ? 'bg-white text-slate-900 shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className="font-mono-tabular tabular-nums text-[11px] text-slate-400">
                        {tab.count}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={teacherSearch}
                    onChange={(e) => setTeacherSearch(e.target.value)}
                    placeholder="IP 주소, 이름, 메모 검색"
                    aria-label="교사망 마스터 검색"
                    className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-7 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                  />
                  {teacherSearch && (
                    <button
                      type="button"
                      onClick={() => setTeacherSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label="검색어 지우기"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Desktop Direct-Edit Master Teacher Table (Sticky Header + 55vh Scroll) */}
              <div className="hidden md:block rounded-xl border border-slate-200 overflow-hidden bg-white">
                <div className="max-h-[55vh] overflow-y-auto overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse min-w-[640px]">
                    <thead className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#e2e8f0] text-[11px] font-bold text-slate-600">
                      <tr>
                        <th className="w-40 px-3 py-2.5 whitespace-nowrap">IP 주소 (클릭 수정)</th>
                        <th className="w-56 px-3 py-2.5 whitespace-nowrap">이름 / 사용자·용도 (클릭 수정)</th>
                        <th className="w-28 px-3 py-2.5 whitespace-nowrap">기본상태</th>
                        <th className="px-3 py-2.5">메모</th>
                        <th className="w-24 px-2 py-2.5 text-center whitespace-nowrap">관리</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredTeacherMasters.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                            표시할 교원 마스터 항목이 없습니다.
                          </td>
                        </tr>
                      ) : (
                        filteredTeacherMasters.map((m) => {
                          const isRenaming = renamingTeacherId === m.id;
                          return (
                            <tr
                              key={m.id}
                              className={
                                m.defaultStatus === '제외'
                                  ? 'bg-slate-50/60 hover:bg-slate-50'
                                  : 'hover:bg-slate-50/70'
                              }
                            >
                              <td className="px-2 py-1.5">
                                <input
                                  type="text"
                                  value={m.ipAddress || ''}
                                  onChange={(e) =>
                                    handleUpdateTeacherField(m.id, 'ipAddress', e.target.value)
                                  }
                                  placeholder="IP 주소 입력"
                                  aria-label={`${m.name} IP 주소`}
                                  className="w-full rounded border border-transparent hover:border-slate-200 focus:border-blue-500 bg-transparent focus:bg-white px-2 py-1 font-mono-tabular tabular-nums font-medium text-slate-800 placeholder:text-slate-300 focus:outline-none"
                                />
                              </td>

                              <td className="px-2 py-1.5">
                                {isRenaming ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      value={renamingDraft}
                                      autoFocus
                                      onFocus={(e) => e.currentTarget.select()}
                                      onChange={(e) => setRenamingDraft(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          handleCommitRename(m.id);
                                        } else if (e.key === 'Escape') {
                                          e.preventDefault();
                                          handleCancelRename();
                                        }
                                      }}
                                      onBlur={() => handleCommitRename(m.id)}
                                      aria-label="교원 이름 수정"
                                      className="w-full rounded border border-blue-500 bg-white px-2 py-1 font-semibold text-slate-900 ring-2 ring-blue-500/20 focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        handleCommitRename(m.id);
                                      }}
                                      className="p-1 rounded bg-[#1D4ED8] text-white hover:bg-[#1E40AF] cursor-pointer shrink-0"
                                      aria-label="이름 변경 적용"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleStartRename(m)}
                                    className="group w-full text-left flex items-center justify-between gap-2 rounded border border-transparent hover:border-blue-200 hover:bg-blue-50/40 px-2 py-1 transition-colors cursor-pointer"
                                    title="클릭하여 이름 수정"
                                  >
                                    <span className="font-semibold text-slate-900 truncate">
                                      {m.name || (
                                        <span className="text-slate-300 font-normal">이름 입력</span>
                                      )}
                                    </span>
                                    <Pencil className="w-3 h-3 text-slate-300 group-hover:text-[#1D4ED8] shrink-0" />
                                  </button>
                                )}
                              </td>

                              <td className="px-2 py-1.5">
                                <select
                                  value={m.defaultStatus === '제외' ? '제외' : '미이행'}
                                  onChange={(e) =>
                                    handleUpdateTeacherField(
                                      m.id,
                                      'defaultStatus',
                                      e.target.value as TeacherCheckStatus
                                    )
                                  }
                                  aria-label={`${m.name} 기본상태`}
                                  className={`w-full rounded border px-2 py-1 text-xs font-medium focus:border-blue-500 focus:outline-none cursor-pointer ${
                                    m.defaultStatus === '제외'
                                      ? 'border-slate-300 bg-slate-100 text-slate-600'
                                      : 'border-slate-200 bg-white text-slate-800'
                                  }`}
                                >
                                  <option value="미이행">미이행</option>
                                  <option value="제외">제외</option>
                                </select>
                              </td>

                              <td className="px-2 py-1.5">
                                <input
                                  type="text"
                                  value={m.memo}
                                  onChange={(e) =>
                                    handleUpdateTeacherField(m.id, 'memo', e.target.value)
                                  }
                                  placeholder="메모 (공용/시설, 병가 등)"
                                  aria-label={`${m.name} 메모`}
                                  className="w-full rounded border border-transparent hover:border-slate-200 focus:border-blue-500 bg-transparent focus:bg-white px-2 py-1 text-slate-600 placeholder:text-slate-300 focus:outline-none"
                                />
                              </td>

                              <td className="px-2 py-1.5">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleStartRename(m)}
                                    className="px-1.5 py-1 text-[11px] font-medium text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 rounded cursor-pointer whitespace-nowrap"
                                    title="이름 수정"
                                  >
                                    이름수정
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveTeacher(m.id)}
                                    className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                                    aria-label={`${m.name} 삭제`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 font-mono-tabular">
                  <span>
                    표시 {filteredTeacherMasters.length}건 / 전체 {teacherMasterStats.total}건
                  </span>
                  <span>
                    점검대상 {teacherMasterStats.activeCount}명 · 제외 {teacherMasterStats.excludedCount}건
                  </span>
                </div>
              </div>

              {/* Mobile / Tablet Responsive Teacher Cards */}
              <div className="md:hidden rounded-lg border border-slate-200 divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {filteredTeacherMasters.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-400">
                    표시할 교원 마스터 항목이 없습니다.
                  </div>
                ) : (
                  filteredTeacherMasters.map((m) => {
                    const isRenaming = renamingTeacherId === m.id;
                    return (
                      <div key={m.id} className="p-3 space-y-2 bg-white">
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={m.ipAddress || ''}
                            onChange={(e) =>
                              handleUpdateTeacherField(m.id, 'ipAddress', e.target.value)
                            }
                            placeholder="IP 주소"
                            aria-label="IP 주소"
                            className="w-36 rounded border border-slate-200 px-2 py-1 text-xs font-mono-tabular font-semibold text-slate-800 focus:border-blue-500 focus:outline-none"
                          />
                          <div className="flex items-center gap-1.5">
                            <select
                              value={m.defaultStatus === '제외' ? '제외' : '미이행'}
                              onChange={(e) =>
                                handleUpdateTeacherField(
                                  m.id,
                                  'defaultStatus',
                                  e.target.value as TeacherCheckStatus
                                )
                              }
                              className="rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
                            >
                              <option value="미이행">미이행</option>
                              <option value="제외">제외</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => handleRemoveTeacher(m.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                              aria-label={`${m.name} 삭제`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {isRenaming ? (
                            <div className="flex items-center gap-1.5 flex-1">
                              <input
                                type="text"
                                value={renamingDraft}
                                autoFocus
                                onChange={(e) => setRenamingDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleCommitRename(m.id);
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    handleCancelRename();
                                  }
                                }}
                                onBlur={() => handleCommitRename(m.id)}
                                className="flex-1 rounded border border-blue-500 px-2.5 py-1 text-xs font-semibold text-slate-900 focus:outline-none"
                              />
                              <button
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  handleCommitRename(m.id);
                                }}
                                className="px-2.5 py-1 rounded bg-[#1D4ED8] text-xs font-semibold text-white"
                              >
                                확인
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStartRename(m)}
                              className="flex-1 flex items-center justify-between rounded border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                            >
                              <span>{m.name}</span>
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8]">
                                <Pencil className="w-3 h-3" />
                                이름 변경
                              </span>
                            </button>
                          )}
                        </div>

                        <input
                          type="text"
                          value={m.memo}
                          onChange={(e) =>
                            handleUpdateTeacherField(m.id, 'memo', e.target.value)
                          }
                          placeholder="메모 입력 (예: 공용/시설, 병가)"
                          className="w-full rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-600 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            /* ===================== TAB 2: QUARTERLY STUDENT MASTER ===================== */
            <>
              {/* Summary + Action Bar */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/75 px-4 py-3 space-y-2.5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 min-w-0">
                    <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                      총 {studentMasters.length}개 구역 · {totalStudentPcs}대
                    </span>
                    <span className="text-xs font-medium text-slate-500 tabular-nums">
                      담당 실무사 {uniqueAssignees.length}명
                    </span>
                    <span className="text-[11px] text-slate-400">
                      ※ 분기 초 또는 PC 교체 시에만 업로드해 주세요.
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {onSelectStudentIpMasterFile && (
                      <button
                        type="button"
                        onClick={() => studentIpMasterInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-emerald-300 bg-emerald-50/90 px-3 text-xs font-bold text-emerald-800 hover:bg-[#059669] hover:text-white hover:border-[#059669] transition-colors whitespace-nowrap cursor-pointer shadow-2xs"
                        title="IP별 실습실 목록.xlsx(실습실 IP_담당자 시트)를 업로드해 학생망 IP 마스터 및 대수를 갱신"
                      >
                        <FileUp className="w-3.5 h-3.5 shrink-0" />
                        실습실 IP 기준표 업로드 (.xlsx)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={downloadStudentSampleCsv}
                      className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      양식 다운로드
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddStudentForm((v) => !v)}
                      className={`inline-flex items-center gap-1 h-8 rounded-lg border px-3 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                        showAddStudentForm
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      구역 추가
                    </button>
                  </div>
                </div>

                {/* Secondary Quarter Sync & CSV Tools Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={overwriteQuarter}
                        onChange={(e) => setOverwriteQuarter(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-[#059669]"
                      />
                      <span>기존 {quarter} 완료 대수를 0으로 초기화하여 새로 생성</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => studentCsvInputRef.current?.click()}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      CSV 업로드
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudentImportOpen((v) => !v)}
                      className="text-[11px] font-semibold text-[#059669] hover:underline underline-offset-2 cursor-pointer"
                    >
                      {studentImportOpen ? 'CSV 미리보기 접기' : '텍스트 붙여넣기 · 이전 분기 불러오기'}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={initializing || savingMasters}
                    onClick={handleInitQuarterFromMaster}
                    className="inline-flex items-center justify-center gap-1.5 h-7 rounded-lg bg-[#059669] px-3 text-[11px] font-bold text-white hover:bg-[#047857] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3 shrink-0" />
                    {initializing ? '생성 중...' : `${quarter} 구역 생성`}
                  </button>
                </div>
              </div>

              {/* CSV Upload & Live Per-Staff Summary Preview Panel */}
              {studentImportOpen && (
                <StudentBulkImportPanel
                  quarter={quarter}
                  existingCount={studentMasters.length}
                  uploadedCsv={uploadedStudentCsv}
                  saving={savingMasters}
                  onClose={() => setStudentImportOpen(false)}
                  onApply={handleApplyStudentBulkImport}
                />
              )}

              {/* Collapsible Individual Add Student Zone Form */}
              {showAddStudentForm && (
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/35 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      실습실·구역 개별 추가 (담당 실무사 · 실습실명 · PC 수)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAddStudentForm(false)}
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      닫기
                    </button>
                  </div>

                  <form
                    onSubmit={handleAddStudentZone}
                    className="grid grid-cols-2 sm:grid-cols-12 gap-2"
                  >
                    <input
                      type="text"
                      list="student-staff-suggestions"
                      value={newSAssignee}
                      onChange={(e) => setNewSAssignee(e.target.value)}
                      placeholder="담당 실무사 *"
                      aria-label="새 구역 담당 실무사"
                      required
                      className="col-span-2 sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                    />
                    <datalist id="student-staff-suggestions">
                      {uniqueAssignees.map((a) => (
                        <option key={a} value={a} />
                      ))}
                    </datalist>

                    <input
                      type="text"
                      value={newSZoneName}
                      onChange={(e) => setNewSZoneName(e.target.value)}
                      placeholder="실습실명 (예: 도제반(2-9)) *"
                      aria-label="새 실습실명"
                      required
                      className="col-span-2 sm:col-span-6 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                    />
                    <input
                      type="number"
                      min={1}
                      value={newSTotalCount}
                      onChange={(e) => setNewSTotalCount(e.target.value)}
                      placeholder="PC 수 *"
                      aria-label="새 구역 PC 수"
                      required
                      className="col-span-1 sm:col-span-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono-tabular tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="col-span-1 sm:col-span-1 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>추가</span>
                    </button>
                  </form>
                </div>
              )}

              {/* Staff Filter & Search Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 text-xs overflow-x-auto max-w-full">
                  <button
                    type="button"
                    onClick={() => setStudentStaffFilter('전체')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                      studentStaffFilter === '전체'
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    전체 ({studentMasters.length})
                  </button>
                  {uniqueAssignees.map((staff) => (
                    <button
                      key={staff}
                      type="button"
                      onClick={() => setStudentStaffFilter(staff)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        studentStaffFilter === staff
                          ? 'bg-white text-slate-900 shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {staff}
                    </button>
                  ))}
                </div>

                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="담당 실무사, 실습실명 검색"
                    aria-label="학생망 마스터 검색"
                    className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-7 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                  />
                  {studentSearch && (
                    <button
                      type="button"
                      onClick={() => setStudentSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label="검색어 지우기"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Desktop Direct-Edit Student Master Table (Sticky Header + 55vh Scroll) */}
              <div className="hidden md:block rounded-xl border border-slate-200 overflow-hidden bg-white">
                <div className="max-h-[55vh] overflow-y-auto overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse min-w-[540px]">
                    <thead className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#e2e8f0] text-[11px] font-bold text-slate-600">
                      <tr>
                        <th className="w-40 px-3 py-2.5 whitespace-nowrap">담당 실무사</th>
                        <th className="px-3 py-2.5">실습실명</th>
                        <th className="w-32 px-3 py-2.5 text-right whitespace-nowrap">PC 수</th>
                        <th className="w-16 px-2 py-2.5 text-center whitespace-nowrap">삭제</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredStudentMasters.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                            표시할 학생망 구역 항목이 없습니다.
                          </td>
                        </tr>
                      ) : (
                        filteredStudentMasters.map((z) => (
                          <tr key={z.id} className="hover:bg-slate-50/70">
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                list="student-staff-suggestions"
                                value={z.assignee}
                                onChange={(e) =>
                                  handleUpdateStudentField(z.id, 'assignee', e.target.value)
                                }
                                aria-label="담당 실무사"
                                className="w-full rounded border border-transparent hover:border-slate-200 focus:border-blue-500 bg-transparent focus:bg-white px-2 py-1 font-medium text-slate-800 focus:outline-none"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                value={z.name}
                                onChange={(e) =>
                                  handleUpdateStudentField(z.id, 'name', e.target.value)
                                }
                                aria-label="실습실명"
                                className="w-full rounded border border-transparent hover:border-slate-200 focus:border-blue-500 bg-transparent focus:bg-white px-2 py-1 font-semibold text-slate-900 focus:outline-none"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <div className="flex items-center justify-end gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  value={z.totalCount}
                                  onChange={(e) =>
                                    handleUpdateStudentField(
                                      z.id,
                                      'totalCount',
                                      Math.max(0, Number(e.target.value) || 0)
                                    )
                                  }
                                  aria-label={`${z.name} PC 수`}
                                  className="w-20 rounded border border-slate-200 bg-white px-2 py-1 text-right font-mono-tabular tabular-nums font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none"
                                />
                                <span className="text-[11px] text-slate-400">대</span>
                              </div>
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveStudentZone(z.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                                aria-label={`${z.name} 삭제`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 font-mono-tabular">
                  <span>
                    표시 {filteredStudentMasters.length}개 구역 / 전체 {studentMasters.length}개 구역 · 실무사 {uniqueAssignees.length}명
                  </span>
                  <span className="font-semibold text-slate-900">
                    표시 합계 {filteredStudentPcs}대 (전체 {totalStudentPcs}대)
                  </span>
                </div>
              </div>

              {/* Mobile / Tablet Responsive Student Cards */}
              <div className="md:hidden rounded-lg border border-slate-200 divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {filteredStudentMasters.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-400">
                    표시할 학생망 구역 항목이 없습니다.
                  </div>
                ) : (
                  filteredStudentMasters.map((z) => (
                    <div key={z.id} className="p-3 space-y-2 bg-white text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          list="student-staff-suggestions"
                          value={z.assignee}
                          onChange={(e) =>
                            handleUpdateStudentField(z.id, 'assignee', e.target.value)
                          }
                          aria-label="담당 실무사"
                          className="w-32 rounded border border-slate-200 px-2 py-1 font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                        />
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            value={z.totalCount}
                            onChange={(e) =>
                              handleUpdateStudentField(
                                z.id,
                                'totalCount',
                                Math.max(0, Number(e.target.value) || 0)
                              )
                            }
                            aria-label="PC 수"
                            className="w-16 rounded border border-slate-200 px-2 py-1 text-right font-mono-tabular font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                          />
                          <span className="text-slate-400">대</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveStudentZone(z.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                            aria-label={`${z.name} 삭제`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={z.name}
                        onChange={(e) =>
                          handleUpdateStudentField(z.id, 'name', e.target.value)
                        }
                        aria-label="실습실명"
                        className="w-full rounded border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  ))
                )}
                <div className="flex items-center justify-between px-3 py-2 bg-slate-50 text-xs font-mono-tabular text-slate-600">
                  <span>전체 {studentMasters.length}개 구역</span>
                  <span className="font-semibold text-slate-900">합계 {totalStudentPcs}대</span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 shrink-0">
          <span className="text-xs text-slate-500">
            {(activeTab === 'teacher' && dirtyTeacher) ||
            (activeTab === 'student' && dirtyStudent)
              ? '수정된 내용이 있습니다. [마스터 저장]으로 Google Sheets에 저장한 뒤 점검 명단을 생성하세요.'
              : 'CSV 파일 업로드, 개별 추가, 셀 클릭 직접 수정 후 [마스터 저장]으로 반영할 수 있습니다.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              닫기
            </button>
            <button
              type="button"
              disabled={savingMasters || initializing}
              onClick={handleSaveMasters}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {savingMasters ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {savingMasters ? '시트 저장 중...' : '마스터 저장'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
