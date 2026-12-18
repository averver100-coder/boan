/**
 * ============================================================================
 * 보안ON — Monthly_Privacy 시트 연동 모듈 (Google Apps Script / Code.gs 추가용)
 * ============================================================================
 *
 * [적용 방법]
 * 1. 이 파일의 전체 코드를 기존 보안ON Google Apps Script 프로젝트(Code.gs 하단 또는 새 스크립트 파일)에 붙여넣습니다.
 * 2. 기존 doGet(e) 분기 안에 아래 2곳을 추가합니다:
 *    (A) action 분기:
 *        case 'getMonthlyPrivacy':
 *          return jsonResponse_(handleGetMonthlyPrivacy_(ss, e.parameter));
 *    (B) 기존 getAllData 응답 객체 안에 추가:
 *        monthlyPrivacy: getMonthlyPrivacyRows_(ss, ''),
 *        Monthly_Privacy: getMonthlyPrivacyRows_(ss, ''),
 *
 * 3. 기존 doPost(e) 분기 안에 아래 action 분기를 추가합니다:
 *        case 'saveMonthlyPrivacy':
 *          return jsonResponse_(handleSaveMonthlyPrivacy_(ss, payload));
 *        case 'updateMonthlyPrivacyRow':
 *        case 'savePrivacyAction':
 *          return jsonResponse_(handleUpdateMonthlyPrivacyRow_(ss, payload));
 *        case 'deleteMonthlyPrivacyMonth':
 *          return jsonResponse_(handleDeleteMonthlyPrivacyMonth_(ss, payload));
 *
 * 4. 기존 restoreBackup(ss, backupSs) 처리 내부에 아래 1줄을 추가합니다:
 *        restoreMonthlyPrivacySheet_(ss, backupSs);
 *    (Drive 파일 전체 복사 방식의 manualBackup / createBackup은 Monthly_Privacy 시트 탭이 자동 포함됩니다.)
 *
 * 5. [배포 > 배포 관리 > 새 버전]으로 웹 앱을 다시 배포하면 즉시 연동됩니다.
 */

var SHEET_MONTHLY_PRIVACY = 'Monthly_Privacy';

var MONTHLY_PRIVACY_HEADERS = [
  'month',
  'ip',
  'teacherName',
  'unprocessedCount',
  'completionRate',
  'matchStatus',
  'notified',
  'notifiedAt',
  'resolved',
  'resolvedAt',
  'note',
  'updatedAt',
];

/**
 * Monthly_Privacy 시트 탭 존재 여부를 확인하고 없으면 헤더와 서식을 자동 생성합니다.
 */
function ensureMonthlyPrivacySheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_MONTHLY_PRIVACY);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_MONTHLY_PRIVACY);
    sheet
      .getRange(1, 1, 1, MONTHLY_PRIVACY_HEADERS.length)
      .setValues([MONTHLY_PRIVACY_HEADERS]);
    sheet.setFrozenRows(1);
    sheet
      .getRange(1, 1, 1, MONTHLY_PRIVACY_HEADERS.length)
      .setFontWeight('bold')
      .setBackground('#EEF2FF')
      .setFontColor('#1E293B');
    return sheet;
  }

  var lastCol = Math.max(sheet.getLastColumn(), MONTHLY_PRIVACY_HEADERS.length);
  var existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var isEmptyHeader = existingHeaders.every(function (v) {
    return String(v || '').trim() === '';
  });

  if (isEmptyHeader) {
    sheet
      .getRange(1, 1, 1, MONTHLY_PRIVACY_HEADERS.length)
      .setValues([MONTHLY_PRIVACY_HEADERS]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * YYYY-MM 형식으로 월 문자열을 정규화합니다.
 */
function normalizePrivacyMonth_(raw) {
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    var y = raw.getFullYear();
    var m = ('0' + (raw.getMonth() + 1)).slice(-2);
    return y + '-' + m;
  }
  var s = String(raw || '').trim();
  var mMatch = s.match(/^(\d{4})[-./](\d{1,2})/);
  if (mMatch) {
    return mMatch[1] + '-' + ('0' + Number(mMatch[2])).slice(-2);
  }
  return s;
}

/**
 * KST(한국 표준시) 기준 YYYY-MM-DD HH:mm 문자열을 반환합니다.
 */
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
  var cleanName = String(teacherName || '')
    .trim()
    .toLowerCase();
  return m + '|name:' + cleanName;
}

