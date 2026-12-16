import type { TeacherCheckStatus, TeacherRecord } from '../types/boan';

export type EsaJudgment = '이행완료' | '점수미달' | '미점검';
export type EsaMatchMethod = 'ip' | 'name';
export type EsaProtectionType =
  | 'excluded'
  | 'completed_regression'
  | null;

export type EsaRowCategory =
  | 'apply'
  | 'excluded_keep'
  | 'completed_keep'
  | 'unchanged';

export interface EsaParsedMatchedItem {
  rowIndex: number;
  teacher: TeacherRecord;
  matchMethod: EsaMatchMethod;
  matchedValue: string;
  excelIp: string;
  excelComputerName: string;
  excelUserName: string;
  score: number | null;
  judgment: EsaJudgment;
  nextStatus: TeacherCheckStatus;
  vulnerableItems: string[];
  nextMemo: string;
  hasChange: boolean;
  defaultSelected: boolean;
  rowCategory: EsaRowCategory;
  protectionType: EsaProtectionType;
  protectionLabel: string;
  isExcludedProtected: boolean;
}

export interface EsaParsedUnmatchedItem {
  rowIndex: number;
  excelIp: string;
  excelComputerName: string;
  excelUserName: string;
  score: number | null;
  judgment: EsaJudgment;
  vulnerableItems: string[];
  reason: string;
}

export interface EsaExcelParseResult {
  fileName: string;
  sheetName: string;
  totalRows: number;
  wirelessExcludedCount: number;
  detailColumnHeaders: string[];
  matched: EsaParsedMatchedItem[];
  unmatched: EsaParsedUnmatchedItem[];
  counts: {
    completed: number;
    underScore: number;
    unchecked: number;
    unmatched: number;
    changed: number;
    toApply: number;
    excludedKeep: number;
    completedKeep: number;
    unchanged: number;
    protectedCount: number;
    wirelessExcluded: number;
  };
}

const IPV4_GLOBAL_REGEX = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const WIRELESS_IP_PREFIX = '10.248.';

// Generic room / role / public PC keywords that should NOT fuzzy-match by name alone
const NON_PERSON_NAME_SET = new Set([
  '교장',
  '교감',
  '행정실',
  '교무실',
  '연구실',
  '보건실',
  '도서실',
  '상담실',
  '방송실',
  '회의실',
  '당직실',
  '경비실',
  '급식실',
  '인쇄실',
  '실습실',
  '컴퓨터실',
  '정보실',
  '과학실',
  '음악실',
  '미술실',
  '체육실',
  '공용',
  '공용피씨',
  '시설',
  '서버',
  '키오스크',
  '관리자',
  '사용자',
  '선생님',
  '교사',
  '실무사',
]);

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

export function extractAllIpv4(text: unknown): string[] {
  const s = cleanCellText(text);
  if (!s) return [];
  const matches = s.match(IPV4_GLOBAL_REGEX);
  if (!matches) return [];
  return Array.from(new Set(matches));
}

function isWirelessIpValue(raw: unknown): boolean {
  const s = cleanCellText(raw);
  if (!s) return false;
  if (s.startsWith(WIRELESS_IP_PREFIX)) return true;
  return extractAllIpv4(s).some((ip) => ip.startsWith(WIRELESS_IP_PREFIX));
}

export function parseEsaScore(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.round(raw * 10) / 10 : null;
  }
  const s = cleanCellText(raw).replace(/점$/, '').trim();
  if (
    !s ||
    s === '-' ||
    s === '—' ||
    s === '–' ||
    s.toLowerCase() === 'nan' ||
    s.toLowerCase() === 'null' ||
    s.toLowerCase() === 'n/a'
  ) {
    return null;
  }
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return null;
  const num = Number(s);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 10) / 10;
}

/**
 * 엑셀의 '사용자 이름' / '컴퓨터 이름'에서 `_행정실`, `T`, `-DT`, `-LT` 등 접미사·태그를 제거하여
 * 순수 한글 성명 후보를 추출합니다.
 * 예: '김지민_행정실' -> '김지민', '김정은T' -> '김정은', '박수진-DT' -> '박수진'
 */
