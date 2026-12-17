import type { PrivacyTrackingRecord } from '../types/boan';
import type { PrivacyParseResult, PrivacyRecordRow } from './privacyParser';

const PRIVACY_TRACKING_PREFIX = 'boan_on_privacy_tracking_v1_';
const PRIVACY_PARSE_CACHE_PREFIX = 'boan_on_privacy_parse_v1_';
const PRIVACY_TEMPLATE_STORAGE_KEY = 'boan_on_privacy_notice_template_v1';
const PRIVACY_AUTO_RECORD_KEY = 'boan_on_privacy_auto_record_v1';
const PRIVACY_REPEAT_NOTICE_KEY = 'boan_on_privacy_include_repeat_notice_v1';

export const DEFAULT_PRIVACY_NOTICE_TEMPLATE =
  "안녕하세요, {성명} 선생님. {YYYY년 MM월} 월말 개인정보보안 점검 결과 미처리 파일({건수}건)이 확인되어 안내드립니다. 확인 후 정리(삭제 또는 암호화) 부탁드리며, 만약 개인정보보안 비밀번호를 잊으셔서 초기화가 필요하시면 쌤PC( https://pc119.srider.kr )에서 '내PC지키미 비번 초기화'로 접수해 주세요.";

export interface PrivacyRepeatHistoryPoint {
  month: string;
  unprocessedCount: number;
}

export interface PrivacyRepeatInfo {
  isPrevMonthUnprocessed: boolean;
  consecutiveMonths: number;
  prevMonthKey: string;
  prevMonthCount: number;
  history: PrivacyRepeatHistoryPoint[];
}

export interface PrivacyRepeatAnalysis {
  hasPrevMonthData: boolean;
  prevMonthKey: string;
  byRowId: Record<string, PrivacyRepeatInfo>;
}