/**
 * Monthly_Privacy 시트에서 월별(또는 전체) 데이터를 조회합니다.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {string} monthFilter - '' 또는 'all'이면 전체 월 반환
 */
function getMonthlyPrivacyRows_(ss, monthFilter) {
  var sheet = ensureMonthlyPrivacySheet_(ss);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  var targetMonth =
    monthFilter && String(monthFilter).toLowerCase() !== 'all'
      ? normalizePrivacyMonth_(monthFilter)
      : '';

  var values = sheet
    .getRange(2, 1, lastRow - 1, MONTHLY_PRIVACY_HEADERS.length)
    .getValues();

  var result = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var rowMonth = normalizePrivacyMonth_(row[0]);
    var ip = String(row[1] || '').trim();
    var teacherName = String(row[2] || '').trim();
    if (!rowMonth && !ip && !teacherName) continue;
    if (targetMonth && rowMonth !== targetMonth) continue;

    var unprocessedCount = Math.max(0, toPrivacyNumber_(row[3], 0));
    var completionRate = toPrivacyNumber_(row[4], 0);
    var matchStatus = String(row[5] || 'unmatched').trim();
    var notified = toPrivacyBool_(row[6]);
    var notifiedAt = String(row[7] || '').trim();
    var resolved = toPrivacyBool_(row[8]);
    var resolvedAt = String(row[9] || '').trim();
    var note = String(row[10] || '').trim();
    var updatedAt = String(row[11] || '').trim();

    result.push({
      month: rowMonth,
      ip: ip,
      teacherName: teacherName,
      unprocessedCount: unprocessedCount,
      completionRate: completionRate,
      matchStatus: matchStatus,
      notified: notified,
      notifiedAt: notifiedAt,
      resolved: resolved,
      resolvedAt: resolvedAt,
      note: note,
      updatedAt: updatedAt,
    });
  }
  return result;
}

/**
 * GET ?action=getMonthlyPrivacy(&month=YYYY-MM&includeAll=true)
 */
function handleGetMonthlyPrivacy_(ss, params) {
  var includeAll =
    String((params && params.includeAll) || '').toLowerCase() === 'true';
  var month = includeAll
    ? ''
    : normalizePrivacyMonth_((params && params.month) || '');
  var rows = getMonthlyPrivacyRows_(ss, month);
  return {
    status: 'ok',
    ok: true,
    month: month || 'all',
    count: rows.length,
    monthlyPrivacy: rows,
    Monthly_Privacy: rows,
    rows: rows,
  };
}

/**
 * Audit_Log 시트에 개인정보 점검 이력을 안전하게 기록합니다.
 */
function appendPrivacyAuditLog_(ss, actor, action, target, detail) {
  try {
    var auditSheet = ss.getSheetByName('Audit_Log');
    if (!auditSheet) return;
    var nowStr = formatPrivacyKstNow_();
    var id = 'PRIV-' + new Date().getTime();
    var headerRow = auditSheet
      .getRange(1, 1, 1, Math.max(auditSheet.getLastColumn(), 7))
      .getValues()[0]
      .map(function (h) {
        return String(h || '').trim().toLowerCase();
      });

    // 기존 Audit_Log 헤더 구조(7컬럼: id, timestamp, actor, category, action, target, detail
    // 또는 6컬럼: timestamp, actor, category, action, target, detail) 자동 대응
    if (headerRow[0] === 'id' || headerRow[0] === 'logid') {
      auditSheet.appendRow([
        id,
        nowStr,
        actor || '정보실무사',
        '개인정보',
        action || '개인정보 점검 기록',
        target || '',
        detail || '',
      ]);
    } else {
      auditSheet.appendRow([
        nowStr,
        actor || '정보실무사',
        '개인정보',
        action || '개인정보 점검 기록',
        target || '',
        detail || '',
      ]);
    }
  } catch (err) {
    Logger.log('appendPrivacyAuditLog_ error: ' + err);
  }
}

