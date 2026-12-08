import {
  TEACHER_STATUS_LIST,
  type StudentZoneMasterRecord,
  type TeacherCheckStatus,
  type TeacherMasterRecord,
} from '../types/boan';

export interface ParsedTeacherImportRow extends TeacherMasterRecord {
  lineNo: number;
}

export interface ParsedTeacherImportResult {
  rows: ParsedTeacherImportRow[];
  skippedLines: number[];
  headerSkipped: boolean;
}

export type TeacherImportDiffKind = 'rename' | 'new' | 'same';

export interface TeacherImportPreviewItem {
  key: string;
  lineNo: number;
  ipAddress: string;
  name: string;
  department: string;
  pcInfo: string;
  defaultStatus: TeacherCheckStatus;
  memo: string;
  diffKind: TeacherImportDiffKind;
  matchedMasterId?: string;
  existingName?: string;
  existingStatus?: TeacherCheckStatus;
  existingMemo?: string;
  isPublicOrFacility: boolean;
  isMultiIp: boolean;
  multiIpCount: number;
  isDuplicateIpInImport: boolean;
  selected: boolean;
  renameDecision: 'update' | 'keep';
}

export interface ParsedStudentImportResult {
  rows: StudentZoneMasterRecord[];
  skippedLines: number[];
  headerSkipped: boolean;
}

export interface StaffImportSummary {
  assignee: string;
  zoneCount: number;
  totalCount: number;
}

const IPV4_REGEX = /\b((?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3})\b/;

const PUBLIC_OR_FACILITY_REGEX =
  /성적처리실|성적처리|이사장실|이사장|교장실|교감실|문서고|에어컨제어|에어컨|냉난방|전력|관제|공용|공유|실무|시설|행정|보건|당직|숙직|방송|프린터|복합기|교탁|서버|회의|관리|실습|도서|급식|경비|안내|예비|공실|비품|키오스크|전자칠판|스캐너|자료실|인쇄|방과후|돌봄|상담|지원실|주차|출입|출결|무선|임시|테스트|미사용|대기|cctv|nas|\bap\b|노트북\s*\d|pc\s*\d/i;

/**
 * 문자열에서 유효한 IPv4 주소 추출
 */
export function extractIpv4(value: string | undefined | null): string {
  const match = IPV4_REGEX.exec(String(value || '').trim());
  return match ? match[1] : '';
}

/**
 * 기존 마스터/교원 레코드에서 IP 주소 해석 (ipAddress 우선, 없으면 pcInfo에서 추출)
 */
export function resolveTeacherIp(record: {
  ipAddress?: string;
  pcInfo?: string;
}): string {
  const direct = (record.ipAddress || '').trim();
  if (direct) return direct;
  return extractIpv4(record.pcInfo || '');
}

/**
 * 공용·실무·시설·장비 추정 이름 여부 판별
 * (성적처리실, 이사장실, 문서고, 에어컨제어 등 포함)
 */
export function isPublicOrFacilityName(name: string): boolean {
  const cleaned = String(name || '').trim();
  if (!cleaned) return false;
  return PUBLIC_OR_FACILITY_REGEX.test(cleaned);
}

/**
 * 이전 월 계산 (예: '2026-12' -> '2026-11', '2026-01' -> '2025-12')
 */
