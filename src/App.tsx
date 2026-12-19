/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardCopy,
  FileSpreadsheet,
  HardDrive,
  History,
  Loader2,
  Monitor,
  Settings,
  UserCheck,
  Users,
} from 'lucide-react';
import { AdminLoginGate } from './components/AdminLoginGate';
import { AdminPinGateModal } from './components/AdminPinGateModal';
import { BackToTopButton } from './components/BackToTopButton';
import type { EsaApplyBatchItem } from './components/EsaUploadModal';
import { Header } from './components/Header';
import { MessengerPreviewModal } from './components/MessengerPreviewModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { QuickNonCompliantModal } from './components/QuickNonCompliantModal';
import {
  ReminderRecordConfirmModal,
  ReminderRevertModal,
  type PendingRecordReminder,
} from './components/ReminderActionConfirmModal';
import { StatusMemoModal } from './components/StatusMemoModal';
import { StudentNetworkTab } from './components/StudentNetworkTab';
import { TeacherFollowUpBar } from './components/TeacherFollowUpBar';
import { TeacherKpiSummary } from './components/TeacherKpiSummary';
import { TeacherReminderModal } from './components/TeacherReminderModal';
import { TeacherTable } from './components/TeacherTable';

// Lazy-loaded heavy modals & secondary tabs (only fetched when opened / navigated to)
const AdminSettingsModal = lazy(() =>
  import('./components/AdminSettingsModal').then((m) => ({ default: m.AdminSettingsModal }))
);
const AuditLogTab = lazy(() =>
  import('./components/AuditLogTab').then((m) => ({ default: m.AuditLogTab }))
);
const BackupRestoreTab = lazy(() =>
  import('./components/BackupRestoreTab').then((m) => ({ default: m.BackupRestoreTab }))
);
const EsaUploadModal = lazy(() =>
  import('./components/EsaUploadModal').then((m) => ({ default: m.EsaUploadModal }))
);
const OfficialReportModal = lazy(() =>
  import('./components/OfficialReportModal').then((m) => ({ default: m.OfficialReportModal }))
);
const PrivacyUnprocessedSection = lazy(() =>
  import('./components/PrivacyUnprocessedSection').then((m) => ({
    default: m.PrivacyUnprocessedSection,
  }))
);
const RosterManageModal = lazy(() =>
  import('./components/RosterManageModal').then((m) => ({ default: m.RosterManageModal }))
);
const StatsTab = lazy(() =>
  import('./components/StatsTab').then((m) => ({ default: m.StatsTab }))
);
const StudentEsaUploadModal = lazy(() =>
  import('./components/StudentEsaUploadModal').then((m) => ({ default: m.StudentEsaUploadModal }))
);
const StudentIpMasterModal = lazy(() =>
  import('./components/StudentIpMasterModal').then((m) => ({ default: m.StudentIpMasterModal }))
);
const WidgetSummaryView = lazy(() =>
  import('./components/WidgetSummaryView').then((m) => ({ default: m.WidgetSummaryView }))
);
import type {
  AuditLogRecord,
  DriveBackupRecord,
  MonthlyPrivacySheetRow,
  PrivacyTrackingRecord,
  RemindStage,
  StudentIpCheckRecord,
  StudentIpMasterRecord,
  StudentPcStatus,
  StudentZoneMasterRecord,
  StudentZoneRecord,
  StudentZoneStatus,
  TeacherCheckStatus,
  TeacherFetchMeta,
  TeacherMasterRecord,
  TeacherRecord,
  WidgetSummaryData,
} from './types/boan';
import {
  clearAdminSession,
  deriveStudentZoneStatus,
  extractAllPrivacyTrackingByMonthFromResponse,
  extractAllZonesFromResponse,
  extractAuditLogsFromResponse,
  extractBackupsFromResponse,
  extractMastersFromResponse,
  extractPrivacyTrackingFromResponse,
  extractQuarterlyStudentPcsFromResponse,
  extractStudentIpMasterFromResponse,
  extractStudentZoneMastersFromResponse,
  extractTeachersFromResponse,
  extractZonesFromResponse,
  gasGet,
  gasPost,
  getLocalTeacherReminders,
  hasTeachersInResponse,
  hasZonesInResponse,
  inspectTeachersFromResponse,
  isAdminAuthenticated,
  isDemoMode,
  saveLocalTeacherReminders,
} from './utils/api.js';
import { copyTextToClipboard } from './utils/clipboard';
import {
  parseEsaCheckAgentExcel,
  type EsaExcelParseResult,
} from './utils/esaExcelParser';
import {
  buildStudentCoolMessengerNotice,
  buildTeacherCoolMessengerNotice,
  getRemindStageLabel,
} from './utils/messengerHelper.js';
import {
  buildExecutiveReportText,
  getExecutiveReportScopeLabel,
} from './utils/statsHelper';
import {
  buildZonesFromStudentIpMaster,
  parseStudentEsaExcel,
  parseStudentIpMasterExcel,
  type StudentEsaParseResult,
  type StudentEsaZonePreviewItem,
  type StudentIpMasterParseResult,
} from './utils/studentIpParser';
import {
  getZoneIpRecords,
  loadStudentIpChecks,
  loadStudentIpMasters,
  reconcileStudentIpChecksWithMaster,
  saveStudentIpChecks,
  saveStudentIpMasters,
  summarizeZoneIpChecks,
} from './utils/studentIpStore';
import {
  buildQuarterOptions,
  clampQuarterToMin,
  getDefaultMonth,
  getDefaultQuarter,
  isQuarterAtLeastMin,
  isValidMonthKey,
  normalizeSelectedMonth,
} from './utils/quarterHelper';
import {
  clearAllCachedPrivacyParseResults,
  saveLocalPrivacyTracking,
} from './utils/privacyTrackingStore';
import { buildPrivacyStatsBundle } from './utils/privacyStatsHelper';
import type { ExecutiveReportScope } from './utils/statsHelper';
import {
  clearSwrCache,
  loadSwrSnapshot,
  saveSwrSharedSlice,
  saveSwrStudentSlice,
  saveSwrTeacherSlice,
} from './utils/swrCache';

type ActiveTab = 'teacher' | 'student' | 'privacy' | 'stats' | 'backup' | 'audit';
type AdminTarget = 'roster' | 'settings';

