import type { TeacherMasterRecord, TeacherRecord } from '../types/boan';
import { extractIpv4, readCsvFileText, splitDelimitedLine } from './importParser';
import { calcPct } from './statsHelper';

export type PrivacyFilterKey =
  | 'unprocessed_gt0'
  | 'rate_lt100'
  | 'unprocessed_ge5'
  | 'all';

export type PrivacyMasterMatchKind = 'exact' | 'ip' | 'name' | 'unmatched';

export interface PrivacyRosterRef {
  name: string;
  ipAddress: string;
  department: string;
  status?: string;
  source: 'monthly' | 'master';
}

export interface PrivacyRecordRow {
  id: string;
  rowIndex: number;
  computerName: string;
  cleanedName: string;
  rawUserName: string;
  ipAddress: string;
  department: string;
  totalFileCount: number | null;
  processedCount: number | null;
  unprocessedCount: number;
  processRate: number;
  matchKind: PrivacyMasterMatchKind;
  matchedRosterName: string;
  matchedRosterIp: string;
  matchedRosterDept: string;
  matchedRosterStatus: string;
  matchedSource: 'monthly' | 'master' | '';
}

export interface PrivacyParseResult {
  fileName: string;
  sheetName: string;
  totalRowsParsed: number;
  headerRowNumber: number;
  detectedColumns: {
    computerName: string;
    unprocessedCount: string;
    processRate: string;
    ipAddress: string;
  };
  rows: PrivacyRecordRow[];
}

const SUMMARY_ROW_NAMES = new Set([
  '합계',
  '총계',
  '소계',
  '전체',
  '평균',
  'total',
  'sum',
  'subtotal',
  'summary',
]);

function normalizeHeaderKey(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_()[\]/\\\-:·.,]/g, '');
}

function parseIntegerCell(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.round(raw));
  }
  const str = String(raw ?? '')
    .trim()
    .replace(/,/g, '')
    .replace(/(개|건|명|대)$/g, '')
    .trim();
  if (!str) return null;
  const match = /-?\d+(?:\.\d+)?/.exec(str);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : null;
}

function parseRateCell(
  raw: unknown,
  unprocessedCount: number,
  totalFileCount: number | null
): number | null {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return null;
  }

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Excel percentage cells often decode as 0..1 decimals (e.g. 0.85 -> 85%)
    if (raw > 0 && raw < 1) {
      return Math.round(raw * 1000) / 10;
    }
    if (raw === 1) {
      if (unprocessedCount === 0) return 100;
      if (totalFileCount !== null && totalFileCount > 0) {
        const derived = calcPct(
          Math.max(0, totalFileCount - unprocessedCount),
          totalFileCount
        );
        return derived >= 50 ? 100 : 1;
      }
      return 1;
    }
    return Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
  }

  const str = String(raw).trim();
  const hasPercent = str.includes('%');
  const match = /-?\d+(?:\.\d+)?/.exec(str.replace(/,/g, ''));
  if (!match) return null;
  const num = Number(match[0]);
  if (!Number.isFinite(num)) return null;

  if (!hasPercent && num > 0 && num < 1) {
    return Math.round(num * 1000) / 10;
  }
  return Math.max(0, Math.min(100, Math.round(num * 10) / 10));
}

/**
 * 컴퓨터 이름에서 교원명 자동 정제
 * - 앞부분 'AI-' (및 AI_, AI 공백) 제거
 * - 끝부분 '선생님', 'T-LT', 'T-DT', 'O-DT', 'T', 'LT', 'DT', 'AT' 접미사 반복 정리
 */
