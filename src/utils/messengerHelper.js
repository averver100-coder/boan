/**
 * 보안ON — 쿨메신저 안내문 및 단계별 독촉 문구 생성 유틸리티
 */

export const REMIND_STAGE_OPTIONS = [
  {
    id: 'first',
    label: '1차 정기 안내',
    shortLabel: '1차 정기',
    description: '정기 보안점검 100점 달성 및 점수 미달 조치 안내',
  },
  {
    id: 'second',
    label: '2차 독촉 안내',
    shortLabel: '2차 독촉',
    description: '100점 미만(점수 미달) 대상 취약 항목 조치 재안내',
  },
  {
    id: 'final',
    label: '최종 마감 안내',
    shortLabel: '최종 마감',
    description: '금일 취합 마감 전 100점 달성 당부 안내',
  },
];

export function getRemindStageLabel(stage) {
  const found = REMIND_STAGE_OPTIONS.find((opt) => opt.id === stage);
  return found ? found.label : '1차 정기 안내';
}

export function formatRemindCountBadge(remindCount) {
  const count = Math.max(0, Number(remindCount) || 0);
  if (count === 0) return '미발송';
  if (count === 1) return '1차 발송';
  return `${count}차 독촉`;
}

function extractYearMonthParts(month) {
  if (month && /^(\d{4})-(\d{2})$/.test(month)) {
    const [yyyy, mm] = month.split('-');
    return { yyyy, mm, m: String(Number(mm)) };
  }
  const now = new Date();
  const yyyy = String(now.getFullYear());
  const mNum = now.getMonth() + 1;
  return { yyyy, mm: String(mNum).padStart(2, '0'), m: String(mNum) };
}

function formatKoreanMonth(month) {
  const { yyyy, m } = extractYearMonthParts(month);
  return `${yyyy}년 ${m}월`;
}

function formatKoreanQuarter(quarter) {
  if (!quarter || !/^\d{4}-[1-4]Q$/.test(quarter)) return quarter || '이번 분기';
  const [year, qPart] = quarter.split('-');
  const qNum = qPart.replace('Q', '');
  return `${year}년 ${qNum}분기`;
}

function resolveAppUrl(appUrl) {
  if (appUrl && String(appUrl).trim()) return String(appUrl).trim();
  if (typeof window !== 'undefined' && window.location) {
    return `${window.location.origin}${window.location.pathname}`;
  }
  return '';
}

/**
 * 메모/엑셀 취약 항목 문자열에서 중복되는 `취약:` 접두사 및 `(90점)` 점수 표기를 정리합니다.
 * @param {string} raw
 * @returns {string}
 */
