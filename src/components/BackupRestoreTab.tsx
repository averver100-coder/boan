import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  ExternalLink,
  FileJson,
  FolderOpen,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type {
  DriveBackupRecord,
  MonthlyPrivacySheetRow,
  PrivacyTrackingRecord,
  StudentZoneRecord,
  TeacherRecord,
} from '../types/boan';
import {
  DRIVE_BACKUP_PATH,
  DRIVE_DB_PATH,
  extractBackupsFromResponse,
  gasPost,
} from '../utils/api.js';
import {
  loadAllLocalPrivacyTrackingByMonth,
  mergePrivacyTrackingMaps,
} from '../utils/privacyTrackingStore';

export interface LocalJsonBackupPayload {
  app?: string;
  exportedAt?: string;
  month?: string;
  quarter?: string;
  teachers?: Partial<TeacherRecord>[];
  studentZones?: Partial<StudentZoneRecord>[];
  monthlyPrivacy?: Partial<MonthlyPrivacySheetRow>[];
}

interface BackupRestoreTabProps {
  month: string;
  quarter: string;
  teachers: TeacherRecord[];
  zones: StudentZoneRecord[];
  monthlyPrivacyByMonth?: Record<string, Record<string, PrivacyTrackingRecord>>;
  backups: DriveBackupRecord[];
  loading: boolean;
  onRefreshBackups: () => Promise<void>;
  onBackupsUpdated: (nextBackups: DriveBackupRecord[]) => void;
  onRestored: () => Promise<void>;
  onApplyLocalJson: (payload: {
    fileName: string;
    month: string;
    quarter: string;
    teachers: Partial<TeacherRecord>[];
    studentZones: Partial<StudentZoneRecord>[];
    monthlyPrivacy?: Partial<MonthlyPrivacySheetRow>[];
  }) => Promise<void>;
  onNotify: (message: string, tone?: 'default' | 'error') => void;
}

type BackupTypeFilter = 'all' | 'auto_daily' | 'manual_snapshot';

function downloadBlobFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function getBackupTypeBadgeClass(type: DriveBackupRecord['type']): string {
  if (type === 'daily') {
    return 'border-teal-300 bg-teal-50 text-teal-800';
  }
  if (type === 'auto') {
    return 'border-slate-300 bg-slate-100 text-[#334155]';
  }
  if (type === 'permanent' || type === 'snapshot') {
    return 'border-indigo-300 bg-indigo-50 text-indigo-800';
  }
  return 'border-blue-300 bg-blue-50 text-[#2563EB]';
}

function getBackupTypeLabel(bk: DriveBackupRecord): string {
  if (bk.label) return bk.label;
  switch (bk.type) {
    case 'daily':
      return '일일 백업';
    case 'auto':
      return '자동 백업';
    case 'permanent':
    case 'snapshot':
      return '영구 스냅샷';
    default:
      return '수동 백업';
  }
}

function parseSummaryJsonSafe(
  raw: DriveBackupRecord['summaryJson']
): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'string') {
        const inner = JSON.parse(parsed);
        return inner && typeof inner === 'object' && !Array.isArray(inner)
          ? (inner as Record<string, unknown>)
          : null;
      }
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  return null;
}

function toFiniteNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function getBackupReasonText(bk: DriveBackupRecord): string {
  return (
    (bk.triggerReason || '').trim() ||
    (bk.reason || '').trim() ||
    (bk.memo || '').trim() ||
    '정기 백업 스냅샷'
  );
}

function getBackupSummaryDisplay(bk: DriveBackupRecord): {
  teacherText: string;
  studentText: string;
  combinedText: string;
} {
  const parsed = parseSummaryJsonSafe(bk.summaryJson);
  if (parsed) {
    const nestedTeacher =
      parsed.teacher && typeof parsed.teacher === 'object'
        ? (parsed.teacher as Record<string, unknown>)
        : null;
    const nestedStudent =
      parsed.student && typeof parsed.student === 'object'
        ? (parsed.student as Record<string, unknown>)
        : null;

    const teacherDone = toFiniteNumber(
      parsed.teacherDone ??
        parsed.teacherCompleted ??
        nestedTeacher?.done ??
        nestedTeacher?.completed
    );
    const teacherTotal = toFiniteNumber(
      parsed.teacherTotal ??
        parsed.teacherTarget ??
        nestedTeacher?.total ??
        nestedTeacher?.target
    );
    const studentDone = toFiniteNumber(
      parsed.studentDone ??
        parsed.studentCompleted ??
        parsed.studentChecked ??
        nestedStudent?.done ??
        nestedStudent?.completed ??
        nestedStudent?.checked
    );
    const studentTotal = toFiniteNumber(
      parsed.studentTotal ??
        parsed.studentPcs ??
        nestedStudent?.total ??
        nestedStudent?.pcs
    );

    const privacyCount = toFiniteNumber(
      parsed.privacyCount ?? parsed.monthlyPrivacyCount
    );
    const privacyTotalCount = toFiniteNumber(parsed.privacyTotalCount);

    const teacherText =
      teacherDone !== null && teacherTotal !== null
        ? `교사망 ${teacherDone}/${teacherTotal}명`
        : '';
    const studentText =
      studentDone !== null && studentTotal !== null
        ? `학생망 ${studentDone}/${studentTotal}대`
        : '';
    const privacyText =
      privacyCount !== null && privacyCount > 0
        ? `개인정보 ${privacyCount}명`
        : privacyTotalCount !== null && privacyTotalCount > 0
          ? `개인정보 누적 ${privacyTotalCount}건`
          : '';

    if (teacherText || studentText || privacyText) {
      return {
        teacherText,
        studentText,
        combinedText: [teacherText, studentText, privacyText].filter(Boolean).join(' · '),
      };
    }
  }

  const teacherText = (bk.teacherSummary || '').trim();
  const studentText = (bk.studentSummary || '').trim();
  const privacyText = (bk.privacySummary || '').trim();
  const combinedText =
    [teacherText, studentText, privacyText].filter(Boolean).join(' · ') ||
    (bk.summaryText || '').trim();
  return { teacherText, studentText, combinedText };
}

