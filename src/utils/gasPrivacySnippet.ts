/**
 * Google Apps Script(Code.gs)에 그대로 붙여넣어 Monthly_Privacy 시트 탭을 연동할 수 있는 코드 스니펫
 * (/gas/Monthly_Privacy_Code.gs와 동일한 내용)
 */
export const MONTHLY_PRIVACY_GAS_SNIPPET = `/**
 * ============================================================================
 * 보안ON — Monthly_Privacy 시트 연동 모듈 (Code.gs 추가용)
 * ============================================================================
 * [연동 위치]
 * 1) doGet(e) switch(action)에 추가:
 *    case 'getMonthlyPrivacy':
 *      return jsonResponse_(handleGetMonthlyPrivacy_(ss, e.parameter));
 *
 * 2) 기존 getAllData 응답 객체에 추가:
 *    monthlyPrivacy: getMonthlyPrivacyRows_(ss, ''),
 *    Monthly_Privacy: getMonthlyPrivacyRows_(ss, ''),
 *
 * 3) doPost(e) switch(action)에 추가:
 *    case 'saveMonthlyPrivacy':
 *      return jsonResponse_(handleSaveMonthlyPrivacy_(ss, payload));
 *    case 'updateMonthlyPrivacyRow':
 *    case 'savePrivacyAction':
 *      return jsonResponse_(handleUpdateMonthlyPrivacyRow_(ss, payload));
 *    case 'deleteMonthlyPrivacyMonth':
 *      return jsonResponse_(handleDeleteMonthlyPrivacyMonth_(ss, payload));
 *
 * 4) 기존 restoreBackup 내부에 추가:
 *    restoreMonthlyPrivacySheet_(ss, backupSs);
 * ============================================================================
 */

var SHEET_MONTHLY_PRIVACY = 'Monthly_Privacy';
var MONTHLY_PRIVACY_HEADERS = [
  'month', 'ip', 'teacherName', 'unprocessedCount', 'completionRate',
  'matchStatus', 'notified', 'notifiedAt', 'resolved', 'resolvedAt', 'note', 'updatedAt'
];

function ensureMonthlyPrivacySheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_MONTHLY_PRIVACY);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_MONTHLY_PRIVACY);
    sheet.getRange(1, 1, 1, MONTHLY_PRIVACY_HEADERS.length).setValues([MONTHLY_PRIVACY_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, MONTHLY_PRIVACY_HEADERS.length)
      .setFontWeight('bold').setBackground('#EEF2FF').setFontColor('#1E293B');
    return sheet;
  }
  var lastCol = Math.max(sheet.getLastColumn(), MONTHLY_PRIVACY_HEADERS.length);
  var existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var isEmptyHeader = existingHeaders.every(function (v) { return String(v || '').trim() === ''; });
  if (isEmptyHeader) {
    sheet.getRange(1, 1, 1, MONTHLY_PRIVACY_HEADERS.length).setValues([MONTHLY_PRIVACY_HEADERS]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function normalizePrivacyMonth_(raw) {
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return raw.getFullYear() + '-' + ('0' + (raw.getMonth() + 1)).slice(-2);
  }
  var s = String(raw || '').trim();
  var mMatch = s.match(/^(\\d{4})[-./](\\d{1,2})/);
  return mMatch ? mMatch[1] + '-' + ('0' + Number(mMatch[2])).slice(-2) : s;
}

function formatPrivacyKstNow_() {
  return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
}

function toPrivacyBool_(val) {
  if (val === true) return true;
  if (val === false || val === null || val === undefined) return false;
  var s = String(val).trim().toUpperCase();
  return s === 'TRUE' || s === 'Y' || s === 'YES' || s === '1';
}

function toPrivacyNumber_(val, fallback) {
  var n = Number(val);
  return isNaN(n) ? fallback : n;
}

function makePrivacyRowKey_(month, ip, teacherName) {
  var m = normalizePrivacyMonth_(month);
  var cleanIp = String(ip || '').trim();
  if (cleanIp) return m + '|ip:' + cleanIp;
  return m + '|name:' + String(teacherName || '').trim().toLowerCase();
}

function getMonthlyPrivacyRows_(ss, monthFilter) {
  var sheet = ensureMonthlyPrivacySheet_(ss);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var targetMonth = monthFilter && String(monthFilter).toLowerCase() !== 'all'
    ? normalizePrivacyMonth_(monthFilter) : '';
  var values = sheet.getRange(2, 1, lastRow - 1, MONTHLY_PRIVACY_HEADERS.length).getValues();
  var result = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var rowMonth = normalizePrivacyMonth_(row[0]);
    var ip = String(row[1] || '').trim();
    var teacherName = String(row[2] || '').trim();
    if (!rowMonth && !ip && !teacherName) continue;
    if (targetMonth && rowMonth !== targetMonth) continue;
    result.push({
      month: rowMonth,
      ip: ip,
      teacherName: teacherName,
      unprocessedCount: Math.max(0, toPrivacyNumber_(row[3], 0)),
      completionRate: toPrivacyNumber_(row[4], 0),
      matchStatus: String(row[5] || 'unmatched').trim(),
      notified: toPrivacyBool_(row[6]),
      notifiedAt: String(row[7] || '').trim(),
      resolved: toPrivacyBool_(row[8]),
      resolvedAt: String(row[9] || '').trim(),
      note: String(row[10] || '').trim(),
      updatedAt: String(row[11] || '').trim(),
    });
  }
  return result;
}

function handleGetMonthlyPrivacy_(ss, params) {
  var includeAll = String((params && params.includeAll) || '').toLowerCase() === 'true';
  var month = includeAll ? '' : normalizePrivacyMonth_((params && params.month) || '');
  var rows = getMonthlyPrivacyRows_(ss, month);
  return { status: 'ok', ok: true, month: month || 'all', count: rows.length, monthlyPrivacy: rows, Monthly_Privacy: rows, rows: rows };
}

function appendPrivacyAuditLog_(ss, actor, action, target, detail) {
  try {
    var auditSheet = ss.getSheetByName('Audit_Log');
    if (!auditSheet) return;
    var nowStr = formatPrivacyKstNow_();
    var id = 'PRIV-' + new Date().getTime();
    var headerRow = auditSheet.getRange(1, 1, 1, Math.max(auditSheet.getLastColumn(), 7)).getValues()[0]
      .map(function (h) { return String(h || '').trim().toLowerCase(); });
    if (headerRow[0] === 'id' || headerRow[0] === 'logid') {
      auditSheet.appendRow([id, nowStr, actor || '정보실무사', '개인정보', action || '개인정보 점검 기록', target || '', detail || '']);
    } else {
      auditSheet.appendRow([nowStr, actor || '정보실무사', '개인정보', action || '개인정보 점검 기록', target || '', detail || '']);
    }
  } catch (err) {
    Logger.log('appendPrivacyAuditLog_ error: ' + err);
  }
}

function handleSaveMonthlyPrivacy_(ss, payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = ensureMonthlyPrivacySheet_(ss);
    var month = normalizePrivacyMonth_(payload && payload.month);
    if (!month) return { status: 'error', ok: false, message: '저장할 기준 월(month)이 필요합니다.' };
    var incomingRows = Array.isArray(payload && payload.rows) ? payload.rows : (Array.isArray(payload && payload.items) ? payload.items : []);
    var preserveFollowUp = payload.preserveFollowUp !== false;
    var actor = String((payload && payload.actor) || '정보실무사').trim();
    var fileName = String((payload && payload.fileName) || '').trim();
    var nowStr = formatPrivacyKstNow_();
    var existingAll = getMonthlyPrivacyRows_(ss, '');
    var otherMonthsRows = [];
    var prevSameMonthMap = {};
    for (var i = 0; i < existingAll.length; i++) {
      var rec = existingAll[i];
      if (rec.month !== month) otherMonthsRows.push(rec);
      else prevSameMonthMap[makePrivacyRowKey_(rec.month, rec.ip, rec.teacherName)] = rec;
    }
    var savedMonthRows = [];
    var seenKeys = {};
    for (var j = 0; j < incomingRows.length; j++) {
      var item = incomingRows[j] || {};
      var ip = String(item.ip || item.ipAddress || '').trim();
      var teacherName = String(item.teacherName || item.cleanedName || item.name || '').trim();
      if (!ip && !teacherName) continue;
      var rowKey = makePrivacyRowKey_(month, ip, teacherName);
      if (seenKeys[rowKey]) continue;
      seenKeys[rowKey] = true;
      var prev = prevSameMonthMap[rowKey] || null;
      var hasNotified = item.notified !== undefined || item.sent !== undefined;
      var hasResolved = item.resolved !== undefined;
      var hasNote = item.note !== undefined || item.memo !== undefined;
      savedMonthRows.push({
        month: month,
        ip: ip,
        teacherName: teacherName,
        unprocessedCount: Math.max(0, toPrivacyNumber_(item.unprocessedCount, 0)),
        completionRate: toPrivacyNumber_(item.completionRate !== undefined ? item.completionRate : item.processRate, 0),
        matchStatus: String(item.matchStatus || item.matchKind || 'unmatched').trim(),
        notified: hasNotified ? toPrivacyBool_(item.notified !== undefined ? item.notified : item.sent) : (preserveFollowUp && prev ? prev.notified : false),
        notifiedAt: String(item.notifiedAt !== undefined ? item.notifiedAt : (item.sentAt !== undefined ? item.sentAt : (preserveFollowUp && prev ? prev.notifiedAt : ''))).trim(),
        resolved: hasResolved ? toPrivacyBool_(item.resolved) : (preserveFollowUp && prev ? prev.resolved : false),
        resolvedAt: String(item.resolvedAt !== undefined ? item.resolvedAt : (preserveFollowUp && prev ? prev.resolvedAt : '')).trim(),
        note: String(hasNote ? (item.note !== undefined ? item.note : item.memo) : (preserveFollowUp && prev ? prev.note : '')).trim(),
        updatedAt: String(item.updatedAt || nowStr).trim(),
      });
    }
    var combined = otherMonthsRows.concat(savedMonthRows);
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, MONTHLY_PRIVACY_HEADERS.length).clearContent();
    if (combined.length > 0) {
      sheet.getRange(2, 1, combined.length, MONTHLY_PRIVACY_HEADERS.length).setValues(
        combined.map(function (r) {
          return [r.month, r.ip, r.teacherName, r.unprocessedCount, r.completionRate, r.matchStatus, r.notified, r.notifiedAt, r.resolved, r.resolvedAt, r.note, r.updatedAt];
        })
      );
    }
    var auditEntry = payload && payload.auditEntry && typeof payload.auditEntry === 'object' ? payload.auditEntry : null;
    appendPrivacyAuditLog_(
      ss,
      (auditEntry && auditEntry.actor) || actor,
      (auditEntry && auditEntry.action) || '월말 개인정보 미처리 목록 저장',
      (auditEntry && auditEntry.target) || month + ' Monthly_Privacy',
      (auditEntry && auditEntry.detail) || (month + ' 미처리 대상 ' + savedMonthRows.length + '건 시트 저장' + (fileName ? ' (' + fileName + ')' : ''))
    );
    return { status: 'ok', ok: true, month: month, savedCount: savedMonthRows.length, monthlyPrivacy: combined, Monthly_Privacy: combined };
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateMonthlyPrivacyRow_(ss, payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = ensureMonthlyPrivacySheet_(ss);
    var defaultMonth = normalizePrivacyMonth_(payload && payload.month);
    var actor = String((payload && payload.actor) || '정보실무사').trim();
    var nowStr = formatPrivacyKstNow_();
    var items = Array.isArray(payload && payload.items) ? payload.items
      : (Array.isArray(payload && payload.rows) ? payload.rows
      : (payload && payload.row ? [payload.row] : [payload]));
    var existingAll = getMonthlyPrivacyRows_(ss, '');
    var indexByKey = {};
    for (var i = 0; i < existingAll.length; i++) {
      indexByKey[makePrivacyRowKey_(existingAll[i].month, existingAll[i].ip, existingAll[i].teacherName)] = i;
    }
    var updatedCount = 0;
    for (var j = 0; j < items.length; j++) {
      var item = items[j] || {};
      var rowMonth = normalizePrivacyMonth_(item.month || defaultMonth);
      var ip = String(item.ip || item.ipAddress || '').trim();
      var teacherName = String(item.teacherName || item.cleanedName || item.name || '').trim();
      if (!rowMonth || (!ip && !teacherName)) continue;
      var key = makePrivacyRowKey_(rowMonth, ip, teacherName);
      var existingIdx = indexByKey[key];
      var base = existingIdx !== undefined ? existingAll[existingIdx] : {
        month: rowMonth, ip: ip, teacherName: teacherName, unprocessedCount: 0, completionRate: 0,
        matchStatus: 'unmatched', notified: false, notifiedAt: '', resolved: false, resolvedAt: '', note: '', updatedAt: nowStr
      };
      var nextRec = {
        month: rowMonth,
        ip: ip || base.ip,
        teacherName: teacherName || base.teacherName,
        unprocessedCount: item.unprocessedCount !== undefined ? Math.max(0, toPrivacyNumber_(item.unprocessedCount, base.unprocessedCount)) : base.unprocessedCount,
        completionRate: item.completionRate !== undefined ? toPrivacyNumber_(item.completionRate, base.completionRate) : (item.processRate !== undefined ? toPrivacyNumber_(item.processRate, base.completionRate) : base.completionRate),
        matchStatus: String(item.matchStatus || item.matchKind || base.matchStatus || 'unmatched').trim(),
        notified: item.notified !== undefined ? toPrivacyBool_(item.notified) : (item.sent !== undefined ? toPrivacyBool_(item.sent) : base.notified),
        notifiedAt: item.notifiedAt !== undefined ? String(item.notifiedAt || '').trim() : (item.sentAt !== undefined ? String(item.sentAt || '').trim() : base.notifiedAt),
        resolved: item.resolved !== undefined ? toPrivacyBool_(item.resolved) : base.resolved,
        resolvedAt: item.resolvedAt !== undefined ? String(item.resolvedAt || '').trim() : base.resolvedAt,
        note: item.note !== undefined ? String(item.note || '').trim() : (item.memo !== undefined ? String(item.memo || '').trim() : base.note),
        updatedAt: String(item.updatedAt || nowStr).trim(),
      };
      if (existingIdx !== undefined) existingAll[existingIdx] = nextRec;
      else { indexByKey[key] = existingAll.length; existingAll.push(nextRec); }
      updatedCount += 1;
    }
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, MONTHLY_PRIVACY_HEADERS.length).clearContent();
    if (existingAll.length > 0) {
      sheet.getRange(2, 1, existingAll.length, MONTHLY_PRIVACY_HEADERS.length).setValues(
        existingAll.map(function (r) {
          return [r.month, r.ip, r.teacherName, r.unprocessedCount, r.completionRate, r.matchStatus, r.notified, r.notifiedAt, r.resolved, r.resolvedAt, r.note, r.updatedAt];
        })
      );
    }
    var auditEntry = payload && payload.auditEntry && typeof payload.auditEntry === 'object' ? payload.auditEntry : null;
    appendPrivacyAuditLog_(
      ss,
      (auditEntry && auditEntry.actor) || actor,
      (auditEntry && auditEntry.action) || '개인정보 안내/조치 상태 변경',
      (auditEntry && auditEntry.target) || defaultMonth + ' Monthly_Privacy',
      (auditEntry && auditEntry.detail) || (updatedCount + '건 안내/완료/메모 상태 업데이트')
    );
    return { status: 'ok', ok: true, month: defaultMonth, updatedCount: updatedCount, monthlyPrivacy: existingAll, Monthly_Privacy: existingAll };
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteMonthlyPrivacyMonth_(ss, payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = ensureMonthlyPrivacySheet_(ss);
    var month = normalizePrivacyMonth_(payload && payload.month);
    if (!month) return { status: 'error', ok: false, message: '삭제할 기준 월(month)이 필요합니다.' };
    var actor = String((payload && payload.actor) || '정보실무사').trim();
    var existingAll = getMonthlyPrivacyRows_(ss, '');
    var remaining = [];
    var deletedCount = 0;
    for (var i = 0; i < existingAll.length; i++) {
      if (existingAll[i].month === month) deletedCount += 1;
      else remaining.push(existingAll[i]);
    }
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, MONTHLY_PRIVACY_HEADERS.length).clearContent();
    if (remaining.length > 0) {
      sheet.getRange(2, 1, remaining.length, MONTHLY_PRIVACY_HEADERS.length).setValues(
        remaining.map(function (r) {
          return [r.month, r.ip, r.teacherName, r.unprocessedCount, r.completionRate, r.matchStatus, r.notified, r.notifiedAt, r.resolved, r.resolvedAt, r.note, r.updatedAt];
        })
      );
    }
    var auditEntry = payload && payload.auditEntry && typeof payload.auditEntry === 'object' ? payload.auditEntry : null;
    var loggedCount = deletedCount > 0 ? deletedCount : Math.max(0, toPrivacyNumber_(payload && payload.deletedCount, 0));
    appendPrivacyAuditLog_(
      ss,
      (auditEntry && auditEntry.actor) || actor,
      (auditEntry && auditEntry.action) || '월말개인정보초기화',
      (auditEntry && auditEntry.target) || month,
      (auditEntry && auditEntry.detail) || (loggedCount + '건 삭제')
    );
    return { status: 'ok', ok: true, month: month, deletedCount: loggedCount, monthlyPrivacy: remaining, Monthly_Privacy: remaining };
  } finally {
    lock.releaseLock();
  }
}

function restoreMonthlyPrivacySheet_(targetSs, backupSs) {
  if (!targetSs || !backupSs) return 0;
  var sourceSheet = backupSs.getSheetByName(SHEET_MONTHLY_PRIVACY);
  if (!sourceSheet) return 0;
  var targetSheet = ensureMonthlyPrivacySheet_(targetSs);
  var sourceLastRow = sourceSheet.getLastRow();
  var sourceLastCol = Math.max(sourceSheet.getLastColumn(), MONTHLY_PRIVACY_HEADERS.length);
  var targetLastRow = targetSheet.getLastRow();
  if (targetLastRow > 1) {
    targetSheet.getRange(2, 1, targetLastRow - 1, Math.max(targetSheet.getLastColumn(), MONTHLY_PRIVACY_HEADERS.length)).clearContent();
  }
  if (sourceLastRow <= 1) return 0;
  var data = sourceSheet.getRange(2, 1, sourceLastRow - 1, sourceLastCol).getValues();
  targetSheet.getRange(2, 1, data.length, sourceLastCol).setValues(data);
  return data.length;
}`;
