/**
 * 보안ON — Google Apps Script(GAS) 통신 및 데모 데이터 관리 유틸리티
 * - GAS URL은 localStorage('boan_on_gas_url')에 저장
 * - 관리자 인증 세션은 sessionStorage에 저장
 * - POST 요청은 CORS 프리플라이트 회피를 위해 'text/plain;charset=utf-8'로 전송
 */

/**
 * 운영 기본 Google Apps Script 웹 앱(/exec) URL
 * - 빌드 환경변수(VITE_DEFAULT_GAS_URL) 또는 아래 상수에 운영 /exec URL을 고정하면
 *   새 PC·브라우저에서도 별도 입력 없이 즉시 실시간 연동됩니다.
 * - 관리자 설정에서 localStorage('boan_on_gas_url')로 언제든 다른 URL로 덮어쓸 수 있습니다.
 */
export const DEFAULT_GAS_URL = (
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_DEFAULT_GAS_URL) ||
  ''
).trim();

export const GAS_URL_STORAGE_KEY = 'boan_on_gas_url';
const GAS_DEMO_SENTINEL = '__DEMO__';
const GAS_REQUEST_TIMEOUT_MS = 25000;
export const ADMIN_SESSION_STORAGE_KEY = 'boan_on_admin_session';
const LOCAL_REMINDER_PREFIX = 'boan_on_reminders_v1_';
const DEMO_TEACHER_PREFIX = 'boan_on_demo_teachers_v2_';
const DEMO_TEACHER_MASTER_KEY = 'boan_on_demo_teacher_masters_v2';
const DEMO_STUDENT_MASTER_KEY = 'boan_on_demo_student_masters_v2';
const DEMO_STUDENT_PREFIX = 'boan_on_demo_students_v2_';
const DEMO_STUDENT_IP_MASTER_KEY = 'boan_on_student_ip_masters_v1';
const DEMO_STUDENT_IP_CHECK_PREFIX = 'boan_on_student_ip_checks_v1_';
const DEMO_BACKUPS_KEY = 'boan_on_demo_backups_v2';
const DEMO_AUDIT_LOGS_KEY = 'boan_on_demo_audit_logs_v2';
const DEMO_PRIVACY_TRACKING_PREFIX = 'boan_on_privacy_tracking_v1_';
const LOCAL_AUDIT_LOGS_KEY = 'boan_on_local_audit_logs_v1';
const DEMO_SETTINGS_KEY = 'boan_on_demo_settings_v2';

export const ALLOWED_GET_ACTIONS = new Set([
  'ping',
  'getAllData',
  'getBackups',
  'getWidgetSummary',
  'getMonthlyPrivacy',
]);

export const ALLOWED_POST_ACTIONS = new Set([
  'verifyPin',
  'submitTeacherCheck',
  'updateTeacherAdmin',
  'bulkUpdateTeacherStatus',
  'updateStudentZone',
  'bulkUpdateQuarterlyStudents',
  'saveStudentIpMaster',
  'saveMonthlyPrivacy',
  'updateMonthlyPrivacyRow',
  'deleteMonthlyPrivacyMonth',
  'savePrivacyAction',
  'initMonthFromMaster',
  'initQuarterFromMaster',
  'saveMasters',
  'updateSettings',
  'manualBackup',
  'createBackup',
  'restoreBackup',
]);

export const DRIVE_DB_PATH = '내 드라이브 > 보안ON > 보안ON_DB';
export const DRIVE_BACKUP_PATH = '내 드라이브 > 보안On 백업 ([일반백업], [영구스냅샷])';

/* -------------------------------------------------------------------------- */
/*  Local Reminder Metadata & Flexible GAS Response Normalizers               */
/* -------------------------------------------------------------------------- */