/**
 * POST action=saveMonthlyPrivacy
 * 특정 월의 개인정보 미처리 점검 목록을 Monthly_Privacy 시트에 일괄 저장/덮어쓰기합니다.
 * - 다른 월의 데이터는 그대로 보존합니다.
 * - 동일 월의 기존 안내/완료/메모 기록은 preserveFollowUp !== false인 경우 자동 병합합니다.
 */
function handleSaveMonthlyPrivacy_(ss, payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = ensureMonthlyPrivacySheet_(ss);
    var month = normalizePrivacyMonth_(payload && payload.month);
    if (!month) {
      return {
        status: 'error',
        ok: false,
        message: '저장할 기준 월(month)이 필요합니다.',
      };
    }

    var incomingRows = Array.isArray(payload && payload.rows)
      ? payload.rows
      : Array.isArray(payload && payload.items)
      ? payload.items
      : [];
    var preserveFollowUp = payload.preserveFollowUp !== false;
    var actor = String((payload && payload.actor) || '정보실무사').trim();
    var fileName = String((payload && payload.fileName) || '').trim();
    var nowStr = formatPrivacyKstNow_();

    // 기존 전체 행 읽기
    var existingAll = getMonthlyPrivacyRows_(ss, '');
    var otherMonthsRows = [];
    var prevSameMonthMap = {};

    for (var i = 0; i < existingAll.length; i++) {
      var rec = existingAll[i];
      if (rec.month !== month) {
        otherMonthsRows.push(rec);
      } else {
        var key = makePrivacyRowKey_(rec.month, rec.ip, rec.teacherName);
        prevSameMonthMap[key] = rec;
      }
    }

    var savedMonthRows = [];
    var seenKeys = {};

    for (var j = 0; j < incomingRows.length; j++) {
      var item = incomingRows[j] || {};
      var ip = String(item.ip || item.ipAddress || '').trim();
      var teacherName = String(
        item.teacherName || item.cleanedName || item.name || ''
      ).trim();
      if (!ip && !teacherName) continue;

      var rowKey = makePrivacyRowKey_(month, ip, teacherName);
      if (seenKeys[rowKey]) continue;
      seenKeys[rowKey] = true;

      var prev = prevSameMonthMap[rowKey] || null;
      var hasIncomingNotified =
        item.notified !== undefined || item.sent !== undefined;
      var hasIncomingResolved = item.resolved !== undefined;
      var hasIncomingNote = item.note !== undefined || item.memo !== undefined;

      var notified = hasIncomingNotified
        ? toPrivacyBool_(
            item.notified !== undefined ? item.notified : item.sent
          )
        : preserveFollowUp && prev
        ? prev.notified
        : false;
      var notifiedAt = String(
        item.notifiedAt !== undefined
          ? item.notifiedAt
          : item.sentAt !== undefined
          ? item.sentAt
          : preserveFollowUp && prev
          ? prev.notifiedAt
          : ''
      ).trim();
      var resolved = hasIncomingResolved
        ? toPrivacyBool_(item.resolved)
        : preserveFollowUp && prev
        ? prev.resolved
        : false;
      var resolvedAt = String(
        item.resolvedAt !== undefined
          ? item.resolvedAt
          : preserveFollowUp && prev
          ? prev.resolvedAt
          : ''
      ).trim();
      var note = String(
        hasIncomingNote
          ? item.note !== undefined
            ? item.note
            : item.memo
          : preserveFollowUp && prev
          ? prev.note
          : ''
      ).trim();

      savedMonthRows.push({
        month: month,
        ip: ip,
        teacherName: teacherName,
        unprocessedCount: Math.max(
          0,
          toPrivacyNumber_(item.unprocessedCount, 0)
        ),
        completionRate: toPrivacyNumber_(
          item.completionRate !== undefined
            ? item.completionRate
            : item.processRate,
          0
        ),
        matchStatus: String(
          item.matchStatus || item.matchKind || 'unmatched'
        ).trim(),
        notified: notified,
        notifiedAt: notifiedAt,
        resolved: resolved,
        resolvedAt: resolvedAt,
        note: note,
        updatedAt: String(item.updatedAt || nowStr).trim(),
      });
    }

    var combined = otherMonthsRows.concat(savedMonthRows);

    // 시트 전체 데이터 영역 덮어쓰기 (헤더 유지)
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      sheet
        .getRange(2, 1, lastRow - 1, MONTHLY_PRIVACY_HEADERS.length)
        .clearContent();
    }

    if (combined.length > 0) {
      var matrix = combined.map(function (r) {
        return [
          r.month,
          r.ip,
          r.teacherName,
          r.unprocessedCount,
          r.completionRate,
          r.matchStatus,
          r.notified,
          r.notifiedAt,
          r.resolved,
          r.resolvedAt,
          r.note,
          r.updatedAt,
        ];
      });
      sheet
        .getRange(2, 1, matrix.length, MONTHLY_PRIVACY_HEADERS.length)
        .setValues(matrix);
    }

    var auditEntry =
      payload && payload.auditEntry && typeof payload.auditEntry === 'object'
        ? payload.auditEntry
        : null;
    appendPrivacyAuditLog_(
      ss,
      (auditEntry && auditEntry.actor) || actor,
      (auditEntry && auditEntry.action) || '월말 개인정보 미처리 목록 저장',
      (auditEntry && auditEntry.target) || month + ' Monthly_Privacy',
      (auditEntry && auditEntry.detail) ||
        month +
          ' 미처리 대상 ' +
          savedMonthRows.length +
          '건 시트 저장' +
          (fileName ? ' (' + fileName + ')' : '')
    );

    return {
      status: 'ok',
      ok: true,
      month: month,
      savedCount: savedMonthRows.length,
      monthlyPrivacy: combined,
      Monthly_Privacy: combined,
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * POST action=updateMonthlyPrivacyRow (및 하위 호환 action=savePrivacyAction)
 * 개별 또는 다수 교원의 안내 발송/처리 완료/메모 상태를 갱신합니다.
 */
function handleUpdateMonthlyPrivacyRow_(ss, payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = ensureMonthlyPrivacySheet_(ss);
    var defaultMonth = normalizePrivacyMonth_(payload && payload.month);
    var actor = String((payload && payload.actor) || '정보실무사').trim();
    var nowStr = formatPrivacyKstNow_();

    var items = [];
    if (Array.isArray(payload && payload.items)) {
      items = payload.items;
    } else if (Array.isArray(payload && payload.rows)) {
      items = payload.rows;
    } else if (payload && payload.row && typeof payload.row === 'object') {
      items = [payload.row];
    } else if (payload && (payload.ip || payload.ipAddress || payload.teacherName || payload.cleanedName)) {
      items = [payload];
    }

    if (items.length === 0) {
      return {
        status: 'error',
        ok: false,
        message: '업데이트할 대상 항목이 없습니다.',
      };
    }

    var existingAll = getMonthlyPrivacyRows_(ss, '');
    var indexByKey = {};
    for (var i = 0; i < existingAll.length; i++) {
      var k = makePrivacyRowKey_(
        existingAll[i].month,
        existingAll[i].ip,
        existingAll[i].teacherName
      );
      indexByKey[k] = i;
    }

    var updatedCount = 0;
    for (var j = 0; j < items.length; j++) {
      var item = items[j] || {};
      var rowMonth = normalizePrivacyMonth_(item.month || defaultMonth);
      var ip = String(item.ip || item.ipAddress || '').trim();
      var teacherName = String(
        item.teacherName || item.cleanedName || item.name || ''
      ).trim();
      if (!rowMonth || (!ip && !teacherName)) continue;

      var key = makePrivacyRowKey_(rowMonth, ip, teacherName);
      var existingIdx = indexByKey[key];

      if (existingIdx === undefined && teacherName) {
        // IP가 비어 있거나 변경된 경우 동일 월 + 이름으로 보조 탐색
        var fallbackKey = makePrivacyRowKey_(rowMonth, '', teacherName);
        if (indexByKey[fallbackKey] !== undefined) {
          existingIdx = indexByKey[fallbackKey];
        }
      }

      var base =
        existingIdx !== undefined
          ? existingAll[existingIdx]
          : {
              month: rowMonth,
              ip: ip,
              teacherName: teacherName,
              unprocessedCount: 0,
              completionRate: 0,
              matchStatus: 'unmatched',
              notified: false,
              notifiedAt: '',
              resolved: false,
              resolvedAt: '',
              note: '',
              updatedAt: nowStr,
            };

      var nextRec = {
        month: rowMonth,
        ip: ip || base.ip,
        teacherName: teacherName || base.teacherName,
        unprocessedCount:
          item.unprocessedCount !== undefined
            ? Math.max(0, toPrivacyNumber_(item.unprocessedCount, base.unprocessedCount))
            : base.unprocessedCount,
        completionRate:
          item.completionRate !== undefined
            ? toPrivacyNumber_(item.completionRate, base.completionRate)
            : item.processRate !== undefined
            ? toPrivacyNumber_(item.processRate, base.completionRate)
            : base.completionRate,
        matchStatus: String(
          item.matchStatus || item.matchKind || base.matchStatus || 'unmatched'
        ).trim(),
        notified:
          item.notified !== undefined
            ? toPrivacyBool_(item.notified)
            : item.sent !== undefined
            ? toPrivacyBool_(item.sent)
            : base.notified,
        notifiedAt:
          item.notifiedAt !== undefined
            ? String(item.notifiedAt || '').trim()
            : item.sentAt !== undefined
            ? String(item.sentAt || '').trim()
            : base.notifiedAt,
        resolved:
          item.resolved !== undefined
            ? toPrivacyBool_(item.resolved)
            : base.resolved,
        resolvedAt:
          item.resolvedAt !== undefined
            ? String(item.resolvedAt || '').trim()
            : base.resolvedAt,
        note:
          item.note !== undefined
            ? String(item.note || '').trim()
            : item.memo !== undefined
            ? String(item.memo || '').trim()
            : base.note,
        updatedAt: String(item.updatedAt || nowStr).trim(),
      };

      if (existingIdx !== undefined) {
        existingAll[existingIdx] = nextRec;
      } else {
        indexByKey[key] = existingAll.length;
        existingAll.push(nextRec);
      }
      updatedCount += 1;
    }

    var lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      sheet
        .getRange(2, 1, lastRow - 1, MONTHLY_PRIVACY_HEADERS.length)
        .clearContent();
    }

    if (existingAll.length > 0) {
      var matrix = existingAll.map(function (r) {
        return [
          r.month,
          r.ip,
          r.teacherName,
          r.unprocessedCount,
          r.completionRate,
          r.matchStatus,
          r.notified,
          r.notifiedAt,
          r.resolved,
          r.resolvedAt,
          r.note,
          r.updatedAt,
        ];
      });
      sheet
        .getRange(2, 1, matrix.length, MONTHLY_PRIVACY_HEADERS.length)
        .setValues(matrix);
    }

    var auditEntry =
      payload && payload.auditEntry && typeof payload.auditEntry === 'object'
        ? payload.auditEntry
        : null;
    if (auditEntry) {
      appendPrivacyAuditLog_(
        ss,
        auditEntry.actor || actor,
        auditEntry.action || '개인정보 안내/조치 기록',
        auditEntry.target || defaultMonth + ' 개인정보 미처리',
        auditEntry.detail || ''
      );
    } else {
      appendPrivacyAuditLog_(
        ss,
        actor,
        '개인정보 안내/조치 상태 변경',
        defaultMonth + ' Monthly_Privacy',
        updatedCount + '건 안내/완료/메모 상태 업데이트'
      );
    }

    return {
      status: 'ok',
      ok: true,
      month: defaultMonth,
      updatedCount: updatedCount,
      monthlyPrivacy: existingAll,
      Monthly_Privacy: existingAll,
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * POST action=deleteMonthlyPrivacyMonth
 * 선택한 기준 월(month)의 데이터만 Monthly_Privacy 시트에서 삭제하고 Audit_Log에 기록합니다.
 */
function handleDeleteMonthlyPrivacyMonth_(ss, payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = ensureMonthlyPrivacySheet_(ss);
    var month = normalizePrivacyMonth_(payload && payload.month);
    if (!month) {
      return {
        status: 'error',
        ok: false,
        message: '삭제할 기준 월(month)이 필요합니다.',
      };
    }
    var actor = String((payload && payload.actor) || '정보실무사').trim();
    var existingAll = getMonthlyPrivacyRows_(ss, '');
    var remaining = [];
    var deletedCount = 0;

    for (var i = 0; i < existingAll.length; i++) {
      if (existingAll[i].month === month) {
        deletedCount += 1;
      } else {
        remaining.push(existingAll[i]);
      }
    }

    var lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      sheet
        .getRange(2, 1, lastRow - 1, MONTHLY_PRIVACY_HEADERS.length)
        .clearContent();
    }

    if (remaining.length > 0) {
      var matrix = remaining.map(function (r) {
        return [
          r.month,
          r.ip,
          r.teacherName,
          r.unprocessedCount,
          r.completionRate,
          r.matchStatus,
          r.notified,
          r.notifiedAt,
          r.resolved,
          r.resolvedAt,
          r.note,
          r.updatedAt,
        ];
      });
      sheet
        .getRange(2, 1, matrix.length, MONTHLY_PRIVACY_HEADERS.length)
        .setValues(matrix);
    }

    var auditEntry =
      payload && payload.auditEntry && typeof payload.auditEntry === 'object'
        ? payload.auditEntry
        : null;
    var loggedCount =
      deletedCount > 0
        ? deletedCount
        : Math.max(0, toPrivacyNumber_(payload && payload.deletedCount, 0));

    appendPrivacyAuditLog_(
      ss,
      (auditEntry && auditEntry.actor) || actor,
      (auditEntry && auditEntry.action) || '월말개인정보초기화',
      (auditEntry && auditEntry.target) || month,
      (auditEntry && auditEntry.detail) || loggedCount + '건 삭제'
    );

    return {
      status: 'ok',
      ok: true,
      month: month,
      deletedCount: loggedCount,
      monthlyPrivacy: remaining,
      Monthly_Privacy: remaining,
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 백업 스프레드시트에서 Monthly_Privacy 시트를 현재 운영 시트로 복원합니다.
 * 기존 restoreBackup() 내부에서 restoreMonthlyPrivacySheet_(ss, backupSs)를 호출하세요.
 */
function restoreMonthlyPrivacySheet_(targetSs, backupSs) {
  if (!targetSs || !backupSs) return 0;
  var sourceSheet = backupSs.getSheetByName(SHEET_MONTHLY_PRIVACY);
  if (!sourceSheet) return 0;

  var targetSheet = ensureMonthlyPrivacySheet_(targetSs);
  var sourceLastRow = sourceSheet.getLastRow();
  var sourceLastCol = Math.max(
    sourceSheet.getLastColumn(),
    MONTHLY_PRIVACY_HEADERS.length
  );

  var targetLastRow = targetSheet.getLastRow();
  if (targetLastRow > 1) {
    targetSheet
      .getRange(2, 1, targetLastRow - 1, Math.max(targetSheet.getLastColumn(), MONTHLY_PRIVACY_HEADERS.length))
      .clearContent();
  }

  if (sourceLastRow <= 1) return 0;

  var data = sourceSheet
    .getRange(2, 1, sourceLastRow - 1, sourceLastCol)
    .getValues();
  targetSheet.getRange(2, 1, data.length, sourceLastCol).setValues(data);
  return data.length;
}
