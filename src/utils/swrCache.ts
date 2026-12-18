import type {
  AuditLogRecord,
  DriveBackupRecord,
  StudentZoneMasterRecord,
  StudentZoneRecord,
  TeacherFetchMeta,
  TeacherMasterRecord,
  TeacherRecord,
} from '../types/boan';
import { getGasUrl, isDemoMode, normalizeAndSortAuditLogs } from './api.js';

const SWR_TEACHER_PREFIX = 'boan_on_swr_teacher_v1_';
const SWR_STUDENT_PREFIX = 'boan_on_swr_student_v1_';
const SWR_SHARED_KEY = 'boan_on_swr_shared_v1';

interface CachedTeacherSlice {
  scopeKey: string;
  month: string;
  teachers: TeacherRecord[];
  teacherFetchMeta: TeacherFetchMeta | null;
  updatedAt: number;
}

interface CachedStudentSlice {
  scopeKey: string;
  quarter: string;
  zones: StudentZoneRecord[];
  updatedAt: number;
}

interface CachedSharedSlice {
  scopeKey: string;
  masterTeachers: TeacherMasterRecord[];
  studentZoneMasters: StudentZoneMasterRecord[];
  allTeachers: TeacherRecord[];
  allZones: StudentZoneRecord[];
  auditLogs: AuditLogRecord[];
  backups: DriveBackupRecord[];
  updatedAt: number;
}

export interface SwrSnapshot {
  hasTeacherCache: boolean;
  hasStudentCache: boolean;
  teachers: TeacherRecord[];
  teacherFetchMeta: TeacherFetchMeta | null;
  zones: StudentZoneRecord[];
  masterTeachers: TeacherMasterRecord[];
  studentZoneMasters: StudentZoneMasterRecord[];
  allTeachers: TeacherRecord[];
  allZones: StudentZoneRecord[];
  auditLogs: AuditLogRecord[];
  backups: DriveBackupRecord[];
}

/**
 * Scope key ensures switching between Demo mode and Live GAS URL (or another GAS URL)
 * never displays cached data belonging to a different backend.
 */
function getCurrentScopeKey(): string {
  try {
    if (isDemoMode()) return '__DEMO__';
    return getGasUrl() || '__LIVE__';
  } catch {
    return '__DEFAULT__';
  }
}

function safeReadJson<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSwrSnapshot(month: string, quarter: string): SwrSnapshot {
  const scopeKey = getCurrentScopeKey();
  const teacherSlice = month
    ? safeReadJson<CachedTeacherSlice>(`${SWR_TEACHER_PREFIX}${month}`)
    : null;
  const studentSlice = quarter
    ? safeReadJson<CachedStudentSlice>(`${SWR_STUDENT_PREFIX}${quarter}`)
    : null;
  const sharedSlice = safeReadJson<CachedSharedSlice>(SWR_SHARED_KEY);

  const validTeacher =
    teacherSlice &&
    teacherSlice.scopeKey === scopeKey &&
    Array.isArray(teacherSlice.teachers) &&
    teacherSlice.teachers.length > 0
      ? teacherSlice
      : null;

  const validStudent =
    studentSlice &&
    studentSlice.scopeKey === scopeKey &&
    Array.isArray(studentSlice.zones) &&
    studentSlice.zones.length > 0
      ? studentSlice
      : null;

  const validShared =
    sharedSlice && sharedSlice.scopeKey === scopeKey ? sharedSlice : null;

  return {
    hasTeacherCache: Boolean(validTeacher),
    hasStudentCache: Boolean(validStudent),
    teachers: validTeacher ? validTeacher.teachers : [],
    teacherFetchMeta: validTeacher ? validTeacher.teacherFetchMeta : null,
    zones: validStudent ? validStudent.zones : [],
    masterTeachers: Array.isArray(validShared?.masterTeachers)
      ? validShared.masterTeachers
      : [],
    studentZoneMasters: Array.isArray(validShared?.studentZoneMasters)
      ? validShared.studentZoneMasters
      : [],
    allTeachers: Array.isArray(validShared?.allTeachers)
      ? validShared.allTeachers
      : validTeacher
        ? validTeacher.teachers
        : [],
    allZones: Array.isArray(validShared?.allZones)
      ? validShared.allZones
      : validStudent
        ? validStudent.zones
        : [],
    auditLogs: Array.isArray(validShared?.auditLogs) ? validShared.auditLogs : [],
    backups: Array.isArray(validShared?.backups) ? validShared.backups : [],
  };
}

export function saveSwrTeacherSlice(
  month: string,
  teachers: TeacherRecord[],
  teacherFetchMeta: TeacherFetchMeta | null
): void {
  if (!month || !Array.isArray(teachers) || teachers.length === 0) return;
  const payload: CachedTeacherSlice = {
    scopeKey: getCurrentScopeKey(),
    month,
    teachers,
    teacherFetchMeta,
    updatedAt: Date.now(),
  };
  safeWriteJson(`${SWR_TEACHER_PREFIX}${month}`, payload);
}

export function saveSwrStudentSlice(
  quarter: string,
  zones: StudentZoneRecord[]
): void {
  if (!quarter || !Array.isArray(zones) || zones.length === 0) return;
  const payload: CachedStudentSlice = {
    scopeKey: getCurrentScopeKey(),
    quarter,
    zones,
    updatedAt: Date.now(),
  };
  safeWriteJson(`${SWR_STUDENT_PREFIX}${quarter}`, payload);
}

export function saveSwrSharedSlice(partial: {
  masterTeachers?: TeacherMasterRecord[];
  studentZoneMasters?: StudentZoneMasterRecord[];
  allTeachers?: TeacherRecord[];
  allZones?: StudentZoneRecord[];
  auditLogs?: AuditLogRecord[];
  backups?: DriveBackupRecord[];
}): void {
  const scopeKey = getCurrentScopeKey();
  const prev = safeReadJson<CachedSharedSlice>(SWR_SHARED_KEY);
  const base: CachedSharedSlice =
    prev && prev.scopeKey === scopeKey
      ? prev
      : {
          scopeKey,
          masterTeachers: [],
          studentZoneMasters: [],
          allTeachers: [],
          allZones: [],
          auditLogs: [],
          backups: [],
          updatedAt: Date.now(),
        };

  const next: CachedSharedSlice = {
    scopeKey,
    masterTeachers: partial.masterTeachers ?? base.masterTeachers,
    studentZoneMasters: partial.studentZoneMasters ?? base.studentZoneMasters,
    allTeachers: partial.allTeachers ?? base.allTeachers,
    allZones: partial.allZones ?? base.allZones,
    // Keep all audit logs sorted newest-first (quota fallback below protects localStorage)
    auditLogs: normalizeAndSortAuditLogs(
      partial.auditLogs ?? base.auditLogs,
      0
    ) as AuditLogRecord[],
    backups: (partial.backups ?? base.backups).slice(0, 50),
    updatedAt: Date.now(),
  };

  if (!safeWriteJson(SWR_SHARED_KEY, next)) {
    // Quota fallback: drop heavy historical arrays and keep compact masters
    safeWriteJson(SWR_SHARED_KEY, {
      ...next,
      allTeachers: [],
      auditLogs: [],
    });
  }
}

export function clearSwrCache(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (
        k &&
        (k.startsWith(SWR_TEACHER_PREFIX) ||
          k.startsWith(SWR_STUDENT_PREFIX) ||
          k === SWR_SHARED_KEY)
      ) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}