export function getLocalTeacherReminders(month) {
  if (typeof window === 'undefined' || !month) return {};
  try {
    const raw = window.localStorage.getItem(`${LOCAL_REMINDER_PREFIX}${month}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalTeacherReminders(month, map) {
  if (typeof window === 'undefined' || !month) return;
  try {
    window.localStorage.setItem(
      `${LOCAL_REMINDER_PREFIX}${month}`,
      JSON.stringify(map || {})
    );
  } catch {
    // ignore quota errors
  }
}

const IPV4_REGEX = /\b(?:\d{1,3}\.){3}\d{1,3}\b/;

function extractIpFromText(val) {
  const str = String(val ?? '').trim();
  if (!str) return '';
  const match = str.match(IPV4_REGEX);
  return match ? match[0] : '';
}

function firstNonEmptyString(values) {
  for (const v of values) {
    if (v === null || v === undefined) continue;
    const cleaned = String(v).replace(/[\uFEFF\u200B-\u200D]/g, '').trim();
    if (cleaned) return cleaned;
  }
  return '';
}

function formatKstYearMonth(dateObj) {
  if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) return '';
  const kst = new Date(dateObj.getTime() + 9 * 60 * 60 * 1000);
  return `${kst.getUTCFullYear()}-${String(kst.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function normalizeMonthKey(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date) {
    return formatKstYearMonth(val);
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    // 6-digit YYYYMM (e.g. 202612)
    if (val >= 190001 && val <= 210012) {
      const s = String(Math.trunc(val));
      return `${s.slice(0, 4)}-${s.slice(4, 6)}`;
    }
    // Google Sheets / Excel serial date number (e.g. 46357 -> 2026-12-01)
    if (val >= 20000 && val <= 80000) {
      const ms = (val - 25569) * 86400 * 1000;
      return formatKstYearMonth(new Date(ms));
    }
  }

  const str = String(val)
    .replace(/[\uFEFF\u200B-\u200D]/g, '')
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
  if (!str) return '';

  // ISO timestamp string from Google Sheets Date cell (e.g. "2026-11-30T15:00:00.000Z" in KST = 2026-12)
  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
    const parsed = new Date(str);
    const formatted = formatKstYearMonth(parsed);
    if (formatted) return formatted;
  }

  // Plain YYYY-MM, YYYY-M, YYYY.MM, YYYY. MM, YYYY/MM, YYYY-MM-DD, YYYY년 MM월
  const ym = str.match(/(\d{4})\s*[-./년]\s*(\d{1,2})/);
  if (ym) {
    const monthNum = Number(ym[2]);
    if (monthNum >= 1 && monthNum <= 12) {
      return `${ym[1]}-${String(monthNum).padStart(2, '0')}`;
    }
  }

  // Compact 6-digit YYYYMM (e.g. "202612")
  if (/^\d{6}$/.test(str)) {
    const monthNum = Number(str.slice(4, 6));
    if (monthNum >= 1 && monthNum <= 12) {
      return `${str.slice(0, 4)}-${String(monthNum).padStart(2, '0')}`;
    }
  }

  // JS Date.toString() (e.g. "Tue Dec 01 2026 00:00:00 GMT+0900 (Korean Standard Time)"),
  // US dates ("12/1/2026"), or "Dec 2026"
  const parsedDate = new Date(str);
  if (!Number.isNaN(parsedDate.getTime())) {
    const formatted = formatKstYearMonth(parsedDate);
    if (formatted) return formatted;
  }

  return str;
}

function normalizeQuarterKey(val) {
  const str = String(val ?? '').trim().toUpperCase();
  if (!str) return '';
  const m1 = str.match(/^(\d{4})[-.\s/]*([1-4])Q$/);
  if (m1) return `${m1[1]}-${m1[2]}Q`;
  const m2 = str.match(/^(\d{4})[-.\s/]*Q([1-4])$/);
  if (m2) return `${m2[1]}-${m2[2]}Q`;
  const m3 = str.match(/^(\d{4})[년\s-]*([1-4])분기$/);
  if (m3) return `${m3[1]}-${m3[2]}Q`;
  return str;
}

/**
 * @param {unknown} val
 * @returns {'이행완료' | '점수미달' | '확인요청' | '미이행' | '제외'}
 */
function normalizeTeacherStatus(val) {
  const s = String(val ?? '').trim();
  if (
    s === '이행완료' ||
    s === '점수미달' ||
    s === '확인요청' ||
    s === '미이행' ||
    s === '제외'
  ) {
    return s;
  }
  if (s === '완료') return '이행완료';
  if (s === '미달' || s === '100점미만' || s === '100점 미만' || s === '점수 미달') {
    return '점수미달';
  }
  if (s === '승인대기' || s === '확인대기' || s === '요청') return '확인요청';
  return '미이행';
}

/**
 * @param {unknown} val
 * @param {number} checkedCount
 * @param {number} totalCount
 * @returns {'미점검' | '진행중' | '완료' | '제외'}
 */
function normalizeStudentZoneStatus(val, checkedCount, totalCount) {
  const s = String(val ?? '').trim();
  if (s === '미점검' || s === '진행중' || s === '완료' || s === '제외') {
    return s;
  }
  return /** @type {'미점검' | '진행중' | '완료' | '제외'} */ (
    deriveStudentZoneStatus(checkedCount, totalCount)
  );
}

function getRawTeachersInfo(res) {
  if (!res || typeof res !== 'object') {
    return { array: null, keyName: null, responseKeys: [] };
  }
  const responseKeys = Object.keys(res);
  const candidateKeys = [
    'monthlyTeachers',
    'monthlyTeacher',
    'Monthly_Teacher',
    'teachers',
    'teacherChecks',
    'teacherRows',
  ];

  for (const key of candidateKeys) {
    if (Array.isArray(res[key])) {
      return { array: res[key], keyName: key, responseKeys };
    }
  }

  const containers = ['data', 'result', 'payload'];
  for (const container of containers) {
    const nested = res[container];
    if (nested && typeof nested === 'object') {
      for (const key of candidateKeys) {
        if (Array.isArray(nested[key])) {
          return { array: nested[key], keyName: `${container}.${key}`, responseKeys };
        }
      }
    }
  }

  return { array: null, keyName: null, responseKeys };
}

function getRawZonesArray(res) {
  if (!res || typeof res !== 'object') return null;
  const candidateKeys = [
    'quarterlyStudents',
    'Quarterly_Student',
    'quarterlyZones',
    'quarterlyStudentZones',
    'studentZones',
    'zones',
  ];
  for (const key of candidateKeys) {
    if (Array.isArray(res[key])) return res[key];
  }
  for (const container of ['data', 'result', 'payload']) {
    const nested = res[container];
    if (nested && typeof nested === 'object') {
      for (const key of candidateKeys) {
        if (Array.isArray(nested[key])) return nested[key];
      }
    }
  }
  return null;
}

export function hasTeachersInResponse(res) {
  return getRawTeachersInfo(res).array !== null;
}

export function hasZonesInResponse(res) {
  return getRawZonesArray(res) !== null;
}

function normalizeTeacherRow(t, idx, fallbackMonth, reminderCache) {
  const rawMonthVal =
    t.month ?? t.targetMonth ?? t.yearMonth ?? t['기준월'] ?? t['월'] ?? '';
  const rowMonth = normalizeMonthKey(rawMonthVal) || fallbackMonth || '';

  const resolvedName = firstNonEmptyString([
    t.teacherName,
    t.name,
    t.userName,
    t['사용자/용도'],
    t['사용자'],
    t['이름'],
    t['성명'],
    t['교원명'],
  ]);
  const resolvedPcOrIp = firstNonEmptyString([
    t.pcInfo,
    t.ip,
    t.ipAddress,
    t['IP 주소'],
    t['IP주소'],
    t['PC정보'],
    t.pc,
  ]);
  const ipAddress = extractIpFromText(resolvedPcOrIp) || resolvedPcOrIp;
  const pcInfo = resolvedPcOrIp || ipAddress;
  const id = firstNonEmptyString([
    t.id,
    t.recordId,
    t.teacherId,
    t.rowId,
    `${rowMonth || 'M'}_${ipAddress || resolvedName || 'ROW'}_${idx + 1}`,
  ]);

  let localReminders = {};
  if (rowMonth) {
    if (!reminderCache[rowMonth]) {
      reminderCache[rowMonth] = getLocalTeacherReminders(rowMonth);
    }
    localReminders = reminderCache[rowMonth];
  }

  const localRec =
    localReminders[id] ||
    (ipAddress ? localReminders[ipAddress] : null) ||
    (resolvedName ? localReminders[resolvedName] : null) ||
    null;
  const serverCount = Number(t.remindCount) || 0;
  const localCount = Number(localRec?.remindCount) || 0;
  const isRevertedOverride =
    Boolean(localRec?.reverted) &&
    serverCount <= Math.max(Number(localRec?.prevCount) || 0, localCount);
  const remindCount = isRevertedOverride
    ? Math.max(0, localCount)
    : Math.max(serverCount, localCount);
  const lastRemindedAt =
    remindCount === 0
      ? ''
      : isRevertedOverride
        ? localRec?.lastRemindedAt || t.lastRemindedAt || ''
        : (serverCount >= localCount ? t.lastRemindedAt : localRec?.lastRemindedAt) ||
          t.lastRemindedAt ||
          localRec?.lastRemindedAt ||
          '';
  const lastRemindStage =
    remindCount === 0
      ? undefined
      : isRevertedOverride
        ? localRec?.lastRemindStage || t.lastRemindStage || undefined
        : (serverCount >= localCount ? t.lastRemindStage : localRec?.lastRemindStage) ||
          t.lastRemindStage ||
          localRec?.lastRemindStage ||
          undefined;

  return {
    id,
    month: rowMonth,
    ipAddress,
    name: resolvedName || ipAddress || pcInfo || `교원 ${idx + 1}`,
    department: firstNonEmptyString([
      t.department,
      t.dept,
      t['부서'],
      t['소속'],
      t['소속부서'],
    ]),
    position: firstNonEmptyString([t.position, t.role, t['직위']]),
    pcInfo,
    status: normalizeTeacherStatus(t.status ?? t['점검상태'] ?? t['상태']),
    memo: firstNonEmptyString([t.memo, t.reason, t.note, t['메모'], t['사유']]),
    updatedAt: firstNonEmptyString([
      t.updatedAt,
      t.lastUpdated,
      t.submittedAt,
      t['최근변경'],
      t['수정일시'],
    ]),
    updatedBy: firstNonEmptyString([t.updatedBy, t.actor, t['처리자']]),
    proofImage: firstNonEmptyString([
      t.proofImage,
      t.proofUrl,
      t.driveUrl,
      t.imageUrl,
    ]),
    proofFileName: firstNonEmptyString([t.proofFileName, t.fileName]),
    remindCount,
    lastRemindedAt,
    lastRemindStage,
  };
}

export function inspectTeachersFromResponse(res, month = '') {
  const { array, keyName, responseKeys } = getRawTeachersInfo(res);
  const raw = Array.isArray(array)
    ? array.filter((t) => t && typeof t === 'object')
    : [];
  const targetMonth = normalizeMonthKey(month);

  const availableMonthSet = new Set();
  const rawMonthSampleSet = new Set();

  raw.forEach((t) => {
    const rawMonthVal =
      t.month ?? t.targetMonth ?? t.yearMonth ?? t['기준월'] ?? t['월'] ?? '';
    const trimmedRaw = String(rawMonthVal ?? '').trim();
    if (trimmedRaw && rawMonthSampleSet.size < 4) {
      rawMonthSampleSet.add(trimmedRaw);
    }
    const normalized = normalizeMonthKey(rawMonthVal);
    if (/^\d{4}-\d{2}$/.test(normalized)) {
      availableMonthSet.add(normalized);
    }
  });

  const reminderCache = {};

  const allTeachers = raw
    .map((t, idx) => normalizeTeacherRow(t, idx, targetMonth, reminderCache))
    .filter((t) => Boolean(t.name || t.ipAddress || t.pcInfo));

  const filtered = targetMonth
    ? raw.filter((t) => {
        const rawMonthVal =
          t.month ?? t.targetMonth ?? t.yearMonth ?? t['기준월'] ?? t['월'];
        const trimmedRaw = String(rawMonthVal ?? '').trim();
        if (!trimmedRaw) return true;
        const rowMonth = normalizeMonthKey(rawMonthVal);
        if (!rowMonth) return true;
        return rowMonth === targetMonth || trimmedRaw.startsWith(targetMonth);
      })
    : raw;

  const teachers = filtered
    .map((t, idx) => normalizeTeacherRow(t, idx, targetMonth, reminderCache))
    .filter((t) => Boolean(t.name || t.ipAddress || t.pcInfo));

  return {
    teachers,
    allTeachers,
    meta: {
      rawTotalCount: raw.length,
      monthMatchedCount: teachers.length,
      detectedKey: keyName,
      availableMonths: Array.from(availableMonthSet).sort().reverse(),
      rawMonthSamples: Array.from(rawMonthSampleSet),
      responseKeys,
    },
  };
}

export function extractTeachersFromResponse(res, month = '') {
  return inspectTeachersFromResponse(res, month).teachers;
}

function parseOptionalNumber(val) {
  if (val === undefined || val === null) return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function pickOptionalNumber(obj, keys) {
  if (!obj || typeof obj !== 'object') return null;
  for (const key of keys) {
    const parsed = parseOptionalNumber(obj[key]);
    if (parsed !== null) return parsed;
  }
  return null;
}

function normalizeZoneRow(z, idx, fallbackQuarter) {
  const rowQuarter =
    normalizeQuarterKey(z.quarter ?? z.targetQuarter ?? z['기준분기'] ?? z['분기']) ||
    fallbackQuarter ||
    '';
  const rawTotal = pickOptionalNumber(z, [
    'totalCount',
    'pcCount',
    'totalPc',
    '총대수',
    '전체대수',
    'PC수',
    'PC대수',
    '대상대수',
  ]);
  const totalCount = Math.max(0, rawTotal ?? 0);

  const rawStatusStr = String(
    z.status ?? z['상태'] ?? z['진행상태'] ?? z['점검상태'] ?? ''
  ).trim();

  const rawCompleted = parseOptionalNumber(z.completedCount);
  const rawChecked = parseOptionalNumber(z.checkedCount);
  let parsedCompleted = null;
  if (rawCompleted !== null && rawChecked !== null) {
    parsedCompleted =
      rawCompleted === 0 && rawChecked > 0 && rawStatusStr !== '미점검'
        ? rawChecked
        : rawCompleted;
  } else if (rawCompleted !== null) {
    parsedCompleted = rawCompleted;
  } else if (rawChecked !== null) {
    parsedCompleted = rawChecked;
  } else {
    parsedCompleted = pickOptionalNumber(z, [
      'doneCount',
      'completedPcs',
      '완료대수',
      '점검완료대수',
      '점검완료',
      '점검대수',
    ]);
  }

  // If the sheet row is marked '완료' while completedCount was blank/0 from a prior field mismatch,
  // reconcile completedCount to totalCount so KPI and UI reflect the saved completion state.
  if (
    rawStatusStr === '완료' &&
    totalCount > 0 &&
    (parsedCompleted === null || parsedCompleted === 0)
  ) {
    parsedCompleted = totalCount;
  }

  const checkedCount = Math.max(
    0,
    Math.min(
      totalCount || Number.MAX_SAFE_INTEGER,
      Math.round(parsedCompleted ?? 0)
    )
  );
  const derivedStatus = deriveStudentZoneStatus(checkedCount, totalCount);
  const resolvedStatus =
    rawStatusStr === '제외'
      ? '제외'
      : checkedCount > 0 || totalCount > 0
        ? derivedStatus
        : normalizeStudentZoneStatus(rawStatusStr, checkedCount, totalCount);

  return {
    id: String(
      z.id || z.zoneId || z.recordId || z['구역ID'] || z['ID'] || `Z${String(idx + 1).padStart(2, '0')}`
    ).trim(),
    quarter: rowQuarter,
    name: String(
      z.zoneName ||
        z.name ||
        z.labName ||
        z.roomName ||
        z['실습실 이름'] ||
        z['실습실명'] ||
        z['구역명'] ||
        ''
    ).trim(),
    building: String(z.building || z['건물'] || z['위치'] || '').trim(),
    assignee: String(
      z.assignee ||
        z.staffName ||
        z.managerName ||
        z.manager ||
        z['담당 실무사'] ||
        z['담당실무사'] ||
        z['담당자'] ||
        z['실무사'] ||
        ''
    ).trim(),
    totalCount,
    checkedCount,
    completedCount: checkedCount,
    status: resolvedStatus,
    memo: String(z.memo ?? z.note ?? z['메모'] ?? z['현장메모'] ?? z['비고'] ?? '').trim(),
    updatedAt: String(
      z.updatedAt ?? z.lastUpdated ?? z['수정일시'] ?? z['점검일시'] ?? ''
    ).trim(),
  };
}

function ensureUniqueZoneRows(rows) {
  const exactKeyIndex = new Map();
  const deduped = [];

  rows.forEach((row) => {
    const exactKey = `${row.quarter || ''}||${row.id}||${(row.name || '').trim()}||${(row.assignee || '').trim()}`;
    if (exactKeyIndex.has(exactKey)) {
      const prevIdx = exactKeyIndex.get(exactKey);
      const prev = deduped[prevIdx];
      if (
        row.checkedCount > prev.checkedCount ||
        (row.updatedAt && (!prev.updatedAt || row.updatedAt >= prev.updatedAt))
      ) {
        deduped[prevIdx] = row;
      }
      return;
    }
    exactKeyIndex.set(exactKey, deduped.length);
    deduped.push(row);
  });

  const usedKeys = new Set();
  return deduped.map((row) => {
    const scopeKey = `${row.quarter || ''}::${row.id}`;
    if (!usedKeys.has(scopeKey)) {
      usedKeys.add(scopeKey);
      return row;
    }
    let suffix = 2;
    let candidateId = `${row.id}_${suffix}`;
    while (usedKeys.has(`${row.quarter || ''}::${candidateId}`)) {
      suffix += 1;
      candidateId = `${row.id}_${suffix}`;
    }
    usedKeys.add(`${row.quarter || ''}::${candidateId}`);
    return {
      ...row,
      id: candidateId,
    };
  });
}

export function extractZonesFromResponse(res, quarter = '') {
  const raw = getRawZonesArray(res) || [];
  const targetQuarter = normalizeQuarterKey(quarter);

  const filtered = targetQuarter
    ? raw.filter((z) => {
        if (!z || typeof z !== 'object') return false;
        const rowQuarter = normalizeQuarterKey(z.quarter ?? z.targetQuarter ?? z['기준분기'] ?? z['분기']);
        if (!rowQuarter) return true;
        return rowQuarter === targetQuarter;
      })
    : raw.filter((z) => z && typeof z === 'object');

  return ensureUniqueZoneRows(
    filtered.map((z, idx) => normalizeZoneRow(z, idx, targetQuarter))
  );
}

export function extractAllZonesFromResponse(res, fallbackQuarter = '') {
  const raw = getRawZonesArray(res) || [];
  const normalizedFallback = normalizeQuarterKey(fallbackQuarter);
  return ensureUniqueZoneRows(
    raw
      .filter((z) => z && typeof z === 'object')
      .map((z, idx) => normalizeZoneRow(z, idx, normalizedFallback))
  );
}

export function loadLocalAuditLogs() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_AUDIT_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendLocalAuditLogs(entries = []) {
  if (typeof window === 'undefined' || !Array.isArray(entries) || entries.length === 0) return;
  try {
    const existing = loadLocalAuditLogs();
    const seen = new Set(
      existing.map((e) => `${e.id || ''}|${e.timestamp || ''}|${e.action || ''}|${e.target || ''}`)
    );
    const additions = entries.filter((e) => {
      if (!e || typeof e !== 'object') return false;
      const sig = `${e.id || ''}|${e.timestamp || ''}|${e.action || ''}|${e.target || ''}`;
      if (seen.has(sig)) return false;
      seen.add(sig);
      return true;
    });
    if (additions.length === 0) return;
    const next = [...additions, ...existing];
    window.localStorage.setItem(LOCAL_AUDIT_LOGS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
}

const VALID_AUDIT_CATEGORIES = new Set([
  '교사망',
  '학생망',
  '개인정보',
  '마스터',
  '백업/복원',
  '인증',
  '시스템',
]);

/**
 * 감사로그의 action/category/target/detail을 분석해 정확한 카테고리(AuditCategory)로 자동 매핑합니다.
 * @returns {'교사망' | '학생망' | '개인정보' | '마스터' | '백업/복원' | '인증' | '시스템'}
 */
export function resolveAuditCategory(rawCategory = '', action = '', target = '', detail = '') {
  const cat = String(rawCategory || '').trim();
  if (cat && cat !== '시스템' && VALID_AUDIT_CATEGORIES.has(cat)) {
    return /** @type {'교사망' | '학생망' | '개인정보' | '마스터' | '백업/복원' | '인증' | '시스템'} */ (cat);
  }

  const classifyText = (text) => {
    const s = String(text || '').trim();
    if (!s) return null;
    if (/(백업|복원|스냅샷|backup|restore|snapshot)/i.test(s)) return '백업/복원';
    if (/(인증|pin|로그인|로그아웃|비밀번호|암호|auth|login)/i.test(s)) return '인증';
    if (/(기준표|마스터|기준\s*명단|master)/i.test(s)) return '마스터';
    if (/(개인정보|privacy)/i.test(s)) return '개인정보';
    if (/(교사망|교원|독촉|안내문|teacher)/i.test(s)) return '교사망';
    if (/(학생망|실습실|구역|student)/i.test(s)) return '학생망';
    return null;
  };

  return (
    classifyText(action) ||
    classifyText(cat) ||
    classifyText(target) ||
    classifyText(detail) ||
    '시스템'
  );
}

/**
 * 다양한 Audit_Log 시각 문자열(ISO, YYYY-MM-DD HH:mm:ss, 한국어 오전/오후 등)을
 * 정렬용 epoch ms(KST 기준)로 변환합니다.
 */
export function parseAuditTimestampMs(raw) {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.getTime();
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw > 1e11) return raw;
    if (raw > 1e9) return raw * 1000;
    if (raw >= 20000 && raw <= 80000) {
      return Math.round((raw - 25569) * 86400 * 1000);
    }
  }
  const s = String(raw || '').trim();
  if (!s) return 0;

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const parsed = Date.parse(s);
    if (!Number.isNaN(parsed)) return parsed;
  }

  const korMatch = s.match(
    /^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?\s*(오전|오후|AM|PM)\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/i
  );
  if (korMatch) {
    const yyyy = korMatch[1];
    const mm = String(Number(korMatch[2])).padStart(2, '0');
    const dd = String(Number(korMatch[3])).padStart(2, '0');
    const meridiem = korMatch[4].toLowerCase();
    let hhNum = Number(korMatch[5]);
    const isPm = meridiem === '오후' || meridiem === 'pm';
    if (isPm && hhNum < 12) hhNum += 12;
    if (!isPm && hhNum === 12) hhNum = 0;
    const hh = String(hhNum).padStart(2, '0');
    const mi = String(Number(korMatch[6])).padStart(2, '0');
    const ss = String(Number(korMatch[7] || 0)).padStart(2, '0');
    const parsed = Date.parse(`${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}+09:00`);
    if (!Number.isNaN(parsed)) return parsed;
  }

  const ymdHms = s.match(
    /^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (ymdHms) {
    const yyyy = ymdHms[1];
    const mm = String(Number(ymdHms[2])).padStart(2, '0');
    const dd = String(Number(ymdHms[3])).padStart(2, '0');
    const hh = String(Number(ymdHms[4] || 0)).padStart(2, '0');
    const mi = String(Number(ymdHms[5] || 0)).padStart(2, '0');
    const ss = String(Number(ymdHms[6] || 0)).padStart(2, '0');
    const parsed = Date.parse(`${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}+09:00`);
    if (!Number.isNaN(parsed)) return parsed;
  }

  const fallback = Date.parse(s);
  return Number.isNaN(fallback) ? 0 : fallback;
}

function normalizeAuditTimestampDisplay(raw) {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const kst = new Date(raw.getTime() + 9 * 60 * 60 * 1000);
    const yyyy = kst.getUTCFullYear();
    const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(kst.getUTCDate()).padStart(2, '0');
    const hh = String(kst.getUTCHours()).padStart(2, '0');
    const mi = String(kst.getUTCMinutes()).padStart(2, '0');
    const ss = String(kst.getUTCSeconds()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
  }
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/i.test(s)) {
    const ms = Date.parse(s);
    if (!Number.isNaN(ms)) {
      const kst = new Date(ms + 9 * 60 * 60 * 1000);
      const yyyy = kst.getUTCFullYear();
      const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(kst.getUTCDate()).padStart(2, '0');
      const hh = String(kst.getUTCHours()).padStart(2, '0');
      const mi = String(kst.getUTCMinutes()).padStart(2, '0');
      const ss = String(kst.getUTCSeconds()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
    }
  }
  return s;
}

export function normalizeAndSortAuditLogs(rawLogs = [], maxCount = 0) {
  if (!Array.isArray(rawLogs) || rawLogs.length === 0) return [];
  const indexed = rawLogs
    .filter((log) => log && typeof log === 'object')
    .map((log, idx) => {
      const rawTs = log.timestamp || log.createdAt || log.time || '';
      const timestamp = normalizeAuditTimestampDisplay(rawTs);
      const actor = String(log.actor || log.user || '관리자').trim();
      const action = String(log.action || '').trim();
      const target = String(log.target || '').trim();
      const detail = String(log.detail || log.message || '').trim();
      const category = resolveAuditCategory(log.category, action, target, detail);
      const tsMs = parseAuditTimestampMs(rawTs) || parseAuditTimestampMs(timestamp);
      return {
        record: {
          id: String(log.id || `LOG-${idx}`),
          timestamp,
          actor,
          category,
          action,
          target,
          detail,
        },
        tsMs,
        idx,
      };
    });

  // 반드시 시각(timestamp) 기준 내림차순(최신순)으로 먼저 정렬
  indexed.sort((a, b) => {
    if (b.tsMs !== a.tsMs) return b.tsMs - a.tsMs;
    const cmp = String(b.record.timestamp || '').localeCompare(String(a.record.timestamp || ''));
    if (cmp !== 0) return cmp;
    return b.idx - a.idx;
  });

  const sliced = maxCount > 0 ? indexed.slice(0, maxCount) : indexed;
  return sliced.map((entry) => entry.record);
}

export function extractAuditLogsFromResponse(res) {
  const raw =
    (Array.isArray(res?.auditLogs) && res.auditLogs) ||
    (Array.isArray(res?.data?.auditLogs) && res.data.auditLogs) ||
    (Array.isArray(res?.logs) && res.logs) ||
    (Array.isArray(res?.data?.logs) && res.data.logs) ||
    (Array.isArray(res?.auditLog) && res.auditLog) ||
    (Array.isArray(res?.data?.auditLog) && res.data.auditLog) ||
    [];

  const serverLogs = normalizeAndSortAuditLogs(raw, 0);
  const localLogs = normalizeAndSortAuditLogs(loadLocalAuditLogs(), 0);

  if (localLogs.length === 0) {
    return serverLogs;
  }

  const seenSig = new Set(
    serverLogs.map((l) => `${l.timestamp}|${l.action}|${l.target}|${l.detail}`)
  );
  const seenIds = new Set(serverLogs.map((l) => l.id));
  const merged = [...serverLogs];

  localLogs.forEach((l) => {
    const sig = `${l.timestamp}|${l.action}|${l.target}|${l.detail}`;
    if (!seenIds.has(l.id) && !seenSig.has(sig)) {
      seenIds.add(l.id);
      seenSig.add(sig);
      merged.push(l);
    }
  });

  return normalizeAndSortAuditLogs(merged, 0);
}

function parsePrivacyBooleanFlag(val) {
  if (val === true) return true;
  if (val === false || val === null || val === undefined) return false;
  const s = String(val).trim().toUpperCase();
  return s === 'TRUE' || s === 'Y' || s === 'YES' || s === '1';
}

function getRawPrivacyArrayFromResponse(res) {
  return (
    (Array.isArray(res?.monthlyPrivacy) && res.monthlyPrivacy) ||
    (Array.isArray(res?.data?.monthlyPrivacy) && res.data.monthlyPrivacy) ||
    (Array.isArray(res?.Monthly_Privacy) && res.Monthly_Privacy) ||
    (Array.isArray(res?.data?.Monthly_Privacy) && res.data.Monthly_Privacy) ||
    (Array.isArray(res?.privacyTracking) && res.privacyTracking) ||
    (Array.isArray(res?.data?.privacyTracking) && res.data.privacyTracking) ||
    (Array.isArray(res?.privacyChecks) && res.privacyChecks) ||
    (Array.isArray(res?.data?.privacyChecks) && res.data.privacyChecks) ||
    (Array.isArray(res?.Privacy_Monthly) && res.Privacy_Monthly) ||
    (Array.isArray(res?.data?.Privacy_Monthly) && res.data.Privacy_Monthly) ||
    (Array.isArray(res?.privacyRecords) && res.privacyRecords) ||
    (Array.isArray(res?.data?.privacyRecords) && res.data.privacyRecords) ||
    (Array.isArray(res?.rows) && res.rows) ||
    (Array.isArray(res?.data?.rows) && res.data.rows) ||
    []
  );
}

function normalizePrivacyTrackingRecord(item, fallbackMonth = '') {
  if (!item || typeof item !== 'object') return null;
  const rowMonth = normalizeMonthKey(item.month ?? item['기준월'] ?? fallbackMonth);
  const ip = String(item.ip || item.ipAddress || item['IP'] || '').trim();
  const computerName = String(item.computerName || item['컴퓨터이름'] || '').trim();
  const cleanedName = String(
    item.teacherName || item.cleanedName || item.name || item['성명'] || ''
  ).trim();
  if (!ip && !computerName && !cleanedName) return null;

  const key =
    String(item.key || item.trackingKey || '').trim() ||
    (ip
      ? `ip:${ip}`
      : computerName
        ? `pc:${computerName.toLowerCase()}`
        : `name:${cleanedName.toLowerCase() || 'unknown'}`);

  const rawRate = item.completionRate ?? item.processRate ?? item['처리율'];
  const parsedRate =
    rawRate !== undefined && rawRate !== null && String(rawRate).trim() !== ''
      ? Number(String(rawRate).replace(/%/g, '').trim())
      : undefined;
  const completionRate =
    parsedRate !== undefined && Number.isFinite(parsedRate)
      ? Math.max(0, Math.min(100, Math.round(parsedRate * 10) / 10))
      : undefined;

  const rawMatchStatus = String(
    item.matchStatus || item.matchKind || item['매칭상태'] || ''
  ).trim();

  const notifiedAt = String(
    item.notifiedAt ?? item.sentAt ?? item['발송일시'] ?? ''
  ).trim();
  const notifiedRaw = item.notified !== undefined ? item.notified : item.sent;
  const sent =
    notifiedRaw !== undefined
      ? parsePrivacyBooleanFlag(notifiedRaw) || Boolean(notifiedAt)
      : Boolean(notifiedAt);

  const resolvedAt = String(item.resolvedAt ?? item['조치일시'] ?? '').trim();
  const resolved =
    item.resolved !== undefined
      ? parsePrivacyBooleanFlag(item.resolved) || Boolean(resolvedAt)
      : Boolean(resolvedAt);

  const memo = String(item.note ?? item.memo ?? item['메모'] ?? '').trim();

  return {
    key,
    month: rowMonth || fallbackMonth,
    cleanedName,
    computerName,
    ipAddress: ip,
    unprocessedCount: Math.max(0, Number(item.unprocessedCount ?? item['미처리건수']) || 0),
    ...(completionRate !== undefined ? { completionRate } : {}),
    ...(rawMatchStatus ? { matchStatus: rawMatchStatus } : {}),
    sent,
    sentAt: notifiedAt,
    resolved,
    resolvedAt,
    memo,
    updatedAt: String(item.updatedAt || notifiedAt || resolvedAt || '').trim(),
  };
}

export function extractPrivacyTrackingFromResponse(res, month = '') {
  const targetMonth = normalizeMonthKey(month);
  const raw = getRawPrivacyArrayFromResponse(res);

  const map = {};
  raw.forEach((item) => {
    const rec = normalizePrivacyTrackingRecord(item, targetMonth);
    if (!rec) return;
    if (targetMonth && rec.month && rec.month !== targetMonth) return;
    map[rec.key] = rec;
  });
  return map;
}

export function extractAllPrivacyTrackingByMonthFromResponse(res) {
  const raw = getRawPrivacyArrayFromResponse(res);

  const byMonth = {};
  raw.forEach((item) => {
    const rec = normalizePrivacyTrackingRecord(item, '');
    if (!rec || !rec.month) return;
    if (!byMonth[rec.month]) byMonth[rec.month] = {};
    byMonth[rec.month][rec.key] = rec;
  });
  return byMonth;
}

export function extractMastersFromResponse(res) {
  const rawTeachers =
    (Array.isArray(res?.masterTeachers) && res.masterTeachers) ||
    (Array.isArray(res?.data?.masterTeachers) && res.data.masterTeachers) ||
    (Array.isArray(res?.teacherMasters) && res.teacherMasters) ||
    (Array.isArray(res?.data?.teacherMasters) && res.data.teacherMasters) ||
    (Array.isArray(res?.teachersMaster) && res.teachersMaster) ||
    (Array.isArray(res?.data?.teachersMaster) && res.data.teachersMaster) ||
    (Array.isArray(res?.Teachers_Master) && res.Teachers_Master) ||
    (Array.isArray(res?.data?.Teachers_Master) && res.data.Teachers_Master) ||
    null;

  const rawZones =
    (Array.isArray(res?.studentZonesMaster) && res.studentZonesMaster) ||
    (Array.isArray(res?.data?.studentZonesMaster) && res.data.studentZonesMaster) ||
    (Array.isArray(res?.StudentZones_Master) && res.StudentZones_Master) ||
    (Array.isArray(res?.data?.StudentZones_Master) && res.data.StudentZones_Master) ||
    (Array.isArray(res?.masterZones) && res.masterZones) ||
    (Array.isArray(res?.data?.masterZones) && res.data.masterZones) ||
    (Array.isArray(res?.studentMasters) && res.studentMasters) ||
    (Array.isArray(res?.data?.studentMasters) && res.data.studentMasters) ||
    (Array.isArray(res?.zonesMaster) && res.zonesMaster) ||
    (Array.isArray(res?.data?.zonesMaster) && res.data.zonesMaster) ||
    null;

  return { rawTeachers, rawZones };
}

function findArrayByKeys(res, keys) {
  if (!res || typeof res !== 'object') return null;
  for (const key of keys) {
    if (Array.isArray(res[key])) return res[key];
  }
  for (const container of ['data', 'result', 'payload']) {
    const nested = res[container];
    if (nested && typeof nested === 'object') {
      for (const key of keys) {
        if (Array.isArray(nested[key])) return nested[key];
      }
    }
  }
  return null;
}

/**
 * Extracts normalized Student_IP_Master records from GAS doGet/doPost responses.
 * Returns null if the key is absent from the response; returns array (possibly empty) if present.
 */
export function extractStudentIpMasterFromResponse(res) {
  const raw = findArrayByKeys(res, [
    'studentIpMaster',
    'Student_IP_Master',
    'studentIpMasters',
    'studentIpsMaster',
    'ipMasters',
  ]);
  if (!raw) return null;

  const seen = new Set();
  const list = [];
  raw.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const rawIp = firstNonEmptyString([
      item.ip,
      item.ipAddress,
      item['IP 주소'],
      item['IP주소'],
      item.IP,
    ]);
    const ip = extractIpFromText(rawIp) || rawIp;
    if (!ip || seen.has(ip)) return;
    seen.add(ip);
    list.push({
      ip,
      computerName: firstNonEmptyString([
        item.computerName,
        item.pcName,
        item.hostName,
        item['컴퓨터 이름'],
        item['컴퓨터명'],
      ]),
      labName:
        firstNonEmptyString([
          item.labName,
          item.zoneName,
          item.name,
          item['실습실 이름'],
          item['실습실명'],
          item['구역명'],
        ]) || '미정',
      assignee:
        firstNonEmptyString([
          item.assignee,
          item.managerName,
          item.staffName,
          item['담당 실무사'],
          item['담당실무사'],
          item['담당자'],
          item['실무사'],
        ]) || '미배정',
    });
  });
  return list;
}

/**
 * Extracts normalized StudentZones_Master records from GAS doGet/doPost responses.
 */
export function extractStudentZoneMastersFromResponse(res) {
  const { rawZones } = extractMastersFromResponse(res);
  if (!Array.isArray(rawZones)) return null;
  const usedIds = new Set();
  return rawZones
    .filter((z) => z && typeof z === 'object')
    .map((z, idx) => {
      const baseId = String(
        z.id || z.zoneId || z['구역ID'] || z['ID'] || `SZ${String(idx + 1).padStart(2, '0')}`
      ).trim();
      let uniqueId = baseId;
      let suffix = 2;
      while (usedIds.has(uniqueId)) {
        uniqueId = `${baseId}_${suffix}`;
        suffix += 1;
      }
      usedIds.add(uniqueId);
      return {
        id: uniqueId,
        assignee:
          firstNonEmptyString([
            z.assignee,
            z.managerName,
            z.staffName,
            z['담당 실무사'],
            z['담당실무사'],
            z['담당자'],
            z['실무사'],
          ]) || '미배정',
        name:
          firstNonEmptyString([
            z.name,
            z.zoneName,
            z.labName,
            z['실습실 이름'],
            z['실습실명'],
            z['구역명'],
          ]) || '미정',
        building: firstNonEmptyString([z.building, z['건물'], z['위치']]),
        totalCount: Math.max(
          0,
          pickOptionalNumber(z, [
            'totalCount',
            'pcCount',
            'totalPc',
            '총대수',
            'PC수',
            'PC대수',
          ]) ?? 0
        ),
        memo: firstNonEmptyString([z.memo, z.note, z['메모'], z['비고']]),
      };
    });
}

/**
 * @param {unknown} val
 * @returns {'이행완료' | '점수미달' | '미이행' | '제외'}
 */
function normalizeStudentPcStatus(val) {
  const s = String(val ?? '').trim();
  if (s === '이행완료' || s === '점수미달' || s === '미이행' || s === '제외') {
    return s;
  }
  if (s === '완료') return '이행완료';
  if (s === '미달' || s === '점수 미달') return '점수미달';
  return '미이행';
}

/**
 * Extracts normalized Quarterly_Student_PC records from GAS doGet/doPost responses.
 * Returns null if the key is absent from the response.
 */
export function extractQuarterlyStudentPcsFromResponse(res, quarter = '') {
  const raw = findArrayByKeys(res, [
    'quarterlyStudentPcs',
    'Quarterly_Student_PC',
    'studentIpChecks',
    'studentPcs',
    'quarterlyPcs',
  ]);
  if (!raw) return null;

  const targetQuarter = normalizeQuarterKey(quarter);
  const filtered = targetQuarter
    ? raw.filter((item) => {
        if (!item || typeof item !== 'object') return false;
        const rowQuarter = normalizeQuarterKey(
          item.quarter ?? item.targetQuarter ?? item['기준분기'] ?? item['분기']
        );
        if (!rowQuarter) return true;
        return rowQuarter === targetQuarter;
      })
    : raw.filter((item) => item && typeof item === 'object');

  return filtered
    .map((item) => {
      const rawIp = firstNonEmptyString([
        item.ip,
        item.ipAddress,
        item['IP 주소'],
        item['IP주소'],
      ]);
      const ip = extractIpFromText(rawIp) || rawIp;
      if (!ip) return null;
      const rawScore = parseOptionalNumber(item.score ?? item['점수']);
      let vulnerableItems = [];
      if (Array.isArray(item.vulnerableItems)) {
        vulnerableItems = item.vulnerableItems.map((v) => String(v ?? '').trim()).filter(Boolean);
      } else {
        const vulnStr = firstNonEmptyString([
          item.vulnerableItems,
          item.vulnerabilities,
          item['취약항목'],
          item['취약'],
        ]);
        if (vulnStr) {
          vulnerableItems = vulnStr
            .split(/[,/]/)
            .map((v) => v.trim())
            .filter(Boolean);
        }
      }
      return {
        ip,
        computerName: firstNonEmptyString([
          item.computerName,
          item.pcName,
          item['컴퓨터 이름'],
          item['컴퓨터명'],
        ]),
        labName:
          firstNonEmptyString([
            item.labName,
            item.zoneName,
            item.name,
            item['실습실 이름'],
            item['실습실명'],
            item['구역명'],
          ]) || '미정',
        assignee:
          firstNonEmptyString([
            item.assignee,
            item.managerName,
            item.staffName,
            item['담당 실무사'],
            item['담당실무사'],
            item['담당자'],
          ]) || '미배정',
        score: rawScore,
        status: normalizeStudentPcStatus(item.status ?? item['점검상태'] ?? item['상태']),
        vulnerableItems,
        memo: firstNonEmptyString([item.memo, item.note, item['메모']]),
        updatedAt: firstNonEmptyString([
          item.updatedAt,
          item.lastUpdated,
          item['수정일시'],
          item['점검일시'],
        ]),
        manualOverride: Boolean(item.manualOverride),
      };
    })
    .filter(Boolean);
}

function formatBytesText(sizeVal) {
  if (typeof sizeVal === 'string' && sizeVal.trim()) return sizeVal.trim();
  const num = Number(sizeVal);
  if (!Number.isFinite(num) || num <= 0) return '';
  if (num < 1024) return `${Math.round(num)} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function formatKstDateTime(rawVal) {
  const str = String(rawVal ?? '').trim();
  if (!str) return '';
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(:\d{2})?$/.test(str)) {
    return str;
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return str;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const get = (t) => parts.find((p) => p.type === t)?.value || '00';
    return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
  } catch {
    return str;
  }
}

function parseBackupSummaryJson(rawVal) {
  if (!rawVal) return null;
  if (typeof rawVal === 'object' && !Array.isArray(rawVal)) {
    return rawVal;
  }
  if (typeof rawVal === 'string') {
    const trimmed = rawVal.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'string') {
        const inner = JSON.parse(parsed);
        return inner && typeof inner === 'object' && !Array.isArray(inner) ? inner : null;
      }
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function extractBackupsFromResponse(res) {
  const raw =
    (Array.isArray(res?.backups) && res.backups) ||
    (Array.isArray(res?.data?.backups) && res.data.backups) ||
    (Array.isArray(res?.Backup_Meta) && res.Backup_Meta) ||
    (Array.isArray(res?.data?.Backup_Meta) && res.data.Backup_Meta) ||
    (Array.isArray(res?.backupMeta) && res.backupMeta) ||
    (Array.isArray(res?.data?.backupMeta) && res.data.backupMeta) ||
    (Array.isArray(res?.files) && res.files) ||
    (Array.isArray(res?.data?.files) && res.data.files) ||
    [];

  return raw
    .filter((item) => item && typeof item === 'object')
    .map((item, idx) => {
      const driveFileId = firstNonEmptyString([
        item.driveFileId,
        item.fileId,
        item['파일ID'],
        item['driveFileId'],
        item.id,
        item.backupId,
        `BK-${idx + 1}`,
      ]);
      const fileName = firstNonEmptyString([
        item.fileName,
        item.name,
        item.title,
        item['파일명'],
        `백업_${driveFileId}`,
      ]);
      const rawType = String(
        item.type ?? item.backupType ?? item.category ?? item['백업구분'] ?? item['구분'] ?? ''
      )
        .trim()
        .toLowerCase();
      const rawLabel = String(item.label ?? item['백업구분'] ?? item['구분'] ?? '').trim();

      const isDaily =
        rawType === 'daily' ||
        rawType.includes('일일') ||
        rawLabel.includes('일일') ||
        fileName.includes('일일');
      const isPermanent =
        !isDaily &&
        (rawType === 'permanent' ||
          rawType === 'snapshot' ||
          rawLabel.includes('영구') ||
          fileName.includes('영구'));
      const isAuto =
        !isDaily &&
        !isPermanent &&
        (rawType === 'auto' ||
          rawType.includes('자동') ||
          rawLabel.includes('자동') ||
          fileName.includes('자동'));

      /** @type {'daily' | 'auto' | 'permanent' | 'manual'} */
      const normalizedType = isDaily
        ? 'daily'
        : isAuto
          ? 'auto'
          : isPermanent
            ? 'permanent'
            : 'manual';

      const label =
        rawLabel ||
        (normalizedType === 'daily'
          ? '일일 백업'
          : normalizedType === 'auto'
            ? '자동 백업'
            : normalizedType === 'permanent'
              ? '영구 스냅샷'
              : '수동 백업');

      const url = firstNonEmptyString([
        item.url,
        item.driveUrl,
        item.webViewLink,
        item.fileUrl,
        item.link,
      ]);

      const triggerReason = firstNonEmptyString([
        item.triggerReason,
        item['triggerReason'],
        item.reason,
        item['생성사유'],
        item['사유'],
        item.memo,
        item['메모'],
        item.description,
        item.note,
      ]);

      const rawSummaryJson =
        item.summaryJson ??
        item.summary_json ??
        item['summaryJson'] ??
        item['요약JSON'] ??
        item['요약json'];
      const parsedSummary = parseBackupSummaryJson(rawSummaryJson);

      const rawTeacherSummary = firstNonEmptyString([
        item.teacherSummary,
        item['교사망현황'],
        item['교사망요약'],
      ]);
      const rawStudentSummary = firstNonEmptyString([
        item.studentSummary,
        item['학생망현황'],
        item['학생망요약'],
      ]);

      const tDone = parseOptionalNumber(
        parsedSummary?.teacherDone ??
          parsedSummary?.teacherCompleted ??
          parsedSummary?.teacher?.done ??
          parsedSummary?.teacher?.completed ??
          item.teacherDone ??
          item.teacherCompleted
      );
      const tTotal = parseOptionalNumber(
        parsedSummary?.teacherTotal ??
          parsedSummary?.teacherTarget ??
          parsedSummary?.teacher?.total ??
          parsedSummary?.teacher?.target ??
          item.teacherTotal ??
          item.teacherTarget
      );
      const computedTeacherSummary =
        tDone !== null && tTotal !== null
          ? `교사망 ${tDone}/${tTotal}명`
          : rawTeacherSummary;

      const sDone = parseOptionalNumber(
        parsedSummary?.studentDone ??
          parsedSummary?.studentCompleted ??
          parsedSummary?.studentChecked ??
          parsedSummary?.student?.done ??
          parsedSummary?.student?.completed ??
          parsedSummary?.student?.checked ??
          item.studentDone ??
          item.studentCompleted ??
          item.studentChecked
      );
      const sTotal = parseOptionalNumber(
        parsedSummary?.studentTotal ??
          parsedSummary?.studentPcs ??
          parsedSummary?.student?.total ??
          parsedSummary?.student?.pcs ??
          item.studentTotal ??
          item.studentPcs
      );
      const computedStudentSummary =
        sDone !== null && sTotal !== null
          ? `학생망 ${sDone}/${sTotal}대`
          : rawStudentSummary;

      const formattedPairSummary = [computedTeacherSummary, computedStudentSummary]
        .filter(Boolean)
        .join(' · ');

      const summaryText = firstNonEmptyString([
        formattedPairSummary,
        item.summaryText,
        typeof item.summary === 'string' ? item.summary : '',
        item.statusSummary,
        item.snapshotSummary,
        item['현황요약'],
        item['완료현황'],
      ]);

      return {
        id: driveFileId,
        fileId: driveFileId,
        driveFileId,
        type: normalizedType,
        label,
        fileName,
        folderPath: firstNonEmptyString([
          item.folderPath,
          item.folder,
          item.path,
          DRIVE_BACKUP_PATH,
        ]),
        url,
        createdAt: formatKstDateTime(
          firstNonEmptyString([
            item.createdAt,
            item['백업일시'],
            item['생성일시'],
            item.timestamp,
            item.date,
            item.createdTime,
            item.updatedAt,
          ])
        ),
        sizeText: formatBytesText(item.sizeText ?? item.size ?? item.fileSize),
        triggerReason,
        memo: triggerReason,
        reason: triggerReason,
        summaryJson:
          rawSummaryJson !== undefined && rawSummaryJson !== null && rawSummaryJson !== ''
            ? rawSummaryJson
            : tDone !== null && tTotal !== null && sDone !== null && sTotal !== null
              ? JSON.stringify({
                  teacherDone: tDone,
                  teacherTotal: tTotal,
                  studentDone: sDone,
                  studentTotal: sTotal,
                })
              : undefined,
        summaryText,
        teacherSummary: computedTeacherSummary,
        studentSummary: computedStudentSummary,
        month: firstNonEmptyString([item.month, item['기준월']]),
        quarter: firstNonEmptyString([item.quarter, item['기준분기']]),
        createdBy: firstNonEmptyString([item.createdBy, item.actor, item['생성자']]),
      };
    });
}

/* -------------------------------------------------------------------------- */
/*  GAS Web App URL Helpers (DEFAULT_GAS_URL + localStorage override)         */
/* -------------------------------------------------------------------------- */

export function getGasUrl() {
  if (typeof window === 'undefined') return DEFAULT_GAS_URL;
  try {
    const stored = (window.localStorage.getItem(GAS_URL_STORAGE_KEY) || '').trim();
    if (stored === GAS_DEMO_SENTINEL) return '';
    if (stored) return stored;
    return DEFAULT_GAS_URL;
  } catch {
    return DEFAULT_GAS_URL;
  }
}

export function hasCustomGasUrl() {
  if (typeof window === 'undefined') return false;
  try {
    const stored = (window.localStorage.getItem(GAS_URL_STORAGE_KEY) || '').trim();
    return Boolean(stored && stored !== GAS_DEMO_SENTINEL);
  } catch {
    return false;
  }
}

export function setGasUrl(url) {
  if (typeof window === 'undefined') return '';
  const cleaned = String(url || '').trim();
  try {
    if (!cleaned) {
      if (DEFAULT_GAS_URL) {
        window.localStorage.setItem(GAS_URL_STORAGE_KEY, GAS_DEMO_SENTINEL);
      } else {
        window.localStorage.removeItem(GAS_URL_STORAGE_KEY);
      }
    } else if (DEFAULT_GAS_URL && cleaned === DEFAULT_GAS_URL) {
      window.localStorage.removeItem(GAS_URL_STORAGE_KEY);
    } else {
      window.localStorage.setItem(GAS_URL_STORAGE_KEY, cleaned);
    }
  } catch {
    // ignore storage quota errors
  }
  return cleaned;
}

export function resetGasUrlToDefault() {
  if (typeof window === 'undefined') return DEFAULT_GAS_URL;
  try {
    window.localStorage.removeItem(GAS_URL_STORAGE_KEY);
  } catch {
    // ignore
  }
  return DEFAULT_GAS_URL;
}

export function clearGasUrl() {
  return setGasUrl('');
}

export function isDemoMode(customUrl) {
  const targetUrl =
    typeof customUrl === 'string' ? customUrl.trim() : getGasUrl();
  return !targetUrl;
}

/* -------------------------------------------------------------------------- */
/*  Admin Auth Helpers (sessionStorage)                                       */
/* -------------------------------------------------------------------------- */

export function getAdminSession() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.authenticated ? parsed : null;
  } catch {
    return null;
  }
}

export function isAdminAuthenticated() {
  return Boolean(getAdminSession()?.authenticated);
}

export function setAdminSession(meta = {}) {
  if (typeof window === 'undefined') return null;
  const session = {
    authenticated: true,
    role: '정보실무사',
    loggedInAt: new Date().toISOString(),
    ...meta,
  };
  try {
    window.sessionStorage.setItem(
      ADMIN_SESSION_STORAGE_KEY,
      JSON.stringify(session)
    );
  } catch {
    // ignore storage errors
  }
  return session;
}

export function clearAdminSession() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/* -------------------------------------------------------------------------- */
/*  Sample / Demo Data Generators                                             */
/* -------------------------------------------------------------------------- */

const DEFAULT_TEACHER_MASTERS = [
  { id: 'T001', ipAddress: '10.120.14.11', name: '김민수', department: '교무기획부', position: '부장교사', pcInfo: '교무실-01 (Win11)', defaultStatus: '미이행', memo: '' },
  { id: 'T002', ipAddress: '10.120.14.12', name: '이서연', department: '교무기획부', position: '교사', pcInfo: '교무실-02 (Win11)', defaultStatus: '미이행', memo: '' },
  { id: 'T003', ipAddress: '10.120.14.13', name: '박지훈', department: '연구정보부', position: '부장교사', pcInfo: '연구실-01 (Win11)', defaultStatus: '미이행', memo: '' },
  { id: 'T004', ipAddress: '10.120.14.14', name: '최유진', department: '연구정보부', position: '교사', pcInfo: '연구실-02 (노트북)', defaultStatus: '미이행', memo: '' },
  { id: 'T005', ipAddress: '10.120.14.15', name: '정현우', department: '학생안전부', position: '부장교사', pcInfo: '안전부-01 (Win10)', defaultStatus: '미이행', memo: '' },
  { id: 'T006', ipAddress: '10.120.14.16', name: '강하은', department: '학생안전부', position: '교사', pcInfo: '안전부-02 (Win11)', defaultStatus: '미이행', memo: '' },
  { id: 'T007', ipAddress: '10.120.14.21', name: '조도현', department: '1학년부', position: '1-1 담임', pcInfo: '1-1 교탁PC', defaultStatus: '미이행', memo: '' },
  { id: 'T008', ipAddress: '10.120.14.22', name: '윤서아', department: '1학년부', position: '1-2 담임', pcInfo: '1-2 교탁PC', defaultStatus: '제외', memo: '병가 (12/01~12/15)' },
  { id: 'T009', ipAddress: '10.120.14.23', name: '장우진', department: '2학년부', position: '2-1 담임', pcInfo: '2-1 교탁PC', defaultStatus: '미이행', memo: '' },
  { id: 'T010', ipAddress: '10.120.14.24', name: '임수빈', department: '2학년부', position: '2-2 담임', pcInfo: '2-2 교탁PC', defaultStatus: '미이행', memo: '' },
  { id: 'T011', ipAddress: '10.120.14.25', name: '한지민', department: '3학년부', position: '3-1 담임', pcInfo: '3-1 교탁PC', defaultStatus: '미이행', memo: '' },
  { id: 'T012', ipAddress: '10.120.14.26', name: '오승현', department: '3학년부', position: '3-2 담임', pcInfo: '3-2 교탁PC', defaultStatus: '미이행', memo: '' },
  { id: 'T013', ipAddress: '10.120.14.27', name: '서예린', department: '4학년부', position: '4-1 담임', pcInfo: '4-1 교탁PC', defaultStatus: '미이행', memo: '' },
  { id: 'T014', ipAddress: '10.120.14.28', name: '신태양', department: '4학년부', position: '4-2 담임', pcInfo: '4-2 교탁PC', defaultStatus: '제외', memo: '출장 (교육청 파견 연수)' },
  { id: 'T015', ipAddress: '10.120.14.29', name: '권나연', department: '5학년부', position: '5-1 담임', pcInfo: '5-1 교탁PC', defaultStatus: '미이행', memo: '' },
  { id: 'T016', ipAddress: '10.120.14.30', name: '황준서', department: '5학년부', position: '5-2 담임', pcInfo: '5-2 교탁PC', defaultStatus: '미이행', memo: '' },
  { id: 'T017', ipAddress: '10.120.14.31', name: '안채원', department: '6학년부', position: '6-1 담임', pcInfo: '6-1 교탁PC', defaultStatus: '미이행', memo: '' },
  { id: 'T018', ipAddress: '10.120.14.32', name: '송민재', department: '6학년부', position: '6-2 담임', pcInfo: '6-2 교탁PC', defaultStatus: '미이행', memo: '' },
  { id: 'T019', ipAddress: '10.120.14.41', name: '홍지아', department: '보건실', position: '보건교사', pcInfo: '보건실-업무PC', defaultStatus: '미이행', memo: '' },
  { id: 'T020', ipAddress: '10.120.14.42', name: '유시우', department: '도서실', position: '사서교사', pcInfo: '도서실-사서PC', defaultStatus: '미이행', memo: '' },
  { id: 'T021', ipAddress: '10.120.14.43', name: '백소율', department: '특수학급', position: '특수교사', pcInfo: '도움반-PC01', defaultStatus: '미이행', memo: '' },
  { id: 'T022', ipAddress: '10.120.14.51', name: '전동현', department: '행정실', position: '행정실장', pcInfo: '행정실-01 (Win11)', defaultStatus: '미이행', memo: '' },
];

const DEFAULT_STUDENT_MASTERS = [
  { id: 'Z01', assignee: '정보실무사', name: '컴퓨터실 1', building: '본관 3층', totalCount: 36, memo: '' },
  { id: 'Z02', assignee: '정보실무사', name: '컴퓨터실 2', building: '본관 3층', totalCount: 34, memo: '' },
  { id: 'Z03', assignee: '정보실무사', name: 'AI융합·코딩실', building: '본관 4층', totalCount: 30, memo: '' },
  { id: 'Z04', assignee: '김선자', name: '1학년 교실 (1~6반)', building: '본관 1층', totalCount: 36, memo: '' },
  { id: 'Z05', assignee: '김선자', name: '2학년 교실 (1~6반)', building: '본관 2층', totalCount: 36, memo: '' },
  { id: 'Z06', assignee: '김수지', name: '3학년 교실 (1~6반)', building: '신관 2층', totalCount: 36, memo: '' },
  { id: 'Z07', assignee: '김수지', name: '4학년 교실 (1~6반)', building: '신관 3층', totalCount: 36, memo: '' },
  { id: 'Z08', assignee: '김진영', name: '5학년 교실 (1~6반)', building: '신관 4층', totalCount: 36, memo: '' },
  { id: 'Z09', assignee: '김진영', name: '6학년 교실 (1~6반)', building: '신관 5층', totalCount: 36, memo: '' },
  { id: 'Z10', assignee: '김승민', name: '과학실 1·2 (실습용)', building: '별관 3층', totalCount: 32, memo: '' },
  { id: 'Z11', assignee: '김승민', name: '어학실 1·2', building: '별관 4층', totalCount: 36, memo: '' },
  { id: 'Z12', assignee: '서유빈', name: '도서실 검색·열람 PC', building: '별관 2층', totalCount: 24, memo: '' },
  { id: 'Z13', assignee: '서유빈', name: '멀티미디어·방송실', building: '본관 4층', totalCount: 34, memo: '' },
  { id: 'Z14', assignee: '서유빈', name: '미술·음악실', building: '별관 1층', totalCount: 12, memo: '' },
  { id: 'Z15', assignee: '남무현', name: '방과후·돌봄교실', building: '본관 1층', totalCount: 26, memo: '' },
  { id: 'Z16', assignee: '남무현', name: '시청각실·강당', building: '별관 5층', totalCount: 14, memo: '' },
  { id: 'Z17', assignee: '남무현', name: '특수학급·위클래스', building: '본관 2층', totalCount: 16, memo: '' },
];

/**
 * @param {number} checkedCount
 * @param {number} totalCount
 * @returns {'미점검' | '진행중' | '완료'}
 */
export function deriveStudentZoneStatus(checkedCount, totalCount) {
  const checked = Math.max(0, Number(checkedCount) || 0);
  const total = Math.max(0, Number(totalCount) || 0);
  if (total > 0 && checked >= total) return '완료';
  if (checked > 0) return '진행중';
  return '미점검';
}

function formatNowShort() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function formatNowWithSec() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
}

function getDemoTeacherMasters() {
  if (typeof window === 'undefined') return DEFAULT_TEACHER_MASTERS;
  try {
    const raw = window.localStorage.getItem(DEMO_TEACHER_MASTER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback
  }
  return DEFAULT_TEACHER_MASTERS;
}

function saveDemoTeacherMasters(masters) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEMO_TEACHER_MASTER_KEY, JSON.stringify(masters));
  } catch {
    // ignore
  }
}

function getDemoStudentIpMasters() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DEMO_STUDENT_IP_MASTER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function saveDemoStudentIpMasters(records) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      DEMO_STUDENT_IP_MASTER_KEY,
      JSON.stringify(Array.isArray(records) ? records : [])
    );
  } catch {
    // ignore
  }
}

function loadDemoStudentIpChecks(quarter) {
  if (typeof window === 'undefined' || !quarter) return [];
  try {
    const raw = window.localStorage.getItem(`${DEMO_STUDENT_IP_CHECK_PREFIX}${quarter}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function saveDemoStudentIpChecks(quarter, records) {
  if (typeof window === 'undefined' || !quarter) return;
  try {
    window.localStorage.setItem(
      `${DEMO_STUDENT_IP_CHECK_PREFIX}${quarter}`,
      JSON.stringify(Array.isArray(records) ? records : [])
    );
  } catch {
    // ignore
  }
}

function deriveDemoZoneMastersFromIpMasters(ipMasters) {
  const groups = new Map();
  ipMasters.forEach((item) => {
    const labName = String(item?.labName || '미정').trim() || '미정';
    const assignee = String(item?.assignee || '미배정').trim() || '미배정';
    const key = `${labName}||${assignee}`;
    const prev = groups.get(key);
    if (prev) {
      prev.totalCount += 1;
    } else {
      groups.set(key, { labName, assignee, totalCount: 1 });
    }
  });
  return Array.from(groups.values()).map((g, idx) => ({
    id: `SZ${String(idx + 1).padStart(2, '0')}`,
    assignee: g.assignee,
    name: g.labName,
    building: '',
    totalCount: g.totalCount,
    memo: '',
  }));
}

function getDemoStudentMasters() {
  if (typeof window === 'undefined') return DEFAULT_STUDENT_MASTERS;
  try {
    const raw = window.localStorage.getItem(DEMO_STUDENT_MASTER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback
  }
  const storedIpMasters = getDemoStudentIpMasters();
  if (storedIpMasters.length > 0) {
    return deriveDemoZoneMastersFromIpMasters(storedIpMasters);
  }
  return DEFAULT_STUDENT_MASTERS;
}

function saveDemoStudentMasters(masters) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEMO_STUDENT_MASTER_KEY, JSON.stringify(masters));
  } catch {
    // ignore
  }
}

function buildInitialMonthTeachers(month) {
  const masters = getDemoTeacherMasters();
  const baseDate = `${month}-04`;
  const seedStatusMap = {
    T001: { status: '이행완료', memo: '100점 확인', updatedAt: `${baseDate} 09:14` },
    T002: { status: '미이행', memo: '', updatedAt: '', remindCount: 1, lastRemindedAt: `${baseDate} 13:20`, lastRemindStage: 'first' },
    T003: { status: '이행완료', memo: '전 항목 양호', updatedAt: `${baseDate} 08:52` },
    T004: {
      status: '이행완료',
      memo: 'Windows 업데이트 및 화면보호기 10분 조치 확인',
      updatedAt: `${month}-05 10:22`,
      remindCount: 1,
      lastRemindedAt: `${baseDate} 13:20`,
      lastRemindStage: 'first',
    },
    T005: { status: '이행완료', memo: '일괄 확인', updatedAt: `${baseDate} 11:05` },
    T006: {
      status: '미이행',
      memo: '백신 DB 업데이트 필요 안내함',
      updatedAt: `${baseDate} 14:10`,
      remindCount: 2,
      lastRemindedAt: `${month}-05 09:15`,
      lastRemindStage: 'second',
    },
    T007: { status: '이행완료', memo: '', updatedAt: `${baseDate} 10:33` },
    T008: { status: '제외', memo: '병가 (12/01~12/15)', updatedAt: `${month}-02 09:00` },
    T009: { status: '이행완료', memo: '', updatedAt: `${baseDate} 13:45` },
    T010: {
      status: '이행완료',
      memo: '패스워드 변경 후 재점검 100점 확인',
      updatedAt: `${month}-05 11:08`,
      remindCount: 1,
      lastRemindedAt: `${baseDate} 13:20`,
      lastRemindStage: 'first',
    },
    T011: {
      status: '미이행',
      memo: '',
      updatedAt: '',
      remindCount: 2,
      lastRemindedAt: `${month}-05 09:15`,
      lastRemindStage: 'second',
    },
    T012: { status: '이행완료', memo: '100점 확인', updatedAt: `${baseDate} 15:18` },
    T013: { status: '이행완료', memo: '', updatedAt: `${baseDate} 16:02` },
    T014: { status: '제외', memo: '출장 (교육청 파견 연수)', updatedAt: `${month}-03 08:40` },
    T015: { status: '이행완료', memo: '', updatedAt: `${month}-05 09:12` },
    T016: {
      status: '미이행',
      memo: '',
      updatedAt: '',
      remindCount: 1,
      lastRemindedAt: `${baseDate} 13:20`,
      lastRemindStage: 'first',
    },
    T017: { status: '이행완료', memo: '', updatedAt: `${baseDate} 14:27` },
    T018: {
      status: '이행완료',
      memo: '공유폴더 해제 및 전체점검 확인',
      updatedAt: `${month}-05 13:40`,
    },
    T019: { status: '이행완료', memo: '보건실 업무 PC 점검 완료', updatedAt: `${baseDate} 10:11` },
    T020: { status: '이행완료', memo: '', updatedAt: `${baseDate} 11:48` },
    T021: { status: '미이행', memo: '', updatedAt: '', remindCount: 0, lastRemindedAt: '' },
    T022: { status: '이행완료', memo: '행정실 1차 확인 완료', updatedAt: `${baseDate} 09:30` },
  };

  return masters.map((member) => {
    const preset = seedStatusMap[member.id];
    const resolvedStatus = preset?.status || member.defaultStatus || '미이행';
    return {
      id: member.id,
      ipAddress: member.ipAddress || '',
      name: member.name,
      department: member.department || '',
      position: member.position || '',
      pcInfo: member.pcInfo || member.ipAddress || '',
      status: resolvedStatus,
      memo: preset?.memo !== undefined ? preset.memo : member.memo || '',
      updatedAt: preset?.updatedAt || '',
      updatedBy: preset?.updatedAt ? '정보실무사' : '',
      proofImage: '',
      proofFileName: '',
      remindCount: preset?.remindCount ?? 0,
      lastRemindedAt: preset?.lastRemindedAt || '',
      lastRemindStage: preset?.lastRemindStage || undefined,
    };
  });
}

function loadDemoTeachers(month) {
  if (typeof window === 'undefined') return buildInitialMonthTeachers(month);
  const key = `${DEMO_TEACHER_PREFIX}${month}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  const initial = buildInitialMonthTeachers(month);
  saveDemoTeachers(month, initial);
  return initial;
}

function saveDemoTeachers(month, teachers) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${DEMO_TEACHER_PREFIX}${month}`,
      JSON.stringify(teachers)
    );
  } catch {
    // ignore quota errors
  }
}