export function cleanTeacherNameFromComputerName(rawComputerName: string): string {
  let name = String(rawComputerName || '').trim();
  if (!name) return '';

  // Remove IPv4 if embedded inside computer name
  name = name.replace(
    /\(?\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}\)?/g,
    ' '
  );
  name = name.trim();

  // Strip leading AI prefix (AI-, AI_, AI )
  name = name.replace(/^AI[-_\s]+/i, '').replace(/^AI(?=[가-힣])/i, '').trim();

  // Iteratively strip trailing role/device suffixes
  let prev = '';
  let guard = 0;
  while (name && name !== prev && guard < 8) {
    prev = name;
    guard += 1;

    // 1) Multi-char compound suffixes & Korean honorific suffixes
    name = name
      .replace(/[-_\s]*(?:T[-_\s]?LT|T[-_\s]?DT|O[-_\s]?DT|T[-_\s]?AT)(?:[-_\s]*\d+)?$/i, '')
      .replace(/[-_\s]*(?:선생님|교사|샘)$/i, '')
      .trim();

    // 2) Short suffixes (LT, DT, AT, T) when preceded by Hangul or a delimiter
    name = name
      .replace(/(?:[-_\s]+|(?<=[가-힣]))(?:LT|DT|AT|T)(?:[-_\s]*\d+)?$/i, '')
      .trim();

    // Clean leftover trailing/leading delimiters
    name = name.replace(/^[-_\s]+|[-_\s]+$/g, '').trim();
  }

  return name;
}

interface ColumnMap {
  computerName: number;
  rawUserName: number;
  ipAddress: number;
  department: number;
  unprocessedCount: number;
  totalFileCount: number;
  processedCount: number;
  processRate: number;
}

function findColumnIndex(
  normalizedHeaders: string[],
  exactCandidates: string[],
  partialCandidates: string[],
  excludeIndices: Set<number> = new Set()
): number {
  for (const cand of exactCandidates) {
    const idx = normalizedHeaders.findIndex(
      (h, i) => !excludeIndices.has(i) && h === cand
    );
    if (idx !== -1) return idx;
  }
  for (const cand of partialCandidates) {
    const idx = normalizedHeaders.findIndex(
      (h, i) => !excludeIndices.has(i) && Boolean(h) && h.includes(cand)
    );
    if (idx !== -1) return idx;
  }
  return -1;
}

function detectHeaderRowAndColumns(matrix: unknown[][]): {
  headerRowIdx: number;
  columns: ColumnMap;
  rawHeaders: string[];
} {
  const maxScan = Math.min(matrix.length, 15);
  let bestIdx = 0;
  let bestScore = -1;
  let bestColumns: ColumnMap = {
    computerName: -1,
    rawUserName: -1,
    ipAddress: -1,
    department: -1,
    unprocessedCount: -1,
    totalFileCount: -1,
    processedCount: -1,
    processRate: -1,
  };
  let bestRawHeaders: string[] = [];

  for (let r = 0; r < maxScan; r += 1) {
    const row = matrix[r];
    if (!Array.isArray(row)) continue;
    const rawHeaders = row.map((cell) => String(cell ?? '').trim());
    const norm = rawHeaders.map(normalizeHeaderKey);
    if (norm.every((h) => !h)) continue;

    const used = new Set<number>();

    const computerName = findColumnIndex(
      norm,
      [
        '컴퓨터이름',
        '컴퓨터명',
        'pc이름',
        'pc명',
        '단말명',
        '단말기명',
        '호스트명',
        '장비명',
        'computername',
        'pcname',
        'hostname',
      ],
      ['컴퓨터', '단말', '호스트', 'pc명', 'pc이름'],
      used
    );
    if (computerName !== -1) used.add(computerName);

    const unprocessedCount = findColumnIndex(
      norm,
      [
        '미처리파일개수',
        '미처리파일수',
        '미처리개수',
        '미처리건수',
        '미처리파일',
        '미처리',
        '미조치파일수',
        '미조치건수',
        '미조치',
        '잔여파일수',
        '잔여건수',
        'unprocessed',
        'unprocessedcount',
        'unprocessedfiles',
      ],
      ['미처리', '미조치', '잔여파일', '잔여건수'],
      used
    );
    if (unprocessedCount !== -1) used.add(unprocessedCount);

    const processRate = findColumnIndex(
      norm,
      ['처리율', '조치율', '이행률', '완료율', '진행률', 'processrate', 'rate'],
      ['처리율', '조치율', '완료율', '이행률'],
      used
    );
    if (processRate !== -1) used.add(processRate);

    const ipAddress = findColumnIndex(
      norm,
      ['ip주소', 'ip', 'ipaddress', '아이피', '아이피주소', '단말ip', 'pcip', '호스트ip'],
      ['ip주소', '아이피', 'ip'],
      used
    );
    if (ipAddress !== -1) used.add(ipAddress);

    const totalFileCount = findColumnIndex(
      norm,
      [
        '전체파일개수',
        '전체파일수',
        '총파일개수',
        '총파일수',
        '검출파일개수',
        '검출파일수',
        '보유파일수',
        '전체건수',
        '총건수',
        '보관건수',
        '보관파일수',
        'totalfiles',
        'detectedfiles',
      ],
      ['전체파일', '총파일', '검출파일', '보유파일', '보관파일', '보관건수'],
      used
    );
    if (totalFileCount !== -1) used.add(totalFileCount);

    const processedCount = findColumnIndex(
      norm,
      [
        '처리파일개수',
        '처리파일수',
        '처리완료파일수',
        '처리건수',
        '조치완료',
        '조치건수',
        'processed',
        'processedfiles',
      ],
      ['처리파일', '처리완료', '조치완료'],
      used
    );
    if (processedCount !== -1) used.add(processedCount);

    const rawUserName = findColumnIndex(
      norm,
      ['사용자', '사용자명', '사용자이름', '이름', '성명', '교원명', '소유자', 'user', 'username', 'name'],
      ['사용자', '교원명', '성명', '소유자'],
      used
    );
    if (rawUserName !== -1) used.add(rawUserName);

    const department = findColumnIndex(
      norm,
      ['부서', '부서명', '소속', '소속부서', '그룹', '그룹명', '조직', 'department', 'dept', 'group'],
      ['부서', '소속', '그룹', '조직'],
      used
    );

    const score =
      (computerName !== -1 ? 4 : 0) +
      (unprocessedCount !== -1 ? 5 : 0) +
      (processRate !== -1 ? 3 : 0) +
      (ipAddress !== -1 ? 2 : 0) +
      (totalFileCount !== -1 ? 2 : 0) +
      (rawUserName !== -1 ? 2 : 0) +
      (department !== -1 ? 1 : 0);

    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
      bestColumns = {
        computerName,
        rawUserName,
        ipAddress,
        department,
        unprocessedCount,
        totalFileCount,
        processedCount,
        processRate,
      };
      bestRawHeaders = rawHeaders;
    }
  }

  return {
    headerRowIdx: bestIdx,
    columns: bestColumns,
    rawHeaders: bestRawHeaders,
  };
}