export function normalizeKoreanPersonName(raw: unknown): string {
  let s = cleanCellText(raw);
  if (!s) return '';

  // Remove IPv4 addresses and parenthetical/bracketed notes
  s = s.replace(IPV4_GLOBAL_REGEX, ' ');
  s = s.replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, ' ');

  // Remove common department / device suffixes after underscore or hyphen
  // e.g. 김지민_행정실, 박수진-DT, 이영희-LT, 김정은_PC01
  s = s.replace(
    /[_-](행정실|교무실|연구실|교육정보부|정보부|보건실|도서실|상담실|특수|실무사|주무관|교사|부장|선생님|dt|lt|pc|nb|win\d*|laptop|desktop|note|\d+)$/gi,
    ''
  );
  // Handle repeated suffixes like 김지민_행정실-DT
  s = s.replace(
    /[_-](dt|lt|pc|nb|win\d*|laptop|desktop|\d+)$/gi,
    ''
  );
  // Strip any remaining `_...` department/role tag if preceded by Korean name
  s = s.replace(/^([가-힣]{2,4})[_-].+$/, '$1');

  // Strip trailing T / t (e.g. 김정은T -> 김정은) and trailing device codes/numbers
  s = s.replace(/([가-힣]{2,4})\s*(?:T|t|DT|LT|PC|NB)\b.*$/, '$1');
  s = s.replace(/([가-힣]{2,4})\d+$/, '$1');

  // Strip common honorific / job titles attached directly after a 2~4 char Korean name
  s = s.replace(
    /^([가-힣]{2,4})(선생님|선생|교사|실무사|주무관|부장|팀장|님)$/,
    '$1'
  );

  // Extract pure Korean name sequence (2~4 Hangul syllables)
  const trimmed = s.replace(/\s+/g, '').trim();
  if (/^[가-힣]{2,4}$/.test(trimmed)) {
    return NON_PERSON_NAME_SET.has(trimmed) ? '' : trimmed;
  }

  // Fallback: look for a Korean 2~4 syllable token embedded in computer name (e.g. DESKTOP-홍길동)
  const hangulMatches = s.match(/[가-힣]{2,4}/g);
  if (hangulMatches) {
    for (const token of hangulMatches) {
      const cleanedToken = token.replace(/(선생님|선생|교사|실무사|주무관|부장|님)$/, '');
      if (cleanedToken.length >= 2 && !NON_PERSON_NAME_SET.has(cleanedToken)) {
        return cleanedToken;
      }
    }
  }

  return '';
}

function getJudgmentPriority(judgment: EsaJudgment): number {
  switch (judgment) {
    case '이행완료':
      return 3;
    case '점수미달':
      return 2;
    case '미점검':
      return 1;
  }
}

function isBetterCandidate(
  incoming: {
    matchMethod: EsaMatchMethod;
    judgment: EsaJudgment;
    score: number | null;
  },
  existing: {
    matchMethod: EsaMatchMethod;
    judgment: EsaJudgment;
    score: number | null;
  }
): boolean {
  // Prefer IP match over name match when existing is name match
  if (incoming.matchMethod === 'ip' && existing.matchMethod !== 'ip') {
    // Unless incoming has no score and existing has a valid score
    if (incoming.score !== null || existing.score === null) return true;
  }
  if (existing.matchMethod === 'ip' && incoming.matchMethod !== 'ip') {
    if (existing.score !== null || incoming.score === null) return false;
  }

  // Prefer checked result over unchecked
  const pDiff = getJudgmentPriority(incoming.judgment) - getJudgmentPriority(existing.judgment);
  if (pDiff !== 0) return pDiff > 0;

  // Prefer higher score if both numeric
  const sA = incoming.score ?? -1;
  const sB = existing.score ?? -1;
  return sA > sB;
}