function buildInitialStudentZones(quarter) {
  const masters = getDemoStudentMasters();
  const seedProgress = {
    Z01: { checkedCount: 36, memo: '전 PC 백신 최신화 및 복원솔루션 확인 완료', updatedAt: '12-04 10:15' },
    Z02: { checkedCount: 28, memo: '6대 OS 누적 업데이트 진행 중', updatedAt: '12-05 11:20' },
    Z03: { checkedCount: 30, memo: '전량 점검 완료', updatedAt: '12-04 15:40' },
    Z04: { checkedCount: 36, memo: '1학년 전 반 완료', updatedAt: '12-03 16:10' },
    Z05: { checkedCount: 30, memo: '2-5반 2번 PC 부팅 불가 · 수리 요청', updatedAt: '12-05 09:40' },
    Z06: { checkedCount: 36, memo: '3학년 전 반 양호', updatedAt: '12-04 14:05' },
    Z07: { checkedCount: 24, memo: '4-5, 4-6반 수업 중으로 방과후 재방문 예정', updatedAt: '12-05 13:10' },
    Z08: { checkedCount: 36, memo: '5학년 전 반 완료', updatedAt: '12-04 11:50' },
    Z09: { checkedCount: 22, memo: '6-4~6반 오후 순회 점검 예정', updatedAt: '12-05 10:05' },
    Z10: { checkedCount: 20, memo: '과학실 2 실험수업으로 12대 대기 중', updatedAt: '12-05 09:50' },
    Z11: { checkedCount: 36, memo: '어학실 전량 완료', updatedAt: '12-04 16:30' },
    Z12: { checkedCount: 24, memo: '화면보호기 및 USB 차단 설정 완료', updatedAt: '12-03 15:25' },
    Z13: { checkedCount: 26, memo: '8대 전원 미투입 · 오후 재확인 필요', updatedAt: '12-05 13:15' },
    Z14: { checkedCount: 12, memo: '완료', updatedAt: '12-04 13:00' },
    Z15: { checkedCount: 26, memo: '방과후교실 점검 완료', updatedAt: '12-04 17:10' },
    Z16: { checkedCount: 10, memo: '강당 음향부스 PC 4대 업데이트 대기', updatedAt: '12-05 11:45' },
    Z17: { checkedCount: 16, memo: '특수학급 및 상담실 완료', updatedAt: '12-04 14:40' },
  };

  const hasCustomMasters =
    getDemoStudentIpMasters().length > 0 ||
    (typeof window !== 'undefined' && Boolean(window.localStorage.getItem(DEMO_STUDENT_MASTER_KEY)));

  return masters.map((m) => {
    const preset = hasCustomMasters ? undefined : seedProgress[m.id];
    const total = Number(m.totalCount) || 0;
    const checked = preset ? Math.min(total, preset.checkedCount) : 0;
    return {
      id: m.id,
      quarter,
      name: m.name,
      building: m.building || '',
      assignee: m.assignee,
      totalCount: total,
      checkedCount: checked,
      completedCount: checked,
      status: deriveStudentZoneStatus(checked, total),
      memo: preset ? preset.memo : m.memo || '',
      updatedAt: preset ? preset.updatedAt : `${quarter} 미점검`,
    };
  });
}