export function buildRosterLookup(options: {
  teachers: TeacherRecord[];
  allTeachers: TeacherRecord[];
  masterTeachers?: TeacherMasterRecord[];
}): {
  byIp: Map<string, PrivacyRosterRef>;
  byName: Map<string, PrivacyRosterRef>;
} {
  const byIp = new Map<string, PrivacyRosterRef>();
  const byName = new Map<string, PrivacyRosterRef>();

  const register = (ref: PrivacyRosterRef) => {
    const ipKey = ref.ipAddress.trim();
    const nameKey = ref.name.trim().toLowerCase();
    if (ipKey && !byIp.has(ipKey)) {
      byIp.set(ipKey, ref);
    }
    if (nameKey && !byName.has(nameKey)) {
      byName.set(nameKey, ref);
    }
  };

  // Priority 1: Current month teachers
  options.teachers.forEach((t) => {
    register({
      name: (t.name || '').trim(),
      ipAddress: (t.ipAddress || extractIpv4(t.pcInfo || '')).trim(),
      department: (t.department || '').trim(),
      status: t.status,
      source: 'monthly',
    });
  });

  // Priority 2: Master teachers
  (options.masterTeachers || []).forEach((m) => {
    register({
      name: (m.name || '').trim(),
      ipAddress: (m.ipAddress || extractIpv4(m.pcInfo || '')).trim(),
      department: (m.department || '').trim(),
      status: m.defaultStatus,
      source: 'master',
    });
  });

  // Priority 3: All historical monthly teachers
  options.allTeachers.forEach((t) => {
    register({
      name: (t.name || '').trim(),
      ipAddress: (t.ipAddress || extractIpv4(t.pcInfo || '')).trim(),
      department: (t.department || '').trim(),
      status: t.status,
      source: 'monthly',
    });
  });

  return { byIp, byName };
}