export function getPreviousMonth(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(String(month || '').trim());
  if (!match) {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  let year = Number(match[1]);
  let m = Number(match[2]) - 1;
  if (m < 1) {
    m = 12;
    year -= 1;
  }
  return `${year}-${String(m).padStart(2, '0')}`;
}

/**
 * 직전 분기 계산 (예: '2026-4Q' -> '2026-3Q', '2026-1Q' -> '2025-4Q')
 */
export function getPreviousQuarter(quarter: string): string {
  const match = /^(\d{4})-([1-4])Q$/.exec(String(quarter || '').trim());
  if (!match) {
    const now = new Date();
    const y = now.getFullYear();
    const q = Math.floor(now.getMonth() / 3) + 1;
    return q === 1 ? `${y - 1}-4Q` : `${y}-${q - 1}Q`;
  }
  let year = Number(match[1]);
  let q = Number(match[2]) - 1;
  if (q < 1) {
    q = 4;
    year -= 1;
  }
  return `${year}-${q}Q`;
}

/**
 * CSV 파일 읽기
 * - UTF-8(BOM 포함/미포함) 엄격 디코딩(fatal: true) 우선 시도
 * - UTF-8이 아니면 브라우저 표준 EUC-KR(CP949 / Windows-949)로 자동 폴백해 한글 깨짐 방지
 */
export async function readCsvFileText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // UTF-8 BOM (EF BB BF)가 명시된 경우 UTF-8로 디코딩
  const hasUtf8Bom =
    bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;

  let text = '';
  if (hasUtf8Bom) {
    text = new TextDecoder('utf-8').decode(buffer);
  } else {
    try {
      // 유효한 UTF-8 바이트 시퀀스인지 엄격하게 검증
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      // 한글 엑셀(CP949/EUC-KR) CSV 자동 디코딩
      try {
        text = new TextDecoder('euc-kr').decode(buffer);
      } catch {
        text = new TextDecoder('utf-8').decode(buffer);
      }
    }
  }

  return text.replace(/^\uFEFF/, '');
}

/**
 * 샘플 CSV 파일 다운로드 (UTF-8 BOM 포함 → 한글 엑셀에서도 깨짐 없이 바로 열림)
 */