function readStoredDemoStudentZones(quarter) {
  if (typeof window === 'undefined') return null;
  const key = `${DEMO_STUDENT_PREFIX}${quarter}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((z, idx) => normalizeZoneRow(z, idx, quarter));
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function loadDemoStudentZones(quarter) {
  const existing = readStoredDemoStudentZones(quarter);
  if (existing !== null) {
    return existing;
  }
  const initial = buildInitialStudentZones(quarter);
  saveDemoStudentZones(quarter, initial);
  return initial;
}

function saveDemoStudentZones(quarter, zones) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${DEMO_STUDENT_PREFIX}${quarter}`,
      JSON.stringify(zones)
    );
  } catch {
    // ignore
  }
}

/* ------------------------ Demo Backups & Audit Logs ----------------------- */

function getLocalCurrentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function getLocalCurrentQuarter() {
  const now = new Date();
  const y = now.getFullYear();
  const q = Math.floor(now.getMonth() / 3) + 1;
  if (y < 2026 || (y === 2026 && q < 4)) return '2026-4Q';
  return `${y}-${q}Q`;
}

function buildInitialDemoBackups() {
  const nowMonth = getLocalCurrentMonth();
  const nowQuarter = getLocalCurrentQuarter();
  return [
    {
      id: 'BK-20261205-0900',
      fileId: 'BK-20261205-0900',
      driveFileId: 'BK-20261205-0900',
      type: 'manual',
      label: '수동 백업',
      fileName: `[수동백업] 보안ON_DB_${nowMonth}-05_0900.gsheet`,
      folderPath: '내 드라이브 > 보안On 백업 > [수동백업]',
      url: 'https://drive.google.com/drive/my-drive',
      createdAt: `${nowMonth}-05 09:00:12`,
      sizeText: '184 KB',
      triggerReason: '중간 점검 결과 수동 스냅샷 백업',
      memo: '중간 점검 결과 수동 스냅샷 백업',
      reason: '중간 점검 결과 수동 스냅샷 백업',
      summaryJson: JSON.stringify({
        teacherDone: 82,
        teacherTotal: 92,
        studentDone: 438,
        studentTotal: 487,
      }),
      teacherSummary: '교사망 82/92명',
      studentSummary: '학생망 438/487대',
      summaryText: '교사망 82/92명 · 학생망 438/487대',
      month: nowMonth,
      quarter: nowQuarter,
      createdBy: '정보실무사',
    },
    {
      id: 'BK-20261204-2355',
      fileId: 'BK-20261204-2355',
      driveFileId: 'BK-20261204-2355',
      type: 'daily',
      label: '일일 백업',
      fileName: `[일일백업] 보안ON_DB_${nowMonth}-04_2355.gsheet`,
      folderPath: '내 드라이브 > 보안On 백업 > [일일백업]',
      url: 'https://drive.google.com/drive/my-drive',
      createdAt: `${nowMonth}-04 23:55:00`,
      sizeText: '181 KB',
      triggerReason: '일일 정기 자동 스냅샷',
      memo: '일일 정기 자동 스냅샷',
      reason: '일일 정기 자동 스냅샷',
      summaryJson: JSON.stringify({
        teacherDone: 76,
        teacherTotal: 92,
        studentDone: 410,
        studentTotal: 487,
      }),
      teacherSummary: '교사망 76/92명',
      studentSummary: '학생망 410/487대',
      summaryText: '교사망 76/92명 · 학생망 410/487대',
      month: nowMonth,
      quarter: nowQuarter,
      createdBy: '시스템(트리거)',
    },
    {
      id: 'BK-20261201-1730',
      fileId: 'BK-20261201-1730',
      driveFileId: 'BK-20261201-1730',
      type: 'auto',
      label: '자동 백업',
      fileName: `[자동백업] 보안ON_DB_${nowMonth}-01_1730.gsheet`,
      folderPath: '내 드라이브 > 보안On 백업 > [자동백업]',
      url: 'https://drive.google.com/drive/my-drive',
      createdAt: `${nowMonth}-01 17:30:44`,
      sizeText: '179 KB',
      triggerReason: '월간 기준 명단 생성 직전 자동 보호 백업',
      memo: '월간 기준 명단 생성 직전 자동 보호 백업',
      reason: '월간 기준 명단 생성 직전 자동 보호 백업',
      summaryJson: JSON.stringify({
        teacherDone: 0,
        teacherTotal: 92,
        studentDone: 380,
        studentTotal: 487,
      }),
      teacherSummary: '교사망 0/92명',
      studentSummary: '학생망 380/487대',
      summaryText: '교사망 0/92명 · 학생망 380/487대',
      month: nowMonth,
      quarter: nowQuarter,
      createdBy: '시스템(자동)',
    },
  ];
}