export function matchPrivacyRowsAgainstRoster(
  rows: PrivacyRecordRow[],
  roster: {
    teachers: TeacherRecord[];
    allTeachers: TeacherRecord[];
    masterTeachers?: TeacherMasterRecord[];
  }
): PrivacyRecordRow[] {
  const { byIp, byName } = buildRosterLookup(roster);

  return rows.map((row) => {
    const ipKey = row.ipAddress.trim();
    const cleanedKey = row.cleanedName.trim().toLowerCase();
    const rawUserKey = row.rawUserName.trim().toLowerCase();

    const matchedByIp = ipKey ? byIp.get(ipKey) : undefined;
    const matchedByName =
      (cleanedKey ? byName.get(cleanedKey) : undefined) ||
      (rawUserKey ? byName.get(rawUserKey) : undefined);

    let matchKind: PrivacyMasterMatchKind = 'unmatched';
    let target: PrivacyRosterRef | undefined;

    if (matchedByIp && matchedByName) {
      if (
        matchedByIp.name.trim().toLowerCase() ===
        matchedByName.name.trim().toLowerCase()
      ) {
        matchKind = 'exact';
        target = matchedByIp;
      } else {
        matchKind = 'ip';
        target = matchedByIp;
      }
    } else if (matchedByIp) {
      matchKind = 'ip';
      target = matchedByIp;
    } else if (matchedByName) {
      matchKind = 'name';
      target = matchedByName;
    }

    return {
      ...row,
      matchKind,
      matchedRosterName: target?.name || '',
      matchedRosterIp: target?.ipAddress || '',
      matchedRosterDept: target?.department || '',
      matchedRosterStatus: target?.status || '',
      matchedSource: target?.source || '',
    };
  });
}

