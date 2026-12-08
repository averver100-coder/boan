/**
 * 보안ON — 쿨메신저 안내문 및 단계별 독촉 문구 생성 유틸리티
 */

export const REMIND_STAGE_OPTIONS = [
  {
    id: 'first',
    label: '1차 정기 안내',
    shortLabel: '1차 정기',
    description: '정기 점검 시작 및 미이행 대상 1차 안내',
  },
  {
    id: 'second',
    label: '2차 미이행 재안내',
    shortLabel: '2차 재안내',
    description: '미이행 교원 대상 빠른 조치 협조 요청',
  },
  {
    id: 'final',
    label: '최종 마감 임박 안내',
    shortLabel: '최종 마감',
    description: '교육청 보고·마감 임박에 따른 당일 완료 요청',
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

function formatKoreanMonth(month) {
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return month || '이번 달';
  const [year, mm] = month.split('-');
  return `${year}년 ${Number(mm)}월`;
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

function formatNonCompliantList(nonCompliant) {
  const hasAnyDept = nonCompliant.some((t) => (t.department || '').trim() !== '');
  if (hasAnyDept) {
    const deptMap = new Map();
    nonCompliant.forEach((t) => {
      const dept = (t.department || '').trim() || '교원';
      if (!deptMap.has(dept)) deptMap.set(dept, []);
      deptMap.get(dept).push(t.name);
    });
    return Array.from(deptMap.entries()).map(
      ([dept, names]) => `  · ${dept}: ${names.join(', ')}`
    );
  }
  return [`  · ${nonCompliant.map((t) => t.name).join(', ')}`];
}

/**
 * 월간 교사망 미이행 교원(status === '미이행') 단계별 쿨메신저 독촉 안내문 생성
 * @param {{
 *   month: string,
 *   teachers: Array<any>,
 *   appUrl?: string,
 *   stage?: 'first' | 'second' | 'final',
 *   deadlineText?: string,
 *   targetIds?: string[],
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
}) {
  const monthLabel = formatKoreanMonth(month);
  const resolvedUrl = resolveAppUrl(appUrl);

  const idFilterSet =
    Array.isArray(targetIds) && targetIds.length > 0 ? new Set(targetIds) : null;

  const nonCompliant = teachers.filter(
    (t) => t.status === '미이행' && (!idFilterSet || idFilterSet.has(t.id))
  );
  const completedCount = teachers.filter((t) => t.status === '이행완료').length;
  const excludedCount = teachers.filter((t) => t.status === '제외').length;
  const targetCount = Math.max(0, teachers.length - excludedCount);

  if (nonCompliant.length === 0) {
    return [
      `[보안ON] ${monthLabel} 내PC지키미 보안점검 완료 안내`,
      '',
      `안녕하세요, 정보실무사입니다.`,
      `${monthLabel} 교사망 내PC지키미 점검 대상자(${targetCount}명) 중 미이행 교원이 없습니다.`,
      `(이행완료 ${completedCount}/${targetCount}명)`,
      '',
      '적극적으로 협조해 주셔서 감사합니다.',
    ]
      .filter((line) => line !== undefined)
      .join('\n')
      .trim();
  }

  const groupedLines = formatNonCompliantList(nonCompliant);
  const cleanDeadline = String(deadlineText || '').trim();

  let title = '';
  let openingLines = [];
  let closingLine = '';

  if (stage === 'final') {
    title = `[보안ON · 최종 마감] ${monthLabel} 내PC지키미 미이행 당일 완료 요청`;
    openingLines = [
      `안녕하세요, 정보실무사입니다.`,
      `${monthLabel} 내PC지키미 보안점검 마감 시한이 임박하여 최종 안내드립니다.`,
      cleanDeadline
        ? `교육청 점검 보고 마감을 위해 오늘(${cleanDeadline})까지 반드시 조치 완료 부탁드립니다.`
        : `점검 결과 취합 마감을 위해 가급적 오늘 중으로 반드시 조치 완료 부탁드립니다.`,
      `(현재 미이행 ${nonCompliant.length}명 / 대상 ${targetCount}명 중 이행완료 ${completedCount}명)`,
    ];
    closingLine = `PC 오류나 조치 어려움이 있으시면 즉시 정보실무사에게 연락해 주시면 바로 지원해 드리겠습니다.`;
  } else if (stage === 'second') {
    title = `[보안ON · 2차 재안내] ${monthLabel} 내PC지키미 미이행 조치 협조 요청`;
    openingLines = [
      `안녕하세요, 정보실무사입니다.`,
      `바쁘신 중에 다시 안내드립니다. ${monthLabel} 내PC지키미 보안점검 미이행 확인되어 2차 재안내드립니다.`,
      cleanDeadline
        ? `마감(${cleanDeadline}) 전까지 업무용 PC 점검을 완료해 주시면 감사하겠습니다.`
        : `점검 완료 후 쿨메신저 회신 또는 정보실무사에게 알려주시면 확인 후 반영하겠습니다.`,
      `(현재 미이행 ${nonCompliant.length}명 / 대상 ${targetCount}명 중 이행완료 ${completedCount}명)`,
    ];
    closingLine = `이미 조치하셨거나 출장·병가 등으로 제외가 필요한 경우 회신 또는 연락 부탁드립니다.`;
  } else {
    title = `[보안ON · 1차 안내] ${monthLabel} 내PC지키미 보안점검 이행 안내`;
    openingLines = [
      `안녕하세요, 정보실무사입니다.`,
      `매월 실시하는 ${monthLabel} '내PC지키미' 보안점검 이행 안내드립니다.`,
      cleanDeadline
        ? `점검 기한(${cleanDeadline}) 내에 업무용 PC 보안점검을 진행해 주시기 바랍니다.`
        : `현재 미이행으로 확인된 교원분들께서는 편하신 시간에 점검을 진행해 주시기 바랍니다.`,
      `(현재 미이행 ${nonCompliant.length}명 / 대상 ${targetCount}명 중 이행완료 ${completedCount}명)`,
    ];
    closingLine = `점검 중 오류가 발생하거나 도움이 필요하시면 언제든 정보실무사에게 연락 부탁드립니다.`;
  }

  const lines = [
    title,
    '',
    ...openingLines,
    '',
    `■ 미이행 교원 명단 (${nonCompliant.length}명)`,
    ...groupedLines,
    '',
    `■ 조치 및 확인 방법`,
    `  1. 바탕화면 [내PC지키미] 실행 → [전체점검] 클릭 후 취약 항목 조치`,
    `  2. 점검 완료 후 쿨메신저로 회신해 주시면 확인 후 이행완료 처리하겠습니다.`,
    resolvedUrl ? `\n▶ 보안ON 현황 확인: ${resolvedUrl}` : '',
    '',
    closingLine,
  ];

  return lines
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')
    .trim();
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