function isVulnerableCellValue(val: unknown): boolean {
  const s = cleanCellText(val);
  if (!s) return false;
  return s === '취약' || s.startsWith('취약');
}

/**
 * 기존 메모에서 자동 기록된 `취약: ...` 세그먼트를 분리해 사용자 수동 메모만 추출합니다.
 */
function extractManualMemoPart(rawMemo: string): string {
  const trimmed = rawMemo.trim();
  if (!trimmed) return '';
  const parts = trimmed
    .split(/\s*\/\s*/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !p.startsWith('취약:'));
  return parts.join(' / ');
}

/**
 * 기존 수동 메모를 보존하면서 엑셀 판정 결과에 맞는 다음 메모를 생성합니다.
 * - 점수미달: 수동 메모가 있으면 `기존 메모 / 취약: 항목명 (점수점)`으로 병합 (중복 방지)
 * - 이행완료: 기존 수동 메모를 유지하고 이전 자동 취약 문구만 제거
 * - 미점검: 기존 메모 그대로 유지
 */
function buildMergedMemo(
  existingMemo: string,
  judgment: EsaJudgment,
  vulnerableItems: string[],
  score: number | null
): string {
  const trimmedExisting = existingMemo.trim();
  const manualPart = extractManualMemoPart(trimmedExisting);

  if (judgment === '점수미달') {
    const vulnSummary =
      vulnerableItems.length > 0
        ? vulnerableItems.join(', ')
        : '세부 취약 항목 확인 필요';
    const vulnSegment = `취약: ${vulnSummary} (${score}점)`;
    if (!manualPart) return vulnSegment;
    if (manualPart.includes(vulnSegment)) return manualPart;
    return `${manualPart} / ${vulnSegment}`;
  }

  if (judgment === '이행완료') {
    return manualPart;
  }

  return trimmedExisting;
}