function loadDemoBackups() {
  if (typeof window === 'undefined') return buildInitialDemoBackups();
  try {
    const raw = window.localStorage.getItem(DEMO_BACKUPS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  const initial = buildInitialDemoBackups();
  saveDemoBackups(initial);
  return initial;
}

function saveDemoBackups(backups) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEMO_BACKUPS_KEY, JSON.stringify(backups));
  } catch {
    // ignore
  }
}

function buildInitialDemoAuditLogs() {
  const nowMonth = getLocalCurrentMonth();
  return [
    {
      id: 'LOG-1006',
      timestamp: `${nowMonth}-05 13:40:18`,
      actor: '정보실무사',
      category: '교사망',
      action: '교사망 상태 변경',
      target: '송민재 (6학년부)',
      detail: '상태: 이행완료 · 메모: 공유폴더 해제 및 전체점검 확인',
    },
    {
      id: 'LOG-1005',
      timestamp: `${nowMonth}-05 13:15:02`,
      actor: '서유빈',
      category: '학생망',
      action: '학생망 구역 점검 갱신',
      target: '멀티미디어·방송실',
      detail: '완료 26/34대 (진행중) · 메모: 8대 전원 미투입 · 오후 재확인 필요',
    },
    {
      id: 'LOG-1004',
      timestamp: `${nowMonth}-05 11:20:41`,
      actor: '정보실무사',
      category: '학생망',
      action: '학생망 구역 점검 갱신',
      target: '컴퓨터실 2',
      detail: '완료 28/34대 (진행중) · 메모: 6대 OS 누적 업데이트 진행 중',
    },
    {
      id: 'LOG-1003',
      timestamp: `${nowMonth}-05 11:08:19`,
      actor: '정보실무사',
      category: '교사망',
      action: '교사망 상태 변경',
      target: '임수빈 (2학년부)',
      detail: '상태: 이행완료 · 메모: 패스워드 변경 후 재점검 100점 확인',
    },
    {
      id: 'LOG-1002',
      timestamp: `${nowMonth}-05 09:00:12`,
      actor: '시스템 트리거',
      category: '백업/복원',
      action: '자동 백업 실행',
      target: `[자동백업] 보안ON_DB_${nowMonth}-05_0900.gsheet`,
      detail: '일일 정기 자동 백업 완료 (184 KB)',
    },
    {
      id: 'LOG-1001',
      timestamp: `${nowMonth}-01 17:30:44`,
      actor: '정보실무사',
      category: '백업/복원',
      action: '영구 스냅샷 생성',
      target: `[영구스냅샷] 보안ON_DB_${nowMonth}-01_1730.gsheet`,
      detail: '월간 교사망 기준 명단 생성 직후 영구 보관본',
    },
  ];
}

