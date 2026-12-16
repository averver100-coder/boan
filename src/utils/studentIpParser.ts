import type {
  StudentIpCheckRecord,
  StudentIpMasterRecord,
  StudentPcStatus,
  StudentZoneRecord,
  StudentZoneStatus,
} from '../types/boan';
import { extractAllIpv4, parseEsaScore } from './esaExcelParser';
import {
  getZoneGroupKey,
  getZoneIpRecords,
  reconcileStudentIpChecksWithMaster,
  summarizeZoneIpChecks,
} from './studentIpStore';

export const STUDENT_PASS_SCORE_THRESHOLD = 80;

/* -------------------------------------------------------------------------- */
/*  Shared Cell & Header Helpers                                              */
/* -------------------------------------------------------------------------- */

function cleanHeaderText(val: unknown): string {
  return String(val ?? '')
    .replace(/[\uFEFF\u200B-\u200D]/g, '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanCellText(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/[\uFEFF\u200B-\u200D]/g, '')
    .trim();
}

function isVulnerableCellValue(val: unknown): boolean {
  const s = cleanCellText(val);
  if (!s) return false;
  return s === '취약' || s.startsWith('취약');
}

function compareIpv4(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number(n));
  const pb = b.split('.').map((n) => Number(n));
  if (pa.length === 4 && pb.length === 4 && pa.every(Number.isFinite) && pb.every(Number.isFinite)) {
    for (let i = 0; i < 4; i += 1) {
      if (pa[i] !== pb[i]) return pa[i] - pb[i];
    }
    return 0;
  }
  return a.localeCompare(b, 'ko', { numeric: true });
}

function extractManualZoneMemo(rawMemo: string): string {
  const trimmed = (rawMemo || '').trim();
  if (!trimmed) return '';
  const parts = trimmed
    .split(/\s*\/\s*/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !p.startsWith('취약PC:') && !p.startsWith('취약:'));
  return parts.join(' / ');
}

export function buildStudentZoneVulnerabilityMemo(
  existingMemo: string,
  underScorePcs: Array<{
    ip: string;
    computerName: string;
    score: number | null;
    vulnerableItems: string[];
  }>
): string {
  const manualPart = extractManualZoneMemo(existingMemo);
  if (underScorePcs.length === 0) {
    return manualPart;
  }

  const samples = underScorePcs.slice(0, 2).map((pc) => {
    const label = pc.computerName ? `${pc.computerName}(${pc.ip})` : pc.ip;
    const scorePart = pc.score !== null ? `${pc.score}점` : '미달';
    const vulnPart =
      pc.vulnerableItems.length > 0
        ? `: ${pc.vulnerableItems.slice(0, 2).join(', ')}${pc.vulnerableItems.length > 2 ? ' 등' : ''}`
        : '';
    return `${label} ${scorePart}${vulnPart}`;
  });
  const suffix =
    underScorePcs.length > 2 ? ` 외 ${underScorePcs.length - 2}대` : '';
  const vulnSegment = `취약PC: ${samples.join(', ')}${suffix}`;

  if (!manualPart) return vulnSegment;
  if (manualPart.includes(vulnSegment)) return manualPart;
  return `${manualPart} / ${vulnSegment}`;
}

function isZoneExcluded(zone?: StudentZoneRecord): boolean {
  if (!zone) return false;
  if (zone.status === '제외') return true;
  const memo = (zone.memo || '').trim();
  return /^\[?제외\]?(?:\s|:|-|$)/.test(memo);
}

/* -------------------------------------------------------------------------- */
/*  1. 실습실 IP 기준표 (IP별 실습실 목록.xlsx) 파싱                             */
/* -------------------------------------------------------------------------- */

export interface StudentMasterZonePreview {
  groupKey: string;
  labName: string;
  assignee: string;
  isUndecided: boolean;
  totalCount: number;
  prevTotalCount: number | null;
  changeType: 'new' | 'updated' | 'same';
  sampleIps: string[];
}

export interface StudentMasterStaffPreview {
  assignee: string;
  zoneCount: number;
  totalCount: number;
}

export interface StudentIpMasterParseResult {
  fileName: string;
  sheetName: string;
  rawRowCount: number;
  duplicateIpCount: number;
  skippedEmptyIpCount: number;
  uniqueIps: StudentIpMasterRecord[];
  zonePreviews: StudentMasterZonePreview[];
  staffPreviews: StudentMasterStaffPreview[];
  removedZones: Array<{ id: string; name: string; assignee: string; totalCount: number }>;
  undecidedIpCount: number;
}

function detectMasterHeaderRowIndex(rows: unknown[][]): number {
  const maxScan = Math.min(rows.length, 10);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < maxScan; i += 1) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;
    let hits = 0;
    for (const cell of row) {
      const h = cleanHeaderText(cell);
      if (!h) continue;
      if (/ip\s*주소|^ip$/i.test(h)) hits += 3;
      if (/컴퓨터\s*이름|컴퓨터명|pc\s*이름|pc명/i.test(h)) hits += 2;
      if (/실습실\s*이름|실습실명|실습실|구역명/i.test(h)) hits += 3;
      if (/담당\s*실무사|담당자|실무사/i.test(h)) hits += 2;
    }
    if (hits > bestScore) {
      bestScore = hits;
      bestIdx = i;
    }
  }
  return bestScore >= 3 ? bestIdx : 0;
}