export async function parsePrivacyReportFile(
  file: File,
  roster: {
    teachers: TeacherRecord[];
    allTeachers: TeacherRecord[];
    masterTeachers?: TeacherMasterRecord[];
  }
): Promise<PrivacyParseResult> {
  const lowerName = file.name.toLowerCase();
  const isCsv = lowerName.endsWith('.csv') || lowerName.endsWith('.txt');

  let matrix: unknown[][] = [];
  let sheetName = 'CSV';

  if (isCsv) {
    const text = await readCsvFileText(file);
    matrix = text
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0)
      .map((line) => splitDelimitedLine(line));
  } else {
    const [XLSX, buffer] = await Promise.all([import('xlsx'), file.arrayBuffer()]);
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('엑셀 파일에서 시트를 찾을 수 없습니다.');
    }
    sheetName = firstSheetName;
    const worksheet = workbook.Sheets[firstSheetName];
    matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      defval: '',
      raw: true,
    });
  }

  if (matrix.length === 0) {
    throw new Error('파일에 읽을 수 있는 데이터가 없습니다.');
  }

  const { headerRowIdx, columns, rawHeaders } = detectHeaderRowAndColumns(matrix);

  if (columns.unprocessedCount === -1 && columns.totalFileCount === -1) {
    throw new Error(
      "파일에서 '미처리 파일 개수' 또는 '미처리 건수' 열을 찾지 못했습니다. 헤더 열 이름을 확인해 주세요."
    );
  }
  if (columns.computerName === -1 && columns.rawUserName === -1) {
    throw new Error(
      "파일에서 '컴퓨터 이름' 또는 '사용자' 열을 찾지 못했습니다. 헤더 열 이름을 확인해 주세요."
    );
  }

  const parsedRows: PrivacyRecordRow[] = [];

  for (let i = headerRowIdx + 1; i < matrix.length; i += 1) {
    const row = matrix[i];
    if (!Array.isArray(row) || row.every((c) => String(c ?? '').trim() === '')) {
      continue;
    }

    const computerName =
      columns.computerName !== -1 ? String(row[columns.computerName] ?? '').trim() : '';
    const rawUserName =
      columns.rawUserName !== -1 ? String(row[columns.rawUserName] ?? '').trim() : '';

    const primaryLabel = (computerName || rawUserName).trim();
    if (!primaryLabel) continue;
    if (SUMMARY_ROW_NAMES.has(primaryLabel.toLowerCase())) continue;

    let ipAddress =
      columns.ipAddress !== -1
        ? extractIpv4(String(row[columns.ipAddress] ?? '')) ||
          String(row[columns.ipAddress] ?? '').trim()
        : '';
    if (!ipAddress) {
      for (const cell of row) {
        const foundIp = extractIpv4(String(cell ?? ''));
        if (foundIp) {
          ipAddress = foundIp;
          break;
        }
      }
    }

    // 긴 조직/부서 경로('/서울특별시교육청/...')는 화면 혼잡 및 불필요한 저장을 막기 위해 비움
    const department = '';

    const totalFileCount =
      columns.totalFileCount !== -1 ? parseIntegerCell(row[columns.totalFileCount]) : null;
    const processedCount =
      columns.processedCount !== -1 ? parseIntegerCell(row[columns.processedCount]) : null;
    let unprocessedCount =
      columns.unprocessedCount !== -1
        ? parseIntegerCell(row[columns.unprocessedCount])
        : null;

    if (unprocessedCount === null) {
      if (totalFileCount !== null && processedCount !== null) {
        unprocessedCount = Math.max(0, totalFileCount - processedCount);
      } else if (totalFileCount !== null) {
        unprocessedCount = totalFileCount;
      } else {
        unprocessedCount = 0;
      }
    }

    const parsedRate =
      columns.processRate !== -1
        ? parseRateCell(row[columns.processRate], unprocessedCount, totalFileCount)
        : null;

    let processRate: number;
    if (parsedRate !== null) {
      processRate = parsedRate;
    } else if (totalFileCount !== null && totalFileCount > 0) {
      const done =
        processedCount !== null
          ? Math.min(totalFileCount, processedCount)
          : Math.max(0, totalFileCount - unprocessedCount);
      processRate = calcPct(done, totalFileCount);
    } else if (unprocessedCount === 0) {
      processRate = 100;
    } else {
      processRate = 0;
    }

    const cleanedFromPc = cleanTeacherNameFromComputerName(computerName);
    const cleanedName = cleanedFromPc || cleanTeacherNameFromComputerName(rawUserName) || primaryLabel;

    parsedRows.push({
      id: `PR_${i}_${primaryLabel}`,
      rowIndex: i + 1,
      computerName: computerName || rawUserName,
      cleanedName,
      rawUserName,
      ipAddress,
      department,
      totalFileCount,
      processedCount,
      unprocessedCount,
      processRate,
      matchKind: 'unmatched',
      matchedRosterName: '',
      matchedRosterIp: '',
      matchedRosterDept: '',
      matchedRosterStatus: '',
      matchedSource: '',
    });
  }

  // Sort by unprocessedCount DESC, then processRate ASC, then cleanedName ASC
  parsedRows.sort((a, b) => {
    if (b.unprocessedCount !== a.unprocessedCount) {
      return b.unprocessedCount - a.unprocessedCount;
    }
    if (a.processRate !== b.processRate) {
      return a.processRate - b.processRate;
    }
    return a.cleanedName.localeCompare(b.cleanedName, 'ko');
  });

  const matchedRows = matchPrivacyRowsAgainstRoster(parsedRows, roster);

  return {
    fileName: file.name,
    sheetName,
    totalRowsParsed: matchedRows.length,
    headerRowNumber: headerRowIdx + 1,
    detectedColumns: {
      computerName:
        columns.computerName !== -1
          ? rawHeaders[columns.computerName]
          : columns.rawUserName !== -1
            ? rawHeaders[columns.rawUserName]
            : '-',
      unprocessedCount:
        columns.unprocessedCount !== -1
          ? rawHeaders[columns.unprocessedCount]
          : columns.totalFileCount !== -1
            ? `${rawHeaders[columns.totalFileCount]}(산출)`
            : '-',
      processRate:
        columns.processRate !== -1 ? rawHeaders[columns.processRate] : '자동 계산',
      ipAddress:
        columns.ipAddress !== -1 ? rawHeaders[columns.ipAddress] : '자동 추출/없음',
    },
    rows: matchedRows,
  };
}

export function getPrivacyFilterLabel(filter: PrivacyFilterKey): string {
  switch (filter) {
    case 'unprocessed_gt0':
      return '미처리 1건 이상 전체';
    case 'rate_lt100':
      return '처리율 100% 미만';
    case 'unprocessed_ge5':
      return '미처리 5건 이상';
    case 'all':
      return '전체 PC 보기';
  }
}