function loadDemoAuditLogs() {
  if (typeof window === 'undefined') return buildInitialDemoAuditLogs();
  try {
    const raw = window.localStorage.getItem(DEMO_AUDIT_LOGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  const initial = buildInitialDemoAuditLogs();
  saveDemoAuditLogs(initial);
  return initial;
}

function saveDemoAuditLogs(logs) {
  if (typeof window === 'undefined') return;
  try {
    const sorted = normalizeAndSortAuditLogs(logs, 0);
    window.localStorage.setItem(DEMO_AUDIT_LOGS_KEY, JSON.stringify(sorted));
  } catch {
    // ignore
  }
}

function appendDemoAuditLog({ actor = '정보실무사', category = '시스템', action, target, detail }) {
  const logs = loadDemoAuditLogs();
  const entry = {
    id: `LOG-${Date.now()}`,
    timestamp: formatNowWithSec(),
    actor,
    category: resolveAuditCategory(category, action, target, detail),
    action,
    target,
    detail,
  };
  const next = normalizeAndSortAuditLogs([entry, ...logs], 0);
  saveDemoAuditLogs(next);
  return entry;
}

export function resetDemoData() {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('boan_on_demo_')) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* -------------------------------------------------------------------------- */
/*  Demo Mode Request Handlers                                                */
/* -------------------------------------------------------------------------- */

function loadDemoSettings() {
  if (typeof window === 'undefined') return { adminPin: '1234' };
  try {
    const raw = window.localStorage.getItem(DEMO_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return { adminPin: '1234', ...parsed };
    }
  } catch {
    // ignore
  }
  return { adminPin: '1234' };
}

function saveDemoSettings(patch) {
  const next = { ...loadDemoSettings(), ...(patch || {}) };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DEMO_SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

async function handleDemoGet(action, params = {}) {
  await wait(100);

  switch (action) {
    case 'ping':
      return {
        status: 'ok',
        ok: true,
        demo: true,
        app: '보안ON',
        version: '1.4-demo',
        message: '데모 모드 응답 정상 (실제 GAS 웹 앱 URL 연결 시 실서버로 ping 전송)',
        timestamp: new Date().toISOString(),
      };

    case 'getAllData': {
      const month = params.month || getLocalCurrentMonth();
      const quarter = params.quarter || getLocalCurrentQuarter();

      const shiftMonth = (ym, delta) => {
        const m = String(ym).match(/^(\d{4})-(\d{2})$/);
        if (!m) return ym;
        const d = new Date(Number(m[1]), Number(m[2]) - 1 + delta, 1);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      };
      const shiftQuarter = (qStr, delta) => {
        const m = String(qStr).match(/^(\d{4})-([1-4])Q$/);
        if (!m) return qStr;
        const total = Number(m[1]) * 4 + (Number(m[2]) - 1) + delta;
        const y = Math.floor(total / 4);
        const q = (total % 4) + 1;
        return `${y}-${q}Q`;
      };

      const prevMonth1 = shiftMonth(month, -1);
      const prevMonth2 = shiftMonth(month, -2);
      const prevQuarter1 = shiftQuarter(quarter, -1);

      const currentTeachers = loadDemoTeachers(month).map((t) => ({ ...t, month }));
      const prevTeachers1 = loadDemoTeachers(prevMonth1).map((t, idx) => ({
        ...t,
        month: prevMonth1,
        status: t.status === '제외' ? '제외' : idx % 10 === 0 ? '미이행' : '이행완료',
      }));
      const prevTeachers2 = loadDemoTeachers(prevMonth2).map((t) => ({
        ...t,
        month: prevMonth2,
        status: t.status === '제외' ? '제외' : '이행완료',
      }));
      const allDemoTeachers = [...currentTeachers, ...prevTeachers1, ...prevTeachers2];

      const currentZones = loadDemoStudentZones(quarter).map((z) => ({
        ...z,
        quarter,
        completedCount: z.completedCount ?? z.checkedCount,
      }));
      const prevZonesBase =
        readStoredDemoStudentZones(prevQuarter1) || buildInitialStudentZones(prevQuarter1);
      const prevZones1 = prevZonesBase.map((z) => ({
        ...z,
        quarter: prevQuarter1,
        checkedCount: z.totalCount,
        completedCount: z.totalCount,
        status: '완료',
      }));
      const allDemoZones = [...currentZones, ...prevZones1];

      const masterTeachers = getDemoTeacherMasters();
      const masterZones = getDemoStudentMasters();
      const studentIpMaster = getDemoStudentIpMasters();
      const quarterlyStudentPcs = loadDemoStudentIpChecks(quarter);
      const auditLogs = normalizeAndSortAuditLogs(loadDemoAuditLogs(), 0);

      let privacyTracking = [];
      if (typeof window !== 'undefined') {
        try {
          for (let i = 0; i < window.localStorage.length; i += 1) {
            const storageKey = window.localStorage.key(i);
            if (!storageKey || !storageKey.startsWith(DEMO_PRIVACY_TRACKING_PREFIX)) continue;
            const rawPrivacy = window.localStorage.getItem(storageKey);
            if (!rawPrivacy) continue;
            const parsedPrivacy = JSON.parse(rawPrivacy);
            if (parsedPrivacy && typeof parsedPrivacy === 'object') {
              privacyTracking.push(...Object.values(parsedPrivacy));
            }
          }
        } catch {
          privacyTracking = [];
        }
      }

      return {
        status: 'ok',
        ok: true,
        demo: true,
        month,
        quarter,
        updatedAt: formatNowShort(),
        monthlyTeachers: allDemoTeachers,
        teachers: currentTeachers,
        quarterlyStudents: allDemoZones,
        quarterlyZones: allDemoZones,
        zones: currentZones,
        studentZones: allDemoZones,
        quarterlyStudentPcs,
        studentIpMaster,
        studentZonesMaster: masterZones,
        masterTeachers,
        teacherMasters: masterTeachers,
        masterZones,
        studentMasters: masterZones,
        monthlyPrivacy: privacyTracking,
        Monthly_Privacy: privacyTracking,
        privacyTracking,
        auditLogs,
        logs: auditLogs,
        settings: loadDemoSettings(),
      };
    }

    case 'getMonthlyPrivacy': {
      const includeAll = String(params.includeAll || '').toLowerCase() === 'true';
      const targetMonth = includeAll ? '' : normalizeMonthKey(params.month || '');
      let rows = [];
      if (typeof window !== 'undefined') {
        try {
          for (let i = 0; i < window.localStorage.length; i += 1) {
            const storageKey = window.localStorage.key(i);
            if (!storageKey || !storageKey.startsWith(DEMO_PRIVACY_TRACKING_PREFIX)) continue;
            const mKey = storageKey.slice(DEMO_PRIVACY_TRACKING_PREFIX.length);
            if (targetMonth && normalizeMonthKey(mKey) !== targetMonth) continue;
            const raw = window.localStorage.getItem(storageKey);
            if (!raw) continue;
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              rows.push(...Object.values(parsed));
            }
          }
        } catch {
          rows = [];
        }
      }
      return {
        status: 'ok',
        ok: true,
        demo: true,
        month: targetMonth || 'all',
        count: rows.length,
        monthlyPrivacy: rows,
        Monthly_Privacy: rows,
        rows,
      };
    }

    case 'getBackups': {
      return {
        status: 'ok',
        ok: true,
        demo: true,
        dbPath: DRIVE_DB_PATH,
        backupPath: DRIVE_BACKUP_PATH,
        backups: loadDemoBackups(),
      };
    }

    case 'getWidgetSummary': {
      const month = params.month || getLocalCurrentMonth();
      const quarter = params.quarter || getLocalCurrentQuarter();
      const teachers = loadDemoTeachers(month);
      const zones = loadDemoStudentZones(quarter);

      const excludedCount = teachers.filter((t) => t.status === '제외').length;
      const completedCount = teachers.filter((t) => t.status === '이행완료').length;
      const pendingCount = teachers.filter((t) => t.status === '확인요청').length;
      const incompleteCount = teachers.filter(
        (t) => t.status === '미이행' || t.status === '점수미달'
      ).length;
      const targetCount = Math.max(0, teachers.length - excludedCount);
      const teacherPct =
        targetCount > 0 ? Math.round((completedCount / targetCount) * 1000) / 10 : 0;

      const totalPcs = zones.reduce((s, z) => s + (Number(z.totalCount) || 0), 0);
      const checkedPcs = zones.reduce((s, z) => s + (Number(z.checkedCount) || 0), 0);
      const remainingPcs = Math.max(0, totalPcs - checkedPcs);
      const completedZoneCount = zones.filter(
        (z) => z.totalCount > 0 && z.checkedCount >= z.totalCount
      ).length;
      const studentPct =
        totalPcs > 0 ? Math.round((checkedPcs / totalPcs) * 1000) / 10 : 0;

      return {
        status: 'ok',
        ok: true,
        demo: true,
        app: '보안ON',
        month,
        quarter,
        updatedAt: formatNowShort(),
        teacher: {
          targetCount,
          completedCount,
          pendingCount,
          incompleteCount,
          excludedCount,
          progressPct: teacherPct,
        },
        student: {
          totalCount: totalPcs,
          checkedCount: checkedPcs,
          remainingCount: remainingPcs,
          zoneCount: zones.length,
          completedZoneCount,
          progressPct: studentPct,
        },
      };
    }

    default:
      throw new Error(`Unknown GET action: ${action}`);
  }
}

async function handleDemoPost(action, payload = {}) {
  await wait(120);

  switch (action) {
    case 'bulkUpdateTeacherStatus':
    case 'updateTeacherAdmin': {
      const {
        month,
        id,
        teacherId,
        ids,
        teacherIds,
        items,
        status,
        memo,
        remindCount,
        lastRemindedAt,
        lastRemindStage,
        logAction,
        updatedBy,
        actor,
      } = payload;
      const resolvedActor = actor || updatedBy || '관리자';
      const teachers = loadDemoTeachers(month);
      const nowStr = formatNowShort();

      // Batch items mode (bulkUpdateTeacherStatus, 발송 기록 +1/-1/초기화, 선택 일괄 처리, 엑셀 결과 반영 등)
      if (Array.isArray(items) && items.length > 0) {
        const itemMap = new Map();
        items.forEach((it) => {
          const key = String(it?.id || it?.teacherId || '').trim();
          if (key) itemMap.set(key, it);
        });
        const matchedTargets = teachers.filter((t) => itemMap.has(String(t.id)));
        const next = teachers.map((t) => {
          const patch = itemMap.get(String(t.id));
          if (!patch) return t;
          return {
            ...t,
            status: patch.status !== undefined ? patch.status : t.status,
            memo: patch.memo !== undefined ? patch.memo : t.memo,
            remindCount:
              patch.remindCount !== undefined ? Number(patch.remindCount) : t.remindCount,
            lastRemindedAt:
              patch.lastRemindedAt !== undefined ? patch.lastRemindedAt : t.lastRemindedAt,
            lastRemindStage:
              patch.lastRemindStage !== undefined ? patch.lastRemindStage : t.lastRemindStage,
            updatedAt: nowStr,
            updatedBy: resolvedActor,
          };
        });
        saveDemoTeachers(month, next);
        const hasRemindPatch = items.some((it) => it && it.remindCount !== undefined);
        const resolvedAction =
          logAction ||
          (hasRemindPatch
            ? '쿨메신저 독촉 발송 기록'
            : action === 'bulkUpdateTeacherStatus'
              ? '관리자 교사망 일괄 상태 변경'
              : '내PC지키미 엑셀 결과 일괄 반영');
        const previewNames = matchedTargets
          .slice(0, 3)
          .map((t) => t.name)
          .join(', ');
        const targetLabel =
          matchedTargets.length > 0
            ? `${matchedTargets.length}명 일괄 (${previewNames}${
                matchedTargets.length > 3 ? ` 외 ${matchedTargets.length - 3}명` : ''
              })`
            : `${items.length}명 일괄`;
        appendDemoAuditLog({
          actor: resolvedActor,
          category: '교사망',
          action: resolvedAction,
          target: targetLabel,
          detail: hasRemindPatch
            ? `${matchedTargets.length || items.length}명 발송 이력 일괄 갱신`
            : status
              ? `${matchedTargets.length || items.length}명 → ${status}`
              : `이행완료 ${matchedTargets.filter((t) => itemMap.get(String(t.id))?.status === '이행완료').length}명 · 점수미달 ${matchedTargets.filter((t) => itemMap.get(String(t.id))?.status === '점수미달').length}명`,
        });
        return {
          status: 'ok',
          ok: true,
          demo: true,
          updatedCount: matchedTargets.length || items.length,
          teachers: next,
        };
      }

      const batchIds = Array.isArray(ids)
        ? ids
        : Array.isArray(teacherIds)
          ? teacherIds
          : [];
      const resolvedId = id || teacherId;
      const idSet = new Set(
        batchIds.length > 0
          ? batchIds.map((v) => String(v))
          : resolvedId
            ? [String(resolvedId)]
            : []
      );
      const matchedTargets = teachers.filter((t) => idSet.has(String(t.id)));

      const next = teachers.map((t) =>
        idSet.has(String(t.id))
          ? {
              ...t,
              status: status !== undefined ? status : t.status,
              memo: memo !== undefined ? memo : t.memo,
              remindCount: remindCount !== undefined ? Number(remindCount) : t.remindCount,
              lastRemindedAt:
                lastRemindedAt !== undefined ? lastRemindedAt : t.lastRemindedAt,
              lastRemindStage:
                lastRemindStage !== undefined ? lastRemindStage : t.lastRemindStage,
              updatedAt: nowStr,
              updatedBy: resolvedActor,
            }
          : t
      );
      saveDemoTeachers(month, next);
      const isBulk = batchIds.length > 0;
      const singleTarget = matchedTargets[0];
      appendDemoAuditLog({
        actor: resolvedActor,
        category: '교사망',
        action: isBulk
          ? '관리자 교사망 일괄 상태 변경'
          : remindCount !== undefined && status === singleTarget?.status
            ? Number(remindCount) === 0
              ? '쿨메신저 발송 기록 초기화'
              : Number(remindCount) < (Number(singleTarget?.remindCount) || 0)
                ? '쿨메신저 발송 기록 되돌리기'
                : '쿨메신저 독촉 발송 기록'
            : '관리자 교사망 상태 변경',
        target: isBulk
          ? `${matchedTargets.length}명 일괄 (${matchedTargets
              .slice(0, 3)
              .map((t) => t.name)
              .join(', ')}${matchedTargets.length > 3 ? ` 외 ${matchedTargets.length - 3}명` : ''})`
          : singleTarget
            ? `${singleTarget.name}${singleTarget.department ? ` (${singleTarget.department})` : ''}`
            : String(resolvedId || ''),
        detail: isBulk
          ? `${matchedTargets.length}명 → ${status ?? '-'}`
          : remindCount !== undefined && status === singleTarget?.status
            ? Number(remindCount) === 0
              ? '발송 기록 0회 초기화'
              : `독촉 ${remindCount}차 기록 (${lastRemindedAt || nowStr})`
            : `${singleTarget?.status || '-'} → ${status ?? singleTarget?.status}${memo ? ` · 메모: ${memo}` : ''}`,
      });
      return {
        status: 'ok',
        ok: true,
        demo: true,
        updatedCount: matchedTargets.length,
        teachers: next,
      };
    }

    case 'submitTeacherCheck': {
      const {
        month,
        teacherId,
        teacherName,
        department = '',
        memo = '',
        imageBase64 = '',
        fileName = '',
      } = payload;
      const teachers = loadDemoTeachers(month);
      const nowStr = formatNowShort();
      const next = teachers.map((t) =>
        t.id === teacherId
          ? {
              ...t,
              status: '확인요청',
              memo: memo.trim() || '내PC지키미 조치 완료 확인 제출',
              updatedAt: nowStr,
              updatedBy: teacherName || t.name,
              proofImage: imageBase64 || t.proofImage || '',
              proofFileName: fileName || t.proofFileName || '',
            }
          : t
      );
      saveDemoTeachers(month, next);
      appendDemoAuditLog({
        actor: teacherName || '교원',
        category: '교사망',
        action: '교원 조치 확인 제출',
        target: `${teacherName || teacherId}${department ? ` (${department})` : ''}`,
        detail: `확인요청 접수${fileName ? ` · 증빙: ${fileName}` : ''}${memo ? ` · ${memo}` : ''}`,
      });
      return { status: 'ok', ok: true, demo: true, teachers: next };
    }

    case 'saveStudentIpMaster': {
      const { quarter = getLocalCurrentQuarter(), actor = '관리자' } = payload;
      const rawIps = Array.isArray(payload.studentIpMaster)
        ? payload.studentIpMaster
        : Array.isArray(payload.studentIpMasters)
          ? payload.studentIpMasters
          : Array.isArray(payload.items)
            ? payload.items
            : [];
      const normalizedIps = rawIps
        .filter((it) => it && typeof it === 'object' && String(it.ip || it.ipAddress || '').trim())
        .map((it) => ({
          ip: String(it.ip || it.ipAddress || '').trim(),
          computerName: String(it.computerName || it.pcName || '').trim(),
          labName: String(it.labName || it.zoneName || it.name || '미정').trim() || '미정',
          assignee: String(it.assignee || it.managerName || '미배정').trim() || '미배정',
        }));

      const rawZoneMasters = Array.isArray(payload.studentZonesMaster)
        ? payload.studentZonesMaster
        : Array.isArray(payload.masterZones)
          ? payload.masterZones
          : Array.isArray(payload.studentMasters)
            ? payload.studentMasters
            : deriveDemoZoneMastersFromIpMasters(normalizedIps);

      const normalizedZoneMasters = rawZoneMasters.map((z, idx) => ({
        id: String(z.id || `SZ${String(idx + 1).padStart(2, '0')}`),
        assignee: String(z.assignee || z.managerName || '미배정').trim(),
        name: String(z.name || z.zoneName || z.labName || '미정').trim(),
        building: String(z.building || '').trim(),
        totalCount: Math.max(0, Number(z.totalCount ?? z.pcCount) || 0),
        memo: String(z.memo || '').trim(),
      }));

      const rawQuarterly = Array.isArray(payload.quarterlyStudents)
        ? payload.quarterlyStudents
        : Array.isArray(payload.zones)
          ? payload.zones
          : [];
      const nowStr = formatNowShort();
      const syncedZones =
        rawQuarterly.length > 0
          ? rawQuarterly.map((z, idx) => {
              const total = Math.max(0, Number(z.totalCount) || 0);
              const rawChecked =
                parseOptionalNumber(z.completedCount) ??
                parseOptionalNumber(z.checkedCount) ??
                0;
              const checked = Math.max(0, Math.min(total, Math.round(rawChecked)));
              const status =
                z.status === '제외' ? '제외' : deriveStudentZoneStatus(checked, total);
              return {
                id: String(z.id || `SZ${String(idx + 1).padStart(2, '0')}`),
                quarter,
                assignee: String(z.assignee || '미배정').trim(),
                name: String(z.name || '미정').trim(),
                building: String(z.building || '').trim(),
                totalCount: total,
                checkedCount: checked,
                completedCount: checked,
                status,
                memo: String(z.memo || '').trim(),
                updatedAt: z.updatedAt || nowStr,
              };
            })
          : normalizedZoneMasters.map((m) => ({
              id: m.id,
              quarter,
              assignee: m.assignee,
              name: m.name,
              building: m.building || '',
              totalCount: m.totalCount,
              checkedCount: 0,
              completedCount: 0,
              status: '미점검',
              memo: m.memo || '',
              updatedAt: nowStr,
            }));

      const rawPcs = Array.isArray(payload.quarterlyStudentPcs)
        ? payload.quarterlyStudentPcs
        : Array.isArray(payload.studentIpChecks)
          ? payload.studentIpChecks
          : null;

      saveDemoStudentIpMasters(normalizedIps);
      saveDemoStudentMasters(normalizedZoneMasters);
      saveDemoStudentZones(quarter, syncedZones);
      if (rawPcs) {
        saveDemoStudentIpChecks(quarter, rawPcs);
      }

      const savedPcs = loadDemoStudentIpChecks(quarter);
      appendDemoAuditLog({
        actor,
        category: '마스터',
        action: '실습실 IP 기준표 일괄 반영',
        target: `${quarter} 학생망 (${normalizedZoneMasters.length}개 구역 · ${normalizedIps.length}대)`,
        detail: `Student_IP_Master ${normalizedIps.length}대 · StudentZones_Master ${normalizedZoneMasters.length}개 구역 동기화 완료`,
      });

      return {
        status: 'ok',
        ok: true,
        demo: true,
        quarter,
        studentIpMaster: normalizedIps,
        studentZonesMaster: normalizedZoneMasters,
        masterZones: normalizedZoneMasters,
        studentMasters: normalizedZoneMasters,
        quarterlyStudents: syncedZones,
        zones: syncedZones,
        quarterlyStudentPcs: savedPcs,
      };
    }

    case 'saveMasters': {
      const { type, actor = '관리자' } = payload;
      const incomingTeachers = Array.isArray(payload.masterTeachers)
        ? payload.masterTeachers
        : Array.isArray(payload.teacherMasters)
          ? payload.teacherMasters
          : null;
      const incomingStudents = Array.isArray(payload.studentZonesMaster)
        ? payload.studentZonesMaster
        : Array.isArray(payload.masterZones)
          ? payload.masterZones
          : Array.isArray(payload.studentMasters)
            ? payload.studentMasters
            : null;
      const incomingStudentIps = Array.isArray(payload.studentIpMaster)
        ? payload.studentIpMaster
        : Array.isArray(payload.studentIpMasters)
          ? payload.studentIpMasters
          : null;

      if (incomingTeachers && (!type || type === 'teacher' || type === 'all')) {
        const normalizedTeachers = incomingTeachers.map((m, idx) => {
          const ip = String(m.ip || m.ipAddress || m.pcInfo || '').trim();
          const name = String(m.name || m.teacherName || '').trim();
          const resolvedStatus = (m.status || m.defaultStatus) === '제외' ? '제외' : '미이행';
          return {
            id: m.id || `T${String(idx + 1).padStart(3, '0')}`,
            ip,
            ipAddress: ip,
            pcInfo: String(m.pcInfo || ip).trim(),
            name,
            teacherName: name,
            department: String(m.department || '').trim(),
            position: String(m.position || '').trim(),
            status: resolvedStatus,
            defaultStatus: resolvedStatus,
            memo: String(m.memo || '').trim(),
          };
        });
        saveDemoTeacherMasters(normalizedTeachers);
        appendDemoAuditLog({
          actor,
          category: '마스터',
          action: '교사망 마스터 저장',
          target: 'Teachers_Master',
          detail: `총 ${normalizedTeachers.length}건 마스터 저장 완료 (로컬 데모)`,
        });
      }
      const targetQuarter = payload.quarter || getLocalCurrentQuarter();
      let syncedQuarterlyZones = null;
      let syncedQuarterlyPcs = null;

      if (
        (incomingStudents || incomingStudentIps) &&
        (!type || type === 'student' || type === 'all')
      ) {
        let normalizedIps = null;
        if (incomingStudentIps) {
          const seenIp = new Set();
          normalizedIps = [];
          incomingStudentIps.forEach((it) => {
            if (!it || typeof it !== 'object') return;
            const ip = String(it.ip || it.ipAddress || '').trim();
            if (!ip || seenIp.has(ip)) return;
            seenIp.add(ip);
            normalizedIps.push({
              ip,
              computerName: String(it.computerName || it.pcName || '').trim(),
              labName: String(it.zoneName || it.labName || it.name || '미정').trim() || '미정',
              assignee:
                String(it.managerName || it.assignee || it.staffName || '미배정').trim() ||
                '미배정',
            });
          });
          saveDemoStudentIpMasters(normalizedIps);
        }

        const rawStudentZones =
          incomingStudents ||
          (normalizedIps ? deriveDemoZoneMastersFromIpMasters(normalizedIps) : []);
        const normalizedStudents = rawStudentZones.map((z, idx) => ({
          id: String(z.id || `SZ${String(idx + 1).padStart(2, '0')}`),
          assignee: String(z.managerName || z.assignee || z.staffName || '미배정').trim() || '미배정',
          name: String(z.zoneName || z.name || z.labName || '미정').trim() || '미정',
          building: String(z.building || '').trim(),
          totalCount: Math.max(0, Number(z.totalCount ?? z.pcCount) || 0),
          memo: String(z.memo || '').trim(),
        }));
        saveDemoStudentMasters(normalizedStudents);

        // When quarter or studentIpMaster is provided, also sync Quarterly_Student & Quarterly_Student_PC
        if (payload.quarter || normalizedIps) {
          const existingZones = readStoredDemoStudentZones(targetQuarter) || [];
          const existingZoneByKey = new Map(
            existingZones.map((z) => [
              `${(z.name || '').trim()}||${(z.assignee || '').trim()}`,
              z,
            ])
          );
          const nowStr = formatNowShort();

          if (normalizedIps) {
            const existingPcs = loadDemoStudentIpChecks(targetQuarter);
            const existingPcMap = new Map(existingPcs.map((p) => [p.ip, p]));
            syncedQuarterlyPcs = normalizedIps.map((m) => {
              const prev = existingPcMap.get(m.ip);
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
            saveDemoStudentIpChecks(targetQuarter, syncedQuarterlyPcs);
          }

          syncedQuarterlyZones = normalizedStudents.map((m) => {
            const key = `${m.name.trim()}||${m.assignee.trim()}`;
            const prev = existingZoneByKey.get(key);
            const total = m.totalCount;
            if (prev) {
              const prevChecked =
                parseOptionalNumber(prev.completedCount) ??
                parseOptionalNumber(prev.checkedCount) ??
                0;
              const clamped = Math.max(0, Math.min(total, Math.round(prevChecked)));
              return {
                ...prev,
                id: prev.id || m.id,
                quarter: targetQuarter,
                assignee: m.assignee,
                name: m.name,
                building: m.building || prev.building || '',
                totalCount: total,
                checkedCount: clamped,
                completedCount: clamped,
                status:
                  prev.status === '제외'
                    ? '제외'
                    : deriveStudentZoneStatus(clamped, total),
                updatedAt: prev.updatedAt || nowStr,
              };
            }
            return {
              id: m.id,
              quarter: targetQuarter,
              assignee: m.assignee,
              name: m.name,
              building: m.building || '',
              totalCount: total,
              checkedCount: 0,
              completedCount: 0,
              status: '미점검',
              memo: m.memo || '',
              updatedAt: nowStr,
            };
          });
          saveDemoStudentZones(targetQuarter, syncedQuarterlyZones);
        }

        const totalPcs = normalizedStudents.reduce((s, z) => s + (Number(z.totalCount) || 0), 0);
        appendDemoAuditLog({
          actor,
          category: '마스터',
          action: normalizedIps ? '실습실 IP 기준표 일괄 반영' : '학생망 마스터 저장',
          target: normalizedIps ? `${targetQuarter} 학생망` : 'StudentZones_Master',
          detail: `총 ${normalizedStudents.length}개 구역 · ${normalizedIps ? normalizedIps.length : totalPcs}대 저장 완료 (로컬 데모)`,
        });
      }
      const latestTeachers = getDemoTeacherMasters();
      const latestStudents = getDemoStudentMasters();
      const latestStudentIps = getDemoStudentIpMasters();
      const latestQuarterlyZones =
        syncedQuarterlyZones || loadDemoStudentZones(targetQuarter);
      const latestQuarterlyPcs =
        syncedQuarterlyPcs || loadDemoStudentIpChecks(targetQuarter);
      return {
        status: 'ok',
        ok: true,
        demo: true,
        quarter: targetQuarter,
        masterTeachers: latestTeachers,
        teacherMasters: latestTeachers,
        studentZonesMaster: latestStudents,
        masterZones: latestStudents,
        studentMasters: latestStudents,
        studentIpMaster: latestStudentIps,
        quarterlyStudents: latestQuarterlyZones,
        zones: latestQuarterlyZones,
        quarterlyStudentPcs: latestQuarterlyPcs,
      };
    }

    case 'initMonthFromMaster': {
      const { month, overwrite = false } = payload;
      const masters = getDemoTeacherMasters();
      const existing = overwrite ? [] : loadDemoTeachers(month);
      const existingById = new Map(existing.map((t) => [t.id, t]));
      const existingByIp = new Map(
        existing
          .filter((t) => (t.ipAddress || '').trim())
          .map((t) => [(t.ipAddress || '').trim(), t])
      );
      let addedCount = 0;

      const synced = masters.map((m) => {
        const ip = String(m.ipAddress || m.ip || '').trim();
        const name = String(m.name || m.teacherName || '').trim();
        const resolvedStatus = (m.defaultStatus || m.status) === '제외' ? '제외' : '미이행';
        const prev = existingById.get(m.id) || (ip ? existingByIp.get(ip) : undefined);
        if (prev && !overwrite) {
          return {
            ...prev,
            id: m.id,
            ipAddress: ip || prev.ipAddress || '',
            name,
            department: m.department ?? prev.department ?? '',
            position: m.position || prev.position || '',
            pcInfo: m.pcInfo || ip || prev.pcInfo || '',
          };
        }
        addedCount += 1;
        return {
          id: m.id,
          ipAddress: ip,
          name,
          department: m.department || '',
          position: m.position || '',
          pcInfo: m.pcInfo || ip || '',
          status: resolvedStatus,
          memo: m.memo || '',
          updatedAt: resolvedStatus !== '미이행' ? formatNowShort() : '',
          updatedBy: resolvedStatus !== '미이행' ? '마스터 생성' : '',
          proofImage: '',
          proofFileName: '',
        };
      });

      saveDemoTeachers(month, synced);
      appendDemoAuditLog({
        actor: '정보실무사',
        category: '마스터',
        action: '월간 교사망 명단 생성',
        target: `${month} 교사망`,
        detail: `마스터 기준 ${synced.length}명 동기화 (${overwrite ? '초기화 재생성' : `신규 ${addedCount}명 반영`})`,
      });
      return {
        status: 'ok',
        ok: true,
        demo: true,
        month,
        totalCount: synced.length,
        addedCount,
        teachers: synced,
      };
    }

    case 'initQuarterFromMaster': {
      const { quarter, overwrite = false, zones: incomingZones } = payload;

      // Direct synchronized zone replacement (e.g., from IP별 실습실 목록.xlsx master upload)
      if (Array.isArray(incomingZones) && incomingZones.length > 0) {
        const nowStr = formatNowShort();
        const synced = incomingZones.map((z, idx) => {
          const total = Math.max(0, Number(z.totalCount) || 0);
          const rawChecked =
            parseOptionalNumber(z.completedCount) ??
            parseOptionalNumber(z.checkedCount) ??
            0;
          const checked = Math.max(0, Math.min(total, Math.round(rawChecked)));
          const status =
            z.status === '제외'
              ? '제외'
              : deriveStudentZoneStatus(checked, total);
          return {
            id: String(z.id || `SZ${String(idx + 1).padStart(2, '0')}`),
            quarter,
            assignee: String(z.assignee || '미배정').trim(),
            name: String(z.name || '미정').trim(),
            building: String(z.building || '').trim(),
            totalCount: total,
            checkedCount: checked,
            completedCount: checked,
            status,
            memo: String(z.memo || '').trim(),
            updatedAt: z.updatedAt || nowStr,
          };
        });
        saveDemoStudentZones(quarter, synced);
        if (Array.isArray(payload.quarterlyStudentPcs)) {
          saveDemoStudentIpChecks(quarter, payload.quarterlyStudentPcs);
        }
        const totalPcs = synced.reduce((s, z) => s + z.totalCount, 0);
        appendDemoAuditLog({
          actor: payload.actor || '관리자',
          category: '마스터',
          action: '실습실 IP 기준표 분기 동기화',
          target: `${quarter} 학생망`,
          detail: `총 ${synced.length}개 구역 · ${totalPcs}대 재계산 반영 (폐지·미정 정리 포함)`,
        });
        return {
          status: 'ok',
          ok: true,
          demo: true,
          quarter,
          totalZones: synced.length,
          studentIpMaster: getDemoStudentIpMasters(),
          studentZonesMaster: getDemoStudentMasters(),
          quarterlyStudents: synced,
          zones: synced,
          quarterlyStudentPcs: loadDemoStudentIpChecks(quarter),
        };
      }

      const masters = getDemoStudentMasters();
      const existing = overwrite ? [] : readStoredDemoStudentZones(quarter) || [];
      const existingById = new Map(existing.map((z) => [z.id, z]));
      const existingByNameKey = new Map(
        existing.map((z) => [`${(z.name || '').trim()}||${(z.assignee || '').trim()}`, z])
      );
      let addedCount = 0;

      const synced = masters.map((m) => {
        const prev =
          existingById.get(m.id) ||
          existingByNameKey.get(`${(m.name || '').trim()}||${(m.assignee || '').trim()}`);
        const total = Math.max(0, Number(m.totalCount) || 0);
        if (prev && !overwrite) {
          const prevCount =
            parseOptionalNumber(prev.completedCount) ??
            parseOptionalNumber(prev.checkedCount) ??
            0;
          const checked = Math.max(0, Math.min(total, prevCount));
          return {
            ...prev,
            id: m.id,
            quarter,
            assignee: m.assignee,
            name: m.name,
            building: m.building || prev.building || '',
            totalCount: total,
            checkedCount: checked,
            completedCount: checked,
            status:
              prev.status === '제외'
                ? '제외'
                : deriveStudentZoneStatus(checked, total),
          };
        }
        addedCount += 1;
        return {
          id: m.id,
          quarter,
          assignee: m.assignee,
          name: m.name,
          building: m.building || '',
          totalCount: total,
          checkedCount: 0,
          completedCount: 0,
          status: '미점검',
          memo: m.memo || '',
          updatedAt: formatNowShort(),
        };
      });

      saveDemoStudentZones(quarter, synced);
      appendDemoAuditLog({
        actor: '정보실무사',
        category: '마스터',
        action: '분기 학생망 구역 생성',
        target: `${quarter} 학생망`,
        detail: `마스터 기준 ${synced.length}개 구역 동기화 (${overwrite ? '초기화 재생성' : `신규 ${addedCount}곳 반영`})`,
      });
      return {
        status: 'ok',
        ok: true,
        demo: true,
        quarter,
        totalZones: synced.length,
        addedCount,
        zones: synced,
      };
    }

    case 'bulkUpdateQuarterlyStudents':
    case 'updateStudentZone': {
      const {
        quarter,
        id,
        zoneId,
        items,
        zones: payloadZones,
        changedPcs,
        studentIps,
        completedCount,
        checkedCount,
        doneCount,
        status: incomingStatus,
        memo,
        updatedAt,
        actor,
      } = payload;
      const zones = loadDemoStudentZones(quarter);
      const nowStr = updatedAt || formatNowShort();

      // Batch items mode (e.g., Student EsaCheckAgentList.xlsx 1-POST bulkUpdateQuarterlyStudents)
      const batchList = Array.isArray(items) && items.length > 0
        ? items
        : Array.isArray(payloadZones) && payloadZones.length > 0
          ? payloadZones
          : null;

      if (batchList) {
        const patchById = new Map();
        const patchByKey = new Map();
        batchList.forEach((it) => {
          const itemId = String(it?.id || it?.zoneId || '').trim();
          const itemKey = `${String(it?.name || it?.zoneName || '').trim()}||${String(
            it?.assignee || ''
          ).trim()}`;
          if (itemId) patchById.set(itemId, it);
          if (itemKey !== '||') patchByKey.set(itemKey, it);
        });

        let updatedCount = 0;
        const next = zones.map((z) => {
          const zKey = `${(z.name || '').trim()}||${(z.assignee || '').trim()}`;
          const patch = patchById.get(String(z.id)) || patchByKey.get(zKey);
          if (!patch) return z;
          updatedCount += 1;
          const total = Math.max(
            0,
            Number(patch.totalCount ?? z.totalCount) || 0
          );
          const rawCnt =
            parseOptionalNumber(patch.completedCount) ??
            parseOptionalNumber(patch.checkedCount) ??
            parseOptionalNumber(patch.doneCount) ??
            z.checkedCount;
          const clamped = Math.max(0, Math.min(total, Math.round(rawCnt)));
          const nextSt =
            patch.status === '제외'
              ? '제외'
              : deriveStudentZoneStatus(clamped, total);
          return {
            ...z,
            quarter: z.quarter || quarter,
            totalCount: total,
            checkedCount: clamped,
            completedCount: clamped,
            status: nextSt,
            memo: patch.memo !== undefined ? patch.memo : z.memo,
            updatedAt: patch.updatedAt || nowStr,
          };
        });

        const incomingPcs = Array.isArray(changedPcs)
          ? changedPcs
          : Array.isArray(studentIps)
            ? studentIps
            : [];
        const updatedPcCount = incomingPcs.length;
        if (incomingPcs.length > 0) {
          const existingPcs = loadDemoStudentIpChecks(quarter);
          const pcMap = new Map(existingPcs.map((p) => [p.ip, p]));
          incomingPcs.forEach((p) => {
            if (p && p.ip) pcMap.set(p.ip, { ...(pcMap.get(p.ip) || {}), ...p });
          });
          saveDemoStudentIpChecks(quarter, Array.from(pcMap.values()));
        }

        saveDemoStudentZones(quarter, next);
        appendDemoAuditLog({
          actor: actor || '관리자',
          category: '학생망',
          action: '학생망 내PC지키미 변경분 일괄 반영',
          target: `${quarter} 학생망 (${updatedCount}개 구역 · ${updatedPcCount}대)`,
          detail: `변경 구역 ${updatedCount}곳 · 변경 PC ${updatedPcCount}대 일괄 저장`,
        });
        return {
          status: 'ok',
          ok: true,
          demo: true,
          updatedCount,
          updatedPcCount,
          quarterlyStudents: next,
          zones: next,
          quarterlyStudentPcs: loadDemoStudentIpChecks(quarter),
        };
      }

      const resolvedZoneId = String(id || zoneId || '').trim();
      const target = zones.find((z) => z.id === resolvedZoneId);
      const incomingCount =
        parseOptionalNumber(completedCount) ??
        parseOptionalNumber(checkedCount) ??
        parseOptionalNumber(doneCount) ??
        0;
      let nextStatus = '미점검';
      let clampedVal = 0;
      const next = zones.map((z) => {
        if (z.id !== resolvedZoneId) return z;
        clampedVal = Math.max(0, Math.min(z.totalCount, Math.round(incomingCount)));
        nextStatus =
          incomingStatus === '제외'
            ? '제외'
            : deriveStudentZoneStatus(clampedVal, z.totalCount);
        return {
          ...z,
          quarter: z.quarter || quarter,
          checkedCount: clampedVal,
          completedCount: clampedVal,
          status: nextStatus,
          memo: memo !== undefined ? memo : z.memo,
          updatedAt: nowStr,
        };
      });
      saveDemoStudentZones(quarter, next);
      appendDemoAuditLog({
        actor: target?.assignee || actor || '정보실무사',
        category: '학생망',
        action: '학생망 구역 점검 갱신',
        target: target ? target.name : resolvedZoneId,
        detail: `완료 ${clampedVal}/${target?.totalCount ?? 0}대 (${nextStatus})${memo ? ` · 메모: ${memo}` : ''}`,
      });
      return { status: 'ok', ok: true, demo: true, zones: next };
    }

    case 'updateSettings': {
      const { actor = '관리자', currentPin, newPin, adminPin, pin, ...rest } = payload;
      const currentSettings = loadDemoSettings();
      const configuredPin = String(currentSettings.adminPin || '1234');
      const incomingNewPin = String(newPin || adminPin || pin || '').trim();
      if (incomingNewPin) {
        if (currentPin !== undefined && String(currentPin).trim() !== configuredPin) {
          return {
            status: 'error',
            ok: false,
            demo: true,
            message: '현재 관리자 PIN이 일치하지 않습니다.',
            error: '현재 관리자 PIN이 일치하지 않습니다.',
          };
        }
        const saved = saveDemoSettings({
          ...rest,
          adminPin: incomingNewPin,
          pinChanged: true,
        });
        appendDemoAuditLog({
          actor,
          category: '인증',
          action: '관리자 PIN 변경',
          target: '보안ON 설정',
          detail: '관리자 PIN이 새 값으로 변경되었습니다.',
        });
        return { status: 'ok', ok: true, demo: true, settings: saved };
      }
      const saved = saveDemoSettings(rest);
      appendDemoAuditLog({
        actor,
        category: '시스템',
        action: '운영 설정 저장',
        target: '보안ON 설정',
        detail: '관리자 설정이 업데이트되었습니다.',
      });
      return { status: 'ok', ok: true, demo: true, settings: saved };
    }

    case 'manualBackup':
    case 'createBackup': {
      const {
        type = 'manual',
        triggerReason = '',
        memo = '',
        reason = '',
        month = getLocalCurrentMonth(),
        quarter = getLocalCurrentQuarter(),
      } = payload;
      const isPermanent = type === 'permanent' || type === 'snapshot';
      const isDaily = type === 'daily';
      const isAuto = type === 'auto';
      const normalizedType = isDaily
        ? 'daily'
        : isAuto
          ? 'auto'
          : isPermanent
            ? 'permanent'
            : 'manual';
      const label = isDaily
        ? '일일 백업'
        : isAuto
          ? '자동 백업'
          : isPermanent
            ? '영구 스냅샷'
            : '수동 백업';
      const now = new Date();
      const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(
        now.getMinutes()
      ).padStart(2, '0')}`;
      const driveFileId = `BK-${Date.now()}`;
      const fileName = `[${label.replace(/\s+/g, '')}] 보안ON_DB_${stamp}.gsheet`;

      const snapTeachers = loadDemoTeachers(month);
      const snapZones = loadDemoStudentZones(quarter);
      const tExcluded = snapTeachers.filter((t) => t.status === '제외').length;
      const tTarget = Math.max(0, snapTeachers.length - tExcluded);
      const tDone = snapTeachers.filter((t) => t.status === '이행완료').length;
      const sTotal = snapZones.reduce((s, z) => s + (Number(z.totalCount) || 0), 0);
      const sDone = snapZones.reduce(
        (s, z) => s + Math.min(Number(z.totalCount) || 0, Number(z.completedCount ?? z.checkedCount) || 0),
        0
      );

      const snapPrivacyByMonth = {};
      let snapPrivacyCurrentCount = 0;
      let snapPrivacyAllCount = 0;
      if (typeof window !== 'undefined') {
        try {
          for (let i = 0; i < window.localStorage.length; i += 1) {
            const storageKey = window.localStorage.key(i);
            if (!storageKey || !storageKey.startsWith(DEMO_PRIVACY_TRACKING_PREFIX)) continue;
            const mKey = storageKey.slice(DEMO_PRIVACY_TRACKING_PREFIX.length);
            const raw = window.localStorage.getItem(storageKey);
            if (!raw) continue;
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              snapPrivacyByMonth[mKey] = parsed;
              const cnt = Object.keys(parsed).length;
              snapPrivacyAllCount += cnt;
              if (normalizeMonthKey(mKey) === normalizeMonthKey(month)) {
                snapPrivacyCurrentCount = cnt;
              }
            }
          }
        } catch {
          // ignore storage errors
        }
      }

      const summaryJsonObj = {
        teacherDone: tDone,
        teacherTotal: tTarget,
        studentDone: sDone,
        studentTotal: sTotal,
        privacyCount: snapPrivacyCurrentCount,
        privacyTotalCount: snapPrivacyAllCount,
      };
      const teacherSummary = `교사망 ${tDone}/${tTarget}명`;
      const studentSummary = `학생망 ${sDone}/${sTotal}대`;
      const privacySummary =
        snapPrivacyCurrentCount > 0
          ? `개인정보 ${snapPrivacyCurrentCount}명`
          : snapPrivacyAllCount > 0
            ? `개인정보 누적 ${snapPrivacyAllCount}건`
            : '';
      const summaryText = [teacherSummary, studentSummary, privacySummary]
        .filter(Boolean)
        .join(' · ');
      const resolvedReason =
        String(triggerReason || reason || memo || '').trim() ||
        '관리자 수동 스냅샷 백업';

      const backupRecord = {
        id: driveFileId,
        fileId: driveFileId,
        driveFileId,
        type: normalizedType,
        label,
        fileName,
        folderPath: `내 드라이브 > 보안On 백업 > [${label.replace(/\s+/g, '')}]`,
        url: 'https://drive.google.com/drive/my-drive',
        createdAt: formatNowWithSec(),
        sizeText: `${180 + Math.floor(Math.random() * 14)} KB`,
        triggerReason: resolvedReason,
        memo: resolvedReason,
        reason: resolvedReason,
        summaryJson: JSON.stringify(summaryJsonObj),
        teacherSummary,
        studentSummary,
        privacySummary,
        summaryText,
        month,
        quarter,
        createdBy: '정보실무사',
        _snapshotData: {
          month,
          quarter,
          teachers: snapTeachers,
          zones: snapZones,
          teacherMasters: getDemoTeacherMasters(),
          studentMasters: getDemoStudentMasters(),
          monthlyPrivacyByMonth: snapPrivacyByMonth,
        },
      };

      const backups = loadDemoBackups();
      const nextBackups = [backupRecord, ...backups].slice(0, 30);
      saveDemoBackups(nextBackups);

      appendDemoAuditLog({
        actor: '정보실무사',
        category: '백업/복원',
        action: isPermanent ? '영구 스냅샷 생성' : '수동 스냅샷 백업 생성',
        target: fileName,
        detail: `${resolvedReason} (${summaryText})`,
      });

      return {
        status: 'ok',
        ok: true,
        demo: true,
        backup: backupRecord,
        backups: nextBackups,
      };
    }

    case 'restoreBackup': {
      const { driveFileId, fileId, backupId, fileName = '', month, quarter } = payload;
      const targetId = driveFileId || fileId || backupId;
      const backups = loadDemoBackups();
      const target = backups.find(
        (b) => b.driveFileId === targetId || b.fileId === targetId || b.id === targetId
      );

      if (target?._snapshotData) {
        const snap = target._snapshotData;
        if (snap.teacherMasters) saveDemoTeacherMasters(snap.teacherMasters);
        if (snap.studentMasters) saveDemoStudentMasters(snap.studentMasters);
        if (snap.month && Array.isArray(snap.teachers)) {
          saveDemoTeachers(snap.month, snap.teachers);
        }
        if (snap.quarter && Array.isArray(snap.zones)) {
          saveDemoStudentZones(snap.quarter, snap.zones);
        }
        if (
          typeof window !== 'undefined' &&
          snap.monthlyPrivacyByMonth &&
          typeof snap.monthlyPrivacyByMonth === 'object'
        ) {
          try {
            const keysToRemove = [];
            for (let i = 0; i < window.localStorage.length; i += 1) {
              const k = window.localStorage.key(i);
              if (k && k.startsWith(DEMO_PRIVACY_TRACKING_PREFIX)) {
                keysToRemove.push(k);
              }
            }
            keysToRemove.forEach((k) => window.localStorage.removeItem(k));
            Object.entries(snap.monthlyPrivacyByMonth).forEach(([mKey, mapVal]) => {
              window.localStorage.setItem(
                `${DEMO_PRIVACY_TRACKING_PREFIX}${mKey}`,
                JSON.stringify(mapVal || {})
              );
            });
          } catch {
            // ignore storage errors
          }
        }
      }

      const resolvedName = target?.fileName || fileName || targetId;
      appendDemoAuditLog({
        actor: '정보실무사',
        category: '백업/복원',
        action: '백업 복원 실행',
        target: resolvedName,
        detail: `선택 스냅샷으로 보안ON_DB 복원 완료 (${month || target?.month || ''} · ${quarter || target?.quarter || ''})`,
      });

      return {
        status: 'ok',
        ok: true,
        demo: true,
        restoredFile: resolvedName,
        teachers: month ? loadDemoTeachers(month) : undefined,
        zones: quarter ? loadDemoStudentZones(quarter) : undefined,
      };
    }

    case 'verifyPin': {
      const pin = String(payload.pin || '').trim();
      const settings = loadDemoSettings();
      const configuredPin = String(settings.adminPin || '1234');
      const isValidPin = settings.pinChanged
        ? pin === configuredPin
        : pin === configuredPin || pin === '1234' || pin === '0000' || pin.toLowerCase() === 'admin';
      if (isValidPin) {
        setAdminSession({ role: '정보실무사 (PIN 인증)' });
        appendDemoAuditLog({
          actor: '정보실무사',
          category: '인증',
          action: '관리자 PIN 인증 성공',
          target: '관리자 세션',
          detail: 'sessionStorage 관리자 세션 활성화',
        });
        return {
          status: 'ok',
          ok: true,
          demo: true,
          authenticated: true,
          valid: true,
          role: '정보실무사',
        };
      }
      appendDemoAuditLog({
        actor: '미인증 사용자',
        category: '인증',
        action: '관리자 PIN 인증 실패',
        target: '관리자 세션',
        detail: '잘못된 PIN 입력 시도',
      });
      return {
        status: 'error',
        ok: false,
        demo: true,
        authenticated: false,
        valid: false,
        message: '관리자 PIN이 일치하지 않습니다. (기본 PIN: 1234)',
        error: '관리자 PIN이 일치하지 않습니다. (기본 PIN: 1234)',
      };
    }

    case 'saveMonthlyPrivacy': {
      const month = normalizeMonthKey(payload.month) || getLocalCurrentMonth();
      const incomingRows = Array.isArray(payload.rows)
        ? payload.rows
        : Array.isArray(payload.items)
          ? payload.items
          : [];
      const preserveFollowUp = payload.preserveFollowUp !== false;
      const actor = String(payload.actor || '정보실무사').trim();
      const fileName = String(payload.fileName || '').trim();
      const auditEntry =
        payload.auditEntry && typeof payload.auditEntry === 'object'
          ? payload.auditEntry
          : null;

      let existingMap = {};
      if (typeof window !== 'undefined') {
        try {
          const raw = window.localStorage.getItem(`${DEMO_PRIVACY_TRACKING_PREFIX}${month}`);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') existingMap = parsed;
          }
        } catch {
          existingMap = {};
        }
      }

      const nextMap = {};
      incomingRows.forEach((rawItem) => {
        const normalized = normalizePrivacyTrackingRecord(rawItem, month);
        if (!normalized) return;
        const prev = existingMap[normalized.key];
        const hasIncomingNotified =
          rawItem.notified !== undefined || rawItem.sent !== undefined;
        const hasIncomingResolved = rawItem.resolved !== undefined;
        const hasIncomingNote = rawItem.note !== undefined || rawItem.memo !== undefined;

        nextMap[normalized.key] = {
          ...normalized,
          sent: hasIncomingNotified
            ? normalized.sent
            : preserveFollowUp && prev
              ? Boolean(prev.sent)
              : false,
          sentAt:
            rawItem.notifiedAt !== undefined || rawItem.sentAt !== undefined
              ? normalized.sentAt
              : preserveFollowUp && prev
                ? prev.sentAt || ''
                : '',
          resolved: hasIncomingResolved
            ? normalized.resolved
            : preserveFollowUp && prev
              ? Boolean(prev.resolved)
              : false,
          resolvedAt:
            rawItem.resolvedAt !== undefined
              ? normalized.resolvedAt
              : preserveFollowUp && prev
                ? prev.resolvedAt || ''
                : '',
          memo: hasIncomingNote
            ? normalized.memo
            : preserveFollowUp && prev
              ? prev.memo || ''
              : '',
        };
      });

      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            `${DEMO_PRIVACY_TRACKING_PREFIX}${month}`,
            JSON.stringify(nextMap)
          );
        } catch {
          // ignore quota errors
        }
      }

      appendDemoAuditLog({
        actor: auditEntry?.actor || actor,
        category: auditEntry?.category || '개인정보',
        action: auditEntry?.action || '월말 개인정보 미처리 목록 저장',
        target: auditEntry?.target || `${month} Monthly_Privacy`,
        detail:
          auditEntry?.detail ||
          `${month} 미처리 대상 ${Object.keys(nextMap).length}명 저장${fileName ? ` (${fileName})` : ''}`,
      });

      const savedValues = Object.values(nextMap);
      return {
        status: 'ok',
        ok: true,
        demo: true,
        month,
        savedCount: savedValues.length,
        monthlyPrivacy: savedValues,
        Monthly_Privacy: savedValues,
        privacyTracking: savedValues,
      };
    }

    case 'deleteMonthlyPrivacyMonth': {
      const month = normalizeMonthKey(payload.month) || getLocalCurrentMonth();
      const actor = String(payload.actor || '정보실무사').trim();
      const auditEntry =
        payload.auditEntry && typeof payload.auditEntry === 'object'
          ? payload.auditEntry
          : null;

      let deletedCount = Math.max(0, Number(payload.deletedCount) || 0);
      const remainingAll = [];
      if (typeof window !== 'undefined') {
        try {
          const targetKey = `${DEMO_PRIVACY_TRACKING_PREFIX}${month}`;
          const existingRaw = window.localStorage.getItem(targetKey);
          if (existingRaw) {
            const parsed = JSON.parse(existingRaw);
            if (parsed && typeof parsed === 'object') {
              const storedCount = Object.keys(parsed).length;
              if (storedCount > 0) deletedCount = storedCount;
            }
          }
          window.localStorage.removeItem(targetKey);

          for (let i = 0; i < window.localStorage.length; i += 1) {
            const k = window.localStorage.key(i);
            if (!k || !k.startsWith(DEMO_PRIVACY_TRACKING_PREFIX)) continue;
            const raw = window.localStorage.getItem(k);
            if (!raw) continue;
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              remainingAll.push(...Object.values(parsed));
            }
          }
        } catch {
          // ignore storage errors
        }
      }

      appendDemoAuditLog({
        actor: auditEntry?.actor || actor,
        category: auditEntry?.category || '개인정보',
        action: auditEntry?.action || '월말개인정보초기화',
        target: auditEntry?.target || month,
        detail: auditEntry?.detail || `${deletedCount}건 삭제`,
      });

      return {
        status: 'ok',
        ok: true,
        demo: true,
        month,
        deletedCount,
        monthlyPrivacy: remainingAll,
        Monthly_Privacy: remainingAll,
        privacyTracking: remainingAll,
      };
    }

    case 'updateMonthlyPrivacyRow':
    case 'savePrivacyAction': {
      const month = normalizeMonthKey(payload.month) || getLocalCurrentMonth();
      const items = Array.isArray(payload.items)
        ? payload.items
        : Array.isArray(payload.rows)
          ? payload.rows
          : payload.row && typeof payload.row === 'object'
            ? [payload.row]
            : payload.ip || payload.ipAddress || payload.teacherName || payload.cleanedName
              ? [payload]
              : [];
      const actor = String(payload.actor || '정보실무사').trim();
      const auditEntry =
        payload.auditEntry && typeof payload.auditEntry === 'object'
          ? payload.auditEntry
          : null;

      let existingMap = {};
      if (typeof window !== 'undefined') {
        try {
          const raw = window.localStorage.getItem(`${DEMO_PRIVACY_TRACKING_PREFIX}${month}`);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') existingMap = parsed;
          }
        } catch {
          existingMap = {};
        }
      }

      const nextMap = { ...existingMap };
      items.forEach((rawItem) => {
        const normalized = normalizePrivacyTrackingRecord(rawItem, month);
        if (!normalized) return;
        const prev = nextMap[normalized.key];
        nextMap[normalized.key] = {
          ...(prev || {}),
          ...normalized,
          month,
        };
      });

      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            `${DEMO_PRIVACY_TRACKING_PREFIX}${month}`,
            JSON.stringify(nextMap)
          );
        } catch {
          // ignore quota errors
        }
      }

      if (auditEntry) {
        appendDemoAuditLog({
          actor: auditEntry.actor || actor,
          category: auditEntry.category || '개인정보',
          action: auditEntry.action || '개인정보 안내/조치 기록',
          target: auditEntry.target || `${month} 개인정보 미처리`,
          detail: auditEntry.detail || '',
        });
      }

      const values = Object.values(nextMap);
      return {
        status: 'ok',
        ok: true,
        demo: true,
        month,
        updatedCount: items.length,
        monthlyPrivacy: values,
        Monthly_Privacy: values,
        privacyTracking: values,
      };
    }

    default:
      throw new Error(`Unknown POST action: ${action}`);
  }
}

/* -------------------------------------------------------------------------- */
/*  Public GAS Fetch Functions (gasGet / gasPost)                             */
/* -------------------------------------------------------------------------- */

const inFlightGetRequests = new Map();

async function fetchWithTimeout(url, options = {}, timeoutMs = GAS_REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timerId);
  }
}

/**
 * GAS 웹 앱 GET 요청 (타임아웃 및 동일 요청 중복 방지 적용)
 * @param {string} action - GAS doGet action 파라미터
 * @param {Record<string, any>} [params] - 추가 쿼리 파라미터
 * @param {string | null} [customUrl] - 선택적 커스텀 GAS URL
 */
export async function gasGet(action, params = {}, customUrl = null) {
  if (!ALLOWED_GET_ACTIONS.has(action)) {
    throw new Error(`허용되지 않은 GAS GET action입니다: ${action}`);
  }
  const baseUrl = (customUrl ?? getGasUrl()).trim();

  if (!baseUrl) {
    return handleDemoGet(action, params);
  }

  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error('올바른 GAS 웹 앱 URL 형식이 아닙니다. https://script.google.com/macros/s/.../exec 주소를 확인해 주세요.');
  }

  url.searchParams.set('action', action);
  const mergedParams =
    action === 'getAllData'
      ? {
          autoInit: 'false',
          skipAutoInit: 'true',
          auditLimit: '10000',
          maxAuditLogs: '10000',
          ...(params || {}),
        }
      : params || {};
  Object.entries(mergedParams).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, String(value));
    }
  });

  const requestKey = url.toString();
  const shouldDedup = action !== 'ping';
  if (shouldDedup && inFlightGetRequests.has(requestKey)) {
    return inFlightGetRequests.get(requestKey);
  }

  // Append cache-busting timestamp to prevent stale browser/proxy GET responses
  const fetchUrl = new URL(requestKey);
  fetchUrl.searchParams.set('_ts', String(Date.now()));

  const requestPromise = (async () => {
    let response;
    try {
      response = await fetchWithTimeout(fetchUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
      });
    } catch (networkErr) {
      if (networkErr instanceof Error && networkErr.name === 'AbortError') {
        throw new Error(
          'GAS 서버 응답 시간이 초과되었습니다(25초). 잠시 후 다시 시도해 주세요.'
        );
      }
      throw new Error(
        `GAS GET 네트워크 오류: ${networkErr instanceof Error ? networkErr.message : '서버에 연결할 수 없습니다.'}`
      );
    }

    if (!response.ok) {
      throw new Error(`GAS GET 요청 실패 (HTTP ${response.status})`);
    }

    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(
        'GAS 응답이 올바른 JSON 형식이 아닙니다. 웹 앱 배포 권한(모든 사용자)을 확인해 주세요.'
      );
    }

    if (
      data &&
      (data.ok === false || (typeof data.status === 'string' && data.status !== 'ok'))
    ) {
      throw new Error(
        data.message || data.error || `GAS 요청 처리 오류 (status: ${data.status ?? 'error'})`
      );
    }

    return data;
  })();

  if (shouldDedup) {
    inFlightGetRequests.set(requestKey, requestPromise);
  }

  try {
    return await requestPromise;
  } finally {
    if (shouldDedup) {
      inFlightGetRequests.delete(requestKey);
    }
  }
}

/**
 * GAS 웹 앱 POST 요청 (CORS 프리플라이트 회피를 위해 text/plain;charset=utf-8 사용)
 * @param {string} action - GAS doPost action 식별자
 * @param {Record<string, any>} [payload] - 전송할 본문 데이터
 * @param {string | null} [customUrl] - 선택적 커스텀 GAS URL
 */
export async function gasPost(action, payload = {}, customUrl = null) {
  if (!ALLOWED_POST_ACTIONS.has(action)) {
    throw new Error(`허용되지 않은 GAS POST action입니다: ${action}`);
  }
  const baseUrl = (customUrl ?? getGasUrl()).trim();

  if (!baseUrl) {
    return handleDemoPost(action, payload);
  }

  try {
    // URL 문법 사전 검증
    new URL(baseUrl);
  } catch {
    throw new Error('올바른 GAS 웹 앱 URL 형식이 아닙니다. [관리자 설정]에서 URL을 확인해 주세요.');
  }

  let response;
  try {
    response = await fetchWithTimeout(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      redirect: 'follow',
      body: JSON.stringify({
        action,
        ...payload,
      }),
    });
  } catch (networkErr) {
    if (networkErr instanceof Error && networkErr.name === 'AbortError') {
      throw new Error(
        'GAS 저장 응답 시간이 초과되었습니다(25초). Google Sheets 반영 여부를 새로고침하여 확인해 주세요.'
      );
    }
    throw new Error(
      `GAS POST 네트워크 오류: ${networkErr instanceof Error ? networkErr.message : 'Google Apps Script 서버에 연결할 수 없습니다.'}`
    );
  }

  if (!response.ok) {
    throw new Error(`GAS POST 요청 실패 (HTTP ${response.status})`);
  }

  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(
      'GAS POST 응답을 해석할 수 없습니다. 웹 앱 배포 URL과 접근 권한을 확인해 주세요.'
    );
  }

  if (
    data &&
    (data.ok === false || (typeof data.status === 'string' && data.status !== 'ok'))
  ) {
    throw new Error(
      data.message || data.error || `GAS 저장 요청 실패 (status: ${data.status ?? 'error'})`
    );
  }

  return data;
}