export async function parseStudentIpMasterExcel(
  file: File,
  currentZones: StudentZoneRecord[]
): Promise<StudentIpMasterParseResult> {
  const [XLSX, buffer] = await Promise.all([import('xlsx'), file.arrayBuffer()]);
  const workbook = XLSX.read(buffer, { type: 'array' });
  if (!workbook.SheetNames.length) {
    throw new Error('엑셀 파일에 시트가 존재하지 않습니다.');
  }

  const sheetName =
    workbook.SheetNames.find((n) => /실습실\s*ip[_ ]?담당자/i.test(n.trim())) ||
    workbook.SheetNames.find((n) => n.includes('실습실') && /ip/i.test(n)) ||
    workbook.SheetNames.find((n) => n.includes('실습실')) ||
    workbook.SheetNames[0];

  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    throw new Error('엑셀 시트를 읽을 수 없습니다.');
  }

  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
  });

  if (rawRows.length <= 1) {
    throw new Error('엑셀 시트에 실습실 IP 데이터가 없습니다.');
  }

  const headerRowIdx = detectMasterHeaderRowIndex(rawRows);
  const headerRow = (rawRows[headerRowIdx] || []).map(cleanHeaderText);
  const dataRows = rawRows.slice(headerRowIdx + 1);

  let ipCol = headerRow.findIndex((h) => /^ip\s*주소$/i.test(h));
  if (ipCol < 0) ipCol = headerRow.findIndex((h) => /^ip$/i.test(h));
  if (ipCol < 0) ipCol = headerRow.findIndex((h) => /ip/i.test(h));

  let computerNameCol = headerRow.findIndex((h) => /컴퓨터\s*이름|컴퓨터명/i.test(h));
  if (computerNameCol < 0) {
    computerNameCol = headerRow.findIndex((h) => /pc\s*이름|pc명|호스트/i.test(h));
  }

  let labNameCol = headerRow.findIndex((h) => /^실습실\s*이름$/i.test(h));
  if (labNameCol < 0) {
    labNameCol = headerRow.findIndex((h) => /실습실\s*이름|실습실명|실습실|구역명|구역/i.test(h));
  }

  let assigneeCol = headerRow.findIndex((h) => /^담당\s*실무사$/i.test(h));
  if (assigneeCol < 0) {
    assigneeCol = headerRow.findIndex((h) => /담당\s*실무사|실무사|담당자|담당/i.test(h));
  }

  if (ipCol < 0) {
    throw new Error(
      '엑셀 헤더에서 "IP 주소" 열을 찾을 수 없습니다. (필수 컬럼: IP 주소, 컴퓨터 이름, 실습실 이름, 담당 실무사)'
    );
  }
  if (labNameCol < 0) {
    throw new Error(
      '엑셀 헤더에서 "실습실 이름" 열을 찾을 수 없습니다. "실습실 IP_담당자" 시트 형식인지 확인해 주세요.'
    );
  }

  const uniqueMap = new Map<string, StudentIpMasterRecord>();
  let rawRowCount = 0;
  let duplicateIpCount = 0;
  let skippedEmptyIpCount = 0;

  dataRows.forEach((row) => {
    if (!Array.isArray(row)) return;
    const rawIpCell = cleanCellText(row[ipCol]);
    const computerName = computerNameCol >= 0 ? cleanCellText(row[computerNameCol]) : '';
    const rawLabName = labNameCol >= 0 ? cleanCellText(row[labNameCol]) : '';
    const rawAssignee = assigneeCol >= 0 ? cleanCellText(row[assigneeCol]) : '';

    // Completely blank trailing row
    if (!rawIpCell && !computerName && !rawLabName && !rawAssignee) {
      return;
    }

    rawRowCount += 1;
    const extractedIps = extractAllIpv4(rawIpCell);
    const normalizedIp = extractedIps[0] || rawIpCell;
    if (!normalizedIp) {
      skippedEmptyIpCount += 1;
      return;
    }

    const labName = rawLabName || '미정';
    const assignee = rawAssignee || '미배정';
    const incoming: StudentIpMasterRecord = {
      ip: normalizedIp,
      computerName,
      labName,
      assignee,
    };

    const existing = uniqueMap.get(normalizedIp);
    if (!existing) {
      uniqueMap.set(normalizedIp, incoming);
    } else {
      duplicateIpCount += 1;
      // Prefer a non-'미정' labName and non-'미배정' assignee if duplicate row has richer info
      const existingRichness =
        (existing.labName !== '미정' ? 2 : 0) +
        (existing.assignee !== '미배정' ? 2 : 0) +
        (existing.computerName ? 1 : 0);
      const incomingRichness =
        (incoming.labName !== '미정' ? 2 : 0) +
        (incoming.assignee !== '미배정' ? 2 : 0) +
        (incoming.computerName ? 1 : 0);
      if (incomingRichness > existingRichness) {
        uniqueMap.set(normalizedIp, incoming);
      }
    }
  });

  if (uniqueMap.size === 0) {
    throw new Error('유효한 IP 주소가 포함된 실습실 데이터가 없습니다.');
  }

  const uniqueIps = Array.from(uniqueMap.values()).sort((a, b) => {
    const staffDiff =
      a.assignee === b.assignee
        ? 0
        : a.assignee === '미배정'
          ? 1
          : b.assignee === '미배정'
            ? -1
            : a.assignee.localeCompare(b.assignee, 'ko');
    if (staffDiff !== 0) return staffDiff;
    const labDiff = a.labName.localeCompare(b.labName, 'ko', { numeric: true });
    if (labDiff !== 0) return labDiff;
    return compareIpv4(a.ip, b.ip);
  });

  // Group unique IPs into zones by (labName, assignee)
  const zoneGroups = new Map<
    string,
    { labName: string; assignee: string; ips: StudentIpMasterRecord[] }
  >();
  uniqueIps.forEach((rec) => {
    const key = getZoneGroupKey(rec.labName, rec.assignee);
    const group = zoneGroups.get(key) || {
      labName: rec.labName,
      assignee: rec.assignee,
      ips: [],
    };
    group.ips.push(rec);
    zoneGroups.set(key, group);
  });

  const existingByKey = new Map<string, StudentZoneRecord>();
  const existingByName = new Map<string, StudentZoneRecord>();
  currentZones.forEach((z) => {
    const key = getZoneGroupKey(z.name, z.assignee || '미배정');
    if (!existingByKey.has(key)) existingByKey.set(key, z);
    const nameKey = (z.name || '').trim();
    if (nameKey && !existingByName.has(nameKey)) existingByName.set(nameKey, z);
  });

  const matchedExistingZoneIds = new Set<string>();

  const zonePreviews: StudentMasterZonePreview[] = Array.from(zoneGroups.entries())
    .map(([groupKey, group]) => {
      const matchedPrev =
        existingByKey.get(groupKey) ||
        (group.labName !== '미정' ? existingByName.get(group.labName) : undefined);
      if (matchedPrev) matchedExistingZoneIds.add(matchedPrev.id);

      const prevTotalCount = matchedPrev ? Number(matchedPrev.totalCount) || 0 : null;
      const changeType: 'new' | 'updated' | 'same' = !matchedPrev
        ? 'new'
        : prevTotalCount !== group.ips.length ||
            (matchedPrev.assignee || '미배정').trim() !== group.assignee
          ? 'updated'
          : 'same';

      return {
        groupKey,
        labName: group.labName,
        assignee: group.assignee,
        isUndecided: group.labName === '미정',
        totalCount: group.ips.length,
        prevTotalCount,
        changeType,
        sampleIps: group.ips.slice(0, 3).map((i) => i.ip),
      };
    })
    .sort((a, b) => {
      if (a.assignee !== b.assignee) {
        if (a.assignee === '미배정') return 1;
        if (b.assignee === '미배정') return -1;
        return a.assignee.localeCompare(b.assignee, 'ko');
      }
      return a.labName.localeCompare(b.labName, 'ko', { numeric: true });
    });

  const staffMap = new Map<string, StudentMasterStaffPreview>();
  zonePreviews.forEach((z) => {
    const entry = staffMap.get(z.assignee) || {
      assignee: z.assignee,
      zoneCount: 0,
      totalCount: 0,
    };
    entry.zoneCount += 1;
    entry.totalCount += z.totalCount;
    staffMap.set(z.assignee, entry);
  });

  const staffPreviews = Array.from(staffMap.values()).sort((a, b) => {
    if (a.assignee === '미배정') return 1;
    if (b.assignee === '미배정') return -1;
    return a.assignee.localeCompare(b.assignee, 'ko');
  });

  const removedZones = currentZones
    .filter((z) => !matchedExistingZoneIds.has(z.id))
    .map((z) => ({
      id: z.id,
      name: z.name,
      assignee: z.assignee || '미배정',
      totalCount: z.totalCount,
    }));

  const undecidedIpCount = uniqueIps.filter((i) => i.labName === '미정').length;

  return {
    fileName: file.name,
    sheetName,
    rawRowCount,
    duplicateIpCount,
    skippedEmptyIpCount,
    uniqueIps,
    zonePreviews,
    staffPreviews,
    removedZones,
    undecidedIpCount,
  };
}

