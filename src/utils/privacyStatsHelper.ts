import type {
  PrivacyTrackingRecord,
  TeacherMasterRecord,
  TeacherRecord,
} from '../types/boan';
import {
  getPreviousMonthKey,
  loadAllLocalPrivacyTrackingByMonth,
  mergePrivacyTrackingMaps,
} from './privacyTrackingStore';
import { calcPct } from './statsHelper';

export interface PrivacyMonthlyTrendPoint {
  month: string;
  totalFiles: number;
  teacherCount: number;
  notifiedCount: number;
  resolvedCount: number;
  notifiedPct: number;
  resolvedPct: number;
  consecutiveCount: number;
  consecutiveTeacherNames: string[];
}

export interface PrivacyMonthSummary {
  month: string;
  totalFiles: number;
  teacherCount: number;
  notifiedCount: number;
  resolvedCount: number;
  notifiedPct: number;
  resolvedPct: number;
  consecutiveCount: number;
  consecutiveTeacherNames: string[];
  hasPrevMonth: boolean;
  prevMonthKey: string;
  prevTotalFiles: number | null;
  prevTeacherCount: number | null;
  filesDelta: number | null;
  teachersDelta: number | null;
}

export interface PrivacyTopTeacherMonthEntry {
  month: string;
  count: number;
  notified: boolean;
  resolved: boolean;
}

export interface PrivacyTopTeacherRow {
  identityKey: string;
  teacherName: string;
  ipAddress: string;
  unprocessedMonthsCount: number;
  totalUnprocessedFiles: number;
  latestMonth: string;
  latestCount: number;
  latestStatus: '조치 완료' | '안내 완료' | '미안내';
  consecutiveMonths: number;
  months: PrivacyTopTeacherMonthEntry[];
}

export interface PrivacyReportDetailRow {
  rank: number;
  month: string;
  teacherName: string;
  ipAddress: string;
  unprocessedCount: number;
  completionRate: number;
  matchStatus: string;
  matchStatusLabel: string;
  consecutiveMonths: number;
  sent: boolean;
  sentAt: string;
  resolved: boolean;
  resolvedAt: string;
  actionStatusLabel: '조치 완료' | '안내 완료' | '미안내';
  memo: string;
}

export interface PrivacyStatsBundle {
  availableMonths: string[];
  monthlyTrend: PrivacyMonthlyTrendPoint[];
  currentSummary: PrivacyMonthSummary;
  currentMonthRows: PrivacyReportDetailRow[];
  topRepeatTeachers: PrivacyTopTeacherRow[];
}