export const BackupRestoreTab: React.FC<BackupRestoreTabProps> = ({
  month,
  quarter,
  teachers,
  zones,
  monthlyPrivacyByMonth,
  backups,
  loading,
  onRefreshBackups,
  onBackupsUpdated,
  onRestored,
  onApplyLocalJson,
  onNotify,
}) => {
  const [backupReason, setBackupReason] = useState('');
  const [creatingType, setCreatingType] = useState<'manual' | 'permanent' | null>(null);
  const [typeFilter, setTypeFilter] = useState<BackupTypeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Restore Confirmation Modal state
  const [restoreTarget, setRestoreTarget] = useState<DriveBackupRecord | null>(null);
  const [restoring, setRestoring] = useState(false);

  // Local JSON Import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [parsedLocalJson, setParsedLocalJson] = useState<{
    fileName: string;
    exportedAt: string;
    month: string;
    quarter: string;
    teachers: Partial<TeacherRecord>[];
    studentZones: Partial<StudentZoneRecord>[];
    monthlyPrivacy: Partial<MonthlyPrivacySheetRow>[];
  } | null>(null);
  const [localJsonError, setLocalJsonError] = useState('');
  const [applyingLocalJson, setApplyingLocalJson] = useState(false);

  // Merge server + local Monthly_Privacy records across all months for backup/export
  const mergedPrivacySheetRows = useMemo<MonthlyPrivacySheetRow[]>(() => {
    const localAll = loadAllLocalPrivacyTrackingByMonth();
    const allMonthKeys = Array.from(
      new Set([
        ...Object.keys(monthlyPrivacyByMonth || {}),
        ...Object.keys(localAll),
      ])
    ).sort();

    const rows: MonthlyPrivacySheetRow[] = [];
    allMonthKeys.forEach((mKey) => {
      const mergedMap = mergePrivacyTrackingMaps(
        monthlyPrivacyByMonth?.[mKey] || {},
        localAll[mKey] || {}
      );
      Object.values(mergedMap).forEach((rec) => {
        rows.push({
          month: rec.month || mKey,
          ip: rec.ipAddress || '',
          teacherName: rec.cleanedName || '',
          unprocessedCount: Math.max(0, Number(rec.unprocessedCount) || 0),
          completionRate:
            rec.completionRate !== undefined && Number.isFinite(rec.completionRate)
              ? rec.completionRate
              : 0,
          matchStatus: rec.matchStatus || 'unmatched',
          notified: Boolean(rec.sent),
          notifiedAt: rec.sentAt || '',
          resolved: Boolean(rec.resolved),
          resolvedAt: rec.resolvedAt || '',
          note: rec.memo || '',
          updatedAt: rec.updatedAt || '',
        });
      });
    });
    return rows;
  }, [monthlyPrivacyByMonth, month]);

  const liveSnapshotSummary = useMemo(() => {
    const tExcluded = teachers.filter((t) => t.status === '제외').length;
    const tTarget = Math.max(0, teachers.length - tExcluded);
    const tDone = teachers.filter((t) => t.status === '이행완료').length;
    const tPct = tTarget > 0 ? ((tDone / tTarget) * 100).toFixed(1) : '0.0';
    const sTotal = zones.reduce((sum, z) => sum + (Number(z.totalCount) || 0), 0);
    const sDone = zones.reduce(
      (sum, z) =>
        sum +
        Math.min(
          Number(z.totalCount) || 0,
          Math.max(0, Number(z.completedCount ?? z.checkedCount) || 0)
        ),
      0
    );
    const sPct = sTotal > 0 ? ((sDone / sTotal) * 100).toFixed(1) : '0.0';
    const currentMonthPrivacyCount = mergedPrivacySheetRows.filter(
      (r) => r.month === month
    ).length;
    const totalPrivacyCount = mergedPrivacySheetRows.length;
    const privacySummary =
      currentMonthPrivacyCount > 0
        ? `개인정보 ${currentMonthPrivacyCount}명`
        : totalPrivacyCount > 0
          ? `개인정보 누적 ${totalPrivacyCount}건`
          : '';
    return {
      teacherCompleted: tDone,
      teacherTarget: tTarget,
      teacherPct: Number(tPct),
      teacherSummary: `교사망 ${tDone}/${tTarget}명 (${tPct}%)`,
      studentCompleted: sDone,
      studentTotal: sTotal,
      studentPct: Number(sPct),
      studentSummary: `학생망 ${sDone}/${sTotal}대 (${sPct}%)`,
      privacyCount: currentMonthPrivacyCount,
      privacyTotalCount: totalPrivacyCount,
      privacySummary,
      summaryText: [
        `교사망 ${tDone}/${tTarget}명 (${tPct}%)`,
        `학생망 ${sDone}/${sTotal}대 (${sPct}%)`,
        privacySummary,
      ]
        .filter(Boolean)
        .join(' · '),
    };
  }, [teachers, zones, mergedPrivacySheetRows, month]);

  const summary = useMemo(() => {
    const autoDailyCount = backups.filter(
      (b) => b.type === 'auto' || b.type === 'daily'
    ).length;
    const manualSnapshotCount = backups.length - autoDailyCount;
    const latest = backups[0] || null;
    return {
      total: backups.length,
      autoDailyCount,
      manualSnapshotCount,
      latestCreatedAt: latest?.createdAt || '',
      latestFileName: latest?.fileName || '',
    };
  }, [backups]);

  const filteredBackups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return backups.filter((bk) => {
      const isAutoOrDaily = bk.type === 'auto' || bk.type === 'daily';
      if (typeFilter === 'auto_daily' && !isAutoOrDaily) return false;
      if (typeFilter === 'manual_snapshot' && isAutoOrDaily) return false;
      if (!q) return true;
      const reasonText = getBackupReasonText(bk);
      const summaryDisplay = getBackupSummaryDisplay(bk);
      return (
        bk.fileName.toLowerCase().includes(q) ||
        reasonText.toLowerCase().includes(q) ||
        summaryDisplay.combinedText.toLowerCase().includes(q) ||
        (bk.label || '').toLowerCase().includes(q) ||
        (bk.createdAt || '').toLowerCase().includes(q)
      );
    });
  }, [backups, typeFilter, searchQuery]);

  const handleCreateBackup = async (type: 'manual' | 'permanent') => {
    setCreatingType(type);
    try {
      const action = type === 'manual' ? 'manualBackup' : 'createBackup';
      const label = type === 'permanent' ? '영구 스냅샷' : '수동 백업';
      const trimmedReason = backupReason.trim() || '관리자 수동 스냅샷 백업';
      const summaryJson = JSON.stringify({
        teacherDone: liveSnapshotSummary.teacherCompleted,
        teacherTotal: liveSnapshotSummary.teacherTarget,
        studentDone: liveSnapshotSummary.studentCompleted,
        studentTotal: liveSnapshotSummary.studentTotal,
        privacyCount: liveSnapshotSummary.privacyCount,
        privacyTotalCount: liveSnapshotSummary.privacyTotalCount,
      });

      const res = await gasPost(action, {
        type,
        label,
        triggerReason: trimmedReason,
        reason: trimmedReason,
        memo: trimmedReason,
        month,
        quarter,
        includeSheets: [
          'Monthly_Teacher',
          'Quarterly_Student',
          'Quarterly_Student_PC',
          'Monthly_Privacy',
          'Teachers_Master',
          'StudentZones_Master',
          'Student_IP_Master',
          'Settings',
          'Audit_Log',
        ],
        teacherDone: liveSnapshotSummary.teacherCompleted,
        teacherTotal: liveSnapshotSummary.teacherTarget,
        teacherCompleted: liveSnapshotSummary.teacherCompleted,
        teacherTarget: liveSnapshotSummary.teacherTarget,
        teacherPct: liveSnapshotSummary.teacherPct,
        teacherSummary: liveSnapshotSummary.teacherSummary,
        studentDone: liveSnapshotSummary.studentCompleted,
        studentCompleted: liveSnapshotSummary.studentCompleted,
        studentTotal: liveSnapshotSummary.studentTotal,
        studentPct: liveSnapshotSummary.studentPct,
        studentSummary: liveSnapshotSummary.studentSummary,
        privacyCount: liveSnapshotSummary.privacyCount,
        privacyTotalCount: liveSnapshotSummary.privacyTotalCount,
        privacySummary: liveSnapshotSummary.privacySummary,
        summaryJson,
        summary: liveSnapshotSummary.summaryText,
        summaryText: liveSnapshotSummary.summaryText,
        actor: '관리자',
      });
      if (res?.status === 'error') {
        throw new Error(res?.message || res?.error || '스냅샷 백업 생성에 실패했습니다.');
      }
      const nextList = extractBackupsFromResponse(res);
      if (nextList.length > 0) {
        onBackupsUpdated(nextList);
      } else {
        await onRefreshBackups();
      }
      setBackupReason('');
      onNotify(
        type === 'permanent'
          ? 'Google Drive [영구 스냅샷] 백업이 생성되었습니다.'
          : 'Google Drive [수동 스냅샷 백업]이 생성되었습니다.'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : '백업 생성 중 오류가 발생했습니다.',
        'error'
      );
    } finally {
      setCreatingType(null);
    }
  };

  const handleExecuteRestore = async () => {
    if (!restoreTarget) return;
    setRestoring(true);
    try {
      const targetFileId = restoreTarget.driveFileId || restoreTarget.fileId || restoreTarget.id;
      const res = await gasPost('restoreBackup', {
        driveFileId: targetFileId,
        fileId: targetFileId,
        backupId: restoreTarget.id,
        fileName: restoreTarget.fileName,
        month,
        quarter,
        actor: '관리자',
      });
      if (res?.status === 'error') {
        throw new Error(res?.message || res?.error || '백업 복원에 실패했습니다.');
      }
      const restoredName = restoreTarget.createdAt || restoreTarget.fileName;
      setRestoreTarget(null);
      await onRestored();
      await onRefreshBackups();
      onNotify(`'${restoredName}' 시점 스냅샷으로 복원 및 최신 데이터 새로고침이 완료되었습니다.`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : '백업 복원 중 오류가 발생했습니다.',
        'error'
      );
    } finally {
      setRestoring(false);
    }
  };

  const handleExportLocalJson = () => {
    const payload: LocalJsonBackupPayload = {
      app: '보안ON',
      exportedAt: new Date().toISOString(),
      month,
      quarter,
      teachers: teachers.map(({ proofImage, ...rest }) => ({
        ...rest,
        proofImage: proofImage ? '' : '',
      })),
      studentZones: zones,
      monthlyPrivacy: mergedPrivacySheetRows,
    };
    downloadBlobFile(
      JSON.stringify(payload, null, 2),
      `보안ON_통합백업_${month}_${quarter}.json`,
      'application/json;charset=utf-8;'
    );
    onNotify(
      `로컬 JSON 백업 파일(교사망 ${teachers.length}명 · 학생망 ${zones.length}구역 · 개인정보 ${mergedPrivacySheetRows.length}건)을 내보냈습니다.`
    );
  };

  const handleExportTeacherCsv = () => {
    const headers = [
      '기준월',
      '소속부서',
      '성명',
      'PC정보',
      '점검상태',
      '사유/메모',
      '최근변경일시',
      '처리자',
    ];
    const escapeCsv = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
    const rows = teachers.map((t) =>
      [
        month,
        t.department,
        t.name,
        t.pcInfo || t.ipAddress || '',
        t.status,
        t.memo || '',
        t.updatedAt || '',
        t.updatedBy || '',
      ]
        .map(escapeCsv)
        .join(',')
    );
    const bomCsv = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    downloadBlobFile(bomCsv, `보안ON_교사망_${month}.csv`, 'text/csv;charset=utf-8;');
    onNotify(`${month} 교사망 현황 CSV 파일이 다운로드되었습니다.`);
  };

  const handleSelectJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setLocalJsonError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as LocalJsonBackupPayload;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('올바른 JSON 객체 구조가 아닙니다.');
      }
      const importedTeachers = Array.isArray(parsed.teachers) ? parsed.teachers : [];
      const importedZones = Array.isArray(parsed.studentZones)
        ? parsed.studentZones
        : Array.isArray((parsed as Record<string, unknown>).zones)
          ? ((parsed as Record<string, unknown>).zones as Partial<StudentZoneRecord>[])
          : [];
      const rawRecord = parsed as Record<string, unknown>;
      const importedPrivacy = Array.isArray(parsed.monthlyPrivacy)
        ? parsed.monthlyPrivacy
        : Array.isArray(rawRecord.Monthly_Privacy)
          ? (rawRecord.Monthly_Privacy as Partial<MonthlyPrivacySheetRow>[])
          : [];

      if (
        importedTeachers.length === 0 &&
        importedZones.length === 0 &&
        importedPrivacy.length === 0
      ) {
        throw new Error(
          'JSON 파일에 복원할 교사망(teachers), 학생망(studentZones) 또는 개인정보(monthlyPrivacy) 데이터가 없습니다.'
        );
      }

      setParsedLocalJson({
        fileName: file.name,
        exportedAt: parsed.exportedAt || '',
        month: parsed.month || month,
        quarter: parsed.quarter || quarter,
        teachers: importedTeachers,
        studentZones: importedZones,
        monthlyPrivacy: importedPrivacy,
      });
    } catch (err) {
      setParsedLocalJson(null);
      setLocalJsonError(
        err instanceof Error ? err.message : 'JSON 파일을 읽지 못했습니다.'
      );
    }
  };

  const handleConfirmApplyLocalJson = async () => {
    if (!parsedLocalJson) return;
    setApplyingLocalJson(true);
    try {
      await onApplyLocalJson({
        fileName: parsedLocalJson.fileName,
        month: parsedLocalJson.month,
        quarter: parsedLocalJson.quarter,
        teachers: parsedLocalJson.teachers,
        studentZones: parsedLocalJson.studentZones,
        monthlyPrivacy: parsedLocalJson.monthlyPrivacy,
      });
      setParsedLocalJson(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : '로컬 JSON 적용 중 오류가 발생했습니다.',
        'error'
      );
    } finally {
      setApplyingLocalJson(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Backup Overview KPI Strip */}
      <section
        aria-label="Google Drive 백업 현황 요약"
        className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden"
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
          <div className="p-5 sm:p-6">
            <div className="text-sm font-bold text-slate-700">전체 Drive 백업</div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span
                className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                  summary.total === 0 ? 'text-[#334155]' : 'text-slate-900'
                }`}
              >
                {summary.total}
              </span>
              <span className="text-sm font-bold text-slate-600">개</span>
            </div>
            <p className="mt-2 text-[13px] font-medium text-slate-600 truncate">
              보안On 백업 폴더 기준
            </p>
          </div>

          <div className="p-5 sm:p-6 bg-indigo-50/40">
            <div className="text-sm font-bold text-indigo-950">수동 · 스냅샷 백업</div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span
                className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                  summary.manualSnapshotCount === 0 ? 'text-[#334155]' : 'text-indigo-700'
                }`}
              >
                {summary.manualSnapshotCount}
              </span>
              <span className="text-sm font-bold text-indigo-900">개</span>
            </div>
            <p className="mt-2 text-[13px] font-medium text-indigo-900/80">
              관리자 수동 스냅샷 · 영구본
            </p>
          </div>

          <div className="p-5 sm:p-6">
            <div className="text-sm font-bold text-slate-700">자동 · 일일 백업</div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span
                className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                  summary.autoDailyCount === 0 ? 'text-[#334155]' : 'text-[#0D9488]'
                }`}
              >
                {summary.autoDailyCount}
              </span>
              <span className="text-sm font-bold text-slate-600">개</span>
            </div>
            <p className="mt-2 text-[13px] font-medium text-slate-600">
              정기 일일 · 시스템 보호 백업
            </p>
          </div>

          <div className="p-5 sm:p-6">
            <div className="text-sm font-bold text-slate-700">최근 백업 시각 (KST)</div>
            <div className="mt-3 num-tabular text-lg font-extrabold text-slate-900 leading-snug">
              {summary.latestCreatedAt || '백업 기록 없음'}
            </div>
            <p className="mt-2 text-xs font-semibold text-slate-600 truncate">
              {summary.latestFileName || DRIVE_DB_PATH}
            </p>
          </div>
        </div>
      </section>

      {/* 2. Create Snapshot Backup Section (manualBackup & permanent) */}
      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-xs p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <FolderOpen className="w-5 h-5 text-[#2563EB]" />
              Google Drive 스냅샷 백업 생성
            </h2>
            <p className="text-[13px] font-medium text-slate-600 mt-0.5 num-tabular">
              현재 스냅샷 기준 ({month} / {quarter}): <span className="font-bold text-slate-800">{liveSnapshotSummary.summaryText}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-3">
          <input
            type="text"
            value={backupReason}
            onChange={(e) => setBackupReason(e.target.value)}
            placeholder="생성 사유 입력 (선택 · 예: 12월 교사망 마감 전 수동 백업, 학생망 4분기 중간 백업)"
            aria-label="백업 생성 사유 입력"
            className="flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/70 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none transition-colors"
          />

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={creatingType !== null}
              onClick={() => handleCreateBackup('manual')}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4F46E5] px-5 py-2.5 text-sm font-bold text-white hover:from-[#1D4ED8] hover:to-[#4338CA] shadow-sm shadow-blue-600/20 transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <HardDrive className="w-4 h-4" />
              {creatingType === 'manual' ? '수동 스냅샷 백업 중...' : '지금 수동 스냅샷 백업'}
            </button>

            <button
              type="button"
              disabled={creatingType !== null}
              onClick={() => handleCreateBackup('permanent')}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-2.5 text-sm font-bold text-indigo-800 hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Archive className="w-4 h-4" />
              {creatingType === 'permanent' ? '영구 보관본 생성 중...' : '영구 스냅샷 보관'}
            </button>
          </div>
        </div>
      </section>

      {/* 3. Google Drive Backup File List (Backup_Meta) */}
      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
        {/* Filter & Search Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 px-5 py-4 border-b border-slate-200">
          <div
            className="flex items-center gap-1.5 p-1.5 bg-slate-100 rounded-xl border border-slate-200/80 overflow-x-auto"
            role="tablist"
            aria-label="백업 유형 필터"
          >
            {(
              [
                { id: 'all', label: '전체', count: summary.total },
                { id: 'manual_snapshot', label: '수동 · 스냅샷', count: summary.manualSnapshotCount },
                { id: 'auto_daily', label: '자동 · 일일', count: summary.autoDailyCount },
              ] as const
            ).map((tab) => {
              const active = typeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTypeFilter(tab.id)}
                  className={`inline-flex items-center gap-2 min-h-[38px] px-3.5 py-1.5 rounded-lg text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : 'text-slate-700 hover:text-slate-900 hover:bg-white/75'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`inline-flex items-center justify-center min-w-[24px] rounded-full px-2 py-0.5 text-xs font-extrabold num-tabular ${
                      active
                        ? 'bg-white/20 text-white'
                        : tab.count === 0
                          ? 'bg-slate-200 text-[#334155]'
                          : 'bg-blue-100 text-[#2563EB]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative flex-1 lg:w-72">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="파일명, 메모, 일시 검색"
                aria-label="백업 파일 검색"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50/70 pl-10 pr-9 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  aria-label="검색어 지우기"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={onRefreshBackups}
              disabled={loading}
              className="inline-flex items-center gap-1.5 min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>목록 새로고침</span>
            </button>
          </div>
        </div>

        {/* Backup Table / Mobile Cards */}
        {loading ? (
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-5 py-4 animate-pulse">
                <div className="h-6 w-24 rounded-full bg-slate-200" />
                <div className="h-5 flex-1 rounded bg-slate-100" />
                <div className="h-5 w-36 rounded bg-slate-100" />
                <div className="h-9 w-24 rounded-xl bg-slate-200" />
              </div>
            ))}
          </div>
        ) : filteredBackups.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-2.5">
            <p className="text-base font-bold text-slate-900">
              {backups.length === 0
                ? 'Google Drive 백업 폴더(보안On 백업)에 저장된 파일이 없습니다.'
                : '선택한 조건에 해당하는 백업 파일이 없습니다.'}
            </p>
            <p className="text-sm text-slate-600">
              상단 [일반 백업 생성] 또는 [영구 스냅샷 생성] 버튼으로 현재 운영 DB를 안전하게 백업할 수 있습니다.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="bg-[#F1F5F9] border-b-2 border-slate-200 text-[13px] font-bold text-[#1E293B]">
                  <tr>
                    <th className="w-44 px-5 py-3.5">일시 (KST)</th>
                    <th className="w-28 px-3 py-3.5">백업 구분</th>
                    <th className="px-4 py-3.5">생성 사유 · 스냅샷 파일</th>
                    <th className="w-64 px-4 py-3.5">당시 교사망 · 학생망 완료 현황</th>
                    <th className="w-44 px-5 py-3.5 text-right">복원</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/75 text-sm">
                  {filteredBackups.map((bk) => {
                    const reasonText = getBackupReasonText(bk);
                    const summaryDisplay = getBackupSummaryDisplay(bk);
                    const typeLabel = getBackupTypeLabel(bk);
                    return (
                      <tr
                        key={bk.id}
                        className="min-h-[60px] odd:bg-white even:bg-slate-50/60 hover:bg-blue-50/55 transition-colors"
                      >
                        <td className="px-5 py-3.5 num-tabular text-[13px] font-bold text-slate-900 whitespace-nowrap">
                          <div>{bk.createdAt || '—'}</div>
                          {(bk.month || bk.quarter) && (
                            <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
                              {[bk.month, bk.quarter].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full border-2 px-2.5 py-0.5 text-xs font-extrabold ${getBackupTypeBadgeClass(
                              bk.type
                            )}`}
                          >
                            {typeLabel}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 min-w-0">
                          <div className="font-bold text-[14px] text-slate-900">
                            {reasonText}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-slate-500">
                            <span className="num-tabular break-all">{bk.fileName}</span>
                            {bk.sizeText && (
                              <>
                                <span className="text-slate-300">·</span>
                                <span className="num-tabular font-semibold">{bk.sizeText}</span>
                              </>
                            )}
                            {bk.url && (
                              <>
                                <span className="text-slate-300">·</span>
                                <a
                                  href={bk.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 font-bold text-[#2563EB] hover:underline"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  Drive 열기
                                </a>
                              </>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          {summaryDisplay.teacherText && summaryDisplay.studentText ? (
                            <div className="text-xs font-bold num-tabular leading-snug">
                              <span className="text-[#2563EB]">{summaryDisplay.teacherText}</span>
                              <span className="mx-1.5 text-slate-400">·</span>
                              <span className="text-[#059669]">{summaryDisplay.studentText}</span>
                            </div>
                          ) : summaryDisplay.combinedText ? (
                            <div className="text-xs font-bold text-slate-700 num-tabular leading-snug">
                              {summaryDisplay.combinedText}
                            </div>
                          ) : (
                            <span className="text-xs font-medium text-slate-400">
                              요약 정보 없음
                            </span>
                          )}
                        </td>

                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setRestoreTarget(bk)}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-extrabold text-amber-900 hover:bg-amber-500 hover:text-white hover:border-amber-500 transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            이 시점으로 복원
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-200/80">
              {filteredBackups.map((bk) => {
                const reasonText = getBackupReasonText(bk);
                const summaryDisplay = getBackupSummaryDisplay(bk);
                const typeLabel = getBackupTypeLabel(bk);
                return (
                  <div key={bk.id} className="p-5 space-y-3 bg-white">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border-2 px-3 py-0.5 text-xs font-extrabold ${getBackupTypeBadgeClass(
                          bk.type
                        )}`}
                      >
                        {typeLabel}
                      </span>
                      <span className="num-tabular text-xs font-bold text-slate-700">
                        {bk.createdAt || '—'} (KST)
                      </span>
                    </div>

                    <div>
                      <div className="text-[15px] font-extrabold text-slate-900">
                        {reasonText}
                      </div>
                      <p className="mt-0.5 text-xs font-medium text-slate-500 num-tabular break-all">
                        {bk.fileName}
                      </p>
                    </div>

                    {summaryDisplay.combinedText && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold num-tabular">
                        {summaryDisplay.teacherText && summaryDisplay.studentText ? (
                          <>
                            <span className="text-[#2563EB]">{summaryDisplay.teacherText}</span>
                            <span className="mx-1.5 text-slate-400">·</span>
                            <span className="text-[#059669]">{summaryDisplay.studentText}</span>
                          </>
                        ) : (
                          <span className="text-slate-700">{summaryDisplay.combinedText}</span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {bk.url && (
                        <a
                          href={bk.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 min-h-[40px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50"
                        >
                          <ExternalLink className="w-4 h-4" />
                          Drive 열기
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setRestoreTarget(bk)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[40px] flex-1 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-sm font-extrabold text-amber-900 hover:bg-amber-100 cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        이 시점으로 복원
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50/80 text-sm text-slate-600">
          <span className="num-tabular font-bold text-slate-800">
            표시 {filteredBackups.length}개 / 전체 {backups.length}개
          </span>
          <span className="hidden sm:inline text-[13px] font-medium text-slate-600">
            복원 실행 전 자동 확인 창에서 대상 파일명과 기준 월·분기 영향을 다시 확인할 수 있습니다.
          </span>
        </div>
      </section>

      {/* 4. Local JSON Export / Import Auxiliary Panel */}
      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <FileJson className="w-5 h-5 text-slate-700" />
            로컬 JSON 백업 파일 내보내기 · 불러오기 (보조 기능)
          </h2>
          <p className="text-[13px] font-medium text-slate-600 mt-0.5">
            Google Drive 백업 외에 현재 PC로 통합 JSON 스냅샷을 저장하거나, 저장해 둔 JSON 파일로 점검 현황을 불러올 수 있습니다.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* Export */}
          <div className="p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <h3 className="text-sm font-extrabold text-slate-900">
                현재 점검 데이터 JSON 내보내기
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed num-tabular">
                현재 선택된 기준 월(<strong className="text-slate-900">{month}</strong> · 교사망 {teachers.length}명), 기준 분기(<strong className="text-slate-900">{quarter}</strong> · 학생망 {zones.length}구역), 그리고 개인정보 점검 이력(<strong className="text-slate-900">Monthly_Privacy</strong> {mergedPrivacySheetRows.length}건)을 JSON 파일로 다운로드합니다.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportLocalJson}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold text-slate-900 hover:bg-slate-50 hover:border-slate-400 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#2563EB]" />
                로컬 JSON 파일 다운로드
              </button>
              <button
                type="button"
                onClick={handleExportTeacherCsv}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 text-slate-600" />
                {month} 교사망 CSV (엑셀용)
              </button>
            </div>
          </div>

          {/* Import */}
          <div className="p-5 sm:p-6 space-y-4">
            <div className="space-y-1.5">
              <h3 className="text-sm font-extrabold text-slate-900">
                로컬 JSON 백업 파일 불러오기
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                보안ON에서 내보낸 <code className="num-tabular font-semibold">.json</code> 파일을 선택해 내용을 미리 확인한 뒤 현재 기준 월·분기 데이터에 반영할 수 있습니다.
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleSelectJsonFile}
              className="hidden"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-5 py-2.5 text-sm font-bold text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4 text-[#059669]" />
                JSON 파일 선택하기
              </button>
              {parsedLocalJson && (
                <button
                  type="button"
                  onClick={() => {
                    setParsedLocalJson(null);
                    setLocalJsonError('');
                  }}
                  className="min-h-[40px] px-3 py-2 text-sm font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  선택 취소
                </button>
              )}
            </div>

            {localJsonError && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
                {localJsonError}
              </div>
            )}

            {parsedLocalJson && (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-1 text-sm">
                    <div className="font-extrabold text-emerald-950 truncate">
                      {parsedLocalJson.fileName}
                    </div>
                    <div className="num-tabular text-xs font-bold text-emerald-900">
                      기준 기간: {parsedLocalJson.month} / {parsedLocalJson.quarter} · 교사망 {parsedLocalJson.teachers.length}명 · 학생망 {parsedLocalJson.studentZones.length}구역
                      {parsedLocalJson.monthlyPrivacy.length > 0
                        ? ` · 개인정보 ${parsedLocalJson.monthlyPrivacy.length}건`
                        : ''}
                    </div>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={applyingLocalJson}
                    onClick={handleConfirmApplyLocalJson}
                    className="inline-flex items-center gap-2 min-h-[40px] rounded-xl bg-[#059669] px-4 py-2 text-sm font-bold text-white hover:bg-[#047857] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-4 h-4" />
                    {applyingLocalJson ? 'JSON 데이터 반영 중...' : '로컬 JSON 데이터 적용'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 5. Restore Confirmation Modal */}
      {restoreTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="restore-confirm-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-start gap-3 px-6 py-5 bg-amber-50 border-b border-amber-200">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-white shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3
                  id="restore-confirm-title"
                  className="text-base font-extrabold text-amber-950"
                >
                  선택한 백업 파일로 운영 DB를 복원하시겠습니까?
                </h3>
                <p className="mt-1 text-sm font-medium text-amber-900">
                  복원 작업은 되돌릴 수 없으며 감사로그(Audit_Log)에 즉시 기록됩니다.
                </p>
              </div>
              <button
                type="button"
                disabled={restoring}
                onClick={() => setRestoreTarget(null)}
                className="p-1 rounded-lg text-amber-800 hover:bg-amber-100 cursor-pointer"
                aria-label="닫기"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500">복원 대상 스냅샷</span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${getBackupTypeBadgeClass(
                      restoreTarget.type
                    )}`}
                  >
                    {getBackupTypeLabel(restoreTarget)}
                  </span>
                </div>
                <div className="font-extrabold text-slate-900">
                  {getBackupReasonText(restoreTarget)}
                </div>
                <div className="num-tabular text-xs font-semibold text-slate-600 break-all">
                  파일명: {restoreTarget.fileName}
                </div>
                <div className="text-xs font-semibold text-slate-600 num-tabular">
                  생성일시(KST): {restoreTarget.createdAt || '—'}
                  {restoreTarget.sizeText ? ` · 크기: ${restoreTarget.sizeText}` : ''}
                </div>
                {getBackupSummaryDisplay(restoreTarget).combinedText && (
                  <div className="pt-1 text-xs font-bold text-slate-800 num-tabular">
                    당시 현황: {getBackupSummaryDisplay(restoreTarget).combinedText}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 space-y-1.5 text-[13px] text-rose-950 leading-relaxed">
                <div className="font-extrabold">영향 범위 안내</div>
                <p>
                  현재 선택된 기준 월(<strong className="num-tabular">{month}</strong> 교사망) 및 기준 분기(<strong className="num-tabular">{quarter}</strong> 학생망)를 포함한 <code className="num-tabular font-bold">보안ON_DB</code> 전체 시트 내용이 선택한 백업 시점으로 대체됩니다.
                </p>
                <p className="font-semibold">
                  복원이 완료되면 최신 <code className="num-tabular">getAllData</code>로 화면이 자동 새로고침됩니다.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-slate-200 bg-slate-50/70">
              <button
                type="button"
                disabled={restoring}
                onClick={() => setRestoreTarget(null)}
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
              >
                취소
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={handleExecuteRestore}
                className="inline-flex items-center gap-2 min-h-[42px] rounded-xl bg-amber-600 px-5 py-2 text-sm font-bold text-white hover:bg-amber-700 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className={`w-4 h-4 ${restoring ? 'animate-spin' : ''}`} />
                {restoring ? '복원 및 새로고침 중...' : '확인 · 복원 실행'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
