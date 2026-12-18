import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileSpreadsheet,
  History,
  MessageSquare,
  Pencil,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AuditLogRecord,
  PrivacyTrackingRecord,
  TeacherMasterRecord,
  TeacherRecord,
} from '../types/boan';
import {
  appendLocalAuditLogs,
  extractAllPrivacyTrackingByMonthFromResponse,
  extractPrivacyTrackingFromResponse,
  gasGet,
  gasPost,
} from '../utils/api.js';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  buildPrivacyManagerReportText,
  detectMonthFromFilename,
  downloadPrivacySampleCsv,
  filterPrivacyRows,
  getPrivacyDisplayTeacherName,
  getPrivacyFilterLabel,
  matchPrivacyRowsAgainstRoster,
  parsePrivacyReportFile,
  type PrivacyFilterKey,
  type PrivacyMasterMatchKind,
  type PrivacyParseResult,
  type PrivacyRecordRow,
} from '../utils/privacyParser';
import {
  analyzePrivacyRepeatHistory,
  buildParseResultFromMonthlyPrivacyRecords,
  buildPrivacyBulkNotices,
  buildPrivacyTeacherNotice,
  clearCachedPrivacyParseResult,
  clearLocalPrivacyTracking,
  DEFAULT_PRIVACY_NOTICE_TEMPLATE,
  formatKstTimestampNow,
  formatPrivacyRepeatTooltip,
  formatShortTimestamp,
  getPrivacyRowTrackingKey,
  loadCachedPrivacyParseResult,
  loadLocalPrivacyTracking,
  loadPrivacyAutoRecordPref,
  loadPrivacyNoticeTemplate,
  loadPrivacyRepeatNoticePref,
  mergePrivacyTrackingMaps,
  saveCachedPrivacyParseResult,
  saveLocalPrivacyTracking,
  savePrivacyAutoRecordPref,
  savePrivacyNoticeTemplate,
  savePrivacyRepeatNoticePref,
  toMonthlyPrivacySheetRows,
  toMonthlyPrivacyUpdateItem,
} from '../utils/privacyTrackingStore';
import { calcPct, formatKoreanMonthLabel } from '../utils/statsHelper';

interface PrivacyUnprocessedSectionProps {
  month: string;
  onChangeMonth?: (nextMonth: string) => void;
  teachers: TeacherRecord[];
  allTeachers: TeacherRecord[];
  masterTeachers: TeacherMasterRecord[];
  serverTrackingMap?: Record<string, PrivacyTrackingRecord>;
  serverAllMonthsTrackingMap?: Record<string, Record<string, PrivacyTrackingRecord>>;
  onServerPrivacySynced?: (
    month: string,
    monthMap: Record<string, PrivacyTrackingRecord>,
    allMonthsMap?: Record<string, Record<string, PrivacyTrackingRecord>>
  ) => void;
  onAuditLogAdded?: (entries: AuditLogRecord[]) => void;
  onNotify: (message: string, tone?: 'default' | 'error') => void;
}

type ActionStatusFilter = 'all' | 'unsent' | 'sent' | 'resolved';
type PrivacySortMode = 'count_desc' | 'repeat_first';

const MATCH_BADGE_MAP: Record<
  PrivacyMasterMatchKind,
  { label: string; className: string }