/**
 * Rebuilds the quarter's zones and per-IP checks cleanly from an uploaded IP master result.
 * - Auto-deletes obsolete zones (including deleted/reassigned '미정' rows).
 * - Preserves surviving per-IP check results and existing zone memos/progress.
 */
export function buildZonesFromStudentIpMaster(params: {
  quarter: string;
  parseResult: StudentIpMasterParseResult;
  currentZones: StudentZoneRecord[];
  currentIpChecks: StudentIpCheckRecord[];
}): {
  nextZones: StudentZoneRecord[];
  nextIpChecks: StudentIpCheckRecord[];
} {
  const { quarter, parseResult, currentZones, currentIpChecks } = params;
  const now = new Date();
  const updatedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;

  const nextIpChecks = reconcileStudentIpChecksWithMaster(
    parseResult.uniqueIps,
    currentIpChecks
  );

  const existingByKey = new Map<string, StudentZoneRecord>();
  const existingByName = new Map<string, StudentZoneRecord>();
  currentZones.forEach((z) => {
    const key = getZoneGroupKey(z.name, z.assignee || '미배정');
    if (!existingByKey.has(key)) existingByKey.set(key, z);
    const nameKey = (z.name || '').trim();
    if (nameKey && !existingByName.has(nameKey)) existingByName.set(nameKey, z);
  });

  const usedIds = new Set<string>();
  let nextSeq = 1;

  const nextZones: StudentZoneRecord[] = parseResult.zonePreviews.map((zp) => {
    const matchedPrev =
      existingByKey.get(zp.groupKey) ||
      (zp.labName !== '미정' ? existingByName.get(zp.labName) : undefined);

    let zoneId = matchedPrev && !usedIds.has(matchedPrev.id) ? matchedPrev.id : '';
    if (!zoneId) {
      while (usedIds.has(`SZ${String(nextSeq).padStart(2, '0')}`)) {
        nextSeq += 1;
      }
      zoneId = `SZ${String(nextSeq).padStart(2, '0')}`;
      nextSeq += 1;
    }
    usedIds.add(zoneId);

    const zoneIps = getZoneIpRecords(zp.labName, zp.assignee, nextIpChecks);
    const hasAnyCheckedIp = zoneIps.some(
      (r) => r.status !== '미이행' || r.score !== null || r.manualOverride
    );

    let checkedCount = 0;
    let status: StudentZoneStatus = '미점검';

    if (hasAnyCheckedIp) {
      const stats = summarizeZoneIpChecks(zoneIps);
      checkedCount = stats.resolvedCount;
      status = stats.allExcluded
        ? '제외'
        : zp.totalCount > 0 && checkedCount >= zp.totalCount
          ? '완료'
          : checkedCount > 0
            ? '진행중'
            : '미점검';
    } else if (matchedPrev) {
      const prevChecked = Number(matchedPrev.completedCount ?? matchedPrev.checkedCount) || 0;
      checkedCount = Math.max(0, Math.min(zp.totalCount, Math.round(prevChecked)));
      status =
        matchedPrev.status === '제외'
          ? '제외'
          : zp.totalCount > 0 && checkedCount >= zp.totalCount
            ? '완료'
            : checkedCount > 0
              ? '진행중'
              : '미점검';
    }

    return {
      id: zoneId,
      quarter,
      name: zp.labName,
      building: matchedPrev?.building || '',
      assignee: zp.assignee,
      totalCount: zp.totalCount,
      checkedCount,
      completedCount: checkedCount,
      status,
      memo: matchedPrev?.memo || '',
      updatedAt: matchedPrev?.updatedAt || updatedAt,
    };
  });

  return { nextZones, nextIpChecks };
}

