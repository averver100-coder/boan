import type {
  StudentIpCheckRecord,
  StudentIpMasterRecord,
  StudentPcStatus,
} from '../types/boan';

const STUDENT_IP_MASTER_STORAGE_KEY = 'boan_on_student_ip_masters_v1';
const STUDENT_IP_CHECK_PREFIX = 'boan_on_student_ip_checks_v1_';

function normalizePcStatus(raw: unknown): StudentPcStatus {
  const s = String(raw ?? '').trim();
  if (s === '이행완료' || s === '완료') return '이행완료';
  if (s === '점수미달') return '점수미달';
  if (s === '제외') return '제외';
  return '미이행';
}

export function getZoneGroupKey(labName: string, assignee: string): string {
  return `${(labName || '미정').trim()}||${(assignee || '미배정').trim()}`;
}

export function loadStudentIpMasters(): StudentIpMasterRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STUDENT_IP_MASTER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.ip === 'string' && item.ip.trim())
      .map((item) => ({
        ip: String(item.ip).trim(),
        computerName: String(item.computerName || '').trim(),
        labName: String(item.labName || '미정').trim() || '미정',
        assignee: String(item.assignee || '미배정').trim() || '미배정',
      }));
  } catch {
    return [];
  }
}

export function saveStudentIpMasters(records: StudentIpMasterRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STUDENT_IP_MASTER_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // ignore storage quota errors
  }
}

export function loadStudentIpChecks(quarter: string): StudentIpCheckRecord[] {
  if (typeof window === 'undefined' || !quarter) return [];
  try {
    const raw = window.localStorage.getItem(`${STUDENT_IP_CHECK_PREFIX}${quarter}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.ip === 'string' && item.ip.trim())
      .map((item) => ({
        ip: String(item.ip).trim(),
        computerName: String(item.computerName || '').trim(),
        labName: String(item.labName || '미정').trim() || '미정',
        assignee: String(item.assignee || '미배정').trim() || '미배정',
        score:
          typeof item.score === 'number' && Number.isFinite(item.score)
            ? item.score
            : null,
        status: normalizePcStatus(item.status),
        vulnerableItems: Array.isArray(item.vulnerableItems)
          ? item.vulnerableItems.map((v: unknown) => String(v || '').trim()).filter(Boolean)
          : [],
        memo: String(item.memo || '').trim(),
        updatedAt: String(item.updatedAt || '').trim(),
        manualOverride: Boolean(item.manualOverride),
      }));
  } catch {
    return [];
  }
}

export function saveStudentIpChecks(
  quarter: string,
  records: StudentIpCheckRecord[]
): void {
  if (typeof window === 'undefined' || !quarter) return;
  try {
    window.localStorage.setItem(
      `${STUDENT_IP_CHECK_PREFIX}${quarter}`,
      JSON.stringify(records)
    );
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Reconciles quarter per-IP check records against the latest unique IP master list.
 * - Keeps existing status/score/manualOverride for surviving IPs.
 * - Updates labName/assignee/computerName to match the latest master (so '미정' -> named lab transfers cleanly).
 * - Removes IPs that no longer exist in the master list.
 */
export function reconcileStudentIpChecksWithMaster(
  masters: StudentIpMasterRecord[],
  existingChecks: StudentIpCheckRecord[]
): StudentIpCheckRecord[] {
  const existingMap = new Map(existingChecks.map((r) => [r.ip, r]));
  return masters.map((m) => {
    const prev = existingMap.get(m.ip);
    if (prev) {
      return {
        ...prev,
        computerName: m.computerName || prev.computerName,
        labName: m.labName,
        assignee: m.assignee,
      };
    }
    return {
      ip: m.ip,
      computerName: m.computerName,
      labName: m.labName,
      assignee: m.assignee,
      score: null,
      status: '미이행',
      vulnerableItems: [],
      memo: '',
      updatedAt: '',
      manualOverride: false,
    };
  });
}

export function buildZoneIpLookup(
  ipChecks: StudentIpCheckRecord[]
): Map<string, StudentIpCheckRecord[]> {
  const map = new Map<string, StudentIpCheckRecord[]>();
  ipChecks.forEach((rec) => {
    const key = getZoneGroupKey(rec.labName, rec.assignee);
    const list = map.get(key) || [];
    list.push(rec);
    map.set(key, list);
  });
  // Also index by labName alone as fallback if assignee differs slightly on older zones
  return map;
}

export function getZoneIpRecords(
  zoneName: string,
  zoneAssignee: string,
  ipChecks: StudentIpCheckRecord[]
): StudentIpCheckRecord[] {
  const cleanName = (zoneName || '').trim();
  const cleanAssignee = (zoneAssignee || '미배정').trim();
  const exact = ipChecks.filter(
    (r) =>
      r.labName.trim() === cleanName &&
      (r.assignee || '미배정').trim() === cleanAssignee
  );
  if (exact.length > 0 || cleanName === '미정') return exact;
  return ipChecks.filter((r) => r.labName.trim() === cleanName);
}

/**
 * Computes zone completedCount from per-IP records.
 * Both '이행완료' and '제외' count as resolved (non-remaining), while '점수미달' and '미이행' remain actionable.
 */
export function summarizeZoneIpChecks(records: StudentIpCheckRecord[]) {
  let completed = 0;
  let underScore = 0;
  let incomplete = 0;
  let excluded = 0;

  records.forEach((r) => {
    if (r.status === '이행완료') completed += 1;
    else if (r.status === '점수미달') underScore += 1;
    else if (r.status === '제외') excluded += 1;
    else incomplete += 1;
  });

  const total = records.length;
  const resolvedCount = completed + excluded;
  const remainingCount = underScore + incomplete;
  const allExcluded = total > 0 && excluded === total;

  return {
    total,
    completed,
    underScore,
    incomplete,
    excluded,
    resolvedCount,
    remainingCount,
    allExcluded,
  };
}