function detectHeaderRowIndex(rows: unknown[][]): number {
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
      if (/사용자\s*이름|사용자명/i.test(h)) hits += 2;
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

export async function parseEsaCheckAgentExcel(
  file: File,
  teachers: TeacherRecord[]
): Promise<EsaExcelParseResult> {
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

  const headerRowIdx = detectHeaderRowIndex(rawRows);
  const headerRow = (rawRows[headerRowIdx] || []).map(cleanHeaderText);
  const dataRows = rawRows.slice(headerRowIdx + 1);

  // Locate core columns by header text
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

  let userNameCol = headerRow.findIndex((h) => /사용자\s*이름|사용자명/i.test(h));
  if (userNameCol < 0) {
    userNameCol = headerRow.findIndex((h) => /^성명$|^이름$/i.test(h));
  }

  let scoreCol = headerRow.findIndex((h) => /^점수$/i.test(h));
  if (scoreCol < 0) {
    scoreCol = headerRow.findIndex((h) => /점수/i.test(h));
  }

  const vulnSummaryCol = headerRow.findIndex((h) => /^취약$/i.test(h));

  if (ipCol < 0 && connectedIpCol < 0 && userNameCol < 0 && computerNameCol < 0) {
    throw new Error(
      '내PC지키미 헤더(IP 주소, 컴퓨터 이름, 사용자 이름, 점수)를 찾을 수 없습니다. EsaCheckAgentList.xlsx 파일인지 확인해 주세요.'
    );
  }
  if (scoreCol < 0) {
    throw new Error('엑셀 헤더에서 "점수" 열을 찾을 수 없습니다.');
  }

  // Step 0 (Highest Priority): Completely discard wireless network (10.248.x.x) rows
  // before any IP matching, name matching, scoring, or unmatched classification.
  let wirelessExcludedCount = 0;
  const wiredDataRows: Array<{ row: unknown[]; excelRowNumber: number }> = [];

  dataRows.forEach((row, idx) => {
    if (!Array.isArray(row)) return;
    const excelIpRaw = ipCol >= 0 ? cleanCellText(row[ipCol]) : '';
    const connectedIpRaw = connectedIpCol >= 0 ? cleanCellText(row[connectedIpCol]) : '';
    if (isWirelessIpValue(excelIpRaw) || isWirelessIpValue(connectedIpRaw)) {
      wirelessExcludedCount += 1;
      return;
    }
    wiredDataRows.push({ row, excelRowNumber: headerRowIdx + 2 + idx });
  });

  // Locate O~X detail check columns (0-based indices 14..23), plus fallback detection
  const coreCols = new Set(
    [ipCol, connectedIpCol, computerNameCol, userNameCol, scoreCol, vulnSummaryCol].filter(
      (c) => c >= 0
    )
  );
  const detailColIndices: number[] = [];

  if (headerRow.length > 14) {
    const endIdx = Math.min(headerRow.length - 1, 23);
    for (let c = 14; c <= endIdx; c += 1) {
      if (!coreCols.has(c) && headerRow[c]) {
        detailColIndices.push(c);
      }
    }
    // Include any extra detail columns after index 23 that contain '취약'/'안전' values
    for (let c = 24; c < headerRow.length; c += 1) {
      if (!coreCols.has(c) && headerRow[c]) {
        const hasCheckVal = wiredDataRows.some(({ row }) => {
          const v = cleanCellText(row[c]);
          return v === '취약' || v === '안전' || v === '양호' || v.startsWith('취약');
        });
        if (hasCheckVal) detailColIndices.push(c);
      }
    }
  }

  // Fallback for custom-exported sheets with fewer than 15 columns
  if (detailColIndices.length === 0) {
    const startSearch = Math.max(scoreCol + 1, vulnSummaryCol + 1, 0);
    for (let c = startSearch; c < headerRow.length; c += 1) {
      if (coreCols.has(c) || !headerRow[c]) continue;
      const hasCheckVal = wiredDataRows.some(({ row }) => {
        const v = cleanCellText(row[c]);
        return v === '취약' || v === '안전' || v === '양호' || v.startsWith('취약');
      });
      if (hasCheckVal) detailColIndices.push(c);
    }
  }

  const detailColumnHeaders = detailColIndices.map((c) => headerRow[c]);

  // Build teacher lookup indices
  const ipToTeacher = new Map<string, TeacherRecord>();
  const nameToTeachers = new Map<string, TeacherRecord[]>();

  teachers.forEach((t) => {
    const ips = [...extractAllIpv4(t.ipAddress), ...extractAllIpv4(t.pcInfo)];
    ips.forEach((ip) => {
      if (!ipToTeacher.has(ip)) {
        ipToTeacher.set(ip, t);
      }
    });

    const rawName = cleanCellText(t.name);
    const normName = normalizeKoreanPersonName(rawName) || rawName;
    if (normName) {
      const list = nameToTeachers.get(normName) || [];
      list.push(t);
      nameToTeachers.set(normName, list);
    }
    if (rawName && rawName !== normName) {
      const list = nameToTeachers.get(rawName) || [];
      list.push(t);
      nameToTeachers.set(rawName, list);
    }
  });

  const matchedByTeacherId = new Map<string, EsaParsedMatchedItem>();
  const unmatched: EsaParsedUnmatchedItem[] = [];
  let totalRows = 0;

  wiredDataRows.forEach(({ row, excelRowNumber }) => {
    const excelIpRaw = ipCol >= 0 ? cleanCellText(row[ipCol]) : '';
    const connectedIpRaw = connectedIpCol >= 0 ? cleanCellText(row[connectedIpCol]) : '';
    const excelComputerName =
      computerNameCol >= 0 ? cleanCellText(row[computerNameCol]) : '';
    const excelUserName = userNameCol >= 0 ? cleanCellText(row[userNameCol]) : '';
    const rawScore = scoreCol >= 0 ? row[scoreCol] : '';

    // Skip completely empty trailing rows
    if (
      !excelIpRaw &&
      !connectedIpRaw &&
      !excelComputerName &&
      !excelUserName &&
      cleanCellText(rawScore) === ''
    ) {
      return;
    }

    totalRows += 1;
    const rowIps = Array.from(
      new Set([
        ...extractAllIpv4(excelIpRaw),
        ...extractAllIpv4(connectedIpRaw),
        ...extractAllIpv4(excelComputerName),
      ])
    );
    const excelIp = rowIps[0] || excelIpRaw || connectedIpRaw;
    const score = parseEsaScore(rawScore);

    let judgment: EsaJudgment;
    let nextStatus: TeacherCheckStatus;
    if (score !== null && score >= 100) {
      judgment = '이행완료';
      nextStatus = '이행완료';
    } else if (score !== null && score < 100) {
      judgment = '점수미달';
      nextStatus = '점수미달';
    } else {
      judgment = '미점검';
      nextStatus = '미이행';
    }

    const vulnerableItems: string[] = [];
    for (const colIdx of detailColIndices) {
      if (isVulnerableCellValue(row[colIdx])) {
        const title = headerRow[colIdx];
        if (title) vulnerableItems.push(title);
      }
    }

    // Matching Rule Priority 1: IP address exact match against Monthly_Teacher ipAddress/pcInfo
    let matchedTeacher: TeacherRecord | undefined;
    let matchMethod: EsaMatchMethod | null = null;
    let matchedValue = '';

    for (const ip of rowIps) {
      const found = ipToTeacher.get(ip);
      if (found) {
        matchedTeacher = found;
        matchMethod = 'ip';
        matchedValue = ip;
        break;
      }
    }

    // Matching Rule Priority 2: Normalized Korean name from 사용자 이름 -> 컴퓨터 이름
    if (!matchedTeacher) {
      const candidateNames = [
        normalizeKoreanPersonName(excelUserName),
        cleanCellText(excelUserName),
        normalizeKoreanPersonName(excelComputerName),
      ].filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i);

      for (const candidate of candidateNames) {
        if (NON_PERSON_NAME_SET.has(candidate)) continue;
        const foundList = nameToTeachers.get(candidate);
        if (foundList && foundList.length > 0) {
          // Prefer a teacher not yet matched, otherwise first match
          matchedTeacher =
            foundList.find((t) => !matchedByTeacherId.has(t.id)) || foundList[0];
          matchMethod = 'name';
          matchedValue = candidate;
          break;
        }
      }
    }

    if (!matchedTeacher || !matchMethod) {
      unmatched.push({
        rowIndex: excelRowNumber,
        excelIp,
        excelComputerName,
        excelUserName,
        score,
        judgment,
        vulnerableItems,
        reason: excelIp
          ? '교사망 명단에 없는 IP·사용자 (공용PC 등)'
          : 'IP 없음 및 교사망 성명 미일치',
      });
      return;
    }

    const existingMemo = (matchedTeacher.memo || '').trim();
    const nextMemo = buildMergedMemo(existingMemo, judgment, vulnerableItems, score);
    const hasChange = matchedTeacher.status !== nextStatus || existingMemo !== nextMemo;

    // Protection & classification rules for re-uploading latest Excel files:
    // 1. Currently '제외' -> always protected ('제외 유지'), default unchecked.
    // 2. Currently '이행완료' & Excel reports '미점검' or '점수미달' -> prevent regression ('기존 완료 유지'), default unchecked.
    // 3. Same status and same memo -> '변경 없음', skip unnecessary overwrite.
    // 4. Otherwise -> 'apply' (신규 반영 대상), default checked.
    let protectionType: EsaProtectionType = null;
    let protectionLabel = '';
    let rowCategory: EsaRowCategory = 'apply';

    if (matchedTeacher.status === '제외') {
      protectionType = 'excluded';
      protectionLabel = '제외 유지';
      rowCategory = 'excluded_keep';
    } else if (
      matchedTeacher.status === '이행완료' &&
      (judgment === '미점검' || judgment === '점수미달')
    ) {
      protectionType = 'completed_regression';
      protectionLabel = '기존 완료 유지';
      rowCategory = 'completed_keep';
    } else if (!hasChange) {
      rowCategory = 'unchanged';
    } else {
      rowCategory = 'apply';
    }

    const isExcludedProtected = protectionType === 'excluded';
    const defaultSelected = rowCategory === 'apply';

    const candidateItem: EsaParsedMatchedItem = {
      rowIndex: excelRowNumber,
      teacher: matchedTeacher,
      matchMethod,
      matchedValue,
      excelIp,
      excelComputerName,
      excelUserName,
      score,
      judgment,
      nextStatus,
      vulnerableItems,
      nextMemo,
      hasChange,
      defaultSelected,
      rowCategory,
      protectionType,
      protectionLabel,
      isExcludedProtected,
    };

    const existingMatch = matchedByTeacherId.get(matchedTeacher.id);
    if (!existingMatch) {
      matchedByTeacherId.set(matchedTeacher.id, candidateItem);
    } else if (isBetterCandidate(candidateItem, existingMatch)) {
      unmatched.push({
        rowIndex: existingMatch.rowIndex,
        excelIp: existingMatch.excelIp,
        excelComputerName: existingMatch.excelComputerName,
        excelUserName: existingMatch.excelUserName,
        score: existingMatch.score,
        judgment: existingMatch.judgment,
        vulnerableItems: existingMatch.vulnerableItems,
        reason: `${matchedTeacher.name} 중복 기기 행 (우선 결과로 대체)`,
      });
      matchedByTeacherId.set(matchedTeacher.id, candidateItem);
    } else {
      unmatched.push({
        rowIndex: excelRowNumber,
        excelIp,
        excelComputerName,
        excelUserName,
        score,
        judgment,
        vulnerableItems,
        reason: `${matchedTeacher.name} 중복 기기 행 (기존 우선 결과 유지)`,
      });
    }
  });

  // Sort matched rows: 신규 반영 대상 우선 -> 보호 대상 -> 변경 없음, 그 다음 판정 및 성명 가나다순
  const CATEGORY_ORDER: Record<EsaRowCategory, number> = {
    apply: 0,
    completed_keep: 1,
    excluded_keep: 2,
    unchanged: 3,
  };
  const JUDGMENT_ORDER: Record<EsaJudgment, number> = {
    점수미달: 0,
    이행완료: 1,
    미점검: 2,
  };

  const matched = Array.from(matchedByTeacherId.values()).sort((a, b) => {
    const catDiff = CATEGORY_ORDER[a.rowCategory] - CATEGORY_ORDER[b.rowCategory];
    if (catDiff !== 0) return catDiff;
    const orderDiff = JUDGMENT_ORDER[a.judgment] - JUDGMENT_ORDER[b.judgment];
    if (orderDiff !== 0) return orderDiff;
    return a.teacher.name.localeCompare(b.teacher.name, 'ko');
  });

  const toApply = matched.filter((m) => m.rowCategory === 'apply').length;
  const excludedKeep = matched.filter((m) => m.rowCategory === 'excluded_keep').length;
  const completedKeep = matched.filter((m) => m.rowCategory === 'completed_keep').length;
  const unchanged = matched.filter((m) => m.rowCategory === 'unchanged').length;

  const counts = {
    completed: matched.filter((m) => m.judgment === '이행완료').length,
    underScore: matched.filter((m) => m.judgment === '점수미달').length,
    unchecked: matched.filter((m) => m.judgment === '미점검').length,
    unmatched: unmatched.length,
    changed: toApply,
    toApply,
    excludedKeep,
    completedKeep,
    unchanged,
    protectedCount: excludedKeep + completedKeep,
    wirelessExcluded: wirelessExcludedCount,
  };

  return {
    fileName: file.name,
    sheetName,
    totalRows,
    wirelessExcludedCount,
    detailColumnHeaders,
    matched,
    unmatched,
    counts,
  };
}