/* -------------------------------------------------------------------------- */
/*  2. 내PC지키미 결과 (EsaCheckAgentList.xlsx) 학생망 전용 파싱                 */
/* -------------------------------------------------------------------------- */

const WIRELESS_IP_PREFIX = '10.248.';
const TEACHER_NET_IP_PREFIX = '10.65.';

function hasIpPrefix(raw: unknown, prefix: string): boolean {
  const s = cleanCellText(raw);
  if (!s) return false;
  if (s.startsWith(prefix)) return true;
  return extractAllIpv4(s).some((ip) => ip.startsWith(prefix));
}

export type StudentEsaRowCategory =
  | 'apply'
  | 'excluded_keep'
  | 'completed_keep'
  | 'unchanged';

export type StudentPcDiffCategory =
  | 'new_completed'
  | 'new_under_score'
  | 'protected_keep'
  | 'unchanged';

export type StudentPcProtectionReason =
  | 'excluded'
  | 'completed_keep'
  | 'completed_underscore_alert'
  | null;

export interface StudentEsaMatchedPcItem {
  ip: string;
  computerName: string;
  labName: string;
  assignee: string;
  excelComputerName: string;
  score: number | null;
  excelStatus: StudentPcStatus; // 이행완료(>=80) | 점수미달(<80) | 미이행(공란)
  prevStatus: StudentPcStatus;
  nextStatus: StudentPcStatus;
  vulnerableItems: string[];
  protectedReason: StudentPcProtectionReason;
  diffCategory: StudentPcDiffCategory;
  defaultSelected: boolean;
  hasChange: boolean;
}

export interface StudentEsaZonePreviewItem {
  zone: StudentZoneRecord;
  isUndecided: boolean;
  totalCount: number;
  prevCompletedCount: number;
  nextCompletedCount: number;
  completedPcCount: number;
  underScorePcCount: number;
  incompletePcCount: number;
  excludedPcCount: number;
  newCompletedPcCount: number;
  newUnderScorePcCount: number;
  protectedKeepPcCount: number;
  unchangedPcCount: number;
  changedPcCount: number;
  completedToUnderScoreCount: number;
  prevStatus: StudentZoneStatus;
  nextStatus: StudentZoneStatus;
  prevMemo: string;
  nextMemo: string;
  rowCategory: StudentEsaRowCategory;
  protectionLabel: string;
  defaultSelected: boolean;
  hasChange: boolean;
  pcs: StudentEsaMatchedPcItem[];
}

export interface StudentEsaParseResult {
  fileName: string;
  sheetName: string;
  totalExcelRows: number;
  matchedExcelRows: number;
  excludedWirelessCount: number;
  excludedTeacherNetCount: number;
  excludedUnregisteredCount: number;
  duplicateExcelIpCount: number;
  detailColumnHeaders: string[];
  matchedPcs: StudentEsaMatchedPcItem[];
  zonePreviews: StudentEsaZonePreviewItem[];
  counts: {
    newCompletedPcs: number;
    newUnderScorePcs: number;
    protectedKeepPcs: number;
    unchangedPcs: number;
    completedToUnderScorePcs: number;
    completedPcs: number;
    underScorePcs: number;
    incompletePcs: number;
    excludedPcs: number;
    zonesToApply: number;
    zonesExcludedKeep: number;
    zonesCompletedKeep: number;
    zonesUnchanged: number;
  };
}

function detectEsaHeaderRowIndex(rows: unknown[][]): number {
  const maxScan = Math.min(rows.length, 10);
  let bestIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < maxScan; i += 1) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;
    let hits = 0;
    for (const cell of row) {
      const h = cleanHeaderText(cell);
      if (!h) continue;
      if (/ip\s*주소|^ip$/i.test(h)) hits += 2;
      if (/컴퓨터\s*이름|컴퓨터명/i.test(h)) hits += 2;
      if (/^점수$|보안\s*점수/i.test(h)) hits += 2;
      if (/^취약$/i.test(h)) hits += 1;
    }
    if (hits > bestScore) {
      bestScore = hits;
      bestIdx = i;
    }
  }
  return bestScore >= 2 ? bestIdx : 0;
}