function cleanVulnerabilityText(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';

  // If merged memo contains "... / 취약: 항목명 (90점)", extract the vulnerability segment first
  const parts = str
    .split(/\s*\/\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  const vulnPart = parts.find((p) => /^취약\s*[:：]/.test(p));
  let target = vulnPart || str;

  target = target
    .replace(/^취약\s*[:：]\s*/i, '')
    .replace(/\s*\(\s*\d{1,3}\s*점\s*\)\s*$/g, '')
    .trim();

  return target;
}

/**
 * 안내문 본문 내 변수({YYYY}, {MM}, {M}, {대상자수}, {전체대상수}, {완료자수}, {대상자명단_점수포함}, {성명}, {선생님성함}, {점수}, {현재상태}, {취약항목}, {확인필요내용}) 자동 치환
 * @param {string} template
 * @param {{
 *   month?: string,
 *   targetCount?: number,
 *   totalTargetCount?: number,
 *   completedCount?: number,
 *   targetListWithScore?: string,
 *   name?: string,
 *   score?: number | string | null,
 *   currentStatus?: string,
 *   vulnerabilities?: string,
 *   checkNeedText?: string,
 * }} vars
 * @returns {string}
 */
export function applyNoticeTemplateVariables(template, vars = {}) {
  const { yyyy, mm, m } = extractYearMonthParts(vars.month);
  const countStr =
    vars.targetCount !== undefined && vars.targetCount !== null
      ? String(vars.targetCount)
      : '0';
  const totalTargetStr =
    vars.totalTargetCount !== undefined && vars.totalTargetCount !== null
      ? String(vars.totalTargetCount)
      : '0';
  const completedStr =
    vars.completedCount !== undefined && vars.completedCount !== null
      ? String(vars.completedCount)
      : '0';
  const targetListWithScoreStr = String(vars.targetListWithScore || '').trim();
  const nameStr = String(vars.name || '').trim();
  const hasScore =
    vars.score !== undefined && vars.score !== null && String(vars.score).trim() !== '';
  const scoreStr = hasScore ? String(vars.score).replace(/점$/, '') : '미점검';
  const currentStatusStr =
    String(vars.currentStatus || '').trim() || (hasScore ? `${scoreStr}점` : '미점검');
  const vulnStr = String(vars.vulnerabilities || '').trim() || '취약 항목 확인 필요';
  const checkNeedStr = String(vars.checkNeedText || '').trim() || vulnStr;

  return String(template || '')
    .replace(/\{YYYY\}/g, yyyy)
    .replace(/\{MM\}/g, mm)
    .replace(/\{M\}/g, m)
    .replace(/\{대상자수\}/g, countStr)
    .replace(/\{전체대상수\}/g, totalTargetStr)
    .replace(/\{완료자수\}/g, completedStr)
    .replace(/\{대상자명단_점수포함\}/g, targetListWithScoreStr)
    .replace(/\{성명\}/g, nameStr)
    .replace(/\{선생님성함\}/g, nameStr)
    .replace(/\{점수\}/g, scoreStr)
    .replace(/\{현재상태\}/g, currentStatusStr)
    .replace(/\{취약항목\}/g, vulnStr)
    .replace(/\{확인필요내용\}/g, checkNeedStr);
}

export function extractNonCompliantNumericScore(t) {
  if (typeof t?.score === 'number' && Number.isFinite(t.score)) {
    return t.score;
  }
  if (typeof t?.score === 'string' && t.score.trim() !== '') {
    const scoreStrMatch = t.score.trim().match(/^(\d{1,3})(?:\.\d+)?\s*점?$/);
    if (scoreStrMatch) {
      const val = Number(scoreStrMatch[1]);
      if (Number.isFinite(val) && val >= 0 && val <= 100) {
        return val;
      }
    }
  }
  const memoScore = String(t?.memo || t?.vulnerabilities || '').match(/(\d{1,3})\s*점/);
  if (memoScore) {
    const val = Number(memoScore[1]);
    if (Number.isFinite(val) && val >= 0 && val < 100) {
      return val;
    }
  }
  return null;
}

/**
 * 점수 미달(점수 있음) 대상자를 앞쪽에, 미시행(점수 없음) 대상자를 뒤쪽에 안정 정렬합니다.
 * @template T
 * @param {T[]} nonCompliant
 * @returns {T[]}
 */
export function sortNonCompliantScoreFirst(nonCompliant = []) {
  const withScore = [];
  const withoutScore = [];
  for (const item of nonCompliant) {
    if (extractNonCompliantNumericScore(item) !== null) {
      withScore.push(item);
    } else {
      withoutScore.push(item);
    }
  }
  return [...withScore, ...withoutScore];
}

export function formatNonCompliantEntryWithScore(t) {
  const name = String(t?.name || '').trim();
  if (!name) return '';
  const score = extractNonCompliantNumericScore(t);
  if (score !== null) {
    return `${name}(${score}점)`;
  }
  return `${name}(미시행)`;
}

export function formatNonCompliantFlatNames(nonCompliant = []) {
  return sortNonCompliantScoreFirst(nonCompliant)
    .map(formatNonCompliantEntryWithScore)
    .filter(Boolean)
    .join(', ');
}

function formatNonCompliantList(nonCompliant) {
  const sorted = sortNonCompliantScoreFirst(nonCompliant);
  const hasAnyDept = sorted.some((t) => (t.department || '').trim() !== '');
  if (hasAnyDept) {
    const deptMap = new Map();
    sorted.forEach((t) => {
      const dept = (t.department || '').trim() || '교원';
      if (!deptMap.has(dept)) deptMap.set(dept, []);
      deptMap.get(dept).push(formatNonCompliantEntryWithScore(t));
    });
    return Array.from(deptMap.entries()).map(
      ([dept, names]) => `  · ${dept}: ${names.join(', ')}`
    );
  }
  return [`· ${formatNonCompliantFlatNames(sorted)}`];
}

/**
 * 월간 교사망 점수 미달·미점검 교원(status === '미이행' | '점수미달' 또는 붙여넣기 파싱 대상) 단계별 쿨메신저 공통 안내문 생성
 * @param {{
 *   month: string,
 *   teachers: Array<any>,
 *   appUrl?: string,
 *   stage?: 'first' | 'second' | 'final',
 *   deadlineText?: string,
 *   targetIds?: string[],
 *   customTargets?: Array<{ name: string, department?: string, score?: number | null, vulnerabilities?: string }> | null,
 * }} options
 * @returns {string}
 */
export function buildTeacherCoolMessengerNotice({
  month,
  teachers = [],
  appUrl = '',
  stage = 'first',
  deadlineText = '',
  targetIds = null,
  customTargets = null,
}) {
  const resolvedUrl = resolveAppUrl(appUrl);
  const hasCustomTargets = Array.isArray(customTargets);

  const idFilterSet =
    Array.isArray(targetIds) && targetIds.length > 0 ? new Set(targetIds) : null;

  const rawNonCompliant = hasCustomTargets
    ? customTargets
    : teachers.filter(
        (t) =>
          (t.status === '미이행' || t.status === '점수미달') &&
          (!idFilterSet || idFilterSet.has(t.id))
      );

  const nonCompliant = sortNonCompliantScoreFirst(rawNonCompliant);

  const completedCount = teachers.filter((t) => t.status === '이행완료').length;
  const excludedCount = teachers.filter((t) => t.status === '제외').length;
  const targetCount = Math.max(0, teachers.length - excludedCount);

  if (nonCompliant.length === 0) {
    const template = [
      `[보안ON] {YYYY}년 {MM}월 내PC지키미 보안점검 100점 달성 완료 안내`,
      '',
      `안녕하세요, 교육정보부 정보실무사입니다.`,
      `{YYYY}년 {MM}월 교사망 내PC지키미 보안점검 대상자 전원 보안점수 100점 달성이 완료되었습니다.`,
      !hasCustomTargets && targetCount > 0 ? `(100점 달성 ${completedCount}/${targetCount}명)` : '',
      '',
      '적극적으로 협조해 주셔서 감사합니다.',
    ]
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n')
      .trim();
    return applyNoticeTemplateVariables(template, { month, targetCount: 0 });
  }

  const groupedLines = formatNonCompliantList(nonCompliant);
  const flatTargetList = formatNonCompliantFlatNames(nonCompliant);
  const cleanDeadline = String(deadlineText || '').trim();
  const statusSummaryLine = hasCustomTargets && targetCount === 0
    ? `(현재 100점 미만·미점검 대상: 총 {대상자수}명)`
    : `(현재 100점 미만·미점검 {대상자수}명 / 대상 {전체대상수}명 중 100점 달성 {완료자수}명)`;

  let title = '';
  let openingLines = [];
  let listHeading = '';
  let listBodyLines = groupedLines;
  let actionLines = [];
  let closingLine = '';

  if (stage === 'final') {
    title = `[보안ON · 최종 마감 안내] {YYYY}년 {MM}월 내PC지키미 금일 100점 달성 당부`;
    openingLines = [
      `안녕하세요, 교육정보부 정보실무사입니다.`,
      `{YYYY}년 {MM}월 내PC지키미 보안점검 취합 마감이 임박하여 최종 안내드립니다.`,
      cleanDeadline
        ? `금일 취합 마감(${cleanDeadline}) 전까지 취약 항목을 조치하시어 반드시 보안점수 100점을 달성해 주시길 부탁드립니다.`
        : `금일 취합 마감 전까지 취약 항목을 조치하시어 반드시 보안점수 100점을 달성해 주시길 부탁드립니다.`,
      statusSummaryLine,
    ];
    listHeading = `■ 최종 확인 대상 — 100점 미만(점수 미달) · 미점검 ({대상자수}명)`;
    listBodyLines = [`  · {대상자명단_점수포함}`];
    actionLines = [
      `■ 100점 달성 조치 방법`,
      `1. 내PC지키미 실행 → 취약 항목 [조치] 클릭 → [보안 점검 시작] 한번 더 클릭 → 100점 확인`,
      `2. Windows·오피스 업데이트 적용 후에는 반드시 PC 재부팅 뒤 100점 여부를 다시 확인해 주세요.`,
    ];
    closingLine = `※ 직접 조치가 어려우신 경우 쌤PC( https://pc119.srider.kr )에 남겨주시면 원격 또는 방문 조치해 드리겠습니다.`;
  } else if (stage === 'second') {
    title = `[보안ON · 2차 독촉 안내] {YYYY}년 {MM}월 내PC지키미 100점 미만 취약 항목 조치 요청`;
    openingLines = [
      `안녕하세요, 교육정보부 정보실무사입니다.`,
      `바쁘신 중에 다시 안내드립니다. {YYYY}년 {MM}월 내PC지키미 보안점검 결과 현재 100점 미만(점수 미달) 또는 미점검 대상으로 확인되어 2차 안내드립니다.`,
      cleanDeadline
        ? `마감(${cleanDeadline}) 전까지 취약 항목을 조치하시어 보안점수 100점을 달성해 주시면 감사하겠습니다.`
        : `취약 항목을 조치하시어 보안점수 100점을 달성해 주시면 감사하겠습니다.`,
      statusSummaryLine,
    ];
    listHeading = `■ 100점 미만(점수 미달) · 미점검 대상 ({대상자수}명)`;
    listBodyLines = [`  · {대상자명단_점수포함}`];
    actionLines = [
      `■ 주요 감점 원인 및 조치 방법`,
      `1. 내PC지키미 실행 → 취약 항목 [조치] 클릭 → [보안 점검 시작] 한번 더 클릭 → 100점 확인`,
      `2. 주요 감점 원인: Windows·오피스 업데이트 미적용(업데이트 후 PC 재부팅 필요), 화면보호기 대기 시간 및 암호 설정 미적용 등`,
    ];
    closingLine = `※ 직접 조치가 어려우신 경우 쌤PC( https://pc119.srider.kr )에 남겨주시면 원격 또는 방문 조치해 드리겠습니다.`;
  } else {
    title = `[보안ON · 1차 정기 안내] {YYYY}년 {MM}월 내PC지키미 100점 달성 안내`;
    openingLines = [
      `안녕하세요, 교육정보부 정보실무사입니다.`,
      `현재 미점검 또는 100점 미만(점수 미달) 대상 선생님({대상자수}명)께 안내드립니다.`,
      '',
      `{YYYY}년 {MM}월 내PC지키미 보안점검은 100점 미만 시 점수 미달로 집계됩니다.`,
      cleanDeadline
        ? `점검 기한(${cleanDeadline}) 내에 취약 항목을 조치하시어 보안점수 100점을 달성해 주시기 바랍니다.`
        : `오늘 중 편하신 시간에 취약 항목을 조치하시어 보안점수 100점을 달성해 주시기 바랍니다.`,
    ];
    listHeading = `■ 확인 대상 ({대상자수}명)`;
    listBodyLines = [`· {대상자명단_점수포함}`];
    actionLines = [
      `■ 조치 방법`,
      `1. 내PC지키미 실행 → 취약 항목 [조치] 클릭 → [보안 점검 시작] 한번 더 클릭 → 100점 확인`,
    ];
    closingLine = `※ 직접 조치가 어려우신 경우 쌤PC( https://pc119.srider.kr )에 남겨주시면 원격 또는 방문 조치해 드리겠습니다.`;
  }

  const rawNotice = [
    title,
    '',
    ...openingLines,
    '',
    listHeading,
    ...listBodyLines,
    '',
    ...actionLines,
    '',
    closingLine,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')
    .trim();

  return applyNoticeTemplateVariables(rawNotice, {
    month,
    targetCount: nonCompliant.length,
    totalTargetCount: targetCount,
    completedCount,
    targetListWithScore: flatTargetList,
  });
}

/**
 * 개별 맞춤 쿨메신저 안내문 생성 (1명씩 개별 발송용)
 * @param {{
 *   month: string,
 *   stage?: 'first' | 'second' | 'final',
 *   deadlineText?: string,
 *   target: {
 *     name: string,
 *     status?: string,
 *     statusText?: string,
 *     category?: string,
 *     score?: number | null,
 *     vulnerabilities?: string,
 *   },
 *   appUrl?: string,
 * }} options
 * @returns {string}
 */
export function buildIndividualTeacherNotice({
  month,
  stage = 'first',
  deadlineText = '',
  target,
  appUrl = '',
}) {
  const cleanDeadline = String(deadlineText || '').trim();
  const resolvedUrl = resolveAppUrl(appUrl);
  const hasNumericScore = typeof target?.score === 'number' && Number.isFinite(target.score);
  const isUnderScore =
    hasNumericScore ||
    target?.category === 'score_low' ||
    target?.status === '점수미달' ||
    target?.statusText === '점수미달';

  const cleanedVuln = cleanVulnerabilityText(target?.vulnerabilities);
  const currentStatusText = hasNumericScore
    ? `${target.score}점`
    : isUnderScore
      ? '점수미달'
      : '미점검';
  const checkNeedText = isUnderScore
    ? cleanedVuln || '취약 항목 확인 필요'
    : '보안점검 미실시';

  const personalSummaryLine =
    stage === 'first'
      ? `{선생님성함} 선생님 (현재 {현재상태} / 확인 필요: {확인필요내용})`
      : hasNumericScore
        ? `{성명} 선생님 (현재 {점수}점 / 감점 사유: {확인필요내용})`
        : `{성명} 선생님 (현재 미점검 / 확인 필요: {확인필요내용})`;

  let title = '';
  let bodyLines = [];
  let closingLine = '';

  if (stage === 'final') {
    title = `[보안ON · 최종 마감 안내] {YYYY}년 {MM}월 내PC지키미 금일 100점 달성 당부`;
    bodyLines = [
      `안녕하세요, 교육정보부 정보실무사입니다.`,
      personalSummaryLine,
      '',
      `{YYYY}년 {MM}월 내PC지키미 보안점검 취합 마감이 임박하여 최종 안내드립니다.`,
      cleanDeadline
        ? `금일 취합 마감(${cleanDeadline}) 전까지 취약 항목을 조치하시어 반드시 보안점수 100점을 달성해 주시길 부탁드립니다.`
        : `금일 취합 마감 전까지 취약 항목을 조치하시어 반드시 보안점수 100점을 달성해 주시길 부탁드립니다.`,
      '',
      `■ 100점 달성 조치 방법`,
      `1. 내PC지키미 실행 → 취약 항목 [조치] 클릭 → [보안 점검 시작] 한번 더 클릭 → 100점 확인`,
      `2. Windows·오피스 업데이트 적용 후에는 반드시 PC 재부팅 뒤 100점 여부를 다시 확인해 주세요.`,
    ];
    closingLine = `※ 직접 조치가 어려우신 경우 쌤PC( https://pc119.srider.kr )에 남겨주시면 원격 또는 방문 조치해 드리겠습니다.`;
  } else if (stage === 'second') {
    title = `[보안ON · 2차 독촉 안내] {YYYY}년 {MM}월 내PC지키미 100점 미만 취약 항목 조치 요청`;
    bodyLines = [
      `안녕하세요, 교육정보부 정보실무사입니다.`,
      personalSummaryLine,
      '',
      `바쁘신 중에 다시 안내드립니다. {YYYY}년 {MM}월 내PC지키미 보안점검 결과 현재 100점 미만(점수 미달) 또는 미점검 대상으로 확인되어 2차 안내드립니다.`,
      cleanDeadline
        ? `마감(${cleanDeadline}) 전까지 취약 항목을 조치하시어 보안점수 100점을 달성해 주시면 감사하겠습니다.`
        : `취약 항목을 조치하시어 보안점수 100점을 달성해 주시면 감사하겠습니다.`,
      '',
      `■ 주요 감점 원인 및 조치 방법`,
      `1. 내PC지키미 실행 → 취약 항목 [조치] 클릭 → [보안 점검 시작] 한번 더 클릭 → 100점 확인`,
      `2. 주요 감점 원인: Windows·오피스 업데이트 미적용(업데이트 후 PC 재부팅 필요), 화면보호기 대기 시간 및 암호 설정 미적용 등`,
    ];
    closingLine = `※ 직접 조치가 어려우신 경우 쌤PC( https://pc119.srider.kr )에 남겨주시면 원격 또는 방문 조치해 드리겠습니다.`;
  } else {
    title = `[보안ON · 1차 정기 안내] {YYYY}년 {MM}월 내PC지키미 100점 달성 안내`;
    bodyLines = [
      `안녕하세요, 교육정보부 정보실무사입니다.`,
      personalSummaryLine,
      '',
      `{YYYY}년 {MM}월 내PC지키미 보안점검은 100점 미만 시 점수 미달로 집계됩니다.`,
      cleanDeadline
        ? `점검 기한(${cleanDeadline}) 내에 위 항목을 조치하시어 보안점수 100점을 달성해 주시기 바랍니다.`
        : `오늘 중 편하신 시간에 위 항목을 조치하시어 보안점수 100점을 달성해 주시기 바랍니다.`,
      '',
      `■ 조치 방법`,
      `1. 내PC지키미 실행 → 취약 항목 [조치] 클릭 → [보안 점검 시작] 한번 더 클릭 → 100점 확인`,
    ];
    closingLine = `※ 직접 조치가 어려우신 경우 쌤PC( https://pc119.srider.kr )에 남겨주시면 원격 또는 방문 조치해 드리겠습니다.`;
  }

  const rawNotice = [
    title,
    '',
    ...bodyLines,
    '',
    closingLine,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')
    .trim();

  return applyNoticeTemplateVariables(rawNotice, {
    month,
    targetCount: 1,
    name: target?.name || '',
    score: hasNumericScore ? target.score : null,
    currentStatus: currentStatusText,
    vulnerabilities: checkNeedText,
    checkNeedText,
  });
}

/**
 * 분기별 학생망 미완료 구역 및 담당 실무사별 잔여 대수 쿨메신저 재촉 문구 생성
 * @param {{ quarter: string, zones: Array<any>, appUrl?: string }} options
 * @returns {string}
 */
export function buildStudentCoolMessengerNotice({ quarter, zones = [], appUrl = '' }) {
  const quarterLabel = formatKoreanQuarter(quarter);
  const resolvedUrl = resolveAppUrl(appUrl);

  const totalPcs = zones.reduce((sum, z) => sum + (Number(z.totalCount) || 0), 0);
  const checkedPcs = zones.reduce((sum, z) => sum + (Number(z.checkedCount) || 0), 0);
  const remainingTotal = Math.max(0, totalPcs - checkedPcs);
  const progressPct = totalPcs > 0 ? Math.round((checkedPcs / totalPcs) * 100) : 0;

  const incompleteZones = zones
    .map((z) => ({
      ...z,
      remaining: Math.max(0, (Number(z.totalCount) || 0) - (Number(z.checkedCount) || 0)),
    }))
    .filter((z) => z.remaining > 0);

  if (incompleteZones.length === 0) {
    return [
      `[보안ON] ${quarterLabel} 학생망 보안점검 완료 보고`,
      '',
      `${quarterLabel} 학생망 전체 ${zones.length}개 구역 (${totalPcs}대) 점검이 100% 완료되었습니다.`,
      '수고 많으셨습니다!',
      resolvedUrl ? `\n▶ 보안ON 바로가기: ${resolvedUrl}` : '',
    ]
      .join('\n')
      .trim();
  }

  // 담당 실무사별 잔여 대수 집계
  const assigneeMap = new Map();
  incompleteZones.forEach((z) => {
    const staff = z.assignee || '미배정';
    if (!assigneeMap.has(staff)) {
      assigneeMap.set(staff, { remaining: 0, zoneNames: [] });
    }
    const entry = assigneeMap.get(staff);
    entry.remaining += z.remaining;
    entry.zoneNames.push(`${z.name}(${z.remaining}대)`);
  });

  const staffLines = Array.from(assigneeMap.entries()).map(
    ([staff, info]) => `  · ${staff}: 잔여 ${info.remaining}대 — ${info.zoneNames.join(', ')}`
  );

  const zoneLines = incompleteZones.map(
    (z) =>
      `  · ${z.name}${z.building ? ` (${z.building})` : ''}: ${z.checkedCount}/${z.totalCount}대 완료 (잔여 ${z.remaining}대 · 담당: ${z.assignee || '미배정'})`
  );

  const lines = [
    `[보안ON] ${quarterLabel} 학생망 보안점검 진행 현황 및 마무리 협조`,
    '',
    `■ 전체 진행률: ${progressPct}% (${checkedPcs} / ${totalPcs}대 완료 · 잔여 ${remainingTotal}대)`,
    '',
    `■ 담당 실무사별 잔여 대수`,
    ...staffLines,
    '',
    `■ 미완료 구역 상세 (${incompleteZones.length}곳)`,
    ...zoneLines,
    '',
    `분기 마감 전 잔여 구역 점검 완료 후 보안ON에 결과를 반영해 주세요.`,
    resolvedUrl ? `▶ 보안ON 바로가기: ${resolvedUrl}` : '',
  ];

  return lines.join('\n').trim();
}

/**
 * 쌤PC(pc119.srider.kr) 보안점검 100점 미달 원격/방문 조치 접수 URL 생성
 * @param {{ name?: string, department?: string, ipAddress?: string, pcInfo?: string, memo?: string }} teacher
 * @returns {string}
 */
export function buildSsamPcUrl(teacher = {}) {
  const name = String(teacher.name || '').trim();
  const dept = String(teacher.department || '').trim();
  const pcInfo = String(teacher.pcInfo || teacher.ipAddress || '').trim();
  const memo = String(teacher.memo || '').trim();
  const title = name
    ? `${name} 선생님 내PC지키미 100점 미달 조치 요청`
    : '내PC지키미 100점 미달 조치 요청';

  const params = new URLSearchParams();
  params.set('requester', name);
  params.set('dept', dept);
  params.set('category', '보안점검');
  params.set('title', title);
  if (pcInfo) {
    params.set('pcInfo', pcInfo);
  }
  if (memo) {
    params.set('memo', memo);
  }
  return `https://pc119.srider.kr/?${params.toString()}`;
}

/**
 * 분기별 학생망 특정 담당 실무사용 미완료 구역 쿨메신저 재촉 문구 생성
 * @param {{ quarter: string, staffName: string, zones: Array<any> }} options
 * @returns {{ text: string, incompleteCount: number, remainingPcs: number, completedPcs: number, totalPcs: number }}
 */
export function buildStaffStudentNotice({ quarter, staffName, zones = [] }) {
  const normalizedStaff = String(staffName || '').trim();
  const staffZones = zones.filter(
    (z) => ((z.assignee || '미배정').trim() === normalizedStaff)
  );

  let totalPcs = 0;
  let completedPcs = 0;
  const incompleteZones = [];

  staffZones.forEach((z) => {
    const total = Math.max(0, Number(z.totalCount) || 0);
    const rawCompleted = Number(z.completedCount ?? z.checkedCount);
    const completed = Math.max(
      0,
      Math.min(
        total,
        Number.isFinite(rawCompleted)
          ? Math.round(rawCompleted)
          : z.status === '완료'
            ? total
            : 0
      )
    );
    const remaining = Math.max(0, total - completed);
    totalPcs += total;
    completedPcs += completed;

    const isCompleted = total > 0 ? completed >= total && z.status === '완료' : z.status === '완료';
    if (!isCompleted || remaining > 0) {
      incompleteZones.push({
        name: String(z.name || '').trim() || '미지정 구역',
        completed,
        total,
        remaining,
      });
    }
  });

  const remainingPcs = Math.max(0, totalPcs - completedPcs);
  const quarterLabel = formatKoreanQuarter(quarter);

  const zoneLines = incompleteZones.map(
    (z) => `- ${z.name}: ${z.completed}/${z.total}대 (잔여 ${z.remaining}대)`
  );

  const text = [
    `[보안ON · 학생망 보안점검 안내] ${normalizedStaff} 선생님 안녕하세요, 교육정보부입니다.`,
    `${quarterLabel} 실습실·학생망 PC 보안점검 잔여 구역 안내드립니다. (현재 ${completedPcs}/${totalPcs}대 완료)`,
    '',
    `■ 미완료 담당 구역 (${incompleteZones.length}곳 / 잔여 ${remainingPcs}대)`,
    ...zoneLines,
    '',
    `점검 완료 후 보안ON 학생망 탭에서 완료 대수를 입력해 주시기 바랍니다. 감사합니다.`,
  ]
    .join('\n')
    .trim();

  return {
    text,
    incompleteCount: incompleteZones.length,
    remainingPcs,
    completedPcs,
    totalPcs,
  };
}