export function filterPrivacyRows(
  rows: PrivacyRecordRow[],
  filter: PrivacyFilterKey,
  matchFilter: 'all' | 'matched' | 'unmatched' = 'all',
  searchQuery = ''
): PrivacyRecordRow[] {
  const q = searchQuery.trim().toLowerCase();

  return rows.filter((row) => {
    if (filter === 'unprocessed_gt0' && row.unprocessedCount <= 0) return false;
    if (filter === 'rate_lt100' && !(row.processRate < 100 || row.unprocessedCount > 0)) {
      return false;
    }
    if (filter === 'unprocessed_ge5' && row.unprocessedCount < 5) return false;

    if (matchFilter === 'matched' && row.matchKind === 'unmatched') return false;
    if (matchFilter === 'unmatched' && row.matchKind !== 'unmatched') return false;

    if (q) {
      const hay = `${row.cleanedName} ${row.matchedRosterName} ${row.computerName} ${row.ipAddress} ${row.matchedRosterIp}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

/**
 * 마스터 대조(IP·이름 일치)가 확인된 경우 마스터 확정 이름을 최우선으로 반환하고,
 * 미등록(unmatched)인 경우 CSV 정제 교원명을 반환합니다.
 */
export function getPrivacyDisplayTeacherName(
  row: Pick<PrivacyRecordRow, 'matchKind' | 'matchedRosterName' | 'cleanedName'>
): string {
  if (row.matchKind !== 'unmatched' && row.matchedRosterName?.trim()) {
    return row.matchedRosterName.trim();
  }
  return row.cleanedName.trim();
}

export function buildPrivacyManagerReportText(options: {
  month: string;
  allRows: PrivacyRecordRow[];
  filteredRows: PrivacyRecordRow[];
  filter: PrivacyFilterKey;
  includeComputerName?: boolean;
  hasPrevMonthData?: boolean;
  repeatInfoByRowId?: Record<
    string,
    {
      isPrevMonthUnprocessed: boolean;
      consecutiveMonths: number;
      prevMonthKey: string;
      prevMonthCount: number;
    }
  >;
}): string {
  const {
    month,
    allRows,
    filteredRows,
    filter,
    hasPrevMonthData = false,
    repeatInfoByRowId = {},
  } = options;

  const monthMatch = /^(\d{4})-(\d{2})$/.exec(String(month || '').trim());
  const monthNum = monthMatch ? Number(monthMatch[2]) : new Date().getMonth() + 1;

  const totalPcs = allRows.length;
  const unprocessedAll = allRows.filter((r) => r.unprocessedCount > 0);
  const totalUnprocessedFiles = unprocessedAll.reduce(
    (sum, r) => sum + r.unprocessedCount,
    0
  );
  const completedPcs = Math.max(0, totalPcs - unprocessedAll.length);
  const overallDonePct = calcPct(completedPcs, totalPcs);

  const repeatRows = unprocessedAll
    .filter((r) => repeatInfoByRowId[r.id]?.isPrevMonthUnprocessed)
    .sort((a, b) => {
      const ca = repeatInfoByRowId[a.id]?.consecutiveMonths || 0;
      const cb = repeatInfoByRowId[b.id]?.consecutiveMonths || 0;
      if (cb !== ca) return cb - ca;
      return b.unprocessedCount - a.unprocessedCount;
    });

  const formatRepeatSummaryLine = (): string | null => {
    if (!hasPrevMonthData && repeatRows.length === 0) return null;
    if (repeatRows.length === 0) {
      return '- 전월 대비 연속 미처리: 0명 (반복 미처리 없음)';
    }
    const maxPreview = 8;
    const nameTokens = repeatRows.slice(0, maxPreview).map((r) => {
      const info = repeatInfoByRowId[r.id];
      const baseName = getPrivacyDisplayTeacherName(r);
      return info && info.consecutiveMonths >= 3
        ? `${baseName}(${info.consecutiveMonths}개월 연속)`
        : baseName;
    });
    const suffix =
      repeatRows.length > maxPreview ? ` 외 ${repeatRows.length - maxPreview}명` : '';
    return `- 전월 대비 연속 미처리: ${repeatRows.length}명 (${nameTokens.join(', ')}${suffix})`;
  };

  const ssamPcResetGuideLine =
    '※ 개인정보보안 처리 상 비밀번호를 분실하신 분은 쌤PC( https://pc119.srider.kr )에 접속해 1번 항목(내PC지키미 비번 초기화)으로 접수해 주시면 원격으로 초기화해 드리겠습니다.';

  const lines: string[] = [
    '부장님, 안녕하세요.',
    `${monthNum}월 개인정보처리 현황 보고서를 보내드립니다.`,
    '',
    `[${monthNum}월 개인정보 보관·미처리 점검 요약]`,
    `- 전체 점검 대상 PC: ${totalPcs}대 (처리 완료 ${completedPcs}대 · 완료율 ${overallDonePct.toFixed(1)}%)`,
    `- 미처리 발생 인원: ${unprocessedAll.length}명 (미처리 파일 총 ${totalUnprocessedFiles}건)`,
  ];

  const repeatSummaryLine = formatRepeatSummaryLine();

  if (filteredRows.length === 0) {
    if (repeatSummaryLine) {
      lines.push(repeatSummaryLine);
    }
    lines.push('');
    lines.push(
      unprocessedAll.length === 0
        ? `- 전 교원 개인정보 파일 처리가 완료되어 ${monthNum}월 미처리 대상이 없습니다.`
        : `- 선택된 기준(${getPrivacyFilterLabel(filter)})에 해당하는 미처리 대상이 없습니다.`
    );
    lines.push('');
    lines.push(ssamPcResetGuideLine);
    lines.push('');
    lines.push('감사합니다.');
    return lines.join('\n').trim();
  }

  lines.push('');
  lines.push(
    `[미처리 대상자 현황 (${getPrivacyFilterLabel(filter)} · ${filteredRows.length}명, 미처리 건수순)]`
  );

  filteredRows.forEach((row, idx) => {
    const displayName = getPrivacyDisplayTeacherName(row);
    const ipText = row.ipAddress || row.matchedRosterIp;
    const ipPart = ipText ? ` (${ipText})` : '';
    const repeatInfo = repeatInfoByRowId[row.id];
    const repeatBadgeText = repeatInfo?.isPrevMonthUnprocessed
      ? repeatInfo.consecutiveMonths >= 3
        ? ` · ${repeatInfo.consecutiveMonths}개월 연속 미처리`
        : ' · 전월 미처리'
      : '';
    lines.push(
      `${idx + 1}. ${displayName}${ipPart} — 미처리 ${row.unprocessedCount}건 (처리율 ${row.processRate.toFixed(1)}%)${repeatBadgeText}`
    );
  });

  if (repeatSummaryLine) {
    lines.push('');
    lines.push(repeatSummaryLine.replace(/^-\s*/, ''));
  }

  lines.push('');
  lines.push(
    '미처리 파일이 남아 있는 교원분들께는 개별 안내 후 조치 완료 여부를 재확인하겠습니다.'
  );
  lines.push(ssamPcResetGuideLine);
  lines.push('');
  lines.push('감사합니다.');

  return lines.join('\n').trim();
}

export function downloadPrivacySampleCsv(): void {
  if (typeof window === 'undefined') return;
  const csv = [
    '부서,컴퓨터 이름,IP 주소,전체 파일 개수,처리 파일 개수,미처리 파일 개수,처리율',
    '교무기획부,AI-조인호T-LT,10.65.77.1,15,9,6,60.0%',
    '연구부,AI-김민수선생님,10.65.77.2,12,8,4,66.7%',
    '학생안전부,이서연-T-DT,10.65.77.3,8,6,2,75.0%',
    '진로상담부,박지훈O-DT,10.65.77.4,10,9,1,90.0%',
    '정보부,최유진LT,10.65.77.5,20,20,0,100.0%',
    '행정실,정우성AT,10.65.77.6,5,5,0,100.0%',
  ].join('\n');

  const bomContent = `\uFEFF${csv.replace(/\r?\n/g, '\r\n')}`;
  const blob = new Blob([bomContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = '보안ON_개인정보_보관건수_샘플.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface DetectedFilenameMonth {
  detectedMonth: string; // YYYY-MM
  year: number;
  monthNum: number;
  koreanLabel: string; // e.g. "2026년 03월"
}

/**
 * 업로드된 파일명에서 월 정보(_03월, 03월, 3월, 2026-03, 2026년 3월, 202603 등)를
 * 정규식으로 자동 감지합니다. 연도가 명시되지 않은 경우 현재 선택된 기준 월의 연도를 사용합니다.
 */
export function detectMonthFromFilename(
  fileName: string,
  currentMonth: string
): DetectedFilenameMonth | null {
  const rawName = String(fileName || '').trim();
  if (!rawName) return null;

  // 확장자 제거 (예: .xlsx, .xls, .csv)
  const baseName = rawName.replace(/\.(xlsx|xls|csv|txt)$/i, '');

  const fallbackYearMatch = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(currentMonth || '').trim());
  const fallbackYear = fallbackYearMatch
    ? Number(fallbackYearMatch[1])
    : new Date().getFullYear();

  const buildResult = (year: number, monthNum: number): DetectedFilenameMonth | null => {
    if (!Number.isInteger(year) || year < 2000 || year > 2099) return null;
    if (!Number.isInteger(monthNum) || monthNum < 1 || monthNum > 12) return null;
    const mm = String(monthNum).padStart(2, '0');
    return {
      detectedMonth: `${year}-${mm}`,
      year,
      monthNum,
      koreanLabel: `${year}년 ${mm}월`,
    };
  };

  // 1) 명시적 4자리 연도 + 월: "2026년 03월", "2026년3월"
  const fullKoreanYearMonth = /(?:^|[^\d])(20\d{2})\s*년\s*(0?[1-9]|1[0-2])\s*월/.exec(baseName);
  if (fullKoreanYearMonth) {
    return buildResult(Number(fullKoreanYearMonth[1]), Number(fullKoreanYearMonth[2]));
  }

  // 2) 2자리 연도 + 월: "26년 03월", "26년3월"
  const shortKoreanYearMonth = /(?:^|[^\d])(\d{2})\s*년\s*(0?[1-9]|1[0-2])\s*월/.exec(baseName);
  if (shortKoreanYearMonth) {
    return buildResult(2000 + Number(shortKoreanYearMonth[1]), Number(shortKoreanYearMonth[2]));
  }

  // 3) 명시적 YYYY-MM / YYYY.MM / YYYY_MM (뒤에 일자(-DD)가 붙지 않은 연월 표기 우선)
  const sepYearMonthOnly =
    /(?:^|[^\d])(20\d{2})[-._/](0?[1-9]|1[0-2])(?=$|[^\d])/.exec(baseName);
  if (sepYearMonthOnly) {
    // 뒤에 "-DD" 등 일자가 이어지는지 확인 (예: "_03월_2026-12-17"처럼 추출일자가 함께 있는 경우 4번 '03월'을 우선)
    const matchEnd = sepYearMonthOnly.index + sepYearMonthOnly[0].length;
    const rest = baseName.slice(matchEnd);
    const followedByDay = /^[-._/](0?[1-9]|[12]\d|3[01])(?=$|[^\d])/.test(rest);
    if (!followedByDay) {
      return buildResult(Number(sepYearMonthOnly[1]), Number(sepYearMonthOnly[2]));
    }
  }

  // 4) 한국어 월 표기: "_03월", "03월", "3월", "(11월)" 등
  const koreanMonthOnly = /(?:^|[^\d])(0?[1-9]|1[0-2])\s*월/.exec(baseName);
  if (koreanMonthOnly) {
    return buildResult(fallbackYear, Number(koreanMonthOnly[1]));
  }

  // 5) 구분자가 있는 전체 날짜: "2026-03-31", "2026.03.31"
  const fullSepDate =
    /(?:^|[^\d])(20\d{2})[-._/](0?[1-9]|1[0-2])[-._/](0?[1-9]|[12]\d|3[01])(?=$|[^\d])/.exec(
      baseName
    );
  if (fullSepDate) {
    return buildResult(Number(fullSepDate[1]), Number(fullSepDate[2]));
  }

  // 6) 숫자 6자리/8자리 연월 표기: "202603", "20260331"
  const compactYearMonth =
    /(?:^|[^\d])(20\d{2})(0[1-9]|1[0-2])(?:(?:0[1-9]|[12]\d|3[01]))?(?=$|[^\d])/.exec(baseName);
  if (compactYearMonth) {
    return buildResult(Number(compactYearMonth[1]), Number(compactYearMonth[2]));
  }

  return null;
}