function normalizeToken(val?: string | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

/**
 * Resolves the confirmed master roster teacher name for a PrivacyTrackingRecord.
 * Matches IP first against masterTeachers/teachers/allTeachers, then falls back to cleanedName.
 */
function buildMasterNameResolver(
  masterTeachers: TeacherMasterRecord[],
  teachers: TeacherRecord[],
  allTeachers: TeacherRecord[]
) {
  const nameByIp = new Map<string, string>();
  const nameByNormalized = new Map<string, string>();

  const register = (ip?: string, name?: string) => {
    const cleanName = String(name || '').trim();
    if (!cleanName) return;
    const cleanIp = String(ip || '').trim();
    if (cleanIp && !nameByIp.has(cleanIp)) {
      nameByIp.set(cleanIp, cleanName);
    }
    const norm = normalizeToken(cleanName);
    if (norm && !nameByNormalized.has(norm)) {
      nameByNormalized.set(norm, cleanName);
    }
  };

  // Master roster has highest priority, followed by current month teachers, then historical teachers
  masterTeachers.forEach((m) => register(m.ipAddress || m.pcInfo, m.name));
  teachers.forEach((t) => register(t.ipAddress || t.pcInfo, t.name));
  allTeachers.forEach((t) => register(t.ipAddress || t.pcInfo, t.name));

  return {
    resolveName: (rec: PrivacyTrackingRecord): string => {
      const ip = String(rec.ipAddress || '').trim();
      if (ip && nameByIp.has(ip)) {
        return nameByIp.get(ip) as string;
      }
      const rawName = String(rec.cleanedName || '').trim();
      const norm = normalizeToken(rawName);
      if (norm && nameByNormalized.has(norm)) {
        return nameByNormalized.get(norm) as string;
      }
      return rawName || ip || '미확인';
    },
    resolveMatchStatus: (rec: PrivacyTrackingRecord): string => {
      const existing = String(rec.matchStatus || '').trim().toLowerCase();
      if (existing === 'exact' || existing === 'ip' || existing === 'name') {
        return existing;
      }
      const ip = String(rec.ipAddress || '').trim();
      const rawName = String(rec.cleanedName || '').trim();
      const norm = normalizeToken(rawName);
      const hasIp = Boolean(ip && nameByIp.has(ip));
      const hasName = Boolean(norm && nameByNormalized.has(norm));
      if (hasIp && hasName) {
        return normalizeToken(nameByIp.get(ip)) === norm ? 'exact' : 'ip';
      }
      if (hasIp) return 'ip';
      if (hasName) return 'name';
      return 'unmatched';
    },
  };
}

export function getPrivacyMatchStatusLabel(status?: string | null): string {
  switch (String(status || '').trim().toLowerCase()) {
    case 'exact':
      return 'IP·이름 일치';
    case 'ip':
      return 'IP 일치';
    case 'name':
      return '이름 일치';
    default:
      return '미등록 확인필요';
  }
}

function makeTeacherIdentityKey(ip: string, confirmedName: string): string {
  const cleanIp = String(ip || '').trim();
  if (cleanIp) return `ip:${cleanIp}`;
  return `name:${normalizeToken(confirmedName) || 'unknown'}`;
}

function isSameTeacherInPrevSet(
  ip: string,
  confirmedName: string,
  prevIpSet: Set<string>,
  prevNameSet: Set<string>
): boolean {
  const cleanIp = String(ip || '').trim();
  if (cleanIp && prevIpSet.has(cleanIp)) return true;
  const norm = normalizeToken(confirmedName);
  if (norm && prevNameSet.has(norm)) return true;
  return false;
}

/**
 * Generates clean, evenly-spaced integer Y-axis ticks (allowDecimals: false) from 0 up to >= maxVal.
 */
export function buildIntegerYAxisTicks(maxVal: number, desiredSteps = 4): {
  domainMax: number;
  ticks: number[];
} {
  const safeMax = Math.max(0, Math.ceil(Number(maxVal) || 0));
  if (safeMax === 0) {
    return { domainMax: 4, ticks: [0, 1, 2, 3, 4] };
  }
  if (safeMax <= desiredSteps) {
    const ticks: number[] = [];
    for (let i = 0; i <= safeMax; i += 1) ticks.push(i);
    return { domainMax: safeMax, ticks };
  }

  const rawStep = safeMax / desiredSteps;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  let niceUnit = 1;
  if (normalized <= 1) niceUnit = 1;
  else if (normalized <= 2) niceUnit = 2;
  else if (normalized <= 2.5) niceUnit = 2.5;
  else if (normalized <= 5) niceUnit = 5;
  else niceUnit = 10;

  let step = Math.max(1, Math.ceil(niceUnit * magnitude));
  // Ensure integer step
  step = Math.max(1, Math.round(step));
  const domainMax = Math.ceil(safeMax / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= domainMax; v += step) {
    ticks.push(v);
  }
  return { domainMax, ticks };
}

/**
 * Builds complete Monthly_Privacy analytics across all stored months:
 * - Current month 4 KPI metrics + MoM delta
 * - Ascending monthly trend series (files, teachers, notified, resolved, consecutive)
 * - Cumulative top repeat unprocessed teachers list (with confirmed master names)
 */
export function buildPrivacyStatsBundle(options: {
  currentMonth: string;
  serverAllMonthsMap?: Record<string, Record<string, PrivacyTrackingRecord>>;
  masterTeachers?: TeacherMasterRecord[];
  teachers?: TeacherRecord[];
  allTeachers?: TeacherRecord[];
}): PrivacyStatsBundle {
  const {
    currentMonth,
    serverAllMonthsMap = {},
    masterTeachers = [],
    teachers = [],
    allTeachers = [],
  } = options;

  const { resolveName, resolveMatchStatus } = buildMasterNameResolver(
    masterTeachers,
    teachers,
    allTeachers
  );
  const localAllMonths = loadAllLocalPrivacyTrackingByMonth();

  const mergedByMonth: Record<string, Record<string, PrivacyTrackingRecord>> = {};
  const allMonthKeys = Array.from(
    new Set([...Object.keys(serverAllMonthsMap), ...Object.keys(localAllMonths)])
  )
    .filter((m) => /^\d{4}-\d{2}$/.test(m))
    .sort((a, b) => a.localeCompare(b));

  allMonthKeys.forEach((mKey) => {
    const merged = mergePrivacyTrackingMaps(
      serverAllMonthsMap[mKey] || {},
      localAllMonths[mKey] || {}
    );
    if (Object.keys(merged).length > 0) {
      mergedByMonth[mKey] = merged;
    }
  });

  const availableMonths = Object.keys(mergedByMonth).sort((a, b) => a.localeCompare(b));

  // Pre-build unprocessed IP & name lookup sets per month for accurate prev-month consecutive checks
  const unprocessedSetsByMonth = new Map<
    string,
    { ips: Set<string>; names: Set<string> }
  >();
  availableMonths.forEach((mKey) => {
    const ips = new Set<string>();
    const names = new Set<string>();
    Object.values(mergedByMonth[mKey]).forEach((rec) => {
      const count = Math.max(0, Number(rec.unprocessedCount) || 0);
      if (count <= 0) return;
      const ip = String(rec.ipAddress || '').trim();
      const confirmed = resolveName(rec);
      if (ip) ips.add(ip);
      const norm = normalizeToken(confirmed);
      if (norm) names.add(norm);
    });
    unprocessedSetsByMonth.set(mKey, { ips, names });
  });

  const monthlyTrend: PrivacyMonthlyTrendPoint[] = availableMonths.map((mKey) => {
    const records = Object.values(mergedByMonth[mKey]);
    const unprocessedRows = records.filter(
      (r) => Math.max(0, Number(r.unprocessedCount) || 0) > 0
    );
    const totalFiles = unprocessedRows.reduce(
      (sum, r) => sum + Math.max(0, Number(r.unprocessedCount) || 0),
      0
    );
    const teacherCount = unprocessedRows.length;
    const notifiedCount = unprocessedRows.filter((r) => Boolean(r.sent)).length;
    const resolvedCount = unprocessedRows.filter((r) => Boolean(r.resolved)).length;

    const prevKey = getPreviousMonthKey(mKey, 1);
    const prevSets = unprocessedSetsByMonth.get(prevKey);
    const consecutiveTeacherNames: string[] = [];

    if (prevSets) {
      unprocessedRows.forEach((r) => {
        const confirmed = resolveName(r);
        if (
          isSameTeacherInPrevSet(
            r.ipAddress || '',
            confirmed,
            prevSets.ips,
            prevSets.names
          )
        ) {
          consecutiveTeacherNames.push(confirmed);
        }
      });
    }

    return {
      month: mKey,
      totalFiles,
      teacherCount,
      notifiedCount,
      resolvedCount,
      notifiedPct: calcPct(notifiedCount, teacherCount),
      resolvedPct: calcPct(resolvedCount, teacherCount),
      consecutiveCount: consecutiveTeacherNames.length,
      consecutiveTeacherNames,
    };
  });

  const trendByMonth = new Map<string, PrivacyMonthlyTrendPoint>(
    monthlyTrend.map((pt) => [pt.month, pt])
  );

  const curPt = trendByMonth.get(currentMonth);
  const prevMonthKey = getPreviousMonthKey(currentMonth, 1);
  const prevPt = trendByMonth.get(prevMonthKey);

  const currentSummary: PrivacyMonthSummary = {
    month: currentMonth,
    totalFiles: curPt?.totalFiles ?? 0,
    teacherCount: curPt?.teacherCount ?? 0,
    notifiedCount: curPt?.notifiedCount ?? 0,
    resolvedCount: curPt?.resolvedCount ?? 0,
    notifiedPct: curPt?.notifiedPct ?? 0,
    resolvedPct: curPt?.resolvedPct ?? 0,
    consecutiveCount: curPt?.consecutiveCount ?? 0,
    consecutiveTeacherNames: curPt?.consecutiveTeacherNames ?? [],
    hasPrevMonth: Boolean(prevPt),
    prevMonthKey,
    prevTotalFiles: prevPt ? prevPt.totalFiles : null,
    prevTeacherCount: prevPt ? prevPt.teacherCount : null,
    filesDelta: curPt && prevPt ? curPt.totalFiles - prevPt.totalFiles : null,
    teachersDelta: curPt && prevPt ? curPt.teacherCount - prevPt.teacherCount : null,
  };

  // Aggregate cumulative repeat unprocessed teachers across all stored months
  const teacherAgg = new Map<
    string,
    {
      identityKey: string;
      teacherName: string;
      ipAddress: string;
      byMonth: Map<string, PrivacyTopTeacherMonthEntry>;
    }
  >();

  availableMonths.forEach((mKey) => {
    Object.values(mergedByMonth[mKey]).forEach((rec) => {
      const count = Math.max(0, Number(rec.unprocessedCount) || 0);
      if (count <= 0) return;
      const ip = String(rec.ipAddress || '').trim();
      const confirmedName = resolveName(rec);
      const idKey = makeTeacherIdentityKey(ip, confirmedName);

      let entry = teacherAgg.get(idKey);
      if (!entry) {
        entry = {
          identityKey: idKey,
          teacherName: confirmedName,
          ipAddress: ip,
          byMonth: new Map(),
        };
        teacherAgg.set(idKey, entry);
      } else {
        if (!entry.ipAddress && ip) entry.ipAddress = ip;
        if (confirmedName && confirmedName !== '미확인') {
          entry.teacherName = confirmedName;
        }
      }

      const prevMonthRec = entry.byMonth.get(mKey);
      if (!prevMonthRec || count >= prevMonthRec.count) {
        entry.byMonth.set(mKey, {
          month: mKey,
          count,
          notified: Boolean(rec.sent),
          resolved: Boolean(rec.resolved),
        });
      }
    });
  });

  const topRepeatTeachers: PrivacyTopTeacherRow[] = Array.from(teacherAgg.values())
    .map((entry) => {
      const months = Array.from(entry.byMonth.values()).sort((a, b) =>
        a.month.localeCompare(b.month)
      );
      const latest = months[months.length - 1];
      const totalUnprocessedFiles = months.reduce((s, m) => s + m.count, 0);

      // Compute consecutive streak ending at latest.month
      let consecutiveMonths = 1;
      let cursor = latest.month;
      for (let i = months.length - 2; i >= 0; i -= 1) {
        const expectedPrev = getPreviousMonthKey(cursor, 1);
        if (months[i].month === expectedPrev) {
          consecutiveMonths += 1;
          cursor = expectedPrev;
        } else {
          break;
        }
      }

      const latestStatus: PrivacyTopTeacherRow['latestStatus'] = latest.resolved
        ? '조치 완료'
        : latest.notified
          ? '안내 완료'
          : '미안내';

      return {
        identityKey: entry.identityKey,
        teacherName: entry.teacherName,
        ipAddress: entry.ipAddress,
        unprocessedMonthsCount: months.length,
        totalUnprocessedFiles,
        latestMonth: latest.month,
        latestCount: latest.count,
        latestStatus,
        consecutiveMonths,
        months,
      };
    })
    .sort((a, b) => {
      if (b.unprocessedMonthsCount !== a.unprocessedMonthsCount) {
        return b.unprocessedMonthsCount - a.unprocessedMonthsCount;
      }
      if (b.totalUnprocessedFiles !== a.totalUnprocessedFiles) {
        return b.totalUnprocessedFiles - a.totalUnprocessedFiles;
      }
      if (b.latestCount !== a.latestCount) {
        return b.latestCount - a.latestCount;
      }
      return a.teacherName.localeCompare(b.teacherName, 'ko');
    });

  // Detailed rows for currentMonth (for official report preview, print, and Excel export)
  const currentMonthRecords = Object.values(mergedByMonth[currentMonth] || {}).filter(
    (rec) => Math.max(0, Number(rec.unprocessedCount) || 0) > 0
  );

  const currentMonthRows: PrivacyReportDetailRow[] = currentMonthRecords
    .map((rec) => {
      const confirmedName = resolveName(rec);
      const ip = String(rec.ipAddress || '').trim();
      const unprocessedCount = Math.max(0, Math.round(Number(rec.unprocessedCount) || 0));
      const rawRate = Number(rec.completionRate);
      const completionRate = Number.isFinite(rawRate)
        ? Math.max(0, Math.min(100, Math.round(rawRate * 10) / 10))
        : 0;
      const matchStatus = resolveMatchStatus(rec);

      // Compute consecutive streak ending at currentMonth
      let consecutiveMonths = 1;
      let offset = 1;
      while (offset <= 24) {
        const prevKey = getPreviousMonthKey(currentMonth, offset);
        const prevSets = unprocessedSetsByMonth.get(prevKey);
        if (!prevSets) break;
        if (isSameTeacherInPrevSet(ip, confirmedName, prevSets.ips, prevSets.names)) {
          consecutiveMonths += 1;
          offset += 1;
        } else {
          break;
        }
      }

      const sent = Boolean(rec.sent);
      const resolved = Boolean(rec.resolved);
      const actionStatusLabel: PrivacyReportDetailRow['actionStatusLabel'] = resolved
        ? '조치 완료'
        : sent
          ? '안내 완료'
          : '미안내';

      return {
        rank: 0,
        month: currentMonth,
        teacherName: confirmedName,
        ipAddress: ip,
        unprocessedCount,
        completionRate,
        matchStatus,
        matchStatusLabel: getPrivacyMatchStatusLabel(matchStatus),
        consecutiveMonths,
        sent,
        sentAt: String(rec.sentAt || '').trim(),
        resolved,
        resolvedAt: String(rec.resolvedAt || '').trim(),
        actionStatusLabel,
        memo: String(rec.memo || '').trim(),
      };
    })
    .sort((a, b) => {
      if (b.unprocessedCount !== a.unprocessedCount) {
        return b.unprocessedCount - a.unprocessedCount;
      }
      if (a.completionRate !== b.completionRate) {
        return a.completionRate - b.completionRate;
      }
      return a.teacherName.localeCompare(b.teacherName, 'ko');
    })
    .map((row, idx) => ({
      ...row,
      rank: idx + 1,
    }));

  return {
    availableMonths,
    monthlyTrend,
    currentSummary,
    currentMonthRows,
    topRepeatTeachers,
  };
}