function triggerCsvDownload(csvBody: string, fileName: string): void {
  if (typeof window === 'undefined') return;
  const bomContent = `\uFEFF${csvBody.replace(/\r?\n/g, '\r\n')}`;
  const blob = new Blob([bomContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadTeacherSampleCsv(): void {
  const csv = [
    'IP 주소,사용자/용도',
    '10.65.77.1,조인호',
    '10.65.77.2,김민수',
    '10.65.77.3,이서연',
    '10.65.77.10,성적처리실',
    '10.65.77.11,이사장실',
    '10.65.77.12,문서고',
    '10.65.77.13,에어컨제어',
  ].join('\n');
  triggerCsvDownload(csv, '보안ON_교사망_마스터_샘플.csv');
}

export function downloadStudentSampleCsv(): void {
  const csv = [
    '담당 실무사,실습실명,PC 수',
    '김선자,도제반(2-9),20',
    '김선자,3실습실,35',
    '김수지,4학년 교실(1~6반),36',
    '김진영,5학년 교실(1~6반),36',
    '서유빈,도서실 검색 PC,24',
  ].join('\n');
  triggerCsvDownload(csv, '보안ON_학생망_마스터_샘플.csv');
}

/**
 * 탭 또는 쉼표(CSV 따옴표 포함) 한 줄 파싱 및 앞뒤 공백 정리
 */
export function splitDelimitedLine(line: string): string[] {
  if (line.includes('\t')) {
    return line.split('\t').map((cell) => cell.trim().replace(/^"(.*)"$/, '$1').trim());
  }

  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeHeaderToken(cell: string): string {
  return String(cell || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_()[\]-]/g, '');
}

function isTeacherHeaderRow(cells: string[]): boolean {
  // 실제 IPv4 주소가 들어 있으면 데이터 행
  if (cells.some((c) => Boolean(extractIpv4(c)))) {
    return false;
  }

  const tokens = cells.slice(0, 4).map(normalizeHeaderToken).filter(Boolean);
  if (tokens.length === 0) return false;

  const ipHeaderSet = ['ip주소', 'ip', 'ipaddress', '아이피', '아이피주소', 'pcip', '호스트ip'];
  const nameHeaderSet = [
    '사용자/용도',
    '사용자용도',
    '사용자',
    '용도',
    '이름',
    '성명',
    '교원명',
    '성명/용도',
    'name',
    'user',
    'username',
  ];
  const auxHeaderSet = [
    '부서',
    '부서/학년',
    '부서학년',
    '소속',
    'pc정보',
    '기본상태',
    '상태',
    '메모',
    '비고',
    'department',
    'status',
    'memo',
  ];

  const hasIpHeader = tokens.some((t) => ipHeaderSet.some((k) => t === k || t.includes('ip주소')));
  const hasNameHeader = tokens.some((t) =>
    nameHeaderSet.some((k) => t === k || t.includes('사용자/용도') || t.includes('사용자용도'))
  );
  const hasAuxHeader = tokens.some((t) => auxHeaderSet.some((k) => t === k));

  if (hasIpHeader && (hasNameHeader || tokens.length <= 2)) return true;
  if (hasNameHeader && (hasIpHeader || hasAuxHeader || tokens.length === 1)) return true;
  return false;
}

function isStudentHeaderRow(cells: string[]): boolean {
  // 3번째 열이 순수 숫자(대수)라면 데이터 행으로 판별
  const col2Numeric = (cells[2] || '').trim().replace(/대$/, '');
  if (col2Numeric && /^\d+$/.test(col2Numeric)) {
    return false;
  }

  const tokens = cells.slice(0, 4).map(normalizeHeaderToken).filter(Boolean);
  if (tokens.length === 0) return false;

  const staffKeywords = ['담당실무사', '실무사', '담당자', '담당', 'assignee', 'staff', 'manager'];
  const zoneKeywords = ['실습실명', '실습실', '구역명', '구역', '교실명', '장소', 'zone', 'lab', 'room'];
  const countKeywords = ['pc수', '배정대수', '대수', '수량', 'pc대수', 'count', 'totalcount'];

  const hasStaff = tokens.some((t) => staffKeywords.some((k) => t === k || t.includes('실무사')));
  const hasZone = tokens.some((t) =>
    zoneKeywords.some((k) => t === k || t.includes('실습실') || t.includes('구역'))
  );
  const hasCount = tokens.some((t) => countKeywords.some((k) => t === k || t.includes('pc수')));

  return (hasStaff && (hasZone || hasCount)) || (hasZone && hasCount);
}

function parseStatusValue(raw: string | undefined): TeacherCheckStatus | null {
  const cleaned = String(raw || '').trim() as TeacherCheckStatus;
  return TEACHER_STATUS_LIST.includes(cleaned) ? cleaned : null;
}

/**
 * 교원 명단 CSV/텍스트 파싱
 * 기본 2열 형식: IP 주소, 사용자/용도 (예: 10.65.77.1,조인호)
 */
export function parseTeacherImportText(rawText: string): ParsedTeacherImportResult {
  const lines = String(rawText || '').split(/\r?\n/);
  const rows: ParsedTeacherImportRow[] = [];
  const skippedLines: number[] = [];
  const stamp = String(Date.now()).slice(-5);

  let firstNonEmptySeen = false;
  let headerSkipped = false;

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) return;

    const cells = splitDelimitedLine(line);
    if (cells.every((c) => !c)) return;

    if (!firstNonEmptySeen) {
      firstNonEmptySeen = true;
      if (isTeacherHeaderRow(cells)) {
        headerSkipped = true;
        return;
      }
    }

    const col0 = (cells[0] || '').trim();
    const col1 = (cells[1] || '').trim();
    const col2 = (cells[2] || '').trim();
    const col3 = (cells[3] || '').trim();
    const col4 = (cells[4] || '').trim();

    const ipInCol0 = extractIpv4(col0);
    const ipInCol1 = extractIpv4(col1);
    const ipInCol2 = extractIpv4(col2);

    let ipAddress = '';
    let name = '';
    let department = '';
    let pcInfo = '';
    let defaultStatus: TeacherCheckStatus = '미이행';
    let memo = '';

    if (ipInCol0) {
      ipAddress = ipInCol0;
      name = col1;
      const st2 = parseStatusValue(col2);
      const st3 = parseStatusValue(col3);
      if (st2) {
        defaultStatus = st2;
        memo = col3;
      } else if (st3) {
        department = col2;
        defaultStatus = st3;
        memo = col4;
      } else {
        memo = col2;
      }
    } else if (ipInCol1) {
      name = col0;
      ipAddress = ipInCol1;
      const st2 = parseStatusValue(col2);
      if (st2) {
        defaultStatus = st2;
        memo = col3;
      } else {
        memo = col2;
      }
    } else if (cells.length >= 2) {
      name = col0;
      const st1 = parseStatusValue(col1);
      if (st1) {
        defaultStatus = st1;
        memo = col2;
      } else {
        department = col1;
        ipAddress = ipInCol2;
        pcInfo = col2;
        defaultStatus = parseStatusValue(col3) || '미이행';
        memo = col4;
      }
    } else {
      name = col0;
    }

    if (!name) {
      skippedLines.push(index + 1);
      return;
    }

    rows.push({
      id: `TI${stamp}_${index}`,
      lineNo: index + 1,
      ipAddress,
      name,
      department,
      pcInfo: pcInfo || ipAddress,
      defaultStatus,
      memo,
    });
  });

  return { rows, skippedLines, headerSkipped };
}