export function formatKstTimestampNow(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  const hh = String(kst.getUTCHours()).padStart(2, '0');
  const mm = String(kst.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

export function formatShortTimestamp(ts: string): string {
  const s = String(ts || '').trim();
  if (!s) return '';
  // "2026-12-17 14:55" -> "12-17 14:55"
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(s)) {
    return s.slice(5, 16);
  }
  return s;
}

function parseMonthParts(month: string): { yyyy: string; mm: string; m: string; label: string } {
  if (month && /^(\d{4})-(\d{2})$/.test(month)) {
    const [yyyy, mm] = month.split('-');
    return { yyyy, mm, m: String(Number(mm)), label: `${yyyy}년 ${mm}월` };
  }
  const now = new Date();
  const yyyy = String(now.getFullYear());
  const mNum = now.getMonth() + 1;
  const mm = String(mNum).padStart(2, '0');
  return { yyyy, mm, m: String(mNum), label: `${yyyy}년 ${mm}월` };
}

/**
 * Returns the YYYY-MM key that is `offsetMonths` earlier than `month`.
 * Example: getPreviousMonthKey('2026-01', 1) -> '2025-12'
 */
export function getPreviousMonthKey(month: string, offsetMonths = 1): string {
  const match = /^(\d{4})-(\d{2})$/.exec(String(month || '').trim());
  let year: number;
  let monthIdx: number; // 0-based
  if (match) {
    year = Number(match[1]);
    monthIdx = Number(match[2]) - 1;
  } else {
    const now = new Date();
    year = now.getFullYear();
    monthIdx = now.getMonth();
  }
  const shifted = new Date(Date.UTC(year, monthIdx - offsetMonths, 1));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Generates a deterministic key for a privacy check row so sent/resolved/memo status
 * persists cleanly across tab switches, page reloads, and CSV/Excel re-uploads.
 */
export function getPrivacyRowTrackingKey(
  row: Pick<PrivacyRecordRow, 'ipAddress' | 'matchedRosterIp' | 'computerName' | 'cleanedName'>
): string {
  const ip = String(row.ipAddress || row.matchedRosterIp || '').trim();
  if (ip) return `ip:${ip}`;
  const comp = String(row.computerName || '')
    .trim()
    .toLowerCase();
  if (comp) return `pc:${comp}`;
  const name = String(row.cleanedName || '')
    .trim()
    .toLowerCase();
  return `name:${name || 'unknown'}`;
}

interface MonthlyUnprocessedIndex {
  month: string;
  hasAnyData: boolean;
  byIp: Map<string, number>;
  byName: Map<string, number>;
  byPc: Map<string, number>;
}

function normalizeLookupToken(val: string | undefined | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

function buildMonthlyUnprocessedIndex(
  targetMonth: string,
  serverAllMonthsMap?: Record<string, Record<string, PrivacyTrackingRecord>>
): MonthlyUnprocessedIndex {
  const byIp = new Map<string, number>();
  const byName = new Map<string, number>();
  const byPc = new Map<string, number>();
  let hasAnyData = false;

  const recordEntry = (
    unprocessedCount: number,
    ip?: string,
    names?: Array<string | undefined>,
    pc?: string
  ) => {
    const count = Math.max(0, Number(unprocessedCount) || 0);
    if (count <= 0) return;

    const cleanIp = String(ip || '').trim();
    if (cleanIp) {
      byIp.set(cleanIp, Math.max(byIp.get(cleanIp) || 0, count));
    }

    (names || []).forEach((n) => {
      const token = normalizeLookupToken(n);
      if (token) {
        byName.set(token, Math.max(byName.get(token) || 0, count));
      }
    });

    const pcToken = normalizeLookupToken(pc);
    if (pcToken) {
      byPc.set(pcToken, Math.max(byPc.get(pcToken) || 0, count));
    }
  };

  // Source 1: Cached CSV/Excel parse result for targetMonth
  const cachedParse = loadCachedPrivacyParseResult(targetMonth);
  if (cachedParse && Array.isArray(cachedParse.rows) && cachedParse.rows.length > 0) {
    hasAnyData = true;
    cachedParse.rows.forEach((r) => {
      recordEntry(
        r.unprocessedCount,
        r.ipAddress || r.matchedRosterIp,
        [r.cleanedName, r.matchedRosterName],
        r.computerName
      );
    });
  }

  // Source 2: Local tracking records for targetMonth
  const localTracking = loadLocalPrivacyTracking(targetMonth);
  const localValues = Object.values(localTracking);
  if (localValues.length > 0) {
    hasAnyData = true;
    localValues.forEach((rec) => {
      recordEntry(rec.unprocessedCount, rec.ipAddress, [rec.cleanedName], rec.computerName);
    });
  }

  // Source 3: Server-synced tracking records for targetMonth
  const serverMonthMap = serverAllMonthsMap?.[targetMonth];
  if (serverMonthMap) {
    const serverValues = Object.values(serverMonthMap);
    if (serverValues.length > 0) {
      hasAnyData = true;
      serverValues.forEach((rec) => {
        recordEntry(rec.unprocessedCount, rec.ipAddress, [rec.cleanedName], rec.computerName);
      });
    }
  }

  return {
    month: targetMonth,
    hasAnyData,
    byIp,
    byName,
    byPc,
  };
}

function findRowInMonthlyIndex(
  row: PrivacyRecordRow,
  index: MonthlyUnprocessedIndex
): number | null {
  const ip = String(row.ipAddress || row.matchedRosterIp || '').trim();
  if (ip && index.byIp.has(ip)) {
    return index.byIp.get(ip) ?? null;
  }

  const cleanedNameToken = normalizeLookupToken(row.cleanedName);
  if (cleanedNameToken && index.byName.has(cleanedNameToken)) {
    return index.byName.get(cleanedNameToken) ?? null;
  }

  const rosterNameToken = normalizeLookupToken(row.matchedRosterName);
  if (rosterNameToken && index.byName.has(rosterNameToken)) {
    return index.byName.get(rosterNameToken) ?? null;
  }

  const pcToken = normalizeLookupToken(row.computerName);
  if (pcToken && index.byPc.has(pcToken)) {
    return index.byPc.get(pcToken) ?? null;
  }

  return null;
}

/**
 * Analyzes up to 12 preceding months of saved privacy check data to detect
 * teachers who were also unprocessed in the previous month and calculate consecutive months.
 */
export function analyzePrivacyRepeatHistory(
  rows: PrivacyRecordRow[],
  currentMonth: string,
  serverAllMonthsMap?: Record<string, Record<string, PrivacyTrackingRecord>>
): PrivacyRepeatAnalysis {
  const prevMonthKey = getPreviousMonthKey(currentMonth, 1);
  const maxLookback = 12;

  // Build monthly indices lazily backwards until a month has no saved data at all
  const monthlyIndices: MonthlyUnprocessedIndex[] = [];
  for (let offset = 1; offset <= maxLookback; offset += 1) {
    const mKey = getPreviousMonthKey(currentMonth, offset);
    const idx = buildMonthlyUnprocessedIndex(mKey, serverAllMonthsMap);
    if (!idx.hasAnyData) {
      break;
    }
    monthlyIndices.push(idx);
  }

  const hasPrevMonthData = monthlyIndices.length > 0;
  const byRowId: Record<string, PrivacyRepeatInfo> = {};

  if (!hasPrevMonthData || rows.length === 0) {
    return { hasPrevMonthData, prevMonthKey, byRowId };
  }

  rows.forEach((row) => {
    if (row.unprocessedCount <= 0) return;

    const history: PrivacyRepeatHistoryPoint[] = [];
    for (const idx of monthlyIndices) {
      const matchedCount = findRowInMonthlyIndex(row, idx);
      if (matchedCount !== null && matchedCount > 0) {
        history.push({ month: idx.month, unprocessedCount: matchedCount });
      } else {
        break;
      }
    }

    if (history.length > 0) {
      byRowId[row.id] = {
        isPrevMonthUnprocessed: true,
        consecutiveMonths: history.length + 1,
        prevMonthKey: history[0].month,
        prevMonthCount: history[0].unprocessedCount,
        history,
      };
    }
  });

  return { hasPrevMonthData, prevMonthKey, byRowId };
}

export function formatPrivacyRepeatTooltip(info: PrivacyRepeatInfo): string {
  if (!info.isPrevMonthUnprocessed) return '';
  if (info.consecutiveMonths >= 3) {
    const detail = info.history
      .map((h) => `${h.month} ${h.unprocessedCount}건`)
      .join(', ');
    return `지난달(${info.prevMonthKey}) ${info.prevMonthCount}건 포함 ${info.consecutiveMonths}개월 연속 미처리 (${detail})`;
  }
  return `지난달(${info.prevMonthKey})에도 미처리 ${info.prevMonthCount}건 기록 있음`;
}

/**
 * Substitutes {성명}, {건수}, {YYYY년 MM월}, {YYYY}, {MM}, {M} into the privacy notice template.
 * Optionally appends a polite repeat-unprocessed note when the teacher was also unprocessed last month.
 */
export function buildPrivacyTeacherNotice(options: {
  template?: string;
  month: string;
  name: string;
  unprocessedCount: number;
  repeatInfo?: PrivacyRepeatInfo | null;
  includeRepeatNotice?: boolean;
}): string {
  const tpl = String(options.template || DEFAULT_PRIVACY_NOTICE_TEMPLATE);
  const { yyyy, mm, m, label } = parseMonthParts(options.month);
  const cleanName = String(options.name || '').trim() || '선생님';
  const countStr = String(Math.max(0, Number(options.unprocessedCount) || 0));

  const repeatLine =
    options.includeRepeatNotice && options.repeatInfo?.isPrevMonthUnprocessed
      ? options.repeatInfo.consecutiveMonths >= 3
        ? `(지난달(${options.repeatInfo.prevMonthKey}) 포함 ${options.repeatInfo.consecutiveMonths}개월 연속 미처리 확인)`
        : `(지난달(${options.repeatInfo.prevMonthKey})에 이어 연속 미처리 확인)`
      : '';

  const hasRepeatPlaceholder = /\{연속안내\}/.test(tpl);

  let rendered = tpl
    .replace(/\{성명\}/g, cleanName)
    .replace(/\{선생님성함\}/g, cleanName)
    .replace(/\{건수\}/g, countStr)
    .replace(/\{YYYY년\s*MM월\}/g, label)
    .replace(/\{YYYY\}/g, yyyy)
    .replace(/\{MM\}/g, mm)
    .replace(/\{M\}/g, m)
    .replace(/\{연속안내\}/g, repeatLine);

  if (!hasRepeatPlaceholder && repeatLine) {
    rendered = `${rendered.trimEnd()}\n※ ${repeatLine} — 이번 달에는 꼭 정리 부탁드립니다.`;
  }

  return rendered.trim();
}

/**
 * Builds bulk personalized notices for multiple unprocessed teachers.
 */
export function buildPrivacyBulkNotices(options: {
  template?: string;
  month: string;
  rows: PrivacyRecordRow[];
  repeatInfoByRowId?: Record<string, PrivacyRepeatInfo>;
  includeRepeatNotice?: boolean;
}): string {
  const { template, month, rows, repeatInfoByRowId, includeRepeatNotice } = options;
  if (rows.length === 0) return '';
  if (rows.length === 1) {
    const row = rows[0];
    return buildPrivacyTeacherNotice({
      template,
      month,
      name: row.cleanedName,
      unprocessedCount: row.unprocessedCount,
      repeatInfo: repeatInfoByRowId?.[row.id] || null,
      includeRepeatNotice,
    });
  }

  return rows
    .map((row) => {
      const repeatInfo = repeatInfoByRowId?.[row.id] || null;
      const msg = buildPrivacyTeacherNotice({
        template,
        month,
        name: row.cleanedName,
        unprocessedCount: row.unprocessedCount,
        repeatInfo,
        includeRepeatNotice,
      });
      const repeatTag = repeatInfo?.isPrevMonthUnprocessed
        ? repeatInfo.consecutiveMonths >= 3
          ? ` · ${repeatInfo.consecutiveMonths}개월 연속`
          : ' · 전월 미처리'
        : '';
      return `[${row.cleanedName} 선생님 · 미처리 ${row.unprocessedCount}건${repeatTag}]\n${msg}`;
    })
    .join('\n\n------------------------------\n\n');
}

export function loadPrivacyNoticeTemplate(): string {
  if (typeof window === 'undefined') return DEFAULT_PRIVACY_NOTICE_TEMPLATE;
  try {
    const saved = window.localStorage.getItem(PRIVACY_TEMPLATE_STORAGE_KEY);
    return saved && saved.trim() ? saved : DEFAULT_PRIVACY_NOTICE_TEMPLATE;
  } catch {
    return DEFAULT_PRIVACY_NOTICE_TEMPLATE;
  }
}

export function savePrivacyNoticeTemplate(template: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PRIVACY_TEMPLATE_STORAGE_KEY, template);
  } catch {
    // ignore storage quota errors
  }
}

export function loadPrivacyAutoRecordPref(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(PRIVACY_AUTO_RECORD_KEY) === '1';
  } catch {
    return false;
  }
}