function readInitialUrlState(): {
  tab: ActiveTab;
  month: string;
  quarter: string;
  widgetMode: boolean;
} {
  if (typeof window === 'undefined') {
    return {
      tab: 'teacher',
      month: getDefaultMonth(),
      quarter: getDefaultQuarter(),
      widgetMode: false,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const rawTab = params.get('tab');
  const tab: ActiveTab =
    rawTab === 'student' ||
    rawTab === 'privacy' ||
    rawTab === 'stats' ||
    rawTab === 'backup' ||
    rawTab === 'audit'
      ? rawTab
      : 'teacher';
  const rawMonth = params.get('month') || '';
  const month = isValidMonthKey(rawMonth) ? rawMonth : getDefaultMonth();
  const rawQuarter = params.get('quarter') || '';
  const quarter = isQuarterAtLeastMin(rawQuarter)
    ? rawQuarter
    : getDefaultQuarter();
  const mode = params.get('mode') || '';

  return {
    tab,
    month,
    quarter,
    widgetMode: mode === 'widget',
  };
}

export default function App() {
  const initialUrl = useMemo(() => readInitialUrlState(), []);

  const initialMonth = useMemo(() => normalizeSelectedMonth(initialUrl.month), [initialUrl.month]);
  const initialQuarter = useMemo(
    () => clampQuarterToMin(initialUrl.quarter),
    [initialUrl.quarter]
  );
  const initialSwr = useMemo(
    () => loadSwrSnapshot(initialMonth, initialQuarter),
    [initialMonth, initialQuarter]
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>(initialUrl.tab);
  const [selectedMonth, setSelectedMonthState] = useState<string>(initialMonth);
  const setSelectedMonth = useCallback((month: string) => {
    setSelectedMonthState(normalizeSelectedMonth(month));
  }, []);
  const [selectedQuarter, setSelectedQuarterState] = useState<string>(initialQuarter);
  const setSelectedQuarter = useCallback((quarter: string) => {
    setSelectedQuarterState(clampQuarterToMin(quarter));
  }, []);
  const [widgetMode, setWidgetMode] = useState<boolean>(initialUrl.widgetMode);

  // Stale-While-Revalidate: immediately hydrate UI from localStorage snapshot when available
  const [teachers, setTeachers] = useState<TeacherRecord[]>(() => initialSwr.teachers);
  const [allTeachers, setAllTeachers] = useState<TeacherRecord[]>(() => initialSwr.allTeachers);
  const [masterTeachers, setMasterTeachers] = useState<TeacherMasterRecord[]>(
    () => initialSwr.masterTeachers
  );
  const [teacherFetchMeta, setTeacherFetchMeta] = useState<TeacherFetchMeta | null>(
    () => initialSwr.teacherFetchMeta
  );
  const [teacherLoading, setTeacherLoading] = useState<boolean>(() => !initialSwr.hasTeacherCache);
  const [zones, setZones] = useState<StudentZoneRecord[]>(() => initialSwr.zones);
  const [allZones, setAllZones] = useState<StudentZoneRecord[]>(() => initialSwr.allZones);
  const [studentLoading, setStudentLoading] = useState<boolean>(() => !initialSwr.hasStudentCache);
  const [isBackgroundSyncing, setIsBackgroundSyncing] = useState<boolean>(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>(() => initialSwr.auditLogs);
  const [privacyTrackingMap, setPrivacyTrackingMap] = useState<
    Record<string, PrivacyTrackingRecord>
  >({});
  const [privacyTrackingByMonth, setPrivacyTrackingByMonth] = useState<
    Record<string, Record<string, PrivacyTrackingRecord>>
  >({});
  const [auditLoading, setAuditLoading] = useState<boolean>(false);
  const [backups, setBackups] = useState<DriveBackupRecord[]>(() => initialSwr.backups);
  const [backupsLoading, setBackupsLoading] = useState<boolean>(false);
  const [widgetSummary, setWidgetSummary] = useState<WidgetSummaryData | null>(null);
  const [widgetLoading, setWidgetLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string>('');

  // In-flight request deduplication & stale response sequencing
  const inFlightAllDataRef = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const latestFetchSeqRef = useRef<number>(0);
  const backupsInFlightRef = useRef<Promise<void> | null>(null);
  const backupsFetchedOnceRef = useRef<boolean>(false);

  const [statusFilter, setStatusFilter] = useState<'전체' | TeacherCheckStatus>('전체');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});
  const [savingZoneIds, setSavingZoneIds] = useState<Record<string, boolean>>({});
  const [bulkSaving, setBulkSaving] = useState<boolean>(false);
  const [remindStage, setRemindStage] = useState<RemindStage>('first');
  const [recordingReminder, setRecordingReminder] = useState<boolean>(false);
  const [revertingReminder, setRevertingReminder] = useState<boolean>(false);
  const [pendingRecordReminder, setPendingRecordReminder] =
    useState<PendingRecordReminder | null>(null);
  const [revertReminderModalOpen, setRevertReminderModalOpen] = useState<boolean>(false);
  const [statsReportScope, setStatsReportScope] =
    useState<ExecutiveReportScope>('combined_privacy');

  // Ref-based locks to guarantee no duplicate GAS writes on rapid clicks
  const inFlightMutationKeysRef = useRef<Set<string>>(new Set());

  // Active inner scroll container element (for floating BackToTopButton)
  const [activeScrollContainer, setActiveScrollContainer] = useState<HTMLElement | null>(null);
  const handleScrollContainerRef = useCallback((el: HTMLElement | null) => {
    setActiveScrollContainer(el);
  }, []);

  const [isAdminAuthed, setIsAdminAuthed] = useState<boolean>(() => isAdminAuthenticated());
  const [demoMode, setDemoMode] = useState<boolean>(() => isDemoMode());

  // Modals & PIN Gate
  const [pendingAdminTarget, setPendingAdminTarget] = useState<AdminTarget | null>(null);
  const [quickRegisterOpen, setQuickRegisterOpen] = useState<boolean>(false);
  const [reminderModalOpen, setReminderModalOpen] = useState<boolean>(false);
  const [rosterModalOpen, setRosterModalOpen] = useState<boolean>(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState<boolean>(false);
  const [officialReportOpen, setOfficialReportOpen] = useState<boolean>(false);
  const [esaUploadState, setEsaUploadState] = useState<{
    open: boolean;
    parsing: boolean;
    applying: boolean;
    result: EsaExcelParseResult | null;
    error: string;
  }>({
    open: false,
    parsing: false,
    applying: false,
    result: null,
    error: '',
  });
  const [studentZoneMasters, setStudentZoneMasters] = useState<StudentZoneMasterRecord[]>(
    () => initialSwr.studentZoneMasters
  );
  const [studentIpMasters, setStudentIpMasters] = useState<StudentIpMasterRecord[]>(() =>
    loadStudentIpMasters()
  );
  const studentIpMastersRef = useRef<StudentIpMasterRecord[]>(studentIpMasters);
  useEffect(() => {
    studentIpMastersRef.current = studentIpMasters;
  }, [studentIpMasters]);
  const [studentIpChecks, setStudentIpChecks] = useState<StudentIpCheckRecord[]>(() =>
    reconcileStudentIpChecksWithMaster(
      loadStudentIpMasters(),
      loadStudentIpChecks(initialUrl.quarter)
    )
  );
  const [studentMasterUploadState, setStudentMasterUploadState] = useState<{
    open: boolean;
    parsing: boolean;
    applying: boolean;
    result: StudentIpMasterParseResult | null;
    error: string;
  }>({
    open: false,
    parsing: false,
    applying: false,
    result: null,
    error: '',
  });
  const [studentEsaUploadState, setStudentEsaUploadState] = useState<{
    open: boolean;
    parsing: boolean;
    applying: boolean;
    result: StudentEsaParseResult | null;
    error: string;
  }>({
    open: false,
    parsing: false,
    applying: false,
    result: null,
    error: '',
  });

  useEffect(() => {
    setStudentIpChecks(
      reconcileStudentIpChecksWithMaster(
        studentIpMasters,
        loadStudentIpChecks(selectedQuarter)
      )
    );
  }, [selectedQuarter, studentIpMasters]);
  const [memoModalState, setMemoModalState] = useState<{
    teacher: TeacherRecord | null;
    presetStatus?: TeacherCheckStatus;
  }>({ teacher: null });
  const [messengerPreview, setMessengerPreview] = useState<{
    open: boolean;
    title: string;
    subtitle: string;
    text: string;
    copied: boolean;
  }>({
    open: false,
    title: '',
    subtitle: '',
    text: '',
    copied: false,
  });

  // Toast
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    tone?: 'default' | 'error';
  } | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'default' | 'error' = 'default') => {
      const id = Date.now();
      setToast({ id, message, tone });
      setTimeout(() => {
        setToast((curr) => (curr && curr.id === id ? null : curr));
      }, 3400);
    },
    []
  );

  /**
   * Synchronizes latest student-network sheets returned by GAS (doGet / doPost)
   * directly into React state and local cache without ever overwriting DB data
   * with built-in legacy default masters or calling saveMasters automatically.
   */
  const applyStudentServerResponse = useCallback(
    (
      res: unknown,
      quarter: string,
      options?: {
        allowMasterZoneDisplayFallback?: boolean;
        mergePartial?: boolean;
      }
    ) => {
      const rawServerIpMaster = extractStudentIpMasterFromResponse(res);
      const serverIpMaster: StudentIpMasterRecord[] | null = Array.isArray(rawServerIpMaster)
        ? (rawServerIpMaster.filter(Boolean) as StudentIpMasterRecord[])
        : null;
      const rawServerZoneMasters = extractStudentZoneMastersFromResponse(res);
      const serverZoneMasters: StudentZoneMasterRecord[] | null = Array.isArray(
        rawServerZoneMasters
      )
        ? (rawServerZoneMasters.filter(Boolean) as StudentZoneMasterRecord[])
        : null;
      const rawServerPcs = extractQuarterlyStudentPcsFromResponse(res, quarter);
      const serverPcs: StudentIpCheckRecord[] | null = Array.isArray(rawServerPcs)
        ? (rawServerPcs.filter(Boolean) as StudentIpCheckRecord[])
        : null;
      const serverHasZones = hasZonesInResponse(res);
      const serverZones: StudentZoneRecord[] | null = serverHasZones
        ? extractZonesFromResponse(res, quarter)
        : null;
      const serverAllZones: StudentZoneRecord[] | null = serverHasZones
        ? extractAllZonesFromResponse(res, quarter)
        : null;

      if (serverZoneMasters !== null) {
        setStudentZoneMasters(serverZoneMasters);
      }

      // Determine latest authoritative IP master list (DB wins whenever returned with >= 1 row)
      let effectiveIpMaster = studentIpMastersRef.current;
      if (serverIpMaster !== null && serverIpMaster.length > 0) {
        effectiveIpMaster = serverIpMaster;
        studentIpMastersRef.current = serverIpMaster;
        saveStudentIpMasters(serverIpMaster);
      }

      // Persist & apply PC-level records BEFORE updating studentIpMasters state
      // so the [selectedQuarter, studentIpMasters] effect always reads fresh DB checks
      if (serverPcs !== null && serverPcs.length > 0) {
        let basePcs: StudentIpCheckRecord[] = serverPcs;
        if (options?.mergePartial) {
          const mergedMap = new Map<string, StudentIpCheckRecord>(
            loadStudentIpChecks(quarter).map((p) => [p.ip, p])
          );
          serverPcs.forEach((p) => {
            mergedMap.set(p.ip, p);
          });
          basePcs = Array.from(mergedMap.values());
        }
        const reconciledPcs =
          effectiveIpMaster.length > 0
            ? reconcileStudentIpChecksWithMaster(effectiveIpMaster, basePcs)
            : basePcs;
        saveStudentIpChecks(quarter, reconciledPcs);
        setStudentIpChecks(reconciledPcs);
      } else if (serverIpMaster !== null && serverIpMaster.length > 0) {
        const reconciledPcs = reconcileStudentIpChecksWithMaster(
          serverIpMaster,
          loadStudentIpChecks(quarter)
        );
        saveStudentIpChecks(quarter, reconciledPcs);
        setStudentIpChecks(reconciledPcs);
      }

      if (serverIpMaster !== null && serverIpMaster.length > 0) {
        setStudentIpMasters(serverIpMaster);
      }

      // Apply quarterly student zones from DB (never fall back to hardcoded defaults when DB has data)
      if (serverZones !== null && serverZones.length > 0) {
        if (options?.mergePartial) {
          const patchById = new Map(serverZones.map((z) => [z.id, z]));
          setZones((prev) =>
            prev.length > 0 && serverZones.length < prev.length
              ? prev.map((z) => patchById.get(z.id) || z)
              : serverZones
          );
          setAllZones((prev) => {
            const quarterPrev = prev.filter((z) => (z.quarter || quarter) === quarter);
            const mergedQuarter =
              quarterPrev.length > 0 && serverZones.length < quarterPrev.length
                ? quarterPrev.map((z) => patchById.get(z.id) || z)
                : serverZones;
            return [
              ...prev.filter((z) => (z.quarter || quarter) !== quarter),
              ...mergedQuarter,
            ];
          });
        } else {
          setZones(serverZones);
          setAllZones((prev) =>
            serverAllZones && serverAllZones.length >= serverZones.length
              ? serverAllZones
              : [
                  ...prev.filter((z) => (z.quarter || quarter) !== quarter),
                  ...serverZones,
                ]
          );
        }
      } else if (
        options?.allowMasterZoneDisplayFallback &&
        serverZoneMasters !== null &&
        serverZoneMasters.length > 0
      ) {
        // Read-only display derived directly from DB StudentZones_Master when quarter sheet has no rows yet
        const displayZones: StudentZoneRecord[] = serverZoneMasters.map((m, idx) => ({
          id: m.id || `SZ${String(idx + 1).padStart(2, '0')}`,
          quarter,
          assignee: m.assignee || '미배정',
          name: m.name || '미정',
          building: m.building || '',
          totalCount: Math.max(0, Number(m.totalCount) || 0),
          checkedCount: 0,
          completedCount: 0,
          status: '미점검',
          memo: m.memo || '',
          updatedAt: '',
        }));
        setZones(displayZones);
        if (serverAllZones !== null) {
          setAllZones([
            ...serverAllZones.filter((z) => (z.quarter || quarter) !== quarter),
            ...displayZones,
          ]);
        }
      } else if (
        options?.allowMasterZoneDisplayFallback &&
        serverIpMaster !== null &&
        serverIpMaster.length > 0
      ) {
        // Read-only display derived directly from DB Student_IP_Master when quarter & zone master sheets are empty
        const groupMap = new Map<
          string,
          { name: string; assignee: string; totalCount: number }
        >();
        serverIpMaster.forEach((rec) => {
          const name = (rec.labName || '미정').trim() || '미정';
          const assignee = (rec.assignee || '미배정').trim() || '미배정';
          const key = `${name}||${assignee}`;
          const prev = groupMap.get(key);
          if (prev) prev.totalCount += 1;
          else groupMap.set(key, { name, assignee, totalCount: 1 });
        });
        const displayZones: StudentZoneRecord[] = Array.from(groupMap.values()).map(
          (g, idx) => ({
            id: `SZ${String(idx + 1).padStart(2, '0')}`,
            quarter,
            assignee: g.assignee,
            name: g.name,
            building: '',
            totalCount: g.totalCount,
            checkedCount: 0,
            completedCount: 0,
            status: '미점검',
            memo: '',
            updatedAt: '',
          })
        );
        setZones(displayZones);
        if (serverAllZones !== null) {
          setAllZones([
            ...serverAllZones.filter((z) => (z.quarter || quarter) !== quarter),
            ...displayZones,
          ]);
        }
      } else if (serverZones !== null) {
        setZones(serverZones);
        setAllZones(serverAllZones || []);
      }

      return {
        studentIpMaster: serverIpMaster,
        studentZonesMaster: serverZoneMasters,
        quarterlyStudents: serverZones,
        quarterlyStudentPcs: serverPcs,
      };
    },
    []
  );

  const fetchAllData = useCallback(
    async (
      month: string,
      quarter: string,
      options?: { force?: boolean }
    ): Promise<void> => {
      const requestKey = `${month}__${quarter}`;
      if (
        !options?.force &&
        inFlightAllDataRef.current &&
        inFlightAllDataRef.current.key === requestKey
      ) {
        return inFlightAllDataRef.current.promise;
      }

      const cached = loadSwrSnapshot(month, quarter);
      const hasAnyCache = cached.hasTeacherCache || cached.hasStudentCache;

      // Immediately hydrate cached slice for the target month/quarter before network round-trip
      if (cached.hasTeacherCache) {
        setTeachers(cached.teachers);
        setTeacherFetchMeta(cached.teacherFetchMeta);
        setTeacherLoading(false);
      } else {
        setTeacherLoading(true);
      }

      if (cached.hasStudentCache) {
        setZones(cached.zones);
        setStudentLoading(false);
      } else {
        setStudentLoading(true);
      }

      if (cached.allTeachers.length > 0) setAllTeachers(cached.allTeachers);
      if (cached.allZones.length > 0) setAllZones(cached.allZones);
      if (cached.masterTeachers.length > 0) setMasterTeachers(cached.masterTeachers);
      if (cached.studentZoneMasters.length > 0) setStudentZoneMasters(cached.studentZoneMasters);

      setIsBackgroundSyncing(true);
      if (!hasAnyCache) {
        setAuditLoading(true);
      }
      setLoadError('');

      const seq = ++latestFetchSeqRef.current;

      const task = (async () => {
        try {
          const res = await gasGet('getAllData', {
            month,
            quarter,
            autoInit: 'false',
            skipAutoInit: 'true',
          });
          if (seq !== latestFetchSeqRef.current) return;
          if (res?.status === 'error') {
            throw new Error(res?.message || res?.error || '데이터를 불러오지 못했습니다.');
          }
          const inspected = inspectTeachersFromResponse(res, month);
          setTeachers(inspected.teachers);
          setAllTeachers(inspected.allTeachers);
          setTeacherFetchMeta(inspected.meta);
          saveSwrTeacherSlice(month, inspected.teachers, inspected.meta);

          let normalizedMasters: TeacherMasterRecord[] | undefined;
          const { rawTeachers } = extractMastersFromResponse(res);
          if (Array.isArray(rawTeachers)) {
            normalizedMasters = rawTeachers
              .filter(
                (item: unknown): item is Record<string, unknown> =>
                  Boolean(item && typeof item === 'object')
              )
              .map((item, idx) => {
                const ip = String(
                  item.ip || item.ipAddress || item.pcInfo || item['IP 주소'] || ''
                ).trim();
                const name = String(
                  item.teacherName || item.name || item['사용자/용도'] || item['이름'] || ''
                ).trim();
                const rawStatus = String(item.defaultStatus || item.status || '미이행').trim();
                const defaultStatus: TeacherCheckStatus =
                  rawStatus === '이행완료' ||
                  rawStatus === '점수미달' ||
                  rawStatus === '확인요청' ||
                  rawStatus === '미이행' ||
                  rawStatus === '제외'
                    ? rawStatus
                    : '미이행';
                return {
                  id: String(item.id || `TM_${idx + 1}`),
                  ipAddress: ip,
                  name: name || ip,
                  department: String(item.department || item.dept || '').trim(),
                  pcInfo: String(item.pcInfo || ip).trim(),
                  defaultStatus,
                  memo: String(item.memo || '').trim(),
                };
              })
              .filter((m) => Boolean(m.name || m.ipAddress));
            setMasterTeachers(normalizedMasters);
          }

          // Sync StudentZones_Master, Student_IP_Master, Quarterly_Student, Quarterly_Student_PC from DB
          const syncedStudent = applyStudentServerResponse(res, quarter, {
            allowMasterZoneDisplayFallback: true,
          });
          if (syncedStudent.quarterlyStudents && syncedStudent.quarterlyStudents.length > 0) {
            saveSwrStudentSlice(quarter, syncedStudent.quarterlyStudents);
          }

          const nextAuditLogs = extractAuditLogsFromResponse(res);
          setAuditLogs(nextAuditLogs);
          const nextPrivacyTracking = extractPrivacyTrackingFromResponse(res, month);
          setPrivacyTrackingMap(nextPrivacyTracking);
          const nextPrivacyTrackingByMonth = extractAllPrivacyTrackingByMonthFromResponse(res);
          setPrivacyTrackingByMonth(nextPrivacyTrackingByMonth);
          const embeddedBackups = extractBackupsFromResponse(res);
          if (embeddedBackups.length > 0) {
            setBackups(embeddedBackups);
          }

          saveSwrSharedSlice({
            masterTeachers: normalizedMasters,
            studentZoneMasters: syncedStudent.studentZonesMaster ?? undefined,
            allTeachers: inspected.allTeachers,
            allZones: hasZonesInResponse(res)
              ? extractAllZonesFromResponse(res, quarter)
              : undefined,
            auditLogs: nextAuditLogs,
            backups: embeddedBackups.length > 0 ? embeddedBackups : undefined,
          });

          setSelectedIds([]);
          setDemoMode(isDemoMode());
        } catch (err) {
          if (seq !== latestFetchSeqRef.current) return;
          setLoadError(
            err instanceof Error ? err.message : '점검 데이터를 불러오지 못했습니다.'
          );
        } finally {
          if (inFlightAllDataRef.current?.key === requestKey) {
            inFlightAllDataRef.current = null;
          }
          if (seq === latestFetchSeqRef.current) {
            setTeacherLoading(false);
            setStudentLoading(false);
            setAuditLoading(false);
            setIsBackgroundSyncing(false);
          }
        }
      })();

      inFlightAllDataRef.current = { key: requestKey, promise: task };
      return task;
    },
    [applyStudentServerResponse]
  );

  const fetchBackups = useCallback(
    async (silent = false) => {
      if (backupsInFlightRef.current) {
        return backupsInFlightRef.current;
      }
      setBackupsLoading(true);
      const task = (async () => {
        try {
          const res = await gasGet('getBackups');
          if (res?.status === 'error') {
            throw new Error(res?.message || res?.error || '백업 목록을 불러오지 못했습니다.');
          }
          const nextBackups = extractBackupsFromResponse(res);
          setBackups(nextBackups);
          backupsFetchedOnceRef.current = true;
          saveSwrSharedSlice({ backups: nextBackups });
        } catch (err) {
          if (!silent) {
            showToast(
              err instanceof Error ? err.message : '백업 목록을 불러오지 못했습니다.',
              'error'
            );
          }
        } finally {
          backupsInFlightRef.current = null;
          setBackupsLoading(false);
        }
      })();
      backupsInFlightRef.current = task;
      return task;
    },
    [showToast]
  );

  const fetchWidgetSummary = useCallback(async () => {
    setWidgetLoading(true);
    try {
      const res = await gasGet('getWidgetSummary', {
        month: selectedMonth,
        quarter: selectedQuarter,
      });
      const summary = res?.data && res.data.teacher ? res.data : res;
      if (summary && summary.teacher && summary.student) {
        setWidgetSummary(summary as WidgetSummaryData);
      }
    } finally {
      setWidgetLoading(false);
    }
  }, [selectedMonth, selectedQuarter]);

  // Single deduplicated startup / period-change fetch (runs only after admin login)
  useEffect(() => {
    if (!isAdminAuthed || widgetMode) return;
    fetchAllData(selectedMonth, selectedQuarter);
  }, [isAdminAuthed, widgetMode, selectedMonth, selectedQuarter, fetchAllData]);

  // Keep SWR localStorage cache fresh after optimistic edits or Excel batch uploads
  useEffect(() => {
    if (teachers.length > 0) {
      saveSwrTeacherSlice(selectedMonth, teachers, teacherFetchMeta);
    }
  }, [selectedMonth, teachers, teacherFetchMeta]);

  useEffect(() => {
    if (zones.length > 0) {
      saveSwrStudentSlice(selectedQuarter, zones);
    }
  }, [selectedQuarter, zones]);

  // Fetch backups lazily ONLY when entering the backup tab (no redundant startup API call)
  useEffect(() => {
    if (!isAdminAuthed) return;
    if (activeTab === 'backup' && !backupsFetchedOnceRef.current) {
      fetchBackups(false);
    }
  }, [isAdminAuthed, activeTab, fetchBackups]);

  useEffect(() => {
    if (!isAdminAuthed) return;
    if (widgetMode) {
      fetchWidgetSummary();
    }
  }, [isAdminAuthed, widgetMode, fetchWidgetSummary]);

  const totalStudentPcs = useMemo(
    () => zones.reduce((sum, z) => sum + (Number(z.totalCount) || 0), 0),
    [zones]
  );

  /* -------------------------- Admin PIN Gate Logic ------------------------- */

  const handleRequestAdminArea = (target: AdminTarget) => {
    if (isAdminAuthed) {
      if (target === 'roster') setRosterModalOpen(true);
      else setSettingsModalOpen(true);
      return;
    }
    setPendingAdminTarget(target);
  };

  const handlePinGateSuccess = () => {
    setIsAdminAuthed(true);
    const target = pendingAdminTarget;
    setPendingAdminTarget(null);
    if (target === 'roster') setRosterModalOpen(true);
    else if (target === 'settings') setSettingsModalOpen(true);
    showToast('관리자 PIN 인증이 완료되었습니다. (세션 유지)');
    if (activeTab === 'audit') fetchAllData(selectedMonth, selectedQuarter);
  };

  const handleLoginGateSuccess = () => {
    setIsAdminAuthed(true);
    setPendingAdminTarget(null);
  };

  const handleLockAdmin = () => {
    clearAdminSession();
    setIsAdminAuthed(false);
    setPendingAdminTarget(null);
    setRosterModalOpen(false);
    setSettingsModalOpen(false);
    setOfficialReportOpen(false);
  };

  /* --------------------------- Teacher Handlers ---------------------------- */

  const handleQuickStatusChange = async (
    teacher: TeacherRecord,
    nextStatus: TeacherCheckStatus
  ) => {
    const lockKey = `teacher:${teacher.id}`;
    if (inFlightMutationKeysRef.current.has(lockKey)) return;
    inFlightMutationKeysRef.current.add(lockKey);

    const prevStatus = teacher.status;
    // Optimistic UI update: immediately update row status & top progress KPI
    setTeachers((prev) =>
      prev.map((t) => (t.id === teacher.id ? { ...t, status: nextStatus } : t))
    );
    setAllTeachers((prev) =>
      prev.map((t) =>
        t.month === selectedMonth && t.id === teacher.id
          ? { ...t, status: nextStatus }
          : t
      )
    );
    setSavingIds((prev) => ({ ...prev, [teacher.id]: true }));

    try {
      const res = await gasPost('updateTeacherAdmin', {
        month: selectedMonth,
        id: teacher.id,
        teacherId: teacher.id,
        ip: teacher.ipAddress || '',
        ipAddress: teacher.ipAddress || '',
        pcInfo: teacher.pcInfo || teacher.ipAddress || '',
        name: teacher.name,
        teacherName: teacher.name,
        status: nextStatus,
        memo: teacher.memo,
        actor: '관리자',
        updatedBy: '정보실무사',
      });
      const isOk =
        Boolean(res) &&
        res.ok !== false &&
        res.success !== false &&
        res.status !== 'error' &&
        !res.error &&
        (res.ok === true || res.status === 'ok' || res.success === true);
      if (!isOk) {
        throw new Error(String(res?.message || res?.error || '상태 변경에 실패했습니다.'));
      }
      // Sync full list from server only when no other concurrent teacher mutations are in flight
      if (hasTeachersInResponse(res) && inFlightMutationKeysRef.current.size === 1) {
        setTeachers(extractTeachersFromResponse(res, selectedMonth));
      }
      showToast(`${teacher.name} 교원 상태를 '${nextStatus}'(으)로 변경했습니다.`);
    } catch (err) {
      // Roll back only this teacher's status on failure
      setTeachers((prev) =>
        prev.map((t) => (t.id === teacher.id ? { ...t, status: prevStatus } : t))
      );
      setAllTeachers((prev) =>
        prev.map((t) =>
          t.month === selectedMonth && t.id === teacher.id
            ? { ...t, status: prevStatus }
            : t
        )
      );
      showToast(err instanceof Error ? err.message : '상태 변경에 실패했습니다.', 'error');
    } finally {
      inFlightMutationKeysRef.current.delete(lockKey);
      setSavingIds((prev) => {
        const next = { ...prev };
        delete next[teacher.id];
        return next;
      });
    }
  };

  const handleSaveStatusMemo = async (
    teacherId: string,
    status: TeacherCheckStatus,
    memo: string
  ) => {
    const lockKey = `teacher:${teacherId}`;
    if (inFlightMutationKeysRef.current.has(lockKey)) return;
    inFlightMutationKeysRef.current.add(lockKey);
    const target = teachers.find((t) => t.id === teacherId);
    setSavingIds((prev) => ({ ...prev, [teacherId]: true }));
    try {
      const res = await gasPost('updateTeacherAdmin', {
        month: selectedMonth,
        id: teacherId,
        teacherId,
        ip: target?.ipAddress || '',
        ipAddress: target?.ipAddress || '',
        pcInfo: target?.pcInfo || target?.ipAddress || '',
        name: target?.name || '',
        teacherName: target?.name || '',
        status,
        memo,
        actor: '관리자',
        updatedBy: '정보실무사',
      });
      if (res?.status === 'error') {
        throw new Error(res?.message || res?.error || '저장에 실패했습니다.');
      }
      if (hasTeachersInResponse(res)) {
        setTeachers(extractTeachersFromResponse(res, selectedMonth));
      } else {
        setTeachers((prev) =>
          prev.map((t) => (t.id === teacherId ? { ...t, status, memo } : t))
        );
      }
      showToast('상태 및 사유 메모가 저장되었습니다.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '저장에 실패했습니다.', 'error');
    } finally {
      inFlightMutationKeysRef.current.delete(lockKey);
      setSavingIds((prev) => {
        const next = { ...prev };
        delete next[teacherId];
        return next;
      });
    }
  };

  const handleBulkUpdate = async (targetStatus: TeacherCheckStatus) => {
    if (selectedIds.length === 0) return;
    if (inFlightMutationKeysRef.current.has('teacher:bulk')) return;

    const selectedSet = new Set(selectedIds);
    const targetTeachers = teachers.filter((t) => selectedSet.has(t.id));
    if (targetTeachers.length === 0) {
      showToast('선택된 대상자를 찾을 수 없습니다. 다시 시도해 주세요.', 'error');
      return;
    }

    const monthKey = selectedMonth;
    const prevSelectedIds = [...selectedIds];
    const idsToUpdate = targetTeachers.map((t) => t.id);
    const prevStatusById = new Map<string, TeacherCheckStatus>(
      targetTeachers.map((t) => [t.id, t.status])
    );

    const items = targetTeachers.map((t) => ({
      id: t.id,
      teacherId: t.id,
      ip: t.ipAddress || '',
      ipAddress: t.ipAddress || '',
      name: t.name,
      teacherName: t.name,
      status: targetStatus,
      memo: t.memo || '',
    }));

    inFlightMutationKeysRef.current.add('teacher:bulk');

    // Optimistic UI update: immediately reflect targetStatus, clear selection & show feedback
    setTeachers((prev) =>
      prev.map((t) => (selectedSet.has(t.id) ? { ...t, status: targetStatus } : t))
    );
    setAllTeachers((prev) =>
      prev.map((t) =>
        t.month === monthKey && selectedSet.has(t.id)
          ? { ...t, status: targetStatus }
          : t
      )
    );
    setSelectedIds([]);
    setSearchQuery('');
    showToast(`선택한 ${items.length}명을 '${targetStatus}'(으)로 일괄 처리했습니다.`);

    // Single batch POST in background (no per-teacher loop, no UI blocking)
    void (async () => {
      try {
        const res = await gasPost('bulkUpdateTeacherStatus', {
          month: monthKey,
          status: targetStatus,
          ids: idsToUpdate,
          teacherIds: idsToUpdate,
          items,
          actor: '관리자',
          updatedBy: '정보실무사',
        });

        const isOk =
          Boolean(res) &&
          res.ok !== false &&
          res.success !== false &&
          res.status !== 'error' &&
          !res.error;
        if (!isOk) {
          throw new Error(
            String(res?.message || res?.error || '일괄 처리 저장에 실패했습니다.')
          );
        }

        if (hasTeachersInResponse(res)) {
          const nextList = extractTeachersFromResponse(res, monthKey).map((t) =>
            selectedSet.has(t.id) ? { ...t, status: targetStatus } : t
          );
          setTeachers(nextList);
        }
      } catch (err) {
        // Roll back optimistic statuses & selection on failure
        setTeachers((prev) =>
          prev.map((t) =>
            prevStatusById.has(t.id) ? { ...t, status: prevStatusById.get(t.id)! } : t
          )
        );
        setAllTeachers((prev) =>
          prev.map((t) =>
            t.month === monthKey && prevStatusById.has(t.id)
              ? { ...t, status: prevStatusById.get(t.id)! }
              : t
          )
        );
        setSelectedIds(prevSelectedIds);
        const errMsg = err instanceof Error ? err.message : '일괄 처리에 실패했습니다.';
        showToast(
          `${errMsg} (상태를 원복했습니다. 다시 시도해 주세요.)`,
          'error'
        );
      } finally {
        inFlightMutationKeysRef.current.delete('teacher:bulk');
        setBulkSaving(false);
      }
    })();
  };

  const handleSelectEsaFile = async (file: File) => {
    setEsaUploadState({
      open: true,
      parsing: true,
      applying: false,
      result: null,
      error: '',
    });
    try {
      const parsed = await parseEsaCheckAgentExcel(file, teachers);
      setEsaUploadState({
        open: true,
        parsing: false,
        applying: false,
        result: parsed,
        error: '',
      });
    } catch (err) {
      setEsaUploadState({
        open: true,
        parsing: false,
        applying: false,
        result: null,
        error:
          err instanceof Error
            ? err.message
            : '엑셀 파일을 읽는 중 오류가 발생했습니다.',
      });
    }
  };

  const handleApplyEsaUpload = async (items: EsaApplyBatchItem[]) => {
    if (items.length === 0) return;
    if (inFlightMutationKeysRef.current.has('teacher:esa-upload')) return;

    const patchById = new Map<string, EsaApplyBatchItem>(
      items.map((it) => [it.id, it])
    );
    const prevById = new Map<string, { status: TeacherCheckStatus; memo: string }>();
    teachers.forEach((t) => {
      if (patchById.has(t.id)) {
        prevById.set(t.id, { status: t.status, memo: t.memo });
      }
    });

    inFlightMutationKeysRef.current.add('teacher:esa-upload');
    setEsaUploadState((prev) => ({ ...prev, applying: true }));

    // Optimistic UI update: immediately update matched teachers & progress bar
    setTeachers((prev) =>
      prev.map((t) => {
        const patch = patchById.get(t.id);
        return patch ? { ...t, status: patch.status, memo: patch.memo } : t;
      })
    );
    setAllTeachers((prev) =>
      prev.map((t) => {
        if (t.month !== selectedMonth) return t;
        const patch = patchById.get(t.id);
        return patch ? { ...t, status: patch.status, memo: patch.memo } : t;
      })
    );

    try {
      // Single POST request with items array
      const res = await gasPost('updateTeacherAdmin', {
        month: selectedMonth,
        items,
        actor: '관리자',
        updatedBy: '정보실무사',
      });

      const isOk =
        Boolean(res) &&
        res.ok !== false &&
        res.success !== false &&
        res.status !== 'error' &&
        !res.error &&
        (res.ok === true || res.status === 'ok' || res.success === true);
      if (!isOk) {
        throw new Error(
          String(res?.message || res?.error || '내PC지키미 결과 일괄 저장에 실패했습니다.')
        );
      }

      if (hasTeachersInResponse(res)) {
        const synced = extractTeachersFromResponse(res, selectedMonth).map((t) => {
          const patch = patchById.get(t.id);
          return patch ? { ...t, status: patch.status, memo: patch.memo } : t;
        });
        setTeachers(synced);
      }

      const completedCnt = items.filter((i) => i.status === '이행완료').length;
      const underScoreCnt = items.filter((i) => i.status === '점수미달').length;
      showToast(
        `내PC지키미 결과 ${items.length}명을 반영했습니다. (이행완료 ${completedCnt}명 · 점수미달 ${underScoreCnt}명)`
      );
    } catch (err) {
      // Roll back optimistic statuses & memos on failure
      setTeachers((prev) =>
        prev.map((t) => {
          const old = prevById.get(t.id);
          return old ? { ...t, status: old.status, memo: old.memo } : t;
        })
      );
      setAllTeachers((prev) =>
        prev.map((t) => {
          if (t.month !== selectedMonth) return t;
          const old = prevById.get(t.id);
          return old ? { ...t, status: old.status, memo: old.memo } : t;
        })
      );
      const errMsg =
        err instanceof Error ? err.message : '내PC지키미 결과 저장에 실패했습니다.';
      showToast(errMsg, 'error');
      throw err;
    } finally {
      inFlightMutationKeysRef.current.delete('teacher:esa-upload');
      setEsaUploadState((prev) => ({ ...prev, applying: false }));
    }
  };

  const handleQuickRegisterNonCompliant = async (payload: {
    matchedTeacherIds: string[];
    newEntries: Array<{ name: string; ipAddress?: string }>;
    markOthersComplete: boolean;
  }) => {
    const matchedSet = new Set(payload.matchedTeacherIds);
    const matchedTeachers = teachers.filter((t) => matchedSet.has(t.id));
    const othersToComplete = payload.markOthersComplete
      ? teachers.filter(
          (t) =>
            !matchedSet.has(t.id) &&
            t.status !== '제외' &&
            t.status !== '이행완료'
        )
      : [];

    const batchItems = [
      ...matchedTeachers.map((teacher) => ({
        id: teacher.id,
        teacherId: teacher.id,
        ip: teacher.ipAddress || '',
        ipAddress: teacher.ipAddress || '',
        name: teacher.name,
        teacherName: teacher.name,
        status: '미이행' as TeacherCheckStatus,
        memo: teacher.memo || '',
      })),
      ...othersToComplete.map((teacher) => ({
        id: teacher.id,
        teacherId: teacher.id,
        ip: teacher.ipAddress || '',
        ipAddress: teacher.ipAddress || '',
        name: teacher.name,
        teacherName: teacher.name,
        status: '이행완료' as TeacherCheckStatus,
        memo: teacher.memo || '',
      })),
    ];

    if (batchItems.length > 0) {
      const res = await gasPost('bulkUpdateTeacherStatus', {
        month: selectedMonth,
        items: batchItems,
        ids: batchItems.map((it) => it.id),
        actor: '관리자',
        updatedBy: '정보실무사',
        logAction: '빠른 미이행자 일괄 등록',
      });
      if (res?.status === 'error' || res?.ok === false || res?.error) {
        throw new Error(res?.message || res?.error || '미이행 대상 일괄 반영에 실패했습니다.');
      }
    }

    if (payload.newEntries.length > 0) {
      const allRes = await gasGet('getAllData', {
        month: selectedMonth,
        quarter: selectedQuarter,
      });
      const { rawTeachers, rawZones } = extractMastersFromResponse(allRes);
      const existingMasterTeachers = Array.isArray(rawTeachers)
        ? rawTeachers
        : teachers.map((t) => ({
            id: t.id,
            ip: t.ipAddress || '',
            ipAddress: t.ipAddress || '',
            pcInfo: t.pcInfo || t.ipAddress || '',
            name: t.name,
            teacherName: t.name,
            department: t.department || '',
            status: t.status === '제외' ? '제외' : '미이행',
            defaultStatus: t.status === '제외' ? '제외' : '미이행',
            memo: t.memo || '',
          }));
      const existingMasterZones = Array.isArray(rawZones)
        ? rawZones
        : zones.map((z) => ({
            id: z.id,
            assignee: z.assignee,
            managerName: z.assignee,
            name: z.name,
            zoneName: z.name,
            labName: z.name,
            building: z.building || '',
            totalCount: z.totalCount,
            pcCount: z.totalCount,
            memo: z.memo || '',
          }));

      const stamp = Date.now();
      const addedMasters = payload.newEntries.map((entry, idx) => {
        const ip = (entry.ipAddress || '').trim();
        const name = (entry.name || ip || '').trim();
        return {
          id: `TQ-${stamp}-${idx}`,
          ip,
          ipAddress: ip,
          pcInfo: ip,
          name,
          teacherName: name,
          department: '',
          status: '미이행',
          defaultStatus: '미이행',
          memo: '빠른 미이행자 등록',
        };
      });

      const saveRes = await gasPost('saveMasters', {
        type: 'teacher',
        masterTeachers: [...existingMasterTeachers, ...addedMasters],
        ...(Array.isArray(rawZones) ? { masterZones: existingMasterZones } : {}),
        actor: '관리자',
      });
      if (saveRes?.status === 'error') {
        throw new Error(saveRes?.message || saveRes?.error || '신규 교원 마스터 저장에 실패했습니다.');
      }

      const initRes = await gasPost('initMonthFromMaster', {
        month: selectedMonth,
        overwrite: false,
        actor: '관리자',
      });
      if (initRes?.status === 'error') {
        throw new Error(initRes?.message || initRes?.error || '신규 교원 월간 반영에 실패했습니다.');
      }
    }

    await fetchAllData(selectedMonth, selectedQuarter);

    setStatusFilter('미이행');
    const totalRegistered = payload.matchedTeacherIds.length + payload.newEntries.length;
    showToast(
      `미이행 대상 ${totalRegistered}명을 반영했습니다.${
        payload.markOthersComplete ? ' (나머지 대상 이행완료 처리)' : ''
      }`
    );
  };

  const executeCopyAndRecordTeacherReminder = async (pending: PendingRecordReminder) => {
    if (inFlightMutationKeysRef.current.has('teacher:remind')) return;
    const activeStage = pending.stage || remindStage;
    const targetIds = pending.targetIds;
    const monthKey = selectedMonth;

    const appUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : '';

    const noticeText =
      pending.text ||
      buildTeacherCoolMessengerNotice({
        month: monthKey,
        teachers,
        appUrl,
        stage: activeStage,
        targetIds: targetIds.length > 0 ? targetIds : undefined,
      });

    const copied = await copyTextToClipboard(noticeText);

    if (targetIds.length === 0) {
      setPendingRecordReminder(null);
      showToast(
        copied
          ? '미이행 교원이 없어 점검 완료 안내문을 복사했습니다.'
          : '안내문을 생성했습니다. 미리보기 창에서 복사해 주세요.'
      );
      if (!copied) setReminderModalOpen(true);
      return;
    }

    const targetSet = new Set(targetIds);
    const targetTeachers = teachers.filter((t) => targetSet.has(t.id));
    if (targetTeachers.length === 0) {
      setPendingRecordReminder(null);
      return;
    }

    const now = new Date();
    const nowStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    const prevLocalMap = getLocalTeacherReminders(monthKey);
    const prevTeacherMetaById = new Map<
      string,
      { remindCount?: number; lastRemindedAt?: string; lastRemindStage?: RemindStage }
    >(
      targetTeachers.map((t) => [
        t.id,
        {
          remindCount: t.remindCount,
          lastRemindedAt: t.lastRemindedAt,
          lastRemindStage: t.lastRemindStage,
        },
      ])
    );

    const nextLocalMap: Record<
      string,
      {
        remindCount: number;
        lastRemindedAt: string;
        lastRemindStage?: RemindStage;
        reverted?: boolean;
        prevCount?: number;
      }
    > = {
      ...prevLocalMap,
    };

    const items = targetTeachers.map((teacher) => {
      const nextCount = (Number(teacher.remindCount) || 0) + 1;
      const entry = {
        remindCount: nextCount,
        lastRemindedAt: nowStr,
        lastRemindStage: activeStage,
        reverted: false,
      };
      nextLocalMap[teacher.id] = entry;
      if (teacher.ipAddress) {
        nextLocalMap[teacher.ipAddress] = entry;
      }
      if (teacher.name && prevLocalMap[teacher.name]) {
        nextLocalMap[teacher.name] = entry;
      }

      return {
        id: teacher.id,
        teacherId: teacher.id,
        ip: teacher.ipAddress || '',
        ipAddress: teacher.ipAddress || '',
        name: teacher.name,
        teacherName: teacher.name,
        status: teacher.status,
        memo: teacher.memo || '',
        remindCount: nextCount,
        lastRemindedAt: nowStr,
        lastRemindStage: activeStage,
      };
    });

    // 1. Optimistic UI: 즉시 화면 배지(+1) 반영 + 모달 즉시 닫기 + 토스트 안내
    inFlightMutationKeysRef.current.add('teacher:remind');
    saveLocalTeacherReminders(monthKey, nextLocalMap);

    setTeachers((prev) =>
      prev.map((t) =>
        targetSet.has(t.id)
          ? {
              ...t,
              remindCount: (Number(t.remindCount) || 0) + 1,
              lastRemindedAt: nowStr,
              lastRemindStage: activeStage,
            }
          : t
      )
    );
    setAllTeachers((prev) =>
      prev.map((t) =>
        t.month === monthKey && targetSet.has(t.id)
          ? {
              ...t,
              remindCount: (Number(t.remindCount) || 0) + 1,
              lastRemindedAt: nowStr,
              lastRemindStage: activeStage,
            }
          : t
      )
    );

    setPendingRecordReminder(null);
    if (copied) {
      setReminderModalOpen(false);
    } else {
      setReminderModalOpen(true);
    }

    const stageLabel = getRemindStageLabel(activeStage);
    showToast(
      copied
        ? `[${stageLabel}] 복사 완료 · ${targetTeachers.length}명 발송 횟수 +1 기록`
        : `발송 횟수 +1 기록 완료 (${targetTeachers.length}명). 문구는 미리보기에서 복사해 주세요.`
    );

    // 2. Background single batch POST (action: 'bulkUpdateTeacherStatus')
    void (async () => {
      try {
        const res = await gasPost('bulkUpdateTeacherStatus', {
          month: monthKey,
          items,
          ids: targetTeachers.map((t) => t.id),
          teacherIds: targetTeachers.map((t) => t.id),
          actor: '관리자',
          updatedBy: '정보실무사',
          remindStage: activeStage,
          logAction: '쿨메신저 독촉 발송 기록',
        });
        const isOk =
          Boolean(res) &&
          res.ok !== false &&
          res.success !== false &&
          res.status !== 'error' &&
          !res.error;
        if (!isOk) {
          throw new Error(
            String(res?.message || res?.error || '발송 이력 일괄 저장에 실패했습니다.')
          );
        }
      } catch (err) {
        // 저장 실패 시 로컬·화면 상태 원복 및 오류 토스트
        saveLocalTeacherReminders(monthKey, prevLocalMap);
        setTeachers((prev) =>
          prev.map((t) => {
            const old = prevTeacherMetaById.get(t.id);
            return old ? { ...t, ...old } : t;
          })
        );
        setAllTeachers((prev) =>
          prev.map((t) => {
            if (t.month !== monthKey) return t;
            const old = prevTeacherMetaById.get(t.id);
            return old ? { ...t, ...old } : t;
          })
        );
        showToast(
          `발송 기록 저장에 실패해 상태를 원복했습니다. (${
            err instanceof Error ? err.message : '네트워크 오류'
          })`,
          'error'
        );
      } finally {
        inFlightMutationKeysRef.current.delete('teacher:remind');
        setRecordingReminder(false);
      }
    })();
  };

  const handleCopyAndRecordTeacherReminder = async (options?: {
    text?: string;
    targetIds?: string[];
    stage?: RemindStage;
  }): Promise<boolean> => {
    if (inFlightMutationKeysRef.current.has('teacher:remind')) return false;
    const activeStage = options?.stage || remindStage;
    const nonCompliantIds = teachers
      .filter((t) => t.status === '미이행' || t.status === '점수미달')
      .map((t) => t.id);
    const targetIds = options?.targetIds ?? nonCompliantIds;

    if (targetIds.length === 0) {
      const appUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}${window.location.pathname}`
          : '';
      const noticeText =
        options?.text ||
        buildTeacherCoolMessengerNotice({
          month: selectedMonth,
          teachers,
          appUrl,
          stage: activeStage,
        });
      const copied = await copyTextToClipboard(noticeText);
      showToast(
        copied
          ? '미이행 교원이 없어 점검 완료 안내문을 복사했습니다.'
          : '안내문을 생성했습니다. 미리보기 창에서 복사해 주세요.'
      );
      if (!copied) setReminderModalOpen(true);
      return true;
    }

    // Open confirmation dialog to prevent accidental +1 recording
    setPendingRecordReminder({
      text: options?.text,
      targetIds,
      stage: activeStage,
    });
    return false;
  };

  const handleRevertTeacherReminders = async (
    targetIds: string[],
    mode: 'decrement' | 'reset'
  ) => {
    if (inFlightMutationKeysRef.current.has('teacher:remind')) return;
    const monthKey = selectedMonth;
    const targetSet = new Set(targetIds);
    const targetTeachers = teachers.filter(
      (t) => targetSet.has(t.id) && (Number(t.remindCount) || 0) > 0
    );
    if (targetTeachers.length === 0) {
      setRevertReminderModalOpen(false);
      showToast('되돌릴 발송 기록이 있는 대상자가 없습니다.', 'error');
      return;
    }

    const prevLocalMap = getLocalTeacherReminders(monthKey);
    const prevTeacherMetaById = new Map<
      string,
      { remindCount?: number; lastRemindedAt?: string; lastRemindStage?: RemindStage }
    >(
      targetTeachers.map((t) => [
        t.id,
        {
          remindCount: t.remindCount,
          lastRemindedAt: t.lastRemindedAt,
          lastRemindStage: t.lastRemindStage,
        },
      ])
    );

    const nextLocalMap: Record<
      string,
      {
        remindCount: number;
        lastRemindedAt: string;
        lastRemindStage?: RemindStage;
        reverted?: boolean;
        prevCount?: number;
      }
    > = {
      ...prevLocalMap,
    };

    const nextCountById = new Map<
      string,
      { nextCount: number; lastRemindedAt: string; lastRemindStage?: RemindStage }
    >();

    const items = targetTeachers.map((teacher) => {
      const prevCount = Math.max(0, Number(teacher.remindCount) || 0);
      const nextCount = mode === 'reset' ? 0 : Math.max(0, prevCount - 1);
      const nextLastRemindedAt = nextCount === 0 ? '' : teacher.lastRemindedAt || '';
      const nextLastRemindStage = nextCount === 0 ? undefined : teacher.lastRemindStage;

      const localEntry = {
        remindCount: nextCount,
        lastRemindedAt: nextLastRemindedAt,
        lastRemindStage: nextLastRemindStage,
        reverted: true,
        prevCount,
      };
      nextLocalMap[teacher.id] = localEntry;
      if (teacher.ipAddress) {
        nextLocalMap[teacher.ipAddress] = localEntry;
      }
      if (teacher.name && prevLocalMap[teacher.name]) {
        nextLocalMap[teacher.name] = localEntry;
      }
      nextCountById.set(teacher.id, {
        nextCount,
        lastRemindedAt: nextLastRemindedAt,
        lastRemindStage: nextLastRemindStage,
      });

      return {
        id: teacher.id,
        teacherId: teacher.id,
        ip: teacher.ipAddress || '',
        ipAddress: teacher.ipAddress || '',
        name: teacher.name,
        teacherName: teacher.name,
        status: teacher.status,
        memo: teacher.memo || '',
        remindCount: nextCount,
        lastRemindedAt: nextLastRemindedAt,
        lastRemindStage: nextLastRemindStage || '',
      };
    });

    // 1. Optimistic UI: 즉시 화면 반영 + 모달 닫기
    inFlightMutationKeysRef.current.add('teacher:remind');
    saveLocalTeacherReminders(monthKey, nextLocalMap);

    setTeachers((prev) =>
      prev.map((t) => {
        const updated = nextCountById.get(t.id);
        if (!updated) return t;
        return {
          ...t,
          remindCount: updated.nextCount,
          lastRemindedAt: updated.lastRemindedAt,
          lastRemindStage: updated.lastRemindStage,
        };
      })
    );
    setAllTeachers((prev) =>
      prev.map((t) => {
        if (t.month !== monthKey) return t;
        const updated = nextCountById.get(t.id);
        if (!updated) return t;
        return {
          ...t,
          remindCount: updated.nextCount,
          lastRemindedAt: updated.lastRemindedAt,
          lastRemindStage: updated.lastRemindStage,
        };
      })
    );

    setRevertReminderModalOpen(false);
    showToast(
      mode === 'reset'
        ? `${targetTeachers.length}명의 발송 기록을 미발송(0)으로 초기화했습니다.`
        : `${targetTeachers.length}명의 발송 기록을 -1 되돌렸습니다.`
    );

    // 2. Background single batch POST
    void (async () => {
      try {
        const res = await gasPost('bulkUpdateTeacherStatus', {
          month: monthKey,
          items,
          ids: targetTeachers.map((t) => t.id),
          teacherIds: targetTeachers.map((t) => t.id),
          actor: '관리자',
          updatedBy: '정보실무사',
          logAction:
            mode === 'reset' ? '쿨메신저 발송 기록 초기화' : '쿨메신저 발송 기록 되돌리기',
        });
        const isOk =
          Boolean(res) &&
          res.ok !== false &&
          res.success !== false &&
          res.status !== 'error' &&
          !res.error;
        if (!isOk) {
          throw new Error(
            String(res?.message || res?.error || '발송 기록 되돌리기에 실패했습니다.')
          );
        }
      } catch (err) {
        saveLocalTeacherReminders(monthKey, prevLocalMap);
        setTeachers((prev) =>
          prev.map((t) => {
            const old = prevTeacherMetaById.get(t.id);
            return old ? { ...t, ...old } : t;
          })
        );
        setAllTeachers((prev) =>
          prev.map((t) => {
            if (t.month !== monthKey) return t;
            const old = prevTeacherMetaById.get(t.id);
            return old ? { ...t, ...old } : t;
          })
        );
        showToast(
          `발송 기록 되돌리기 저장에 실패해 원복했습니다. (${
            err instanceof Error ? err.message : '네트워크 오류'
          })`,
          'error'
        );
      } finally {
        inFlightMutationKeysRef.current.delete('teacher:remind');
        setRevertingReminder(false);
      }
    })();
  };

  const handleCopyStudentNotice = async () => {
    const appUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}?tab=student&quarter=${selectedQuarter}`
        : '';
    const noticeText = buildStudentCoolMessengerNotice({
      quarter: selectedQuarter,
      zones,
      appUrl,
    });
    const copied = await copyTextToClipboard(noticeText);
    setMessengerPreview({
      open: true,
      title: '분기 학생망 쿨메신저 재촉 안내문',
      subtitle: `기준 분기 ${selectedQuarter} · 미완료 구역 및 실무사별 잔여 대수`,
      text: noticeText,
      copied,
    });
    showToast(
      copied
        ? `${selectedQuarter} 학생망 쿨메신저 재촉 문구가 복사되었습니다.`
        : '안내문이 생성되었습니다. 미리보기 창에서 복사해 주세요.'
    );
  };

  const handleCopyExecutiveReport = async () => {
    const privacyBundle = buildPrivacyStatsBundle({
      currentMonth: selectedMonth,
      serverAllMonthsMap: privacyTrackingByMonth,
      masterTeachers,
      teachers,
      allTeachers,
    });
    const reportText = buildExecutiveReportText({
      month: selectedMonth,
      quarter: selectedQuarter,
      teachers,
      zones,
      scope: statsReportScope,
      privacySummary: {
        totalFiles: privacyBundle.currentSummary.totalFiles,
        teacherCount: privacyBundle.currentSummary.teacherCount,
        notifiedCount: privacyBundle.currentSummary.notifiedCount,
        resolvedCount: privacyBundle.currentSummary.resolvedCount,
        notifiedPct: privacyBundle.currentSummary.notifiedPct,
        resolvedPct: privacyBundle.currentSummary.resolvedPct,
        consecutiveCount: privacyBundle.currentSummary.consecutiveCount,
        consecutiveTeacherNames: privacyBundle.currentSummary.consecutiveTeacherNames,
        hasPrevMonth: privacyBundle.currentSummary.hasPrevMonth,
        prevMonthKey: privacyBundle.currentSummary.prevMonthKey,
        filesDelta: privacyBundle.currentSummary.filesDelta,
        teachersDelta: privacyBundle.currentSummary.teachersDelta,
        topTeachers: privacyBundle.topRepeatTeachers.slice(0, 5),
      },
    });
    const scopeLabel = getExecutiveReportScopeLabel(
      statsReportScope,
      selectedMonth,
      selectedQuarter
    );
    const copied = await copyTextToClipboard(reportText);
    if (copied) {
      showToast(`${scopeLabel} 요약 텍스트를 클립보드에 복사했습니다.`);
    } else {
      setMessengerPreview({
        open: true,
        title: `부장 보고용 ${scopeLabel} 텍스트`,
        subtitle: `기준 월 ${selectedMonth} · 기준 분기 ${selectedQuarter}`,
        text: reportText,
        copied: false,
      });
      showToast('자동 복사가 차단되어 미리보기 창을 열었습니다.', 'error');
    }
  };

  const handleUpdateStudentZone = async (
    zone: StudentZoneRecord,
    updates: { checkedCount: number; memo: string }
  ) => {
    const lockKey = `zone:${zone.id}`;
    if (inFlightMutationKeysRef.current.has(lockKey)) return;
    inFlightMutationKeysRef.current.add(lockKey);

    const clamped = Math.max(
      0,
      Math.min(zone.totalCount, Math.round(Number(updates.checkedCount) || 0))
    );
    const nextStatus = deriveStudentZoneStatus(clamped, zone.totalCount);
    const cleanMemo = updates.memo.trim();
    const now = new Date();
    const updatedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    setSavingZoneIds((prev) => ({ ...prev, [zone.id]: true }));
    try {
      const res = await gasPost('updateStudentZone', {
        quarter: selectedQuarter,
        id: zone.id,
        zoneId: zone.id,
        name: zone.name,
        zoneName: zone.name,
        assignee: zone.assignee || '',
        building: zone.building || '',
        totalCount: zone.totalCount,
        completedCount: clamped,
        checkedCount: clamped,
        doneCount: clamped,
        status: nextStatus,
        memo: cleanMemo,
        updatedAt,
        actor: '관리자',
      });
      if (res?.status === 'error') {
        throw new Error(res?.message || res?.error || '구역 점검 현황 저장에 실패했습니다.');
      }
      if (hasZonesInResponse(res)) {
        const extracted: StudentZoneRecord[] = extractZonesFromResponse(res, selectedQuarter).map(
          (z): StudentZoneRecord =>
            z.id === zone.id
              ? {
                  ...z,
                  checkedCount: clamped,
                  completedCount: clamped,
                  status: nextStatus,
                  memo: cleanMemo,
                  updatedAt: z.updatedAt || updatedAt,
                }
              : z
        );
        setZones(extracted);
        setAllZones((prev) => [
          ...prev.filter((z) => (z.quarter || selectedQuarter) !== selectedQuarter),
          ...extracted,
        ]);
      } else {
        const applyPatch = (z: StudentZoneRecord): StudentZoneRecord =>
          z.id === zone.id
            ? {
                ...z,
                checkedCount: clamped,
                completedCount: clamped,
                status: nextStatus,
                memo: cleanMemo,
                updatedAt,
              }
            : z;
        setZones((prev) => prev.map(applyPatch));
        setAllZones((prev) =>
          prev.map((z) =>
            (z.quarter || selectedQuarter) === selectedQuarter ? applyPatch(z) : z
          )
        );
      }
      // Keep linked per-IP drilldown records in sync when a zone is manually marked 100% complete
      if (clamped >= zone.totalCount && zone.totalCount > 0) {
        const zonePcs = getZoneIpRecords(zone.name, zone.assignee || '미배정', studentIpChecks);
        if (zonePcs.length > 0) {
          const targetIps = new Set(zonePcs.map((p) => p.ip));
          const syncedIpChecks = studentIpChecks.map((pc) =>
            targetIps.has(pc.ip) && pc.status !== '제외'
              ? {
                  ...pc,
                  status: '이행완료' as StudentPcStatus,
                  manualOverride: true,
                  updatedAt,
                }
              : pc
          );
          setStudentIpChecks(syncedIpChecks);
          saveStudentIpChecks(selectedQuarter, syncedIpChecks);
        }
      }

      showToast(`${zone.name} 저장 완료 (${clamped}/${zone.totalCount}대 · ${nextStatus})`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : '구역 점검 현황 저장에 실패했습니다.',
        'error'
      );
    } finally {
      inFlightMutationKeysRef.current.delete(lockKey);
      setSavingZoneIds((prev) => {
        const next = { ...prev };
        delete next[zone.id];
        return next;
      });
    }
  };

  /* -------------------- Student IP Master & ESA Excel Uploads -------------------- */

  const handleSelectStudentIpMasterFile = async (file: File) => {
    setStudentMasterUploadState({
      open: true,
      parsing: true,
      applying: false,
      result: null,
      error: '',
    });
    try {
      const parsed = await parseStudentIpMasterExcel(file, zones);
      setStudentMasterUploadState({
        open: true,
        parsing: false,
        applying: false,
        result: parsed,
        error: '',
      });
    } catch (err) {
      setStudentMasterUploadState({
        open: true,
        parsing: false,
        applying: false,
        result: null,
        error:
          err instanceof Error
            ? err.message
            : '실습실 IP 기준표 엑셀을 읽는 중 오류가 발생했습니다.',
      });
    }
  };

  const handleApplyStudentIpMaster = async (
    parseResult: StudentIpMasterParseResult
  ) => {
    const lockKey = 'student:ip-master';
    if (inFlightMutationKeysRef.current.has(lockKey)) return;
    inFlightMutationKeysRef.current.add(lockKey);

    const prevZones = zones;
    const prevAllZones = allZones;
    const prevMasters = studentIpMasters;
    const prevZoneMasters = studentZoneMasters;
    const prevIpChecks = studentIpChecks;

    const { nextZones, nextIpChecks } = buildZonesFromStudentIpMaster({
      quarter: selectedQuarter,
      parseResult,
      currentZones: zones,
      currentIpChecks: studentIpChecks,
    });

    const nextZoneMasters: StudentZoneMasterRecord[] = nextZones.map((z) => ({
      id: z.id,
      assignee: z.assignee,
      name: z.name,
      building: z.building || '',
      totalCount: z.totalCount,
      memo: z.memo || '',
    }));

    // Optimistic immediate UI recalculation (staff cards + zone totals + '미정' cleanup)
    saveStudentIpChecks(selectedQuarter, nextIpChecks);
    saveStudentIpMasters(parseResult.uniqueIps);
    studentIpMastersRef.current = parseResult.uniqueIps;
    setStudentIpMasters(parseResult.uniqueIps);
    setStudentZoneMasters(nextZoneMasters);
    setStudentIpChecks(nextIpChecks);
    setZones(nextZones);
    setAllZones((prev) => [
      ...prev.filter((z) => (z.quarter || selectedQuarter) !== selectedQuarter),
      ...nextZones,
    ]);

    setStudentMasterUploadState((prev) => ({ ...prev, applying: true }));
    try {
      const studentIpMasterPayload = parseResult.uniqueIps.map((rec) => ({
        ip: rec.ip,
        computerName: rec.computerName,
        zoneName: rec.labName,
        managerName: rec.assignee,
      }));

      const studentZonesMasterPayload = nextZones.map((z) => ({
        managerName: z.assignee,
        zoneName: z.name,
        totalCount: z.totalCount,
      }));

      const saveRes = await gasPost('saveMasters', {
        type: 'student',
        quarter: selectedQuarter,
        studentIpMaster: studentIpMasterPayload,
        studentZonesMaster: studentZonesMasterPayload,
        actor: '관리자',
      });
      if (saveRes?.status === 'error') {
        throw new Error(
          String(
            saveRes?.message ||
              saveRes?.error ||
              '실습실 IP 기준표 저장에 실패했습니다.'
          )
        );
      }

      // Immediately reflect latest server-returned sheets (studentIpMaster, studentZonesMaster,
      // quarterlyStudents, quarterlyStudentPcs) into React state and localStorage cache
      const synced = applyStudentServerResponse(saveRes, selectedQuarter);
      const latestLogs = extractAuditLogsFromResponse(saveRes);
      if (latestLogs.length > 0) {
        setAuditLogs(latestLogs);
      }

      const finalIpCount =
        synced.studentIpMaster && synced.studentIpMaster.length > 0
          ? synced.studentIpMaster.length
          : parseResult.uniqueIps.length;
      const finalZoneCount =
        synced.quarterlyStudents && synced.quarterlyStudents.length > 0
          ? synced.quarterlyStudents.length
          : synced.studentZonesMaster && synced.studentZonesMaster.length > 0
            ? synced.studentZonesMaster.length
            : nextZones.length;

      showToast(
        `실습실 IP 기준표 반영 완료 (고유 ${finalIpCount}대 · ${finalZoneCount}개 구역${
          parseResult.removedZones.length > 0
            ? ` · 구 구역 ${parseResult.removedZones.length}곳 정리`
            : ''
        })`
      );
    } catch (err) {
      // Roll back optimistic state on backend failure
      saveStudentIpChecks(selectedQuarter, prevIpChecks);
      saveStudentIpMasters(prevMasters);
      studentIpMastersRef.current = prevMasters;
      setStudentIpMasters(prevMasters);
      setStudentZoneMasters(prevZoneMasters);
      setStudentIpChecks(prevIpChecks);
      setZones(prevZones);
      setAllZones(prevAllZones);
      const msg =
        err instanceof Error ? err.message : '실습실 IP 기준표 반영에 실패했습니다.';
      showToast(msg, 'error');
      throw err;
    } finally {
      inFlightMutationKeysRef.current.delete(lockKey);
      setStudentMasterUploadState((prev) => ({ ...prev, applying: false }));
    }
  };

  const handleSelectStudentEsaFile = async (file: File) => {
    setStudentEsaUploadState({
      open: true,
      parsing: true,
      applying: false,
      result: null,
      error: '',
    });
    try {
      const parsed = await parseStudentEsaExcel({
        file,
        ipMasters: studentIpMasters,
        currentIpChecks: studentIpChecks,
        currentZones: zones,
      });
      setStudentEsaUploadState({
        open: true,
        parsing: false,
        applying: false,
        result: parsed,
        error: '',
      });
    } catch (err) {
      setStudentEsaUploadState({
        open: true,
        parsing: false,
        applying: false,
        result: null,
        error:
          err instanceof Error
            ? err.message
            : '학생망 내PC지키미 엑셀을 파싱하는 중 오류가 발생했습니다.',
      });
    }
  };

  const handleApplyStudentEsaUpload = async (
    selectedZones: StudentEsaZonePreviewItem[]
  ) => {
    if (selectedZones.length === 0) return;
    const lockKey = 'student:esa-batch';
    if (inFlightMutationKeysRef.current.has(lockKey)) return;
    inFlightMutationKeysRef.current.add(lockKey);

    const prevZones = zones;
    const prevAllZones = allZones;
    const prevIpChecks = studentIpChecks;

    const now = new Date();
    const updatedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    // Collect ONLY actually changed, non-excluded PCs from the selected zones
    // - Rule 1 (완료 -> 점수미달 <80점): hasChange === true -> persisted & deducted from zone count
    // - Rule 2 (완료 + 공란): default OFF -> hasChange === false -> skipped (kept '이행완료')
    // - Rule 3 (제외): ALWAYS locked & never overwritten
    const updatedPcByIp = new Map<string, StudentIpCheckRecord>();
    selectedZones.forEach((zp) => {
      if (zp.rowCategory === 'excluded_keep') return;
      zp.pcs.forEach((pc) => {
        if (!pc.hasChange || pc.protectedReason === 'excluded') {
          return;
        }
        updatedPcByIp.set(pc.ip, {
          ip: pc.ip,
          computerName: pc.computerName,
          labName: pc.labName,
          assignee: pc.assignee,
          score: pc.score,
          status: pc.nextStatus,
          vulnerableItems: pc.vulnerableItems,
          memo:
            pc.vulnerableItems.length > 0
              ? `취약: ${pc.vulnerableItems.join(', ')}`
              : '',
          updatedAt,
          manualOverride: false,
        });
      });
    });

    const nextIpChecks: StudentIpCheckRecord[] = studentIpChecks.map(
      (existing) => updatedPcByIp.get(existing.ip) || existing
    );
    const existingIpSet = new Set(nextIpChecks.map((p) => p.ip));
    updatedPcByIp.forEach((rec, ip) => {
      if (!existingIpSet.has(ip)) nextIpChecks.push(rec);
    });

    const zonePatchById = new Map<string, StudentEsaZonePreviewItem>();
    selectedZones.forEach((zp) => zonePatchById.set(zp.zone.id, zp));

    const nextZones: StudentZoneRecord[] = zones.map((z) => {
      const zp = zonePatchById.get(z.id);
      if (!zp) return z;
      return {
        ...z,
        totalCount: zp.totalCount,
        checkedCount: zp.nextCompletedCount,
        completedCount: zp.nextCompletedCount,
        status: zp.nextStatus,
        memo: zp.nextMemo,
        updatedAt,
      };
    });

    // Optimistic update
    setStudentIpChecks(nextIpChecks);
    saveStudentIpChecks(selectedQuarter, nextIpChecks);
    setZones(nextZones);
    setAllZones((prev) => [
      ...prev.filter((z) => (z.quarter || selectedQuarter) !== selectedQuarter),
      ...nextZones,
    ]);

    setStudentEsaUploadState((prev) => ({ ...prev, applying: true }));
    try {
      const batchItems = selectedZones.map((zp) => ({
        id: zp.zone.id,
        zoneId: zp.zone.id,
        name: zp.zone.name,
        zoneName: zp.zone.name,
        assignee: zp.zone.assignee || '',
        building: zp.zone.building || '',
        totalCount: zp.totalCount,
        completedCount: zp.nextCompletedCount,
        checkedCount: zp.nextCompletedCount,
        doneCount: zp.nextCompletedCount,
        status: zp.nextStatus,
        memo: zp.nextMemo,
        updatedAt,
      }));
      const changedPcs = Array.from(updatedPcByIp.values());
      const batchPayload = {
        quarter: selectedQuarter,
        items: batchItems,
        zones: batchItems,
        changedPcs,
        studentIps: changedPcs,
        quarterlyStudentPcs: changedPcs,
        actor: '관리자',
      };

      // Single POST call to bulkUpdateQuarterlyStudents (only changed zones & changed PCs)
      let res: Record<string, unknown>;
      try {
        res = await gasPost('bulkUpdateQuarterlyStudents', batchPayload);
      } catch (bulkErr) {
        const errText = bulkErr instanceof Error ? bulkErr.message : '';
        // Fallback only if an older deployed GAS backend doesn't recognize the action name yet
        if (/unknown\s*action|알\s*수\s*없는\s*action|지원하지\s*않는/i.test(errText)) {
          res = await gasPost('updateStudentZone', batchPayload);
        } else {
          throw bulkErr;
        }
      }

      if (res?.status === 'error') {
        throw new Error(
          String(
            res?.message || res?.error || '학생망 내PC지키미 결과 일괄 저장에 실패했습니다.'
          )
        );
      }

      applyStudentServerResponse(res, selectedQuarter, { mergePartial: true });

      const newDoneCount = selectedZones.reduce((s, z) => s + z.newCompletedPcCount, 0);
      const newUnderCount = selectedZones.reduce((s, z) => s + z.newUnderScorePcCount, 0);
      showToast(
        `학생망 변경 구역 ${selectedZones.length}곳 · 변경 PC ${changedPcs.length}대 일괄 반영 완료 (신규 완료 ${newDoneCount}대 · 점수미달 신규 ${newUnderCount}대)`
      );
    } catch (err) {
      setStudentIpChecks(prevIpChecks);
      saveStudentIpChecks(selectedQuarter, prevIpChecks);
      setZones(prevZones);
      setAllZones(prevAllZones);
      const msg =
        err instanceof Error
          ? err.message
          : '학생망 내PC지키미 결과 일괄 저장에 실패했습니다.';
      showToast(msg, 'error');
      throw err;
    } finally {
      inFlightMutationKeysRef.current.delete(lockKey);
      setStudentEsaUploadState((prev) => ({ ...prev, applying: false }));
    }
  };

  const handleUpdateStudentPcStatus = async (
    zone: StudentZoneRecord,
    pc: StudentIpCheckRecord,
    nextStatus: StudentPcStatus
  ) => {
    const lockKey = `zone:${zone.id}`;
    if (inFlightMutationKeysRef.current.has(lockKey)) return;
    inFlightMutationKeysRef.current.add(lockKey);

    const prevZones = zones;
    const prevAllZones = allZones;
    const prevIpChecks = studentIpChecks;

    const now = new Date();
    const updatedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    const nextIpChecks = studentIpChecks.map((item) =>
      item.ip === pc.ip
        ? {
            ...item,
            status: nextStatus,
            manualOverride: true,
            updatedAt,
          }
        : item
    );

    const updatedZonePcs = getZoneIpRecords(
      zone.name,
      zone.assignee || '미배정',
      nextIpChecks
    );
    const stats = summarizeZoneIpChecks(updatedZonePcs);
    const nextCompletedCount = Math.min(zone.totalCount, stats.resolvedCount);
    const nextZoneStatus: StudentZoneStatus = stats.allExcluded
      ? '제외'
      : deriveStudentZoneStatus(nextCompletedCount, zone.totalCount);

    // Optimistic update
    setStudentIpChecks(nextIpChecks);
    saveStudentIpChecks(selectedQuarter, nextIpChecks);
    const applyPatch = (z: StudentZoneRecord): StudentZoneRecord =>
      z.id === zone.id
        ? {
            ...z,
            checkedCount: nextCompletedCount,
            completedCount: nextCompletedCount,
            status: nextZoneStatus,
            updatedAt,
          }
        : z;
    setZones((prev) => prev.map(applyPatch));
    setAllZones((prev) =>
      prev.map((z) =>
        (z.quarter || selectedQuarter) === selectedQuarter ? applyPatch(z) : z
      )
    );

    setSavingZoneIds((prev) => ({ ...prev, [zone.id]: true }));
    try {
      const updatedPcRecord = nextIpChecks.find((item) => item.ip === pc.ip);
      const res = await gasPost('updateStudentZone', {
        quarter: selectedQuarter,
        id: zone.id,
        zoneId: zone.id,
        name: zone.name,
        zoneName: zone.name,
        assignee: zone.assignee || '',
        building: zone.building || '',
        totalCount: zone.totalCount,
        completedCount: nextCompletedCount,
        checkedCount: nextCompletedCount,
        doneCount: nextCompletedCount,
        status: nextZoneStatus,
        memo: zone.memo || '',
        changedPcs: updatedPcRecord ? [updatedPcRecord] : [],
        updatedAt,
        actor: '관리자',
      });
      if (res?.status === 'error') {
        throw new Error(
          res?.message || res?.error || '개별 PC 상태 저장에 실패했습니다.'
        );
      }
      applyStudentServerResponse(res, selectedQuarter, { mergePartial: true });
      showToast(
        `${pc.computerName || pc.ip} → ${nextStatus} (${zone.name} ${nextCompletedCount}/${zone.totalCount}대)`
      );
    } catch (err) {
      setStudentIpChecks(prevIpChecks);
      saveStudentIpChecks(selectedQuarter, prevIpChecks);
      setZones(prevZones);
      setAllZones(prevAllZones);
      showToast(
        err instanceof Error ? err.message : '개별 PC 상태 저장에 실패했습니다.',
        'error'
      );
    } finally {
      inFlightMutationKeysRef.current.delete(lockKey);
      setSavingZoneIds((prev) => {
        const next = { ...prev };
        delete next[zone.id];
        return next;
      });
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = (visibleIds: string[]) => {
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      const visibleSet = new Set(visibleIds);
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleApplyLocalJson = async (payload: {
    fileName: string;
    month: string;
    quarter: string;
    teachers: Partial<TeacherRecord>[];
    studentZones: Partial<StudentZoneRecord>[];
    monthlyPrivacy?: Partial<MonthlyPrivacySheetRow>[];
  }) => {
    const validStatuses: TeacherCheckStatus[] = [
      '이행완료',
      '점수미달',
      '확인요청',
      '미이행',
      '제외',
    ];
    let updatedTeachersCount = 0;
    let updatedZonesCount = 0;
    let updatedPrivacyCount = 0;

    // 1. Apply teacher records matched by id, IP, or name (single batch POST)
    const teacherRestoreItems: Array<{
      id: string;
      teacherId: string;
      ip: string;
      ipAddress: string;
      pcInfo: string;
      name: string;
      teacherName: string;
      status: TeacherCheckStatus;
      memo: string;
    }> = [];

    for (const item of payload.teachers) {
      const itemId = String(item.id || '').trim();
      const itemIp = String(item.ipAddress || item.pcInfo || '').trim();
      const itemName = String(item.name || '').trim();

      const matched = teachers.find(
        (t) =>
          (itemId && t.id === itemId) ||
          (itemIp && (t.ipAddress === itemIp || t.pcInfo === itemIp)) ||
          (itemName && t.name === itemName)
      );
      if (!matched) continue;

      const rawStatus = String(item.status || matched.status) as TeacherCheckStatus;
      const nextStatus: TeacherCheckStatus = validStatuses.includes(rawStatus)
        ? rawStatus
        : matched.status;
      const nextMemo =
        typeof item.memo === 'string' ? item.memo : matched.memo || '';

      teacherRestoreItems.push({
        id: matched.id,
        teacherId: matched.id,
        ip: matched.ipAddress || '',
        ipAddress: matched.ipAddress || '',
        pcInfo: matched.pcInfo || matched.ipAddress || '',
        name: matched.name,
        teacherName: matched.name,
        status: nextStatus,
        memo: nextMemo,
      });
    }

    if (teacherRestoreItems.length > 0) {
      const res = await gasPost('bulkUpdateTeacherStatus', {
        month: selectedMonth,
        items: teacherRestoreItems,
        ids: teacherRestoreItems.map((it) => it.id),
        actor: '관리자',
        updatedBy: '로컬JSON복원',
        logAction: '교사망 로컬JSON 일괄 복원',
      });
      if (res?.status === 'error' || res?.ok === false || res?.error) {
        throw new Error(
          res?.message || res?.error || '교사망 로컬 JSON 일괄 복원에 실패했습니다.'
        );
      }
      updatedTeachersCount = teacherRestoreItems.length;
    }

    // 2. Apply student zone records matched by id or zone name
    for (const item of payload.studentZones) {
      const itemId = String(item.id || '').trim();
      const itemName = String(item.name || '').trim();

      const matched = zones.find(
        (z) =>
          (itemId && z.id === itemId) ||
          (itemName && z.name === itemName)
      );
      if (!matched) continue;

      const rawChecked = Number(item.completedCount ?? item.checkedCount);
      const clamped = Number.isFinite(rawChecked)
        ? Math.max(0, Math.min(matched.totalCount, Math.round(rawChecked)))
        : matched.checkedCount;
      const nextStatus = deriveStudentZoneStatus(clamped, matched.totalCount);
      const nextMemo =
        typeof item.memo === 'string' ? item.memo.trim() : matched.memo || '';
      const now = new Date();
      const updatedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;

      const res = await gasPost('updateStudentZone', {
        quarter: selectedQuarter,
        id: matched.id,
        zoneId: matched.id,
        name: matched.name,
        zoneName: matched.name,
        assignee: matched.assignee || '',
        building: matched.building || '',
        totalCount: matched.totalCount,
        completedCount: clamped,
        checkedCount: clamped,
        doneCount: clamped,
        status: nextStatus,
        memo: nextMemo,
        updatedAt,
        actor: '관리자',
      });
      if (res?.status === 'error') {
        throw new Error(
          res?.message || res?.error || `${matched.name} 구역 복원 적용에 실패했습니다.`
        );
      }
      updatedZonesCount += 1;
    }

    // 3. Apply Monthly_Privacy records grouped by month (local + Google Sheets)
    if (Array.isArray(payload.monthlyPrivacy) && payload.monthlyPrivacy.length > 0) {
      const groupedByMonth: Record<string, MonthlyPrivacySheetRow[]> = {};
      payload.monthlyPrivacy.forEach((raw) => {
        if (!raw || typeof raw !== 'object') return;
        const mKey = String(raw.month || payload.month || selectedMonth).trim();
        const ip = String(raw.ip || '').trim();
        const teacherName = String(raw.teacherName || '').trim();
        if (!mKey || (!ip && !teacherName)) return;
        if (!groupedByMonth[mKey]) groupedByMonth[mKey] = [];
        groupedByMonth[mKey].push({
          month: mKey,
          ip,
          teacherName,
          unprocessedCount: Math.max(0, Number(raw.unprocessedCount) || 0),
          completionRate: Number.isFinite(Number(raw.completionRate))
            ? Number(raw.completionRate)
            : 0,
          matchStatus: String(raw.matchStatus || 'unmatched').trim(),
          notified: Boolean(raw.notified),
          notifiedAt: String(raw.notifiedAt || '').trim(),
          resolved: Boolean(raw.resolved),
          resolvedAt: String(raw.resolvedAt || '').trim(),
          note: String(raw.note || '').trim(),
          updatedAt: String(raw.updatedAt || '').trim(),
        });
      });

      const monthEntries = Object.entries(groupedByMonth);
      if (monthEntries.length > 0) {
        clearAllCachedPrivacyParseResults();
        for (const [mKey, rows] of monthEntries) {
          const nextMonthMap: Record<string, PrivacyTrackingRecord> = {};
          rows.forEach((r) => {
            const key = r.ip
              ? `ip:${r.ip}`
              : `name:${r.teacherName.toLowerCase() || 'unknown'}`;
            nextMonthMap[key] = {
              key,
              month: mKey,
              cleanedName: r.teacherName,
              computerName: '',
              ipAddress: r.ip,
              unprocessedCount: r.unprocessedCount,
              completionRate: r.completionRate,
              matchStatus: r.matchStatus,
              sent: r.notified,
              sentAt: r.notifiedAt,
              resolved: r.resolved,
              resolvedAt: r.resolvedAt,
              memo: r.note,
              updatedAt: r.updatedAt,
            };
          });
          saveLocalPrivacyTracking(mKey, nextMonthMap);
          try {
            await gasPost('saveMonthlyPrivacy', {
              month: mKey,
              rows,
              preserveFollowUp: false,
              fileName: payload.fileName,
              actor: '관리자',
            });
          } catch {
            // Local state is already restored safely even if live GAS isn't updated yet
          }
          updatedPrivacyCount += rows.length;
        }
      }
    }

    await fetchAllData(selectedMonth, selectedQuarter, { force: true });

    if (
      updatedTeachersCount === 0 &&
      updatedZonesCount === 0 &&
      updatedPrivacyCount === 0
    ) {
      showToast(
        `${payload.fileName}에서 현재 기준(${selectedMonth}·${selectedQuarter})과 일치하는 대상이 없어 변경되지 않았습니다.`,
        'error'
      );
      return;
    }

    showToast(
      `로컬 JSON 반영 완료 — 교사망 ${updatedTeachersCount}명 · 학생망 ${updatedZonesCount}구역${
        updatedPrivacyCount > 0 ? ` · 개인정보 ${updatedPrivacyCount}건` : ''
      } 적용`
    );
  };

  const refreshAllData = () => {
    clearSwrCache();
    backupsFetchedOnceRef.current = false;
    setDemoMode(isDemoMode());
    fetchAllData(selectedMonth, selectedQuarter, { force: true });
    if (activeTab === 'backup') {
      fetchBackups(true);
    }
  };

  // Initial Admin Login Gate when unauthenticated
  if (!isAdminAuthed) {
    return (
      <>
        <AdminLoginGate onLoginSuccess={handleLoginGateSuccess} />
        <OfflineIndicator />
      </>
    );
  }

  // Compact Widget Mode (?mode=widget)
  if (widgetMode) {
    return (
      <>
        <Suspense
          fallback={
            <div className="flex h-dvh items-center justify-center bg-[#F4F6FA] text-slate-600 text-sm font-semibold">
              <Loader2 className="w-5 h-5 mr-2 animate-spin text-[#2563EB]" />
              요약 위젯을 불러오는 중...
            </div>
          }
        >
          <WidgetSummaryView
            summary={widgetSummary}
            loading={widgetLoading}
            onRefresh={fetchWidgetSummary}
            onExitWidgetMode={() => setWidgetMode(false)}
          />
        </Suspense>
        <OfflineIndicator />
      </>
    );
  }

  // Teacher status updates apply optimistically in the background without a blocking top banner
  const isMutating =
    Object.keys(savingZoneIds).length > 0 || recordingReminder || revertingReminder;

  const currentYear = Number(selectedMonth.slice(0, 4)) || new Date().getFullYear();
  const mobileQuarterOptions = buildQuarterOptions(currentYear, selectedQuarter);

  return (
    <div className="app-shell-root h-dvh w-full min-w-0 overflow-hidden overflow-x-hidden flex flex-col bg-[#F4F6FA] text-slate-900">
      {/* 1. Fixed Slim Top Zone (Header + Main Tab Bar ONLY) */}
      <div className="shrink-0 z-20 w-full min-w-0 overflow-x-hidden bg-[#F4F6FA] border-b border-slate-200/85 shadow-2xs">
        <Header
          activeTab={activeTab}
          selectedMonth={selectedMonth}
          onChangeMonth={setSelectedMonth}
          selectedQuarter={selectedQuarter}
          onChangeQuarter={setSelectedQuarter}
          onOpenReport={() => setOfficialReportOpen(true)}
          onOpenSettings={() => handleRequestAdminArea('settings')}
          onLockAdmin={handleLockAdmin}
          isAdminAuthed={isAdminAuthed}
          isSyncing={isBackgroundSyncing}
        />

        {/* Fixed Main Tab Switcher Bar */}
        <div className="mx-auto w-full min-w-0 max-w-[1280px] px-3 sm:px-5 py-1.5 sm:py-2">
          <nav
            className="flex items-center gap-1.5 overflow-x-auto rounded-xl border border-slate-200/90 bg-white p-1 shadow-2xs"
            aria-label="점검 영역 전환"
          >
            <button
              type="button"
              onClick={() => setActiveTab('teacher')}
              aria-current={activeTab === 'teacher' ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 sm:gap-2 h-9 px-3 sm:px-3.5 rounded-lg text-[13px] sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'teacher'
                  ? 'bg-gradient-to-r from-[#2563EB] to-[#4F46E5] text-white shadow-sm shadow-blue-600/20'
                  : 'text-slate-600 hover:bg-blue-50/75 hover:text-[#2563EB]'
              }`}
            >
              <UserCheck className="w-4 h-4 shrink-0" />
              <span>월간 교사망</span>
              <span
                className={`num-tabular inline-flex items-center justify-center min-w-[22px] h-5 rounded-md px-1.5 text-[11px] font-extrabold ${
                  activeTab === 'teacher'
                    ? 'bg-white/20 text-white'
                    : teachers.length > 0
                      ? 'bg-blue-50 text-[#2563EB]'
                      : 'bg-slate-100 text-[#334155]'
                }`}
              >
                {teachers.length}명
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('student')}
              aria-current={activeTab === 'student' ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 sm:gap-2 h-9 px-3 sm:px-3.5 rounded-lg text-[13px] sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'student'
                  ? 'bg-gradient-to-r from-[#059669] to-[#0D9488] text-white shadow-sm shadow-emerald-600/20'
                  : 'text-slate-600 hover:bg-emerald-50/75 hover:text-[#059669]'
              }`}
            >
              <Monitor className="w-4 h-4 shrink-0" />
              <span>분기별 학생망</span>
              <span
                className={`num-tabular inline-flex items-center justify-center min-w-[22px] h-5 rounded-md px-1.5 text-[11px] font-extrabold ${
                  activeTab === 'student'
                    ? 'bg-white/20 text-white'
                    : totalStudentPcs > 0
                      ? 'bg-emerald-50 text-[#059669]'
                      : 'bg-slate-100 text-[#334155]'
                }`}
              >
                {zones.length}구역 · {totalStudentPcs}대
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('privacy')}
              aria-current={activeTab === 'privacy' ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 sm:gap-2 h-9 px-3 sm:px-3.5 rounded-lg text-[13px] sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'privacy'
                  ? 'bg-gradient-to-r from-[#3730A3] to-[#4F46E5] text-white shadow-sm shadow-indigo-600/20'
                  : 'text-slate-600 hover:bg-indigo-50/75 hover:text-indigo-700'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>개인정보 미처리</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('stats')}
              aria-current={activeTab === 'stats' ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 sm:gap-2 h-9 px-3 sm:px-3.5 rounded-lg text-[13px] sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'stats'
                  ? 'bg-gradient-to-r from-[#4F46E5] to-[#0D9488] text-white shadow-sm shadow-indigo-600/20'
                  : 'text-slate-600 hover:bg-indigo-50/75 hover:text-indigo-700'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>통계</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('backup')}
              aria-current={activeTab === 'backup' ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 sm:gap-2 h-9 px-3 sm:px-3.5 rounded-lg text-[13px] sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'backup'
                  ? 'bg-gradient-to-r from-slate-800 to-[#4F46E5] text-white shadow-sm shadow-indigo-700/15'
                  : 'text-slate-600 hover:bg-indigo-50/70 hover:text-indigo-700'
              }`}
            >
              <HardDrive className="w-4 h-4 shrink-0" />
              <span>백업&amp;복원</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              aria-current={activeTab === 'audit' ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 sm:gap-2 h-9 px-3 sm:px-3.5 rounded-lg text-[13px] sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'audit'
                  ? 'bg-slate-800 text-white shadow-sm shadow-slate-800/15'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <History className="w-4 h-4 shrink-0" />
              <span>감사로그</span>
            </button>
          </nav>
        </div>
      </div>

      {/* 2. Single Unified Scrollable Content Area (No Double Vertical Scroll) */}
      <main
        ref={handleScrollContainerRef}
        className="flex-1 min-h-0 w-full min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain"
      >
        <div className="app-main-container mx-auto w-full min-w-0 max-w-[1280px] px-3 sm:px-5 pt-2.5 sm:pt-3 pb-10 space-y-2.5 sm:space-y-3">
          {/* Mobile/Tablet Period Selector Strip */}
          <div className="flex lg:hidden items-center gap-2 overflow-x-auto pb-0.5 print:hidden">
            <label
              className={`flex items-center gap-2 min-h-[40px] rounded-xl border px-3 py-1.5 text-sm shrink-0 ${
                activeTab === 'teacher' || activeTab === 'privacy'
                  ? 'border-blue-300 bg-blue-50/70 text-blue-900'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <Calendar className="w-4 h-4 text-[#2563EB]" />
              <span className="font-semibold text-slate-600">기준 월</span>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                className="num-tabular font-extrabold text-slate-900 bg-transparent focus:outline-none"
              />
            </label>
            <label
              className={`flex items-center gap-2 min-h-[40px] rounded-xl border px-3 py-1.5 text-sm shrink-0 ${
                activeTab === 'student'
                  ? 'border-emerald-300 bg-emerald-50/70 text-emerald-900'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <span className="font-semibold text-slate-600">분기</span>
              <select
                value={selectedQuarter}
                onChange={(e) => setSelectedQuarter(e.target.value)}
                className="num-tabular font-extrabold text-slate-900 bg-transparent focus:outline-none"
              >
                {mobileQuarterOptions.map((q) => (
                  <option key={q} value={q}>
                    {q}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Themed Network Identity Banner + Primary Contextual CTA (Teacher & Student tabs use integrated Hero Summary Bars) */}
          {activeTab !== 'student' && activeTab !== 'teacher' && (
          <div
            className={`w-full min-w-0 min-h-[54px] flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 sm:px-5 py-2 transition-colors print:hidden ${
              activeTab === 'privacy'
                ? 'border-indigo-200/90 bg-gradient-to-r from-indigo-50/85 via-blue-50/40 to-white'
                : activeTab === 'stats'
                  ? 'border-indigo-200/90 bg-gradient-to-r from-blue-50/80 via-indigo-50/45 to-emerald-50/60'
                  : activeTab === 'backup'
                    ? 'border-slate-300/90 bg-gradient-to-r from-slate-100/90 via-indigo-50/45 to-white'
                    : 'border-slate-200 bg-white'
            }`}
          >
            <div className="min-w-0 flex flex-wrap items-center gap-2">
              {activeTab === 'privacy' && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#3730A3] to-[#4F46E5] px-3 py-0.5 text-xs font-extrabold text-white shadow-2xs whitespace-nowrap">
                  개인정보 · 월말점검
                </span>
              )}
              {activeTab === 'stats' && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#4F46E5] to-[#0D9488] px-3 py-0.5 text-xs font-extrabold text-white shadow-2xs whitespace-nowrap">
                  통계 · 보고서
                </span>
              )}
              {activeTab === 'backup' && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-slate-800 to-[#4F46E5] px-3 py-0.5 text-xs font-extrabold text-white shadow-2xs whitespace-nowrap">
                  백업 · 복원
                </span>
              )}
              {activeTab === 'audit' && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-3 py-0.5 text-xs font-extrabold text-white shadow-2xs whitespace-nowrap">
                  감사로그 · 이력
                </span>
              )}

              <h1 className="font-display text-base sm:text-lg font-extrabold text-slate-900 tracking-tight leading-snug">
                {activeTab === 'privacy'
                  ? `월말 개인정보 미처리 점검 (${selectedMonth})`
                  : activeTab === 'stats'
                    ? `교사망·학생망 통합 통계 (${selectedMonth} · ${selectedQuarter})`
                    : activeTab === 'backup'
                      ? `Google Drive 백업 · 복원 (${selectedMonth} · ${selectedQuarter})`
                      : '감사로그 (Audit_Log) 이력 조회'}
              </h1>
            </div>

            {/* Primary Contextual Action Buttons */}
            {activeTab !== 'audit' && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activeTab === 'privacy' && (
                  <button
                    type="button"
                    onClick={() => handleRequestAdminArea('roster')}
                    className="inline-flex items-center justify-center gap-1.5 h-9 rounded-xl border border-indigo-200 bg-white px-3.5 text-[13px] font-bold text-slate-800 hover:bg-indigo-50/70 hover:border-indigo-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
                  >
                    <Users className="w-4 h-4 text-indigo-700" />
                    기준 명단 관리
                  </button>
                )}

                {activeTab === 'stats' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setOfficialReportOpen(true)}
                      className="inline-flex items-center justify-center gap-1.5 h-9 rounded-xl border border-emerald-300 bg-white px-3.5 text-[13px] font-bold text-emerald-800 hover:bg-emerald-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-[#059669]" />
                      점검 보고서 출력 (엑셀/PDF·인쇄)
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyExecutiveReport}
                      className="inline-flex items-center justify-center gap-1.5 h-9 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#0D9488] px-3.5 text-[13px] font-bold text-white hover:from-[#4338CA] hover:to-[#0F766E] transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-xs shadow-indigo-600/20"
                    >
                      <ClipboardCopy className="w-4 h-4" />
                      보고용 요약 복사
                    </button>
                  </>
                )}

                {activeTab === 'backup' && (
                  <button
                    type="button"
                    onClick={() => handleRequestAdminArea('settings')}
                    className="inline-flex items-center justify-center gap-1.5 h-9 rounded-xl border border-slate-300 bg-white px-3.5 text-[13px] font-bold text-slate-800 hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
                  >
                    <Settings className="w-4 h-4 text-slate-600" />
                    GAS 연동 · PIN 설정
                  </button>
                )}
              </div>
            )}
          </div>
          )}

          {/* Live Saving Indicator during GAS write latency */}
          {isMutating && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50/90 px-4 py-2 text-xs sm:text-sm font-semibold text-blue-900"
            >
              <Loader2 className="w-4 h-4 text-[#2563EB] animate-spin shrink-0" />
              <span>
                {demoMode
                  ? '변경 사항을 반영하는 중입니다...'
                  : 'Google Sheets에 변경 사항을 저장하는 중입니다...'}
              </span>
            </div>
          )}

          {/* Error Alert */}
          {loadError && (
            <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm font-medium text-rose-900">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => handleRequestAdminArea('settings')}
                className="font-bold underline underline-offset-4 shrink-0 cursor-pointer"
              >
                연결 설정 확인
              </button>
            </div>
          )}

          {/* Active Tab Content — Unified Scroll Flow */}
          {activeTab === 'teacher' && (
            <div className="w-full min-w-0 space-y-2.5 sm:space-y-3">
              <TeacherKpiSummary
                month={selectedMonth}
                teachers={teachers}
                activeFilter={statusFilter}
                onSelectFilter={setStatusFilter}
                onSelectEsaFile={handleSelectEsaFile}
                onOpenRoster={() => handleRequestAdminArea('roster')}
                loading={teacherLoading}
              />

              <TeacherFollowUpBar
                teachers={teachers}
                selectedIds={selectedIds}
                remindStage={remindStage}
                onChangeRemindStage={setRemindStage}
                onCopyAndRecordReminder={() => {
                  void handleCopyAndRecordTeacherReminder();
                }}
                onOpenRevertReminder={() => setRevertReminderModalOpen(true)}
                onOpenReminderPreview={() => setReminderModalOpen(true)}
                onOpenQuickRegister={() => setQuickRegisterOpen(true)}
                recordingReminder={recordingReminder}
                revertingReminder={revertingReminder}
              />

              <TeacherTable
                teachers={teachers}
                selectedMonth={selectedMonth}
                remindStage={remindStage}
                fetchMeta={teacherFetchMeta}
                onChangeMonth={setSelectedMonth}
                onOpenRoster={() => handleRequestAdminArea('roster')}
                loading={teacherLoading}
                statusFilter={statusFilter}
                onChangeFilter={setStatusFilter}
                searchQuery={searchQuery}
                onChangeSearch={setSearchQuery}
                selectedIds={selectedIds}
                onToggleSelect={handleToggleSelect}
                onToggleSelectAll={handleToggleSelectAll}
                onClearSelection={() => setSelectedIds([])}
                onQuickStatusChange={handleQuickStatusChange}
                onOpenMemoModal={(teacher, presetStatus) =>
                  setMemoModalState({ teacher, presetStatus })
                }
                onBulkComplete={() => handleBulkUpdate('이행완료')}
                onBulkIncomplete={() => handleBulkUpdate('미이행')}
                onRefresh={() => fetchAllData(selectedMonth, selectedQuarter)}
                onNotify={(msg, tone) => showToast(msg, tone)}
                savingIds={savingIds}
                bulkSaving={bulkSaving}
              />
            </div>
          )}

          {activeTab === 'student' && (
            <StudentNetworkTab
              quarter={selectedQuarter}
              zones={zones}
              ipChecks={studentIpChecks}
              loading={studentLoading}
              savingZoneIds={savingZoneIds}
              onUpdateZone={handleUpdateStudentZone}
              onUpdateStudentPcStatus={handleUpdateStudentPcStatus}
              onSelectStudentEsaFile={handleSelectStudentEsaFile}
              onOpenRoster={() => handleRequestAdminArea('roster')}
              onCopyAllNotice={handleCopyStudentNotice}
              onRefresh={() => fetchAllData(selectedMonth, selectedQuarter)}
              onNotify={(msg, tone) => showToast(msg, tone)}
            />
          )}

          {(activeTab === 'privacy' ||
            activeTab === 'stats' ||
            activeTab === 'backup' ||
            activeTab === 'audit') && (
            <Suspense
              fallback={
                <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-14 text-sm font-semibold text-slate-500">
                  <Loader2 className="w-4 h-4 mr-2 animate-spin text-[#2563EB]" />
                  화면을 불러오는 중...
                </div>
              }
            >
              {activeTab === 'privacy' && (
                <PrivacyUnprocessedSection
                  month={selectedMonth}
                  onChangeMonth={setSelectedMonth}
                  teachers={teachers}
                  allTeachers={allTeachers}
                  masterTeachers={masterTeachers}
                  serverTrackingMap={privacyTrackingMap}
                  serverAllMonthsTrackingMap={privacyTrackingByMonth}
                  onServerPrivacySynced={(syncedMonth, monthMap, allMonthsMap) => {
                    if (syncedMonth === selectedMonth) {
                      setPrivacyTrackingMap(monthMap);
                    }
                    setPrivacyTrackingByMonth((prev) => {
                      const next = allMonthsMap
                        ? { ...allMonthsMap }
                        : { ...prev };
                      if (Object.keys(monthMap).length === 0) {
                        delete next[syncedMonth];
                      } else {
                        next[syncedMonth] = monthMap;
                      }
                      return next;
                    });
                  }}
                  onAuditLogAdded={(entries) => {
                    if (!entries || entries.length === 0) return;
                    setAuditLogs((prev) => {
                      const existingIds = new Set(prev.map((item) => item.id));
                      const merged = [
                        ...entries.filter((e) => !existingIds.has(e.id)),
                        ...prev,
                      ];
                      saveSwrSharedSlice({ auditLogs: merged });
                      return merged;
                    });
                  }}
                  onNotify={(msg, tone) => showToast(msg, tone)}
                />
              )}

              {activeTab === 'stats' && (
                <StatsTab
                  month={selectedMonth}
                  quarter={selectedQuarter}
                  teachers={teachers}
                  allTeachers={allTeachers}
                  masterTeachers={masterTeachers}
                  zones={zones}
                  allZones={allZones}
                  privacyTrackingByMonth={privacyTrackingByMonth}
                  onServerPrivacySynced={(syncedMonth, monthMap, allMonthsMap) => {
                    if (syncedMonth === selectedMonth) {
                      setPrivacyTrackingMap(monthMap);
                    }
                    setPrivacyTrackingByMonth((prev) => {
                      const next = allMonthsMap
                        ? { ...allMonthsMap }
                        : { ...prev };
                      if (Object.keys(monthMap).length === 0) {
                        delete next[syncedMonth];
                      } else {
                        next[syncedMonth] = monthMap;
                      }
                      return next;
                    });
                  }}
                  loading={teacherLoading || studentLoading}
                  reportScope={statsReportScope}
                  onChangeReportScope={setStatsReportScope}
                  onChangeMonth={setSelectedMonth}
                  onChangeQuarter={setSelectedQuarter}
                  onJumpToTeacherTab={(filter) => {
                    if (filter) setStatusFilter(filter);
                    setActiveTab('teacher');
                  }}
                  onJumpToPrivacyTab={() => setActiveTab('privacy')}
                  onJumpToStudentTab={() => setActiveTab('student')}
                  onRefresh={() => fetchAllData(selectedMonth, selectedQuarter, { force: true })}
                  onNotify={(msg, tone) => showToast(msg, tone)}
                />
              )}

              {activeTab === 'backup' && (
                <BackupRestoreTab
                  month={selectedMonth}
                  quarter={selectedQuarter}
                  teachers={teachers}
                  zones={zones}
                  monthlyPrivacyByMonth={privacyTrackingByMonth}
                  backups={backups}
                  loading={backupsLoading}
                  onRefreshBackups={() => fetchBackups(false)}
                  onBackupsUpdated={setBackups}
                  onRestored={async () => {
                    clearSwrCache();
                    clearAllCachedPrivacyParseResults();
                    await fetchAllData(selectedMonth, selectedQuarter, { force: true });
                    await fetchBackups(true);
                  }}
                  onApplyLocalJson={handleApplyLocalJson}
                  onNotify={(msg, tone) => showToast(msg, tone)}
                />
              )}

              {activeTab === 'audit' && (
                <AuditLogTab
                  logs={auditLogs}
                  loading={auditLoading}
                  onRefresh={() => fetchAllData(selectedMonth, selectedQuarter, { force: true })}
                  onNotify={(msg) => showToast(msg)}
                />
              )}
            </Suspense>
          )}
        </div>
      </main>

      {/* Admin PIN Gate Modal */}
      <AdminPinGateModal
        open={pendingAdminTarget !== null}
        targetLabel={
          pendingAdminTarget === 'roster' ? '기준 명단 관리' : '관리자 설정'
        }
        onClose={() => setPendingAdminTarget(null)}
        onSuccess={handlePinGateSuccess}
      />

      {/* Workflow Modals */}
      <QuickNonCompliantModal
        open={quickRegisterOpen}
        month={selectedMonth}
        teachers={teachers}
        onClose={() => setQuickRegisterOpen(false)}
        onApply={handleQuickRegisterNonCompliant}
      />

      <TeacherReminderModal
        open={reminderModalOpen}
        month={selectedMonth}
        teachers={teachers}
        stage={remindStage}
        onChangeStage={setRemindStage}
        onClose={() => setReminderModalOpen(false)}
        onCopyAndRecord={async ({ text, targetIds, stage }) =>
          handleCopyAndRecordTeacherReminder({ text, targetIds, stage })
        }
        onCopiedOnly={() => showToast('안내문만 클립보드에 복사했습니다. (발송 횟수 미변경)')}
        onNotify={(msg, tone) => showToast(msg, tone)}
      />

      <ReminderRecordConfirmModal
        pending={pendingRecordReminder}
        teachers={teachers}
        submitting={recordingReminder}
        onCancel={() => setPendingRecordReminder(null)}
        onConfirm={() => {
          if (pendingRecordReminder) {
            void executeCopyAndRecordTeacherReminder(pendingRecordReminder);
          }
        }}
      />

      <ReminderRevertModal
        open={revertReminderModalOpen}
        teachers={teachers}
        selectedIds={selectedIds}
        submitting={revertingReminder}
        onClose={() => setRevertReminderModalOpen(false)}
        onRevert={(ids, mode) => {
          void handleRevertTeacherReminders(ids, mode);
        }}
      />

      <StatusMemoModal
        teacher={memoModalState.teacher}
        initialStatus={memoModalState.presetStatus}
        onClose={() => setMemoModalState({ teacher: null })}
        onSave={handleSaveStatusMemo}
      />

      <MessengerPreviewModal
        open={messengerPreview.open}
        title={messengerPreview.title}
        subtitle={messengerPreview.subtitle}
        text={messengerPreview.text}
        copiedInitially={messengerPreview.copied}
        onClose={() => setMessengerPreview((prev) => ({ ...prev, open: false }))}
        onCopiedAgain={() => showToast('안내문이 클립보드에 다시 복사되었습니다.')}
      />

      <Suspense fallback={null}>
        {rosterModalOpen && (
          <RosterManageModal
            open={rosterModalOpen}
            initialTab={activeTab === 'student' ? 'student' : 'teacher'}
            month={selectedMonth}
            quarter={selectedQuarter}
            currentTeachers={teachers}
            currentZones={zones}
            onClose={() => setRosterModalOpen(false)}
            onSyncedTeachers={(nextTeachers, msg) => {
              setTeachers(nextTeachers);
              setTeacherFetchMeta({
                rawTotalCount: nextTeachers.length,
                monthMatchedCount: nextTeachers.length,
                detectedKey: 'monthlyTeachers',
                availableMonths: nextTeachers.length > 0 ? [selectedMonth] : [],
                rawMonthSamples: nextTeachers.length > 0 ? [selectedMonth] : [],
                responseKeys: ['monthlyTeachers'],
              });
              showToast(msg);
              if (activeTab === 'audit') fetchAllData(selectedMonth, selectedQuarter, { force: true });
            }}
            onSyncedZones={(nextZones, msg) => {
              setZones(nextZones);
              showToast(msg);
              if (activeTab === 'audit') fetchAllData(selectedMonth, selectedQuarter, { force: true });
            }}
            onSelectStudentIpMasterFile={handleSelectStudentIpMasterFile}
            onNotify={(msg, tone) => showToast(msg, tone)}
          />
        )}

        {settingsModalOpen && (
          <AdminSettingsModal
            open={settingsModalOpen}
            isAdminAuthed={isAdminAuthed}
            onClose={() => setSettingsModalOpen(false)}
            onConfigChanged={refreshAllData}
            onLockAdmin={handleLockAdmin}
            onOpenBackupTab={() => setActiveTab('backup')}
            onNotify={(msg, tone) => showToast(msg, tone)}
          />
        )}

        {officialReportOpen && (
          <OfficialReportModal
            open={officialReportOpen}
            initialScope={
              activeTab === 'stats'
                ? statsReportScope
                : activeTab === 'student'
                  ? 'student'
                  : activeTab === 'privacy'
                    ? 'privacy'
                    : 'teacher_privacy'
            }
            onChangeScope={(nextScope) => {
              if (activeTab === 'stats') {
                setStatsReportScope(nextScope);
              }
            }}
            month={selectedMonth}
            quarter={selectedQuarter}
            teachers={teachers}
            allTeachers={allTeachers}
            masterTeachers={masterTeachers}
            zones={zones}
            studentIpChecks={studentIpChecks}
            privacyTrackingByMonth={privacyTrackingByMonth}
            onClose={() => setOfficialReportOpen(false)}
            onNotify={(msg, tone) => showToast(msg, tone)}
          />
        )}

        {esaUploadState.open && (
          <EsaUploadModal
            open={esaUploadState.open}
            month={selectedMonth}
            result={esaUploadState.result}
            parsing={esaUploadState.parsing}
            parseError={esaUploadState.error}
            applying={esaUploadState.applying}
            onSelectAnotherFile={handleSelectEsaFile}
            onClose={() =>
              setEsaUploadState((prev) =>
                prev.applying ? prev : { ...prev, open: false }
              )
            }
            onApply={handleApplyEsaUpload}
          />
        )}

        {studentMasterUploadState.open && (
          <StudentIpMasterModal
            open={studentMasterUploadState.open}
            quarter={selectedQuarter}
            result={studentMasterUploadState.result}
            parsing={studentMasterUploadState.parsing}
            parseError={studentMasterUploadState.error}
            applying={studentMasterUploadState.applying}
            onSelectAnotherFile={handleSelectStudentIpMasterFile}
            onClose={() =>
              setStudentMasterUploadState((prev) =>
                prev.applying ? prev : { ...prev, open: false }
              )
            }
            onApply={handleApplyStudentIpMaster}
          />
        )}

        {studentEsaUploadState.open && (
          <StudentEsaUploadModal
            open={studentEsaUploadState.open}
            quarter={selectedQuarter}
            result={studentEsaUploadState.result}
            parsing={studentEsaUploadState.parsing}
            parseError={studentEsaUploadState.error}
            applying={studentEsaUploadState.applying}
            onSelectAnotherFile={handleSelectStudentEsaFile}
            onClose={() =>
              setStudentEsaUploadState((prev) =>
                prev.applying ? prev : { ...prev, open: false }
              )
            }
            onApply={handleApplyStudentEsaUpload}
          />
        )}
      </Suspense>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-medium shadow-lg border transition-all ${
            toast.tone === 'error'
              ? 'bg-rose-900 text-white border-rose-800'
              : 'bg-slate-900 text-white border-slate-800'
          }`}
        >
          <CheckCircle2
            className={`w-4 h-4 shrink-0 ${
              toast.tone === 'error' ? 'text-rose-300' : 'text-emerald-400'
            }`}
          />
          <span>{toast.message}</span>
        </div>
      )}

      {/* Global Floating Back-to-Top Button (bound to active list scroll container) */}
      <BackToTopButton
        scrollContainer={activeScrollContainer}
        threshold={180}
        resetKey={activeTab}
      />

      {/* Offline Indicator */}
      <OfflineIndicator />
    </div>
  );
}