/**
 * 불러온 교사망 CSV를 기존 Teachers_Master와 비교하여
 * 동일 IP 이름 변경 후보, 신규 추가, 공용/시설 추정(성적처리실·이사장실·문서고·에어컨제어 등), 복수 IP를 판별
 */
export function buildTeacherImportPreviewItems(
  parsedRows: ParsedTeacherImportRow[],
  existingMasters: TeacherMasterRecord[]
): TeacherImportPreviewItem[] {
  const existingByIp = new Map<string, TeacherMasterRecord>();
  const existingNameIps = new Map<string, Set<string>>();

  existingMasters.forEach((m) => {
    const ip = resolveTeacherIp(m);
    const normName = m.name.trim();
    if (ip && !existingByIp.has(ip)) {
      existingByIp.set(ip, m);
    }
    if (normName) {
      if (!existingNameIps.has(normName)) existingNameIps.set(normName, new Set());
      if (ip) existingNameIps.get(normName)!.add(ip);
    }
  });

  const importIpCounts = new Map<string, number>();
  const combinedNameIps = new Map<string, Set<string>>();
  existingNameIps.forEach((ips, nameKey) => {
    combinedNameIps.set(nameKey, new Set(ips));
  });

  const importNameRowCounts = new Map<string, number>();
  parsedRows.forEach((r) => {
    const ip = r.ipAddress.trim();
    const normName = r.name.trim();
    if (ip) {
      importIpCounts.set(ip, (importIpCounts.get(ip) || 0) + 1);
    }
    if (normName) {
      if (!combinedNameIps.has(normName)) combinedNameIps.set(normName, new Set());
      if (ip) combinedNameIps.get(normName)!.add(ip);
      importNameRowCounts.set(normName, (importNameRowCounts.get(normName) || 0) + 1);
    }
  });

  const existingByNameNoIp = new Map<string, TeacherMasterRecord>();
  existingMasters.forEach((m) => {
    const normName = m.name.trim();
    if (normName && !existingByNameNoIp.has(normName)) {
      existingByNameNoIp.set(normName, m);
    }
  });

  return parsedRows.map((row, idx) => {
    const ip = row.ipAddress.trim();
    const normName = row.name.trim();

    const matchedByIp = ip ? existingByIp.get(ip) : undefined;
    const matchedByNameOnly = !ip ? existingByNameNoIp.get(normName) : undefined;
    const matched = matchedByIp || matchedByNameOnly;

    let diffKind: TeacherImportDiffKind = 'new';
    if (matchedByIp) {
      diffKind = matchedByIp.name.trim() === normName ? 'same' : 'rename';
    } else if (matchedByNameOnly) {
      diffKind = 'same';
    }

    const ipSetForName = combinedNameIps.get(normName);
    const distinctIpCount = ipSetForName ? ipSetForName.size : 0;
    const isDuplicateIpInImport = Boolean(ip && (importIpCounts.get(ip) || 0) > 1);
    const isMultiIp =
      distinctIpCount > 1 || (importNameRowCounts.get(normName) || 0) > 1;
    const isPublicOrFacility = isPublicOrFacilityName(normName);

    const defaultStatus: TeacherCheckStatus = row.defaultStatus || '미이행';

    return {
      key: `${row.id}_${idx}`,
      lineNo: row.lineNo,
      ipAddress: ip,
      name: normName,
      department: (row.department || '').trim(),
      pcInfo: (row.pcInfo || ip || '').trim(),
      defaultStatus,
      memo: (row.memo || '').trim(),
      diffKind,
      matchedMasterId: matched?.id,
      existingName: matched?.name,
      existingStatus: matched?.defaultStatus,
      existingMemo: matched?.memo,
      isPublicOrFacility,
      isMultiIp,
      multiIpCount: Math.max(distinctIpCount, importNameRowCounts.get(normName) || 1),
      isDuplicateIpInImport,
      selected: diffKind !== 'same',
      renameDecision: 'update',
    };
  });
}