export function savePrivacyAutoRecordPref(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PRIVACY_AUTO_RECORD_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
}

export function loadPrivacyRepeatNoticePref(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(PRIVACY_REPEAT_NOTICE_KEY);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

export function savePrivacyRepeatNoticePref(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PRIVACY_REPEAT_NOTICE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
}

export function loadLocalPrivacyTracking(
  month: string
): Record<string, PrivacyTrackingRecord> {
  if (typeof window === 'undefined' || !month) return {};
  try {
    const raw = window.localStorage.getItem(`${PRIVACY_TRACKING_PREFIX}${month}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalPrivacyTracking(
  month: string,
  map: Record<string, PrivacyTrackingRecord>
): void {
  if (typeof window === 'undefined' || !month) return;
  try {
    window.localStorage.setItem(
      `${PRIVACY_TRACKING_PREFIX}${month}`,
      JSON.stringify(map || {})
    );
  } catch {
    // ignore quota errors
  }
}

export function mergePrivacyTrackingMaps(
  serverMap: Record<string, PrivacyTrackingRecord>,
  localMap: Record<string, PrivacyTrackingRecord>
): Record<string, PrivacyTrackingRecord> {
  const merged: Record<string, PrivacyTrackingRecord> = { ...serverMap };
  Object.entries(localMap).forEach(([key, localRec]) => {
    const serverRec = merged[key];
    if (!serverRec) {
      merged[key] = localRec;
      return;
    }
    const localTime = String(localRec.updatedAt || '');
    const serverTime = String(serverRec.updatedAt || '');
    merged[key] = localTime >= serverTime ? localRec : serverRec;
  });
  return merged;
}

export function loadCachedPrivacyParseResult(month: string): PrivacyParseResult | null {
  if (typeof window === 'undefined' || !month) return null;
  try {
    const raw = window.localStorage.getItem(`${PRIVACY_PARSE_CACHE_PREFIX}${month}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.rows)) {
      return parsed as PrivacyParseResult;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCachedPrivacyParseResult(
  month: string,
  result: PrivacyParseResult
): void {
  if (typeof window === 'undefined' || !month) return;
  try {
    window.localStorage.setItem(
      `${PRIVACY_PARSE_CACHE_PREFIX}${month}`,
      JSON.stringify(result)
    );
  } catch {
    // ignore quota errors
  }
}

export function clearCachedPrivacyParseResult(month: string): void {
  if (typeof window === 'undefined' || !month) return;
  try {
    window.localStorage.removeItem(`${PRIVACY_PARSE_CACHE_PREFIX}${month}`);
  } catch {
    // ignore
  }
}