> = {
  exact: {
    label: 'IP·이름 일치',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  ip: {
    label: 'IP 일치',
    className: 'bg-blue-50 text-[#2563EB] border-blue-200',
  },
  name: {
    label: '이름 일치',
    className: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  unmatched: {
    label: '미등록 확인필요',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
};

export const PrivacyUnprocessedSection: React.FC<PrivacyUnprocessedSectionProps> = ({
  month,
  onChangeMonth,
  teachers,
  allTeachers,
  masterTeachers,
  serverTrackingMap,
  serverAllMonthsTrackingMap,
  onServerPrivacySynced,
  onAuditLogAdded,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const userClearedMonthRef = useRef<string | null>(null);
  const [parseResult, setParseResult] = useState<PrivacyParseResult | null>(() => {
    const cached = loadCachedPrivacyParseResult(month);
    if (cached) return cached;
    const initialMap = mergePrivacyTrackingMaps(
      serverTrackingMap || serverAllMonthsTrackingMap?.[month] || {},
      loadLocalPrivacyTracking(month)
    );
    return buildParseResultFromMonthlyPrivacyRecords(month, initialMap);
  });
  const [parsing, setParsing] = useState<boolean>(false);
  const [parseError, setParseError] = useState<string>('');
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [filter, setFilter] = useState<PrivacyFilterKey>('unprocessed_gt0');
  const [matchFilter, setMatchFilter] = useState<'all' | 'matched' | 'unmatched'>('all');
  const [actionStatusFilter, setActionStatusFilter] = useState<ActionStatusFilter>('all');
  const [repeatOnlyFilter, setRepeatOnlyFilter] = useState<boolean>(false);
  const [sortMode, setSortMode] = useState<PrivacySortMode>('count_desc');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [customReportText, setCustomReportText] = useState<string | null>(null);
  const [copiedJustNow, setCopiedJustNow] = useState<boolean>(false);

  // Notice template & send/resolution tracking state
  const [noticeTemplate, setNoticeTemplate] = useState<string>(() =>
    loadPrivacyNoticeTemplate()
  );
  const [autoRecordOnCopy, setAutoRecordOnCopy] = useState<boolean>(() =>
    loadPrivacyAutoRecordPref()
  );
  const [includeRepeatNotice, setIncludeRepeatNotice] = useState<boolean>(() =>
    loadPrivacyRepeatNoticePref()
  );
  const [showTemplateEditor, setShowTemplateEditor] = useState<boolean>(false);
  const [trackingMap, setTrackingMap] = useState<Record<string, PrivacyTrackingRecord>>(() =>
    mergePrivacyTrackingMaps(
      serverTrackingMap || serverAllMonthsTrackingMap?.[month] || {},
      loadLocalPrivacyTracking(month)
    )
  );
  const [copiedRowId, setCopiedRowId] = useState<string | null>(null);
  const [copiedBulkJustNow, setCopiedBulkJustNow] = useState<boolean>(false);
  const [editingMemoKey, setEditingMemoKey] = useState<string | null>(null);
  const [memoDraft, setMemoDraft] = useState<string>('');
  const [pendingSendConfirm, setPendingSendConfirm] = useState<{
    rows: PrivacyRecordRow[];
    isBulk: boolean;
  } | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState<boolean>(false);
  const [resettingMonth, setResettingMonth] = useState<boolean>(false);
  const [pendingMonthSwitch, setPendingMonthSwitch] = useState<{
    file: File;
    detectedMonth: string;
    detectedLabel: string;
  } | null>(null);

  // Reload cached parse result or hydrate from Monthly_Privacy when selected month changes
  useEffect(() => {
    userClearedMonthRef.current = null;
    const cached = loadCachedPrivacyParseResult(month);
    if (cached) {
      setParseResult(cached);
    } else {
      const mergedForMonth = mergePrivacyTrackingMaps(
        serverTrackingMap || serverAllMonthsTrackingMap?.[month] || {},
        loadLocalPrivacyTracking(month)
      );
      setParseResult(buildParseResultFromMonthlyPrivacyRecords(month, mergedForMonth));
    }
    setParseError('');
    setCustomReportText(null);
    setActionStatusFilter('all');
    setRepeatOnlyFilter(false);
    setEditingMemoKey(null);
    setPendingSendConfirm(null);
  }, [month]);

  // Merge local + server tracking records whenever month or serverTrackingMap updates,
  // and hydrate the table from Monthly_Privacy if no locally uploaded CSV is open.
  useEffect(() => {
    const serverMonth = serverTrackingMap || serverAllMonthsTrackingMap?.[month] || {};
    const merged = mergePrivacyTrackingMaps(serverMonth, loadLocalPrivacyTracking(month));
    setTrackingMap(merged);

    if (userClearedMonthRef.current !== month && Object.keys(merged).length > 0) {
      setParseResult((prev) => {
        if (prev && prev.sheetName !== 'Monthly_Privacy') return prev;
        const hydrated = buildParseResultFromMonthlyPrivacyRecords(month, merged);
        return hydrated || prev;
      });
    }
  }, [month, serverTrackingMap, serverAllMonthsTrackingMap]);

  // Fetch latest Monthly_Privacy rows across all months directly from GAS on mount/month change
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await gasGet('getMonthlyPrivacy', { month, includeAll: 'true' });
        if (cancelled || !res || res.status === 'error' || res.ok === false) return;
        const allByMonth = extractAllPrivacyTrackingByMonthFromResponse(res) as Record<
          string,
          Record<string, PrivacyTrackingRecord>
        >;
        const currentMonthMap =
          allByMonth[month] ||
          (extractPrivacyTrackingFromResponse(res, month) as Record<
            string,
            PrivacyTrackingRecord
          >);
        const mergedMonth = mergePrivacyTrackingMaps(
          currentMonthMap,
          loadLocalPrivacyTracking(month)
        );
        if (cancelled) return;
        setTrackingMap(mergedMonth);
        onServerPrivacySynced?.(month, mergedMonth, allByMonth);

        if (
          userClearedMonthRef.current !== month &&
          Object.keys(mergedMonth).length > 0
        ) {
          setParseResult((prev) => {
            if (prev && prev.sheetName !== 'Monthly_Privacy') return prev;
            const hydrated = buildParseResultFromMonthlyPrivacyRecords(month, mergedMonth);
            return hydrated || prev;
          });
        }
      } catch {
        // Live GAS deployment may not yet implement getMonthlyPrivacy;
        // gracefully fall back to getAllData + localStorage records.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [month]);

  // Close confirmation modals with Escape key
  useEffect(() => {
    if (!pendingSendConfirm && !resetConfirmOpen && !pendingMonthSwitch) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingSendConfirm) setPendingSendConfirm(null);
        if (resetConfirmOpen && !resettingMonth) setResetConfirmOpen(false);
        if (pendingMonthSwitch) setPendingMonthSwitch(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingSendConfirm, resetConfirmOpen, resettingMonth, pendingMonthSwitch]);

  // Re-match against latest roster whenever master/monthly data changes
  const matchedRows = useMemo(() => {
    if (!parseResult) return [];
    return matchPrivacyRowsAgainstRoster(parseResult.rows, {
      teachers,
      allTeachers,
      masterTeachers,
    });
  }, [parseResult, teachers, allTeachers, masterTeachers]);

  const counts = useMemo(() => {
    const totalPcs = matchedRows.length;
    const unprocessedGt0 = matchedRows.filter((r) => r.unprocessedCount > 0);
    const rateLt100 = matchedRows.filter(
      (r) => r.processRate < 100 || r.unprocessedCount > 0
    );
    const unprocessedGe5 = matchedRows.filter((r) => r.unprocessedCount >= 5);
    const totalUnprocessedFiles = unprocessedGt0.reduce(
      (sum, r) => sum + r.unprocessedCount,
      0
    );
    const completedPcs = Math.max(0, totalPcs - unprocessedGt0.length);
    const matchedUnprocessed = unprocessedGt0.filter(
      (r) => r.matchKind !== 'unmatched'
    ).length;
    const unmatchedUnprocessed = unprocessedGt0.length - matchedUnprocessed;

    return {
      totalPcs,
      completedPcs,
      completedPct: calcPct(completedPcs, totalPcs),
      unprocessedGt0Count: unprocessedGt0.length,
      rateLt100Count: rateLt100.length,
      unprocessedGe5Count: unprocessedGe5.length,
      totalUnprocessedFiles,
      matchedUnprocessed,
      unmatchedUnprocessed,
    };
  }, [matchedRows]);

  // Analyze previous month & multi-month consecutive unprocessed history
  const repeatAnalysis = useMemo(
    () => analyzePrivacyRepeatHistory(matchedRows, month, serverAllMonthsTrackingMap),
    [matchedRows, month, serverAllMonthsTrackingMap]
  );

  const totalRepeatCount = useMemo(
    () => Object.keys(repeatAnalysis.byRowId).length,
    [repeatAnalysis]
  );

  // Base filtered rows (file count + roster match + search) — used by manager report and status counts
  const baseFilteredRows = useMemo(
    () => filterPrivacyRows(matchedRows, filter, matchFilter, searchQuery),
    [matchedRows, filter, matchFilter, searchQuery]
  );

  // Count of repeat unprocessed teachers inside current baseFilteredRows
  const filteredRepeatCount = useMemo(
    () =>
      baseFilteredRows.filter((row) => repeatAnalysis.byRowId[row.id]?.isPrevMonthUnprocessed)
        .length,
    [baseFilteredRows, repeatAnalysis]
  );

  // Rows after optional repeat-only filter (used for follow-up status counts & display)
  const repeatFilteredRows = useMemo(() => {
    if (!repeatOnlyFilter) return baseFilteredRows;
    return baseFilteredRows.filter(
      (row) => repeatAnalysis.byRowId[row.id]?.isPrevMonthUnprocessed
    );
  }, [baseFilteredRows, repeatOnlyFilter, repeatAnalysis]);

  // Follow-up status counts computed over repeatFilteredRows
  const actionStatusCounts = useMemo(() => {
    let unsent = 0;
    let sent = 0;
    let resolved = 0;
    repeatFilteredRows.forEach((row) => {
      const rec = trackingMap[getPrivacyRowTrackingKey(row)];
      if (rec?.resolved) {
        resolved += 1;
      } else if (rec?.sent) {
        sent += 1;
      } else {
        unsent += 1;
      }
    });
    return {
      all: repeatFilteredRows.length,
      unsent,
      sent,
      resolved,
    };
  }, [repeatFilteredRows, trackingMap]);

  // Displayed table rows after applying follow-up status filter and chosen sort order
  const displayedRows = useMemo(() => {
    const filteredByStatus =
      actionStatusFilter === 'all'
        ? repeatFilteredRows
        : repeatFilteredRows.filter((row) => {
            const rec = trackingMap[getPrivacyRowTrackingKey(row)];
            if (actionStatusFilter === 'resolved') return Boolean(rec?.resolved);
            if (actionStatusFilter === 'sent') return Boolean(rec?.sent) && !rec?.resolved;
            return !rec?.sent && !rec?.resolved;
          });

    if (sortMode === 'repeat_first') {
      return [...filteredByStatus].sort((a, b) => {
        const ca = repeatAnalysis.byRowId[a.id]?.consecutiveMonths || 0;
        const cb = repeatAnalysis.byRowId[b.id]?.consecutiveMonths || 0;
        if (cb !== ca) return cb - ca;
        if (b.unprocessedCount !== a.unprocessedCount) {
          return b.unprocessedCount - a.unprocessedCount;
        }
        if (a.processRate !== b.processRate) {
          return a.processRate - b.processRate;
        }
        return getPrivacyDisplayTeacherName(a).localeCompare(
          getPrivacyDisplayTeacherName(b),
          'ko'
        );
      });
    }

    return filteredByStatus;
  }, [repeatFilteredRows, trackingMap, actionStatusFilter, sortMode, repeatAnalysis]);

  // Rows eligible for bulk notice copy (prefer rows with unprocessed files > 0)
  const bulkNoticeTargetRows = useMemo(
    () => displayedRows.filter((r) => r.unprocessedCount > 0),
    [displayedRows]
  );

  // Live preview sample for template editor (prefer a repeat teacher if available so preview shows repeat note)
  const previewSampleRow = useMemo(() => {
    const repeatSample = bulkNoticeTargetRows.find(
      (r) => repeatAnalysis.byRowId[r.id]?.isPrevMonthUnprocessed
    );
    return repeatSample || bulkNoticeTargetRows[0] || baseFilteredRows[0] || null;
  }, [bulkNoticeTargetRows, baseFilteredRows, repeatAnalysis]);

  const previewSampleName = previewSampleRow
    ? getPrivacyDisplayTeacherName(previewSampleRow)
    : '홍길동';

  const previewNoticeText = useMemo(
    () =>
      buildPrivacyTeacherNotice({
        template: noticeTemplate,
        month,
        name: previewSampleName,
        unprocessedCount: previewSampleRow?.unprocessedCount ?? 3,
        repeatInfo: previewSampleRow ? repeatAnalysis.byRowId[previewSampleRow.id] || null : null,
        includeRepeatNotice,
      }),
    [noticeTemplate, month, previewSampleName, previewSampleRow, repeatAnalysis, includeRepeatNotice]
  );

  const generatedReportText = useMemo(
    () =>
      buildPrivacyManagerReportText({
        month,
        allRows: matchedRows,
        filteredRows: baseFilteredRows,
        filter,
        hasPrevMonthData: repeatAnalysis.hasPrevMonthData,
        repeatInfoByRowId: repeatAnalysis.byRowId,
      }),
    [month, matchedRows, baseFilteredRows, filter, repeatAnalysis]
  );

  const effectiveReportText =
    customReportText !== null ? customReportText : generatedReportText;

  // Persist tracking updates locally, append audit log, and sync to GAS gracefully
  const persistTrackingUpdates = async (
    updates: Array<{
      row: PrivacyRecordRow;
      patch: Partial<
        Pick<
          PrivacyTrackingRecord,
          'sent' | 'sentAt' | 'resolved' | 'resolvedAt' | 'memo'
        >
      >;
    }>,
    auditMeta: {
      action: string;
      target: string;
      detail: string;
    }
  ) => {
    if (updates.length === 0) return;
    const nowTs = formatKstTimestampNow();
    const nextMap: Record<string, PrivacyTrackingRecord> = { ...trackingMap };

    const canonicalItems: Array<ReturnType<typeof toMonthlyPrivacyUpdateItem>> = [];

    updates.forEach(({ row, patch }) => {
      const key = getPrivacyRowTrackingKey(row);
      const prev = nextMap[key];
      const nextRec: PrivacyTrackingRecord = {
        key,
        month,
        cleanedName: getPrivacyDisplayTeacherName(row),
        computerName: row.computerName,
        ipAddress: row.ipAddress || row.matchedRosterIp || '',
        unprocessedCount: row.unprocessedCount,
        completionRate: Math.max(
          0,
          Math.min(100, Math.round((Number(row.processRate) || 0) * 10) / 10)
        ),
        matchStatus: row.matchKind || prev?.matchStatus || 'unmatched',
        sent: patch.sent !== undefined ? patch.sent : Boolean(prev?.sent),
        sentAt: patch.sentAt !== undefined ? patch.sentAt : prev?.sentAt || '',
        resolved:
          patch.resolved !== undefined ? patch.resolved : Boolean(prev?.resolved),
        resolvedAt:
          patch.resolvedAt !== undefined ? patch.resolvedAt : prev?.resolvedAt || '',
        memo: patch.memo !== undefined ? patch.memo : prev?.memo || '',
        updatedAt: nowTs,
      };
      nextMap[key] = nextRec;
      canonicalItems.push(toMonthlyPrivacyUpdateItem(nextRec, row));
    });

    setTrackingMap(nextMap);
    saveLocalPrivacyTracking(month, nextMap);
    onServerPrivacySynced?.(month, nextMap);

    const auditEntry: AuditLogRecord = {
      id: `PRIV-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowTs,
      actor: '정보실무사',
      category: '개인정보',
      action: auditMeta.action,
      target: auditMeta.target,
      detail: auditMeta.detail,
    };
    appendLocalAuditLogs([auditEntry]);
    onAuditLogAdded?.([auditEntry]);

    try {
      const res = await gasPost('updateMonthlyPrivacyRow', {
        month,
        items: canonicalItems,
        actor: '정보실무사',
        auditEntry,
      });
      if (res?.status === 'error' || res?.ok === false) {
        throw new Error(res?.message || res?.error || 'updateMonthlyPrivacyRow failed');
      }
      const allByMonth = extractAllPrivacyTrackingByMonthFromResponse(res) as Record<
        string,
        Record<string, PrivacyTrackingRecord>
      >;
      if (Object.keys(allByMonth).length > 0) {
        onServerPrivacySynced?.(month, nextMap, allByMonth);
      }
    } catch {
      // Fallback to legacy savePrivacyAction for older GAS deployments
      try {
        await gasPost('savePrivacyAction', {
          month,
          items: canonicalItems,
          actor: '정보실무사',
          auditEntry,
        });
      } catch {
        // Local persistence and audit log are already recorded safely.
      }
    }
  };

  const markRowsAsSent = async (rows: PrivacyRecordRow[], isBulk: boolean) => {
    if (rows.length === 0) return;
    const nowTs = formatKstTimestampNow();
    const namesPreview =
      rows.length <= 3
        ? rows.map((r) => getPrivacyDisplayTeacherName(r)).join(', ')
        : `${rows
            .slice(0, 3)
            .map((r) => getPrivacyDisplayTeacherName(r))
            .join(', ')} 외 ${rows.length - 3}명`;

    await persistTrackingUpdates(
      rows.map((row) => ({
        row,
        patch: { sent: true, sentAt: nowTs },
      })),
      {
        action: isBulk ? '개인정보 안내 일괄 발송 기록' : '개인정보 안내 발송 기록',
        target: isBulk
          ? `${rows.length}명 (${namesPreview})`
          : getPrivacyDisplayTeacherName(rows[0]),
        detail: isBulk
          ? `${formatKoreanMonthLabel(month)} 미처리 교원 ${rows.length}명 안내 발송 완료 기록`
          : `${formatKoreanMonthLabel(month)} 미처리 ${rows[0].unprocessedCount}건 안내 발송 완료 기록`,
      }
    );
  };

  const handleCopyRowNotice = async (row: PrivacyRecordRow) => {
    const displayName = getPrivacyDisplayTeacherName(row);
    const noticeText = buildPrivacyTeacherNotice({
      template: noticeTemplate,
      month,
      name: displayName,
      unprocessedCount: row.unprocessedCount,
      repeatInfo: repeatAnalysis.byRowId[row.id] || null,
      includeRepeatNotice,
    });
    const ok = await copyTextToClipboard(noticeText);
    if (!ok) {
      onNotify('클립보드 복사가 차단되었습니다. 브라우저 권한을 확인해 주세요.', 'error');
      return;
    }

    setCopiedRowId(row.id);
    setTimeout(() => {
      setCopiedRowId((prev) => (prev === row.id ? null : prev));
    }, 2000);

    const key = getPrivacyRowTrackingKey(row);
    const alreadySent = Boolean(trackingMap[key]?.sent);

    if (!alreadySent && autoRecordOnCopy) {
      await markRowsAsSent([row], false);
      onNotify(`${displayName} 선생님 안내문이 복사되고 발송 완료로 기록되었습니다.`);
      return;
    }

    onNotify('안내문이 복사되었습니다.');
    if (!alreadySent) {
      setPendingSendConfirm({ rows: [row], isBulk: false });
    }
  };

  const handleCopyBulkNotices = async () => {
    if (bulkNoticeTargetRows.length === 0) {
      onNotify('안내문을 복사할 미처리 대상 교원이 없습니다.', 'error');
      return;
    }

    const bulkText = buildPrivacyBulkNotices({
      template: noticeTemplate,
      month,
      rows: bulkNoticeTargetRows,
      repeatInfoByRowId: repeatAnalysis.byRowId,
      includeRepeatNotice,
    });
    const ok = await copyTextToClipboard(bulkText);
    if (!ok) {
      onNotify('클립보드 복사가 차단되었습니다. 브라우저 권한을 확인해 주세요.', 'error');
      return;
    }

    setCopiedBulkJustNow(true);
    setTimeout(() => setCopiedBulkJustNow(false), 2200);

    const unsentRows = bulkNoticeTargetRows.filter(
      (r) => !trackingMap[getPrivacyRowTrackingKey(r)]?.sent
    );

    if (unsentRows.length > 0 && autoRecordOnCopy) {
      await markRowsAsSent(unsentRows, true);
      onNotify(
        `대상 ${bulkNoticeTargetRows.length}명 안내문이 복사되고 미안내 ${unsentRows.length}명이 발송 완료로 기록되었습니다.`
      );
      return;
    }

    onNotify(`대상 ${bulkNoticeTargetRows.length}명의 안내문이 복사되었습니다.`);
    if (unsentRows.length > 0) {
      setPendingSendConfirm({ rows: unsentRows, isBulk: true });
    }
  };

  const handleConfirmPendingSend = async () => {
    if (!pendingSendConfirm) return;
    const { rows, isBulk } = pendingSendConfirm;
    setPendingSendConfirm(null);
    await markRowsAsSent(rows, isBulk);
    onNotify(
      isBulk
        ? `${rows.length}명 안내 발송 상태로 기록되었습니다.`
        : `${getPrivacyDisplayTeacherName(rows[0])} 선생님 안내 발송 상태로 기록되었습니다.`
    );
  };

  const handleToggleSent = async (row: PrivacyRecordRow) => {
    const displayName = getPrivacyDisplayTeacherName(row);
    const key = getPrivacyRowTrackingKey(row);
    const prevSent = Boolean(trackingMap[key]?.sent);
    const nextSent = !prevSent;
    const nowTs = formatKstTimestampNow();

    await persistTrackingUpdates(
      [
        {
          row,
          patch: {
            sent: nextSent,
            sentAt: nextSent ? nowTs : '',
          },
        },
      ],
      {
        action: nextSent ? '개인정보 안내 발송 기록' : '개인정보 안내 발송 해제',
        target: displayName,
        detail: nextSent
          ? `${formatKoreanMonthLabel(month)} 미처리 ${row.unprocessedCount}건 안내 발송 완료`
          : `${formatKoreanMonthLabel(month)} 안내 발송 완료 표시 해제`,
      }
    );

    onNotify(
      nextSent
        ? '안내 발송 상태로 기록되었습니다.'
        : `${displayName} 선생님 안내 발송 기록이 해제되었습니다.`
    );
  };

  const handleToggleResolved = async (row: PrivacyRecordRow) => {
    const displayName = getPrivacyDisplayTeacherName(row);
    const key = getPrivacyRowTrackingKey(row);
    const prevResolved = Boolean(trackingMap[key]?.resolved);
    const nextResolved = !prevResolved;
    const nowTs = formatKstTimestampNow();

    await persistTrackingUpdates(
      [
        {
          row,
          patch: {
            resolved: nextResolved,
            resolvedAt: nextResolved ? nowTs : '',
          },
        },
      ],
      {
        action: nextResolved ? '개인정보 조치 완료 기록' : '개인정보 조치 완료 해제',
        target: displayName,
        detail: nextResolved
          ? `${formatKoreanMonthLabel(month)} 미처리 ${row.unprocessedCount}건 조치 완료 확인`
          : `${formatKoreanMonthLabel(month)} 조치 완료 상태 해제`,
      }
    );

    onNotify(
      nextResolved
        ? `${displayName} 선생님 처리 완료 상태로 기록되었습니다.`
        : `${displayName} 선생님 처리 완료 상태가 해제되었습니다.`
    );
  };

  const handleStartMemoEdit = (row: PrivacyRecordRow) => {
    const key = getPrivacyRowTrackingKey(row);
    setEditingMemoKey(key);
    setMemoDraft(trackingMap[key]?.memo || '');
  };

  const handleSaveMemo = async (row: PrivacyRecordRow) => {
    const displayName = getPrivacyDisplayTeacherName(row);
    const key = getPrivacyRowTrackingKey(row);
    const trimmed = memoDraft.trim();
    const prevMemo = (trackingMap[key]?.memo || '').trim();
    setEditingMemoKey(null);
    if (trimmed === prevMemo) return;

    await persistTrackingUpdates(
      [{ row, patch: { memo: trimmed } }],
      {
        action: '개인정보 조치 메모 저장',
        target: displayName,
        detail: trimmed
          ? `${formatKoreanMonthLabel(month)} 메모: ${trimmed}`
          : `${formatKoreanMonthLabel(month)} 메모 삭제`,
      }
    );
    onNotify(
      trimmed
        ? `${displayName} 선생님 메모가 저장되었습니다.`
        : `${displayName} 선생님 메모가 삭제되었습니다.`
    );
  };

  const handleTemplateChange = (val: string) => {
    setNoticeTemplate(val);
    savePrivacyNoticeTemplate(val);
  };

  const handleResetTemplate = () => {
    setNoticeTemplate(DEFAULT_PRIVACY_NOTICE_TEMPLATE);
    savePrivacyNoticeTemplate(DEFAULT_PRIVACY_NOTICE_TEMPLATE);
    onNotify('안내문 기본 템플릿으로 복원했습니다.');
  };

  const handleToggleAutoRecord = (checked: boolean) => {
    setAutoRecordOnCopy(checked);
    savePrivacyAutoRecordPref(checked);
  };

  const handleToggleRepeatNotice = (checked: boolean) => {
    setIncludeRepeatNotice(checked);
    savePrivacyRepeatNoticePref(checked);
  };

  const handleProcessFile = async (
    file: File,
    targetMonth: string = month,
    options?: { switchMonth?: boolean }
  ) => {
    const shouldSwitchMonth = Boolean(options?.switchMonth && targetMonth !== month);
    setParsing(true);
    setParseError('');
    setCustomReportText(null);
    userClearedMonthRef.current = null;
    try {
      const result = await parsePrivacyReportFile(file, {
        teachers,
        allTeachers,
        masterTeachers,
      });
      saveCachedPrivacyParseResult(targetMonth, result);

      const nowTs = formatKstTimestampNow();
      const targetRows = result.rows.filter(
        (r) => r.unprocessedCount > 0 || r.processRate < 100
      );
      const unprocCount = result.rows.filter((r) => r.unprocessedCount > 0).length;

      // Load existing tracking records for targetMonth so follow-up statuses stay scoped to targetMonth
      const existingTargetTracking = mergePrivacyTrackingMaps(
        serverAllMonthsTrackingMap?.[targetMonth] ||
          (targetMonth === month ? serverTrackingMap : undefined) ||
          {},
        loadLocalPrivacyTracking(targetMonth)
      );

      // Sync extracted targets into local tracking map (preserving existing follow-up statuses for targetMonth)
      const nextTrackingMap: Record<string, PrivacyTrackingRecord> = {};
      targetRows.forEach((row) => {
        const key = getPrivacyRowTrackingKey(row);
        const prev = existingTargetTracking[key];
        nextTrackingMap[key] = {
          key,
          month: targetMonth,
          cleanedName: getPrivacyDisplayTeacherName(row),
          computerName: row.computerName,
          ipAddress: row.ipAddress || row.matchedRosterIp || '',
          unprocessedCount: row.unprocessedCount,
          completionRate: Math.max(
            0,
            Math.min(100, Math.round((Number(row.processRate) || 0) * 10) / 10)
          ),
          matchStatus: row.matchKind || 'unmatched',
          sent: Boolean(prev?.sent),
          sentAt: prev?.sentAt || '',
          resolved: Boolean(prev?.resolved),
          resolvedAt: prev?.resolvedAt || '',
          memo: prev?.memo || '',
          updatedAt: prev?.updatedAt || nowTs,
        };
      });

      saveLocalPrivacyTracking(targetMonth, nextTrackingMap);
      if (!shouldSwitchMonth) {
        setParseResult(result);
        setTrackingMap(nextTrackingMap);
        setFilter('unprocessed_gt0');
        setMatchFilter('all');
        setActionStatusFilter('all');
        setRepeatOnlyFilter(false);
        setSearchQuery('');
      }
      onServerPrivacySynced?.(targetMonth, nextTrackingMap);

      const sheetRows = toMonthlyPrivacySheetRows(targetMonth, result.rows, nextTrackingMap);
      const auditEntry: AuditLogRecord = {
        id: `PRIV-UPLOAD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowTs,
        actor: '정보실무사',
        category: '개인정보',
        action: '월말 개인정보 미처리 목록 저장',
        target: `${targetMonth} Monthly_Privacy`,
        detail: `${file.name} 업로드 — 전체 ${result.totalRowsParsed}대 중 미처리 ${unprocCount}명 추출 및 저장`,
      };
      appendLocalAuditLogs([auditEntry]);
      onAuditLogAdded?.([auditEntry]);

      let sheetSynced = false;
      let finalTrackingMap = nextTrackingMap;
      try {
        const res = await gasPost('saveMonthlyPrivacy', {
          month: targetMonth,
          rows: sheetRows,
          preserveFollowUp: true,
          fileName: file.name,
          actor: '정보실무사',
          auditEntry,
        });
        if (res && res.status !== 'error' && res.ok !== false) {
          sheetSynced = true;
          const allByMonth = extractAllPrivacyTrackingByMonthFromResponse(res) as Record<
            string,
            Record<string, PrivacyTrackingRecord>
          >;
          const mergedFromSheet = mergePrivacyTrackingMaps(
            allByMonth[targetMonth] ||
              (extractPrivacyTrackingFromResponse(res, targetMonth) as Record<
                string,
                PrivacyTrackingRecord
              >),
            nextTrackingMap
          );
          finalTrackingMap = mergedFromSheet;
          saveLocalPrivacyTracking(targetMonth, mergedFromSheet);
          onServerPrivacySynced?.(
            targetMonth,
            mergedFromSheet,
            Object.keys(allByMonth).length > 0 ? allByMonth : undefined
          );
        }
      } catch {
        sheetSynced = false;
      }

      setParseResult(result);
      setTrackingMap(finalTrackingMap);
      setFilter('unprocessed_gt0');
      setMatchFilter('all');
      setActionStatusFilter('all');
      setRepeatOnlyFilter(false);
      setSearchQuery('');

      if (shouldSwitchMonth) {
        onChangeMonth?.(targetMonth);
      }

      const monthPrefix = shouldSwitchMonth ? `기준 월을 ${targetMonth}으로 변경 후 ` : '';
      onNotify(
        sheetSynced
          ? `${monthPrefix}${file.name} 분석 완료 — 전체 ${result.totalRowsParsed}대 중 미처리 ${unprocCount}명 (Monthly_Privacy 시트 저장 완료)`
          : `${monthPrefix}${file.name} 분석 완료 — 전체 ${result.totalRowsParsed}대 중 미처리 ${unprocCount}명 추출 (시트 동기화는 Code.gs 배포 후 반영)`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : '파일을 분석하지 못했습니다. 엑셀(.xlsx) 또는 CSV 형식을 확인해 주세요.';
      setParseError(msg);
      onNotify(msg, 'error');
    } finally {
      setParsing(false);
    }
  };

  const handleIncomingFile = (file: File) => {
    const detected = detectMonthFromFilename(file.name, month);
    if (detected && detected.detectedMonth !== month) {
      setPendingMonthSwitch({
        file,
        detectedMonth: detected.detectedMonth,
        detectedLabel: detected.koreanLabel,
      });
      return;
    }
    handleProcessFile(file, month);
  };

  const handleConfirmMonthSwitchUpload = () => {
    if (!pendingMonthSwitch) return;
    const { file, detectedMonth } = pendingMonthSwitch;
    setPendingMonthSwitch(null);
    handleProcessFile(file, detectedMonth, { switchMonth: true });
  };

  const handleKeepCurrentMonthUpload = () => {
    if (!pendingMonthSwitch) return;
    const { file } = pendingMonthSwitch;
    setPendingMonthSwitch(null);
    handleProcessFile(file, month, { switchMonth: false });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleIncomingFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleIncomingFile(file);
    }
  };

  const deleteTargetCount = useMemo(() => {
    const trackedCount = Object.keys(trackingMap).length;
    if (trackedCount > 0) return trackedCount;
    if (counts.unprocessedGt0Count > 0) return counts.unprocessedGt0Count;
    return matchedRows.length;
  }, [trackingMap, counts.unprocessedGt0Count, matchedRows.length]);

  const handleConfirmResetMonth = async () => {
    if (resettingMonth) return;
    setResettingMonth(true);
    const nowTs = formatKstTimestampNow();
    const deletedCount = deleteTargetCount;
    const auditEntry: AuditLogRecord = {
      id: `PRIV-RESET-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowTs,
      actor: '정보실무사',
      category: '개인정보',
      action: '월말개인정보초기화',
      target: month,
      detail: `${deletedCount}건 삭제`,
    };

    let sheetCleared = false;
    let remainingAllByMonth:
      | Record<string, Record<string, PrivacyTrackingRecord>>
      | undefined;

    try {
      const res = await gasPost('deleteMonthlyPrivacyMonth', {
        month,
        deletedCount,
        actor: '정보실무사',
        auditEntry,
      });
      if (res && res.status !== 'error' && res.ok !== false) {
        sheetCleared = true;
        remainingAllByMonth = extractAllPrivacyTrackingByMonthFromResponse(res) as Record<
          string,
          Record<string, PrivacyTrackingRecord>
        >;
      } else {
        throw new Error(res?.message || res?.error || 'deleteMonthlyPrivacyMonth failed');
      }
    } catch {
      // Fallback for GAS deployments that already have saveMonthlyPrivacy (replaces target month with [])
      try {
        const fallbackRes = await gasPost('saveMonthlyPrivacy', {
          month,
          rows: [],
          preserveFollowUp: false,
          actor: '정보실무사',
          auditEntry,
        });
        if (fallbackRes && fallbackRes.status !== 'error' && fallbackRes.ok !== false) {
          sheetCleared = true;
          remainingAllByMonth = extractAllPrivacyTrackingByMonthFromResponse(
            fallbackRes
          ) as Record<string, Record<string, PrivacyTrackingRecord>>;
        }
      } catch {
        sheetCleared = false;
      }
    }

    // Always clear browser localStorage cache & tracking for the selected month only
    userClearedMonthRef.current = month;
    clearCachedPrivacyParseResult(month);
    clearLocalPrivacyTracking(month);
    setParseResult(null);
    setTrackingMap({});
    setParseError('');
    setCustomReportText(null);
    setSearchQuery('');
    setFilter('unprocessed_gt0');
    setMatchFilter('all');
    setActionStatusFilter('all');
    setRepeatOnlyFilter(false);
    setEditingMemoKey(null);
    setPendingSendConfirm(null);
    setResetConfirmOpen(false);
    setResettingMonth(false);

    appendLocalAuditLogs([auditEntry]);
    onAuditLogAdded?.([auditEntry]);
    onServerPrivacySynced?.(month, {}, remainingAllByMonth);

    onNotify(
      sheetCleared
        ? `${month} 개인정보 미처리 데이터(${deletedCount}건)가 시트와 로컬에서 모두 삭제되었습니다.`
        : `${month} 개인정보 미처리 데이터(${deletedCount}건)가 로컬에서 초기화되었습니다. (시트 삭제는 Code.gs 배포 후 반영)`
    );
  };

  const handleCopyManagerReport = async () => {
    if (!parseResult) {
      onNotify('먼저 개인정보 보관 건수(.xlsx / .csv) 파일을 업로드해 주세요.', 'error');
      return;
    }
    const ok = await copyTextToClipboard(effectiveReportText);
    if (ok) {
      setCopiedJustNow(true);
      setTimeout(() => setCopiedJustNow(false), 2200);
      onNotify(
        `정보부부장 보고용 문구(${formatKoreanMonthLabel(month)} · ${baseFilteredRows.length}명)를 복사했습니다.`
      );
    } else {
      onNotify(
        '자동 복사가 차단되었습니다. 아래 보고용 문구 입력창에서 직접 복사해 주세요.',
        'error'
      );
    }
  };

  const filterButtons: Array<{
    key: PrivacyFilterKey;
    label: string;
    count: number;
  }> = [
    {
      key: 'unprocessed_gt0',
      label: '미처리 1건 이상 전체',
      count: counts.unprocessedGt0Count,
    },
    {
      key: 'rate_lt100',
      label: '처리율 100% 미만',
      count: counts.rateLt100Count,
    },
    {
      key: 'unprocessed_ge5',
      label: '미처리 5건 이상',
      count: counts.unprocessedGe5Count,
    },
    {
      key: 'all',
      label: '전체 PC 보기',
      count: counts.totalPcs,
    },
  ];

  const actionStatusButtons: Array<{
    key: ActionStatusFilter;
    label: string;
    count: number;
    accentClass: string;
  }> = [
    {
      key: 'all',
      label: '전체',
      count: actionStatusCounts.all,
      accentClass: 'text-slate-800',
    },
    {
      key: 'unsent',
      label: '미안내',
      count: actionStatusCounts.unsent,
      accentClass: 'text-rose-600',
    },
    {
      key: 'sent',
      label: '안내 완료',
      count: actionStatusCounts.sent,
      accentClass: 'text-[#2563EB]',
    },
    {
      key: 'resolved',
      label: '조치 완료',
      count: actionStatusCounts.resolved,
      accentClass: 'text-emerald-600',
    },
  ];

  const totalRosterCount = Math.max(teachers.length, masterTeachers.length);

  return (
    <div className="space-y-6">
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* 1. File Upload & Column Detection Panel */}
      <section className="rounded-2xl border border-indigo-200/80 bg-white shadow-xs overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 px-5 sm:px-6 py-4 sm:py-5 border-b border-slate-200">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200/80 shrink-0 mt-0.5">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-[17px] font-extrabold text-slate-900 tracking-tight">
                월말 개인정보 미처리 점검 ({formatKoreanMonthLabel(month)})
              </h2>
              <p className="mt-0.5 text-[13px] font-medium text-slate-600 num-tabular">
                개인정보 보관 건수 파일(.xlsx / .csv)을 올리면 미처리 PC만 추출해 교원명 자동 정제, 마스터 대조(기준 {totalRosterCount}명), 안내 발송 관리 및 부장 보고용 문구를 생성합니다.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={downloadPrivacySampleCsv}
              className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4 text-slate-600" />
              <span>샘플 CSV 다운로드</span>
            </button>

            {parseResult && (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs sm:text-sm font-bold text-indigo-700 hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>다른 파일 올리기</span>
                </button>
                <button
                  type="button"
                  onClick={() => setResetConfirmOpen(true)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-rose-300 bg-rose-50/70 px-3.5 py-2 text-xs sm:text-sm font-bold text-rose-700 hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title={`${month} 월 데이터 초기화`}
                  aria-label={`${month} 월 데이터 초기화`}
                >
                  <Trash2 className="w-4 h-4" />
                  <span>현재 월 초기화</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Upload Dropzone (before upload) OR Loaded File Meta Bar */}
        {!parseResult ? (
          <div className="p-5 sm:p-6 space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-all cursor-pointer ${
                isDragging
                  ? 'border-[#2563EB] bg-blue-50/80'
                  : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/35'
              }`}
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white border border-slate-200 text-indigo-600 shadow-2xs">
                <Upload className="w-6 h-6" />
              </div>
              <div className="mt-3.5 text-base font-extrabold text-slate-900">
                {parsing
                  ? '파일을 분석하고 있습니다...'
                  : '개인정보 보관 건수 엑셀(.xlsx) 또는 CSV 파일을 끌어다 놓거나 클릭하세요'}
              </div>
              <p className="mt-1.5 text-sm font-medium text-slate-600">
                UTF-8 · EUC-KR 한글 CSV 및 Excel(.xlsx / .xls) 자동 인식 · 브라우저 내에서 안전하게 처리됩니다.
              </p>
              <div className="mt-4 inline-flex items-center gap-2 min-h-[42px] rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4F46E5] px-5 py-2 text-sm font-bold text-white shadow-sm">
                <FileSpreadsheet className="w-4 h-4" />
                <span>파일 선택하기 (.xlsx / .csv)</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-600 px-1">
              <span>자동 정제 규칙: 앞부분 ‘AI-’ 제거 · 끝부분 ‘선생님 / T-LT / T-DT / O-DT / T / LT / DT / AT’ 접미사 정리</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>자동 추출 기본값: 미처리 파일 개수 &gt; 0 (내림차순 정렬)</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 px-5 sm:px-6 py-3.5 text-xs sm:text-[13px] font-semibold text-slate-700 num-tabular">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-extrabold text-slate-900">{parseResult.fileName}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>시트: {parseResult.sheetName}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>총 {parseResult.totalRowsParsed}행 분석 (헤더 {parseResult.headerRowNumber}행)</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
              <span>컴퓨터열: {parseResult.detectedColumns.computerName}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>미처리열: {parseResult.detectedColumns.unprocessedCount}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>처리율열: {parseResult.detectedColumns.processRate}</span>
            </div>
          </div>
        )}

        {parseError && (
          <div className="mx-5 sm:mx-6 mb-5 flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-900">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{parseError}</span>
          </div>
        )}
      </section>

      {/* 2. KPI Summary Strip + Table + Manager Report (Shown after upload) */}
      {parseResult && (
        <>
          {/* KPI Summary Strip */}
          <section
            aria-label="개인정보 미처리 핵심 요약"
            className="rounded-2xl border border-indigo-200/80 bg-white shadow-xs overflow-hidden"
          >
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
              <div className="p-5 sm:p-6">
                <div className="text-sm font-bold text-slate-700">전체 분석 PC</div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      counts.totalPcs === 0 ? 'text-[#334155]' : 'text-slate-900'
                    }`}
                  >
                    {counts.totalPcs}
                  </span>
                  <span className="text-sm font-bold text-slate-600">대</span>
                </div>
                <p className="mt-2 text-[13px] font-medium text-slate-600 num-tabular">
                  처리 완료 {counts.completedPcs}대 (미처리 0건)
                </p>
              </div>

              <div className="p-5 sm:p-6 bg-rose-50/40">
                <div className="text-sm font-bold text-rose-950">미처리 발생 대상</div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      counts.unprocessedGt0Count === 0
                        ? 'text-[#334155]'
                        : 'text-rose-600'
                    }`}
                  >
                    {counts.unprocessedGt0Count}
                  </span>
                  <span className="text-sm font-bold text-rose-900">명</span>
                </div>
                <p className="mt-2 text-[13px] font-semibold text-rose-900/80 num-tabular">
                  미처리 파일 총 {counts.totalUnprocessedFiles}건
                  {repeatAnalysis.hasPrevMonthData && totalRepeatCount > 0 && (
                    <span className="ml-1.5 text-amber-800">
                      · 전월 연속 {totalRepeatCount}명
                    </span>
                  )}
                </p>
              </div>

              <div className="p-5 sm:p-6">
                <div className="text-sm font-bold text-slate-700">마스터 명단 대조</div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      counts.matchedUnprocessed === 0
                        ? 'text-[#334155]'
                        : 'text-[#2563EB]'
                    }`}
                  >
                    {counts.matchedUnprocessed}
                  </span>
                  <span className="num-tabular text-base font-bold text-slate-500">
                    / {counts.unprocessedGt0Count}명 일치
                  </span>
                </div>
                <p className="mt-2 text-[13px] font-medium text-slate-600 num-tabular">
                  미등록 확인필요{' '}
                  <strong
                    className={
                      counts.unmatchedUnprocessed === 0
                        ? 'text-[#334155]'
                        : 'text-amber-700'
                    }
                  >
                    {counts.unmatchedUnprocessed}명
                  </strong>
                </p>
              </div>

              <div className="p-5 sm:p-6 bg-blue-50/40">
                <div className="text-sm font-bold text-blue-950">전원 완료율</div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      counts.completedPct === 0
                        ? 'text-[#334155]'
                        : counts.completedPct >= 100
                          ? 'text-emerald-600'
                          : 'text-[#2563EB]'
                    }`}
                  >
                    {counts.completedPct.toFixed(1)}
                  </span>
                  <span className="text-sm font-bold text-blue-900">%</span>
                </div>
                <p className="mt-2 text-[13px] font-semibold text-blue-900/80 num-tabular">
                  처리율 100% 미만 {counts.rateLt100Count}대
                </p>
              </div>
            </div>
          </section>

          {/* 3. Unprocessed Extraction Table + Notice & Follow-Up Controls */}
          <section className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 num-tabular">
                    개인정보 미처리 대상 목록 ({displayedRows.length}명)
                  </h3>
                  <p className="text-xs sm:text-[13px] font-medium text-slate-600 mt-0.5">
                    미처리 파일 개수 내림차순으로 정렬되며, 교원별 안내문 복사·발송 완료·조치 완료 이력을 함께 관리합니다.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowTemplateEditor((v) => !v)}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showTemplateEditor
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>안내문 템플릿</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyBulkNotices}
                  disabled={bulkNoticeTargetRows.length === 0}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs sm:text-sm font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedBulkJustNow ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span className="num-tabular">
                    {copiedBulkJustNow
                      ? '일괄 복사 완료!'
                      : `안내문 일괄 복사 (${bulkNoticeTargetRows.length}명)`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyManagerReport}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4F46E5] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:from-[#1D4ED8] hover:to-[#4338CA] shadow-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedJustNow ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <ClipboardCopy className="w-4 h-4" />
                  )}
                  <span>{copiedJustNow ? '복사 완료!' : '보고용 문구 복사'}</span>
                </button>
              </div>
            </div>

            {/* Collapsible Notice Template Editor */}
            {showTemplateEditor && (
              <div className="px-5 sm:px-6 py-4 border-b border-indigo-200/80 bg-indigo-50/35 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-extrabold text-slate-900">
                      교원 발송용 안내문 템플릿 편집
                    </div>
                    <p className="text-xs font-medium text-slate-600 mt-0.5">
                      치환 변수:{' '}
                      <code className="rounded bg-white px-1.5 py-0.5 text-[11px] font-bold text-indigo-700 border border-indigo-200">
                        {'{성명}'}
                      </code>{' '}
                      <code className="rounded bg-white px-1.5 py-0.5 text-[11px] font-bold text-indigo-700 border border-indigo-200">
                        {'{건수}'}
                      </code>{' '}
                      <code className="rounded bg-white px-1.5 py-0.5 text-[11px] font-bold text-indigo-700 border border-indigo-200">
                        {'{YYYY년 MM월}'}
                      </code>{' '}
                      <code className="rounded bg-white px-1.5 py-0.5 text-[11px] font-bold text-amber-700 border border-amber-200">
                        {'{연속안내}'}
                      </code>{' '}
                      (수정 내용은 자동 저장됩니다)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-2 min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-bold text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeRepeatNotice}
                        onChange={(e) => handleToggleRepeatNotice(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 accent-amber-600"
                      />
                      <span>연속 미처리 안내 포함</span>
                    </label>
                    <label className="inline-flex items-center gap-2 min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-bold text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={autoRecordOnCopy}
                        onChange={(e) => handleToggleAutoRecord(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 accent-[#2563EB]"
                      />
                      <span>복사 시 발송 완료 자동 기록</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleResetTemplate}
                      className="inline-flex items-center gap-1 min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>기본값 복원</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="privacy-notice-template"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      안내문 템플릿
                    </label>
                    <textarea
                      id="privacy-notice-template"
                      value={noticeTemplate}
                      onChange={(e) => handleTemplateChange(e.target.value)}
                      rows={4}
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-900 focus:border-[#2563EB] focus:outline-none resize-y"
                    />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-700 mb-1.5 num-tabular">
                      실제 적용 미리보기 ({previewSampleName} 선생님 ·{' '}
                      {previewSampleRow?.unprocessedCount ?? 3}건 기준)
                    </div>
                    <div className="min-h-[104px] rounded-xl border border-indigo-200/80 bg-white/90 p-3 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                      {previewNoticeText}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Primary File Filter & Search Bar */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-b border-slate-200 bg-slate-50/50">
              <div className="flex flex-wrap items-center gap-2.5">
                <div
                  className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80"
                  role="group"
                  aria-label="개인정보 미처리 필터"
                >
                  {filterButtons.map((btn) => {
                    const active = filter === btn.key;
                    return (
                      <button
                        key={btn.key}
                        type="button"
                        onClick={() => {
                          setFilter(btn.key);
                          setCustomReportText(null);
                        }}
                        className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg text-[13px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span>{btn.label}</span>
                        <span
                          className={`num-tabular text-xs font-extrabold ${
                            btn.count === 0
                              ? 'text-[#334155]'
                              : active && btn.key !== 'all'
                                ? 'text-rose-600'
                                : 'text-slate-700'
                          }`}
                        >
                          {btn.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <select
                  value={matchFilter}
                  onChange={(e) => {
                    setMatchFilter(e.target.value as 'all' | 'matched' | 'unmatched');
                    setCustomReportText(null);
                  }}
                  aria-label="마스터 대조 필터"
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[13px] font-bold text-slate-800 focus:border-[#2563EB] focus:outline-none cursor-pointer"
                >
                  <option value="all">마스터 대조: 전체</option>
                  <option value="matched">기존 명단 일치만</option>
                  <option value="unmatched">미등록 확인필요만</option>
                </select>

                <button
                  type="button"
                  onClick={() => setRepeatOnlyFilter((v) => !v)}
                  disabled={!repeatAnalysis.hasPrevMonthData && !repeatOnlyFilter}
                  title={
                    repeatAnalysis.hasPrevMonthData
                      ? `전월(${repeatAnalysis.prevMonthKey})에도 미처리였던 교원만 필터링합니다.`
                      : `전월(${repeatAnalysis.prevMonthKey}) 저장된 점검 이력이 없어 대조 대상이 없습니다.`
                  }
                  className={`inline-flex items-center gap-1.5 min-h-[38px] rounded-xl border px-3 py-1.5 text-[13px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    repeatOnlyFilter
                      ? 'border-amber-400 bg-amber-100 text-amber-900 shadow-2xs'
                      : 'border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100/80'
                  }`}
                >
                  <History className="w-3.5 h-3.5 shrink-0" />
                  <span className="num-tabular">
                    전월 미처리자만 보기 ({filteredRepeatCount}명)
                  </span>
                </button>

                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as PrivacySortMode)}
                  aria-label="목록 정렬 기준"
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[13px] font-bold text-slate-800 focus:border-[#2563EB] focus:outline-none cursor-pointer"
                >
                  <option value="count_desc">정렬: 미처리 건수순</option>
                  <option value="repeat_first">정렬: 전월/연속 미처리 우선</option>
                </select>
              </div>

              <div className="relative w-full xl:w-64 shrink-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="교원명 · 컴퓨터명 · IP 검색"
                  aria-label="개인정보 미처리 대상 검색"
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white pl-9 pr-9 py-1.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="검색어 지우기"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Follow-up Status Filter Strip (전체 / 미안내 / 안내 완료 / 조치 완료) */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 px-5 sm:px-6 py-3 border-b border-slate-200 bg-white">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold text-slate-500 mr-1">
                  안내·조치 상태
                </span>
                <div
                  className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80"
                  role="group"
                  aria-label="안내 및 조치 상태 필터"
                >
                  {actionStatusButtons.map((btn) => {
                    const active = actionStatusFilter === btn.key;
                    return (
                      <button
                        key={btn.key}
                        type="button"
                        onClick={() => setActionStatusFilter(btn.key)}
                        className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span>{btn.label}</span>
                        <span
                          className={`num-tabular text-xs font-extrabold ${
                            btn.count === 0 ? 'text-slate-400' : btn.accentClass
                          }`}
                        >
                          {btn.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeRepeatNotice}
                    onChange={(e) => handleToggleRepeatNotice(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 accent-amber-600"
                  />
                  <span>연속 미처리 안내 포함</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoRecordOnCopy}
                    onChange={(e) => handleToggleAutoRecord(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 accent-[#2563EB]"
                  />
                  <span>복사 시 발송 완료 자동 기록</span>
                </label>

                <button
                  type="button"
                  onClick={() => setResetConfirmOpen(true)}
                  className="inline-flex items-center gap-1.5 min-h-[34px] rounded-xl border border-rose-300 bg-white px-3 py-1 text-xs font-bold text-rose-700 hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>초기화</span>
                </button>
              </div>
            </div>

            {/* Table Body or Empty State */}
            {displayedRows.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-3">
                {counts.unprocessedGt0Count === 0 &&
                filter === 'unprocessed_gt0' &&
                actionStatusFilter === 'all' &&
                !repeatOnlyFilter ? (
                  <>
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div className="text-[15px] font-extrabold text-slate-900">
                      미처리 파일이 0건입니다 — 전 교원 처리 완료!
                    </div>
                    <p className="text-sm font-medium text-slate-600">
                      업로드한 전체 {counts.totalPcs}대 PC 모두 미처리 파일이 없습니다. 아래 보고용 문구를 그대로 복사해 보고하실 수 있습니다.
                    </p>
                  </>
                ) : repeatOnlyFilter && baseFilteredRows.length > 0 ? (
                  <>
                    <div className="text-[15px] font-extrabold text-slate-900">
                      전월({repeatAnalysis.prevMonthKey}) 연속 미처리 대상이 없습니다
                    </div>
                    <p className="text-sm font-medium text-slate-600">
                      ‘전월 미처리자만 보기’ 필터를 해제하면 현재 추출된 {baseFilteredRows.length}명을 모두 확인할 수 있습니다.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setRepeatOnlyFilter(false);
                        setActionStatusFilter('all');
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      전체 대상 보기 ({baseFilteredRows.length}명)
                    </button>
                  </>
                ) : actionStatusFilter !== 'all' && repeatFilteredRows.length > 0 ? (
                  <>
                    <div className="text-[15px] font-extrabold text-slate-900">
                      선택한 안내·조치 상태에 해당하는 교원이 없습니다
                    </div>
                    <p className="text-sm font-medium text-slate-600">
                      상태 필터를 ‘전체’로 전환하면 현재 추출된 {repeatFilteredRows.length}명을 모두 확인할 수 있습니다.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActionStatusFilter('all')}
                      className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      전체 상태 보기 ({repeatFilteredRows.length}명)
                    </button>
                  </>
                ) : (
                  <>
                    <div className="text-[15px] font-extrabold text-slate-900">
                      현재 필터 조건에 해당하는 항목이 없습니다
                    </div>
                    <p className="text-sm font-medium text-slate-600">
                      기준({getPrivacyFilterLabel(filter)})을 변경하거나 검색어를 지워 전체 목록을 확인해 보세요.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setFilter('all');
                        setMatchFilter('all');
                        setActionStatusFilter('all');
                        setRepeatOnlyFilter(false);
                        setSearchQuery('');
                        setCustomReportText(null);
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      전체 PC 보기 ({counts.totalPcs}대)
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead className="bg-[#F1F5F9] border-b-2 border-slate-200 text-xs font-bold text-[#1E293B]">
                    <tr>
                      <th className="px-3 py-3 w-[56px] text-center whitespace-nowrap">순위</th>
                      <th className="px-3 py-3 w-[155px] whitespace-nowrap">교원명</th>
                      <th className="px-3 py-3 w-[140px] whitespace-nowrap">IP 주소</th>
                      <th className="pl-3 pr-7 py-3 text-right w-[104px] whitespace-nowrap">미처리</th>
                      <th className="pl-6 pr-4 py-3 w-[156px] whitespace-nowrap">처리율</th>
                      <th className="px-3.5 py-3 w-[124px] whitespace-nowrap">명단 대조</th>
                      <th className="px-3.5 py-3 min-w-[205px] whitespace-nowrap">안내 발송 · 조치 현황</th>
                      <th className="px-3.5 py-3 text-right w-[114px] whitespace-nowrap">안내문</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/75 text-sm">
                    {displayedRows.map((row, idx) => {
                      const rank = idx + 1;
                      const badge = MATCH_BADGE_MAP[row.matchKind];
                      const displayName = getPrivacyDisplayTeacherName(row);
                      const displayIp = row.ipAddress || row.matchedRosterIp || '-';
                      const ipFromRoster = !row.ipAddress && Boolean(row.matchedRosterIp);

                      const trackKey = getPrivacyRowTrackingKey(row);
                      const track = trackingMap[trackKey];
                      const isSent = Boolean(track?.sent);
                      const isResolved = Boolean(track?.resolved);
                      const isEditingMemo = editingMemoKey === trackKey;
                      const isRowCopied = copiedRowId === row.id;
                      const repeatInfo = repeatAnalysis.byRowId[row.id];
                      const isRepeat = Boolean(repeatInfo?.isPrevMonthUnprocessed);
                      const isRepeat3Plus =
                        isRepeat && (repeatInfo?.consecutiveMonths || 0) >= 3;

                      return (
                        <tr
                          key={row.id}
                          className={`min-h-[56px] transition-colors ${
                            isResolved
                              ? 'bg-emerald-50/35 hover:bg-emerald-50/60'
                              : isRepeat3Plus
                                ? 'bg-rose-50/30 hover:bg-rose-50/55'
                                : isRepeat
                                  ? 'bg-amber-50/25 hover:bg-amber-50/55'
                                  : 'odd:bg-white even:bg-slate-50/60 hover:bg-blue-50/45'
                          }`}
                        >
                          <td className="px-3 py-3 text-center whitespace-nowrap">
                            <span
                              className={`num-tabular text-sm font-extrabold ${
                                row.unprocessedCount > 0 && rank <= 3 && !isResolved
                                  ? 'text-rose-600'
                                  : 'text-[#334155]'
                              }`}
                            >
                              {rank}
                            </span>
                          </td>

                          <td className="px-3 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`text-[14px] font-extrabold whitespace-nowrap ${
                                  isResolved
                                    ? 'text-emerald-900'
                                    : 'text-slate-900'
                                }`}
                              >
                                {displayName}
                              </span>
                              {isRepeat && repeatInfo && (
                                <span
                                  title={formatPrivacyRepeatTooltip(repeatInfo)}
                                  className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold cursor-help whitespace-nowrap num-tabular ${
                                    isRepeat3Plus
                                      ? 'border-rose-200 bg-rose-100 text-rose-700'
                                      : 'border-amber-200 bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {isRepeat3Plus
                                    ? `${repeatInfo.consecutiveMonths}개월 연속 미처리`
                                    : '전월 미처리'}
                                </span>
                              )}
                              {isResolved && (
                                <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700 whitespace-nowrap">
                                  처리 완료
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            <span
                              title={ipFromRoster ? '마스터 명단 IP로 보완됨' : undefined}
                              className="num-tabular text-[13px] font-semibold text-slate-700"
                            >
                              {displayIp}
                            </span>
                          </td>

                          <td className="pl-3 pr-7 py-3 text-right whitespace-nowrap num-tabular">
                            <div
                              className={`text-[15px] font-extrabold ${
                                row.unprocessedCount === 0
                                  ? 'text-[#334155]'
                                  : isResolved
                                    ? 'text-emerald-700 line-through decoration-emerald-400'
                                    : row.unprocessedCount >= 5
                                      ? 'text-rose-700'
                                      : 'text-rose-600'
                              }`}
                            >
                              {row.unprocessedCount}건
                            </div>
                            {row.totalFileCount !== null && (
                              <div className="text-[11px] font-semibold text-slate-500">
                                전체 {row.totalFileCount}건
                              </div>
                            )}
                          </td>

                          <td className="pl-6 pr-4 py-3 whitespace-nowrap">
                            <div className="flex items-center gap-2.5">
                              <div className="w-16 h-2 rounded-full bg-slate-200 overflow-hidden shrink-0">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                    row.processRate >= 100
                                      ? 'bg-emerald-600'
                                      : row.processRate >= 70
                                        ? 'bg-amber-500'
                                        : 'bg-rose-500'
                                  }`}
                                  style={{ width: `${Math.min(100, row.processRate)}%` }}
                                />
                              </div>
                              <span
                                className={`num-tabular text-xs font-extrabold w-12 text-right ${
                                  row.processRate === 0
                                    ? 'text-[#334155]'
                                    : row.processRate >= 100
                                      ? 'text-emerald-700'
                                      : row.processRate < 70
                                        ? 'text-rose-600'
                                        : 'text-amber-700'
                                }`}
                              >
                                {row.processRate.toFixed(1)}%
                              </span>
                            </div>
                          </td>

                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-0.5">
                              <span
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-extrabold ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                              {row.matchedRosterStatus && (
                                <span className="text-[11px] font-semibold text-slate-500">
                                  {row.matchedSource === 'monthly' ? '월간' : '마스터'} ·{' '}
                                  {row.matchedRosterStatus}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Follow-up Status & Memo Cell */}
                          <td className="px-2.5 py-2.5">
                            <div className="flex flex-col gap-1">
                              <div className="flex flex-wrap items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleToggleSent(row)}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                                    isSent
                                      ? 'border-blue-200 bg-blue-50 text-[#2563EB] hover:bg-blue-100'
                                      : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                                  }`}
                                  title={
                                    isSent
                                      ? `안내 발송 완료 (${track?.sentAt || ''}) · 클릭하여 해제`
                                      : '클릭하여 안내 발송 완료로 기록'
                                  }
                                >
                                  {isSent ? (
                                    <Check className="w-3 h-3" />
                                  ) : (
                                    <Send className="w-3 h-3" />
                                  )}
                                  <span>{isSent ? '안내 완료' : '안내 발송'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleResolved(row)}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                                    isResolved
                                      ? 'border-emerald-300 bg-emerald-600 text-white hover:bg-emerald-700'
                                      : 'border-slate-300 bg-white text-slate-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700'
                                  }`}
                                  title={
                                    isResolved
                                      ? `처리 완료 (${track?.resolvedAt || ''}) · 클릭하여 해제`
                                      : '클릭하여 조치(처리) 완료로 기록'
                                  }
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>처리 완료</span>
                                </button>
                              </div>

                              {/* Timestamps */}
                              {(track?.sentAt || track?.resolvedAt) && (
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-slate-500 num-tabular">
                                  {track?.sentAt && (
                                    <span>발송 {formatShortTimestamp(track.sentAt)}</span>
                                  )}
                                  {track?.resolvedAt && (
                                    <span className="text-emerald-700">
                                      완료 {formatShortTimestamp(track.resolvedAt)}
                                    </span>
                                  )}
                                </div>
                              )}

                              {/* Inline Memo Editor / Display */}
                              {isEditingMemo ? (
                                <div className="flex items-center gap-1 mt-0.5">
                                  <input
                                    type="text"
                                    value={memoDraft}
                                    onChange={(e) => setMemoDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleSaveMemo(row);
                                      } else if (e.key === 'Escape') {
                                        setEditingMemoKey(null);
                                      }
                                    }}
                                    placeholder="메모 입력 (예: 비번 초기화 접수)"
                                    autoFocus
                                    className="w-36 rounded-lg border border-blue-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 focus:border-[#2563EB] focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveMemo(row)}
                                    className="rounded-lg bg-[#2563EB] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#1D4ED8] cursor-pointer"
                                  >
                                    저장
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingMemoKey(null)}
                                    className="rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                                  >
                                    취소
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleStartMemoEdit(row)}
                                  className="inline-flex items-center gap-1 self-start text-[11px] font-semibold text-slate-500 hover:text-[#2563EB] transition-colors cursor-pointer"
                                >
                                  {track?.memo ? (
                                    <>
                                      <MessageSquare className="w-3 h-3 text-indigo-500 shrink-0" />
                                      <span className="max-w-[165px] truncate text-slate-700">
                                        {track.memo}
                                      </span>
                                      <Pencil className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                                    </>
                                  ) : (
                                    <>
                                      <Pencil className="w-3 h-3 text-slate-400" />
                                      <span>메모 추가</span>
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          </td>

                          {/* Per-Row Notice Copy Button */}
                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleCopyRowNotice(row)}
                              className={`inline-flex items-center justify-center gap-1 min-h-[34px] rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                                isRowCopied
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                  : 'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100 hover:border-indigo-300'
                              }`}
                            >
                              {isRowCopied ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <ClipboardCopy className="w-3.5 h-3.5" />
                              )}
                              <span>{isRowCopied ? '복사됨' : '안내문 복사'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 4. Department Head Report Auto-Generator Card */}
          <section className="rounded-2xl border border-blue-200/90 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-blue-50/40">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  정보부부장 보고용 문구 자동 생성
                </h3>
                <p className="text-[13px] font-medium text-slate-600 mt-0.5 num-tabular">
                  선택된 기준 월({formatKoreanMonthLabel(month)})과 현재 필터({getPrivacyFilterLabel(filter)} · {baseFilteredRows.length}명) 기준으로 자동 작성됩니다.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {customReportText !== null && (
                  <button
                    type="button"
                    onClick={() => setCustomReportText(null)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>자동 문구 초기화</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCopyManagerReport}
                  className="inline-flex items-center gap-2 min-h-[42px] rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4F46E5] px-5 py-2 text-sm font-bold text-white hover:from-[#1D4ED8] hover:to-[#4338CA] shadow-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedJustNow ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <ClipboardCopy className="w-4 h-4" />
                  )}
                  <span>{copiedJustNow ? '복사 완료!' : '보고용 문구 복사'}</span>
                </button>
              </div>
            </div>

            <div className="p-5 sm:p-6">
              <textarea
                value={effectiveReportText}
                onChange={(e) => setCustomReportText(e.target.value)}
                rows={Math.min(18, Math.max(9, effectiveReportText.split('\n').length + 1))}
                aria-label="정보부부장 보고용 본문"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-900 font-sans num-tabular focus:bg-white focus:border-[#2563EB] focus:outline-none resize-y"
              />
              <p className="mt-2 text-xs font-medium text-slate-500">
                필요한 경우 위 본문에서 직접 문구를 수정한 뒤 [보고용 문구 복사] 버튼을 눌러 쿨메신저나 업무메일에 바로 붙여넣으세요.
              </p>
            </div>
          </section>
        </>
      )}

      {/* In-App Confirmation Modal: Record Sent Status After Copying Notice */}
      {pendingSendConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="privacy-send-confirm-title"
          onClick={() => setPendingSendConfirm(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] border border-blue-200/80 shrink-0">
                  <Send className="w-4 h-4" />
                </div>
                <h3
                  id="privacy-send-confirm-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  안내 발송 완료로 기록할까요?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingSendConfirm(null)}
                aria-label="닫기"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-4 space-y-3">
              <p className="text-sm font-medium text-slate-700 leading-relaxed num-tabular">
                {pendingSendConfirm.isBulk ? (
                  <>
                    안내문이 클립보드에 복사되었습니다. 미안내 상태인{' '}
                    <strong className="font-extrabold text-slate-900">
                      {pendingSendConfirm.rows.length}명
                    </strong>
                    을 <strong className="text-[#2563EB]">안내 발송 완료</strong>로 일괄 기록하고 감사로그에 남길까요?
                  </>
                ) : (
                  <>
                    안내문이 클립보드에 복사되었습니다.{' '}
                    <strong className="font-extrabold text-slate-900">
                      {getPrivacyDisplayTeacherName(pendingSendConfirm.rows[0])} 선생님
                    </strong>
                    (미처리 {pendingSendConfirm.rows[0].unprocessedCount}건)을{' '}
                    <strong className="text-[#2563EB]">안내 발송 완료</strong>로 기록하고 감사로그에 남길까요?
                  </>
                )}
              </p>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoRecordOnCopy}
                  onChange={(e) => handleToggleAutoRecord(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 accent-[#2563EB]"
                />
                <span>다음부터는 묻지 않고 복사 즉시 발송 완료 자동 기록</span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 px-6 py-4 bg-slate-50 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPendingSendConfirm(null)}
                className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                복사만 하기
              </button>
              <button
                type="button"
                onClick={handleConfirmPendingSend}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4F46E5] px-4 py-2 text-sm font-bold text-white hover:from-[#1D4ED8] hover:to-[#4338CA] shadow-xs transition-all cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>발송 완료 기록</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Confirmation Modal: Reset Current Month Privacy Data */}
      {resetConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="privacy-reset-confirm-title"
          onClick={() => {
            if (!resettingMonth) setResetConfirmOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-rose-200 bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-rose-100 bg-rose-50/70">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-600 text-white shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h3
                  id="privacy-reset-confirm-title"
                  className="text-base font-extrabold text-rose-950"
                >
                  현재 월 데이터 초기화
                </h3>
              </div>
              <button
                type="button"
                disabled={resettingMonth}
                onClick={() => setResetConfirmOpen(false)}
                aria-label="닫기"
                className="p-1 rounded-lg text-rose-400 hover:text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-3">
              <p className="text-sm font-extrabold text-slate-900 leading-relaxed num-tabular">
                {month} 월의 개인정보 미처리 점검 데이터({deleteTargetCount}건)를 모두 삭제하시겠습니까? (복구 불가)
              </p>
              <p className="text-xs font-medium text-slate-600 leading-relaxed">
                구글 시트 <strong className="text-slate-800">Monthly_Privacy</strong>의{' '}
                <strong className="text-slate-800">{month}</strong> 행과 브라우저 로컬 저장 데이터가 함께 삭제되며, 다른 월의 이력은 유지됩니다. 삭제 이력은{' '}
                <strong className="text-slate-800">Audit_Log</strong>에 자동 기록됩니다.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 px-6 py-4 bg-slate-50 border-t border-slate-200/80">
              <button
                type="button"
                disabled={resettingMonth}
                onClick={() => setResetConfirmOpen(false)}
                className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
              >
                취소
              </button>
              <button
                type="button"
                disabled={resettingMonth}
                onClick={handleConfirmResetMonth}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{resettingMonth ? '삭제 중...' : '삭제 및 초기화'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Confirmation Modal: Auto-Detected Month Mismatch on Upload */}
      {pendingMonthSwitch && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="privacy-month-detect-title"
          onClick={() => setPendingMonthSwitch(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-blue-200 bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-blue-100 bg-blue-50/70">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2563EB] text-white shrink-0">
                  <Calendar className="w-4 h-4" />
                </div>
                <h3
                  id="privacy-month-detect-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  파일명 월 자동 감지
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingMonthSwitch(null)}
                aria-label="업로드 취소"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-blue-100/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-3">
              <p className="text-sm font-extrabold text-slate-900 leading-relaxed num-tabular">
                파일명에서 [{pendingMonthSwitch.detectedLabel}]이 감지되었습니다. 기준 월을{' '}
                {pendingMonthSwitch.detectedMonth}으로 변경하여 업로드할까요?
              </p>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 space-y-1">
                <p className="truncate font-semibold text-slate-700" title={pendingMonthSwitch.file.name}>
                  선택 파일: {pendingMonthSwitch.file.name}
                </p>
                <p className="num-tabular">
                  현재 기준 월: <strong className="text-slate-800">{month}</strong> → 변경 예정:{' '}
                  <strong className="text-[#2563EB]">{pendingMonthSwitch.detectedMonth}</strong>
                </p>
              </div>
              <p className="text-xs font-medium text-slate-500 leading-relaxed num-tabular">
                <strong>확인</strong>을 누르면 상단 기준 월이 {pendingMonthSwitch.detectedMonth}으로 자동 전환되어 저장되며, <strong>취소</strong>를 누르면 현재 기준 월({month})로 업로드됩니다.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 px-6 py-4 bg-slate-50 border-t border-slate-200/80">
              <button
                type="button"
                onClick={handleKeepCurrentMonthUpload}
                className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleConfirmMonthSwitchUpload}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4F46E5] px-4 py-2 text-sm font-bold text-white hover:from-[#1D4ED8] hover:to-[#4338CA] shadow-xs transition-all cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>확인</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