/**
 * 학생망 실습실·실무사 구역 CSV/텍스트 파싱
 * 기본 3열 형식: 담당 실무사, 실습실명, PC 수 (예: 김선자,도제반(2-9),20)
 */
export function parseStudentImportText(rawText: string): ParsedStudentImportResult {
  const lines = String(rawText || '').split(/\r?\n/);
  const rows: StudentZoneMasterRecord[] = [];
  const skippedLines: number[] = [];
  const stamp = String(Date.now()).slice(-5);

  let firstNonEmptySeen = false;
  let headerSkipped = false;

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) return;

    const cells = splitDelimitedLine(line);
    if (cells.every((c) => !c)) return;

    if (!firstNonEmptySeen) {
      firstNonEmptySeen = true;
      if (isStudentHeaderRow(cells)) {
        headerSkipped = true;
        return;
      }
    }

    const assignee = (cells[0] || '').trim();
    const name = (cells[1] || '').trim();
    const rawCountStr = (cells[2] || '').replace(/[^0-9]/g, '');
    const totalCount = Number(rawCountStr);

    if (!assignee || !name || !rawCountStr || !Number.isFinite(totalCount) || totalCount <= 0) {
      skippedLines.push(index + 1);
      return;
    }

    const building = (cells[3] || '').trim();

    rows.push({
      id: `ZI${stamp}_${index}`,
      assignee,
      name,
      totalCount,
      building,
    });
  });

  return { rows, skippedLines, headerSkipped };
}

/**
 * 학생망 불러오기 미리보기 실무사별 구역 수 및 총 PC 수 실시간 집계
 */
export function summarizeStudentImportByStaff(rows: StudentZoneMasterRecord[]): {
  byStaff: StaffImportSummary[];
  totalZones: number;
  totalPcs: number;
} {
  const map = new Map<string, StaffImportSummary>();
  let totalPcs = 0;

  rows.forEach((row) => {
    const key = (row.assignee || '미배정').trim();
    const count = Math.max(0, Number(row.totalCount) || 0);
    totalPcs += count;

    const entry = map.get(key) || { assignee: key, zoneCount: 0, totalCount: 0 };
    entry.zoneCount += 1;
    entry.totalCount += count;
    map.set(key, entry);
  });

  return {
    byStaff: Array.from(map.values()),
    totalZones: rows.length,
    totalPcs,
  };
}