export async function parseStudentEsaExcel(params: {
  file: File;
  ipMasters: StudentIpMasterRecord[];
  currentIpChecks: StudentIpCheckRecord[];
  currentZones: StudentZoneRecord[];
}): Promise<StudentEsaParseResult> {
  const { file, ipMasters, currentIpChecks, currentZones } = params;

  if (ipMasters.length === 0) {
    throw new Error(
      '먼저 [1. 실습실 IP 기준표 업로드 (.xlsx)]로 학생망 IP 마스터를 등록해 주세요.'
    );
  }

  const [XLSX, buffer] = await Promise.all([import('xlsx'), file.arrayBuffer()]);
  const workbook = XLSX.read(buffer, { type: 'array' });
  if (!workbook.SheetNames.length) {
    throw new Error('엑셀 파일에 시트가 존재하지 않습니다.');
  }

  const sheetName =
    workbook.SheetNames.find((n) => n.toLowerCase().includes('esacheckagentlist')) ||
    workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    throw new Error('엑셀 시트를 읽을 수 없습니다.');
  }

  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
  });

  if (rawRows.length <= 1) {
    throw new Error('엑셀 시트에 점검 데이터 행이 없습니다.');
  }

  const headerRowIdx = detectEsaHeaderRowIndex(rawRows);
  const headerRow = (rawRows[headerRowIdx] || []).map(cleanHeaderText);
  const dataRows = rawRows.slice(headerRowIdx + 1);

  let ipCol = headerRow.findIndex((h) => /^ip\s*주소$/i.test(h));
  if (ipCol < 0) ipCol = headerRow.findIndex((h) => /^ip$/i.test(h));
  if (ipCol < 0) {
    ipCol = headerRow.findIndex((h) => /ip/i.test(h) && !/연결|접속/i.test(h));
  }
  if (ipCol < 0) ipCol = headerRow.findIndex((h) => /ip/i.test(h));

  const connectedIpCol = headerRow.findIndex(
    (h, cIdx) => cIdx !== ipCol && /연결.*ip|접속.*ip|ip\s*주소/i.test(h)
  );

  let computerNameCol = headerRow.findIndex((h) => /컴퓨터\s*이름|컴퓨터명/i.test(h));
  if (computerNameCol < 0) {
    computerNameCol = headerRow.findIndex((h) => /호스트|pc\s*이름/i.test(h));
  }

  let scoreCol = headerRow.findIndex((h) => /^점수$/i.test(h));
  if (scoreCol < 0) scoreCol = headerRow.findIndex((h) => /점수/i.test(h));

  const vulnSummaryCol = headerRow.findIndex((h) => /^취약$/i.test(h));

  if (ipCol < 0 && connectedIpCol < 0) {
    throw new Error(
      '내PC지키미 헤더에서 "IP 주소" 열을 찾을 수 없습니다. EsaCheckAgentList.xlsx 파일인지 확인해 주세요.'
    );
  }
  if (scoreCol < 0) {
    throw new Error('엑셀 헤더에서 "점수" 열을 찾을 수 없습니다.');
  }

  const coreCols = new Set(
    [ipCol, connectedIpCol, computerNameCol, scoreCol, vulnSummaryCol].filter((c) => c >= 0)
  );
  const detailColIndices: number[] = [];

  if (headerRow.length > 14) {
    const endIdx = Math.min(headerRow.length - 1, 23);
    for (let c = 14; c <= endIdx; c += 1) {
      if (!coreCols.has(c) && headerRow[c]) {
        detailColIndices.push(c);
      }
    }
    for (let c = 24; c < headerRow.length; c += 1) {
      if (!coreCols.has(c) && headerRow[c]) {
        const hasVal = dataRows.some((r) => {
          const v = cleanCellText(Array.isArray(r) ? r[c] : '');
          return v === '취약' || v === '안전' || v === '양호' || v.startsWith('취약');
        });
        if (hasVal) detailColIndices.push(c);
      }
    }
  }
  if (detailColIndices.length === 0) {
    const startSearch = Math.max(scoreCol + 1, vulnSummaryCol + 1, 0);
    for (let c = startSearch; c < headerRow.length; c += 1) {
      if (coreCols.has(c) || !headerRow[c]) continue;
      const hasVal = dataRows.some((r) => {
        const v = cleanCellText(Array.isArray(r) ? r[c] : '');
        return v === '취약' || v === '안전' || v === '양호' || v.startsWith('취약');
      });
      if (hasVal) detailColIndices.push(c);
    }
  }

  const detailColumnHeaders = detailColIndices.map((c) => headerRow[c]);

  // Exact 1:1 lookup by Student_IP_Master
  const masterIpSet = new Set(ipMasters.map((m) => m.ip));

  interface BestExcelEntry {
    rowIndex: number;
    ip: string;
    excelComputerName: string;
    score: number | null;
    vulnerableItems: string[];
  }

  const bestExcelByIp = new Map<string, BestExcelEntry>();
  let totalExcelRows = 0;
  let matchedExcelRows = 0;
  let excludedWirelessCount = 0;
  let excludedTeacherNetCount = 0;
  let excludedUnregisteredCount = 0;
  let duplicateExcelIpCount = 0;

  dataRows.forEach((row, idx) => {
    if (!Array.isArray(row)) return;
    const rawIp = ipCol >= 0 ? cleanCellText(row[ipCol]) : '';
    const rawConnectedIp = connectedIpCol >= 0 ? cleanCellText(row[connectedIpCol]) : '';
    const excelComputerName =
      computerNameCol >= 0 ? cleanCellText(row[computerNameCol]) : '';
    const rawScore = scoreCol >= 0 ? row[scoreCol] : '';

    if (!rawIp && !rawConnectedIp && !excelComputerName && cleanCellText(rawScore) === '') {
      return;
    }

    totalExcelRows += 1;

    // Step 0 (Highest priority pre-filter):
    // Completely discard wireless (10.248.x.x), teacher network (10.65.x.x),
    // and any IP not registered in Student_IP_Master BEFORE scoring or aggregation.
    if (
      hasIpPrefix(rawIp, WIRELESS_IP_PREFIX) ||
      hasIpPrefix(rawConnectedIp, WIRELESS_IP_PREFIX)
    ) {
      excludedWirelessCount += 1;
      return;
    }
    if (
      hasIpPrefix(rawIp, TEACHER_NET_IP_PREFIX) ||
      hasIpPrefix(rawConnectedIp, TEACHER_NET_IP_PREFIX)
    ) {
      excludedTeacherNetCount += 1;
      return;
    }

    const rowIps = Array.from(
      new Set([
        ...extractAllIpv4(rawIp),
        ...extractAllIpv4(rawConnectedIp),
      ])
    );
    const matchedIp =
      rowIps.find((ip) => masterIpSet.has(ip)) ||
      (rawIp && masterIpSet.has(rawIp) ? rawIp : undefined);

    if (!matchedIp) {
      excludedUnregisteredCount += 1;
      return;
    }

    matchedExcelRows += 1;
    const excelRowNumber = headerRowIdx + 2 + idx;
    const score = parseEsaScore(rawScore);
    const vulnerableItems: string[] = [];
    for (const cIdx of detailColIndices) {
      if (isVulnerableCellValue(row[cIdx])) {
        const title = headerRow[cIdx];
        if (title) vulnerableItems.push(title);
      }
    }

    const incoming: BestExcelEntry = {
      rowIndex: excelRowNumber,
      ip: matchedIp,
      excelComputerName,
      score,
      vulnerableItems,
    };

    const existing = bestExcelByIp.get(matchedIp);
    if (!existing) {
      bestExcelByIp.set(matchedIp, incoming);
    } else {
      duplicateExcelIpCount += 1;
      // Same IP appears 2+ times -> strictly prefer highest score (Math.max)
      if (incoming.score !== null && existing.score !== null) {
        const maxScore = Math.max(existing.score, incoming.score);
        if (
          incoming.score === maxScore &&
          (incoming.score > existing.score ||
            incoming.vulnerableItems.length < existing.vulnerableItems.length)
        ) {
          bestExcelByIp.set(matchedIp, { ...incoming, score: maxScore });
        }
      } else if (incoming.score !== null && existing.score === null) {
        bestExcelByIp.set(matchedIp, incoming);
      }
    }
  });

  // Build zone lookup BEFORE PC evaluation so zone-level '제외'/'완료' DB states
  // consistently protect individual PCs even on the very first upload.
  const zoneByKey = new Map<string, StudentZoneRecord>();
  const zoneByName = new Map<string, StudentZoneRecord>();
  currentZones.forEach((z) => {
    const key = getZoneGroupKey(z.name, z.assignee || '미배정');
    if (!zoneByKey.has(key)) zoneByKey.set(key, z);
    const nameKey = (z.name || '').trim();
    if (nameKey && !zoneByName.has(nameKey)) zoneByName.set(nameKey, z);
  });

  const existingCheckByIp = new Map(currentIpChecks.map((r) => [r.ip, r]));

  // Evaluate every registered student IP with protection & diff classification
  const matchedPcs: StudentEsaMatchedPcItem[] = ipMasters.map((master) => {
    const excelEntry = bestExcelByIp.get(master.ip);
    const prevCheck = existingCheckByIp.get(master.ip);
    const groupKey = getZoneGroupKey(master.labName, master.assignee);
    const parentZone =
      zoneByKey.get(groupKey) ||
      (master.labName !== '미정' ? zoneByName.get(master.labName) : undefined);

    const parentZoneExcluded = isZoneExcluded(parentZone);
    const parentZoneCompleted = Boolean(
      parentZone &&
        !parentZoneExcluded &&
        (parentZone.status === '완료' ||
          (parentZone.totalCount > 0 &&
            (Number(parentZone.completedCount ?? parentZone.checkedCount) || 0) >=
              parentZone.totalCount))
    );

    const hasExplicitPrevCheck = Boolean(
      prevCheck &&
        (prevCheck.status !== '미이행' ||
          prevCheck.manualOverride ||
          prevCheck.score !== null ||
          Boolean(prevCheck.updatedAt))
    );

    const prevStatus: StudentPcStatus = parentZoneExcluded
      ? '제외'
      : hasExplicitPrevCheck
        ? prevCheck!.status
        : parentZoneCompleted
          ? '이행완료'
          : '미이행';

    const score = excelEntry ? excelEntry.score : null;
    const vulnerableItems = excelEntry ? excelEntry.vulnerableItems : [];

    // Student-net threshold: >= 80 -> 이행완료, < 80 -> 점수미달, empty/NaN -> 미이행
    const excelStatus: StudentPcStatus =
      score !== null && score >= STUDENT_PASS_SCORE_THRESHOLD
        ? '이행완료'
        : score !== null
          ? '점수미달'
          : '미이행';

    let protectedReason: StudentPcProtectionReason = null;
    let nextStatus: StudentPcStatus = excelStatus;
    let diffCategory: StudentPcDiffCategory = 'unchanged';
    let hasChange = false;
    let defaultSelected = false;

    if (prevStatus === '제외') {
      // Rule 3: Existing '제외' PC/zone ALWAYS stays '제외' regardless of Excel score (locked OFF)
      protectedReason = 'excluded';
      nextStatus = '제외';
      diffCategory = 'protected_keep';
      hasChange = false;
      defaultSelected = false;
    } else if (prevStatus === '이행완료' && excelStatus === '점수미달') {
      // Rule 1: Existing '이행완료' PC with measured Excel score < 80 -> downgrade to '점수미달' (default ON)
      protectedReason = 'completed_underscore_alert';
      nextStatus = '점수미달';
      diffCategory = 'new_under_score';
      hasChange = true;
      defaultSelected = true;
    } else if (prevStatus === '이행완료' && excelStatus === '미이행') {
      // Rule 2: Existing '이행완료' PC with blank score in Excel -> assumed powered off, keep '이행완료' (default OFF)
      protectedReason = 'completed_keep';
      nextStatus = '이행완료';
      diffCategory = 'protected_keep';
      hasChange = false;
      defaultSelected = false;
    } else if (prevStatus !== '이행완료' && excelStatus === '이행완료') {
      // Newly transitioned to completed (>=80)
      nextStatus = '이행완료';
      diffCategory = 'new_completed';
      hasChange = true;
      defaultSelected = true;
    } else if (prevStatus !== '점수미달' && excelStatus === '점수미달') {
      // Newly detected under-score (<80)
      nextStatus = '점수미달';
      diffCategory = 'new_under_score';
      hasChange = true;
      defaultSelected = true;
    } else {
      // Status unchanged (e.g., 완료→완료, 점수미달→점수미달, 미이행→미이행)
      nextStatus = prevStatus;
      diffCategory = 'unchanged';
      const scoreOrVulnChanged =
        excelEntry !== undefined &&
        ((prevCheck?.score ?? null) !== score ||
          JSON.stringify(prevCheck?.vulnerableItems || []) !==
            JSON.stringify(vulnerableItems));
      // Update metadata if under-score PC has changed score/vulnerabilities
      hasChange = prevStatus === '점수미달' && scoreOrVulnChanged;
      defaultSelected = hasChange;
    }

    return {
      ip: master.ip,
      computerName: master.computerName || excelEntry?.excelComputerName || '',
      labName: master.labName,
      assignee: master.assignee,
      excelComputerName: excelEntry?.excelComputerName || '',
      score:
        protectedReason === 'excluded' || protectedReason === 'completed_keep'
          ? (prevCheck?.score ?? null)
          : score,
      excelStatus,
      prevStatus,
      nextStatus,
      vulnerableItems:
        protectedReason === 'excluded' || protectedReason === 'completed_keep'
          ? prevCheck?.vulnerableItems || []
          : vulnerableItems,
      protectedReason,
      diffCategory,
      defaultSelected,
      hasChange,
    };
  });

  // Group PCs by zone and evaluate zone-level diff & protections
  const pcsByZoneKey = new Map<string, StudentEsaMatchedPcItem[]>();
  matchedPcs.forEach((pc) => {
    const key = getZoneGroupKey(pc.labName, pc.assignee);
    const list = pcsByZoneKey.get(key) || [];
    list.push(pc);
    pcsByZoneKey.set(key, list);
  });

  const zonePreviews: StudentEsaZonePreviewItem[] = Array.from(pcsByZoneKey.entries())
    .map(([groupKey, pcs], idx) => {
      const sample = pcs[0];
      const existingZone =
        zoneByKey.get(groupKey) ||
        (sample.labName !== '미정' ? zoneByName.get(sample.labName) : undefined);

      const zone: StudentZoneRecord = existingZone || {
        id: `SZ-NEW-${idx + 1}`,
        name: sample.labName,
        assignee: sample.assignee,
        building: '',
        totalCount: pcs.length,
        checkedCount: 0,
        completedCount: 0,
        status: '미점검',
        memo: '',
        updatedAt: '',
      };

      const totalCount = pcs.length;
      const prevCompletedCount = Math.max(
        0,
        Math.min(
          totalCount,
          Number(zone.completedCount ?? zone.checkedCount) || 0
        )
      );
      const prevStatus: StudentZoneStatus =
        zone.status === '제외'
          ? '제외'
          : totalCount > 0 && prevCompletedCount >= totalCount
            ? '완료'
            : prevCompletedCount > 0
              ? '진행중'
              : '미점검';

      const completedPcCount = pcs.filter((p) => p.nextStatus === '이행완료').length;
      const underScorePcCount = pcs.filter((p) => p.nextStatus === '점수미달').length;
      const incompletePcCount = pcs.filter((p) => p.nextStatus === '미이행').length;
      const excludedPcCount = pcs.filter((p) => p.nextStatus === '제외').length;

      const newCompletedPcCount = pcs.filter(
        (p) => p.diffCategory === 'new_completed'
      ).length;
      const newUnderScorePcCount = pcs.filter(
        (p) => p.diffCategory === 'new_under_score'
      ).length;
      const protectedKeepPcCount = pcs.filter(
        (p) => p.diffCategory === 'protected_keep'
      ).length;
      const unchangedPcCount = pcs.filter(
        (p) => p.diffCategory === 'unchanged'
      ).length;
      const changedPcCount = pcs.filter((p) => p.hasChange).length;
      const completedToUnderScoreCount = pcs.filter(
        (p) => p.protectedReason === 'completed_underscore_alert'
      ).length;

      const nextCompletedCount = completedPcCount + excludedPcCount;
      const nextStatus: StudentZoneStatus =
        totalCount > 0 && excludedPcCount === totalCount
          ? '제외'
          : totalCount > 0 && nextCompletedCount >= totalCount
            ? '완료'
            : nextCompletedCount > 0
              ? '진행중'
              : '미점검';

      const underScorePcs = pcs
        .filter((p) => p.nextStatus === '점수미달')
        .map((p) => ({
          ip: p.ip,
          computerName: p.computerName,
          score: p.score,
          vulnerableItems: p.vulnerableItems,
        }));

      const zoneIsExcluded = isZoneExcluded(zone);
      const prevMemo = (zone.memo || '').trim();
      const nextMemo = zoneIsExcluded
        ? prevMemo
        : buildStudentZoneVulnerabilityMemo(prevMemo, underScorePcs);

      const hasZoneChange =
        !zoneIsExcluded &&
        (prevCompletedCount !== nextCompletedCount ||
          prevMemo !== nextMemo ||
          prevStatus !== nextStatus ||
          changedPcCount > 0);

      let rowCategory: StudentEsaRowCategory = 'apply';
      let protectionLabel = '';

      if (zoneIsExcluded) {
        rowCategory = 'excluded_keep';
        protectionLabel = '제외 유지';
      } else if (
        prevStatus === '완료' &&
        nextCompletedCount < prevCompletedCount &&
        completedToUnderScoreCount === 0
      ) {
        rowCategory = 'completed_keep';
        protectionLabel = '기존 완료 유지';
      } else if (!hasZoneChange) {
        if (pcs.some((p) => p.protectedReason === 'completed_keep')) {
          rowCategory = 'completed_keep';
          protectionLabel = '기존 완료 유지';
        } else if (excludedPcCount === totalCount && totalCount > 0) {
          rowCategory = 'excluded_keep';
          protectionLabel = '제외 유지';
        } else {
          rowCategory = 'unchanged';
          protectionLabel = '변경 없음';
        }
      } else {
        rowCategory = 'apply';
      }

      return {
        zone,
        isUndecided: sample.labName === '미정',
        totalCount,
        prevCompletedCount,
        nextCompletedCount,
        completedPcCount,
        underScorePcCount,
        incompletePcCount,
        excludedPcCount,
        newCompletedPcCount,
        newUnderScorePcCount,
        protectedKeepPcCount,
        unchangedPcCount,
        changedPcCount,
        completedToUnderScoreCount,
        prevStatus,
        nextStatus,
        prevMemo,
        nextMemo,
        rowCategory,
        protectionLabel,
        defaultSelected: rowCategory === 'apply',
        hasChange: hasZoneChange,
        pcs: [...pcs].sort((a, b) => compareIpv4(a.ip, b.ip)),
      };
    })
    .sort((a, b) => {
      const catOrder: Record<StudentEsaRowCategory, number> = {
        apply: 0,
        completed_keep: 1,
        excluded_keep: 2,
        unchanged: 3,
      };
      const catDiff = catOrder[a.rowCategory] - catOrder[b.rowCategory];
      if (catDiff !== 0) return catDiff;
      const staffA = a.zone.assignee || '미배정';
      const staffB = b.zone.assignee || '미배정';
      if (staffA !== staffB) {
        if (staffA === '미배정') return 1;
        if (staffB === '미배정') return -1;
        return staffA.localeCompare(staffB, 'ko');
      }
      return a.zone.name.localeCompare(b.zone.name, 'ko', { numeric: true });
    });

  const counts = {
    newCompletedPcs: matchedPcs.filter((p) => p.diffCategory === 'new_completed').length,
    newUnderScorePcs: matchedPcs.filter((p) => p.diffCategory === 'new_under_score').length,
    protectedKeepPcs: matchedPcs.filter((p) => p.diffCategory === 'protected_keep').length,
    unchangedPcs: matchedPcs.filter((p) => p.diffCategory === 'unchanged').length,
    completedToUnderScorePcs: matchedPcs.filter(
      (p) => p.protectedReason === 'completed_underscore_alert'
    ).length,
    completedPcs: matchedPcs.filter((p) => p.nextStatus === '이행완료').length,
    underScorePcs: matchedPcs.filter((p) => p.nextStatus === '점수미달').length,
    incompletePcs: matchedPcs.filter((p) => p.nextStatus === '미이행').length,
    excludedPcs: matchedPcs.filter((p) => p.nextStatus === '제외').length,
    zonesToApply: zonePreviews.filter((z) => z.rowCategory === 'apply').length,
    zonesExcludedKeep: zonePreviews.filter((z) => z.rowCategory === 'excluded_keep').length,
    zonesCompletedKeep: zonePreviews.filter((z) => z.rowCategory === 'completed_keep').length,
    zonesUnchanged: zonePreviews.filter((z) => z.rowCategory === 'unchanged').length,
  };

  return {
    fileName: file.name,
    sheetName,
    totalExcelRows,
    matchedExcelRows,
    excludedWirelessCount,
    excludedTeacherNetCount,
    excludedUnregisteredCount,
    duplicateExcelIpCount,
    detailColumnHeaders,
    matchedPcs,
    zonePreviews,
    counts,
  };
}
