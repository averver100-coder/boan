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
 * 월간 교사망 점수 미달·미점검 교원(status === '미이행') 단계별 쿨메신저 안내문 생성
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
      `[보안ON] ${monthLabel} 내PC지키미 보안점검 100점 달성 완료 안내`,
      '',
      `안녕하세요, 교육정보부 정보실무사입니다.`,
      `${monthLabel} 교사망 내PC지키미 보안점검 대상자(${targetCount}명) 전원 보안점수 100점 달성이 완료되었습니다.`,
      `(100점 달성 ${completedCount}/${targetCount}명)`,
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
  let listHeading = '';
  let actionLines = [];
  let closingLine = '';

  if (stage === 'final') {
    title = `[보안ON · 최종 마감 안내] ${monthLabel} 내PC지키미 금일 100점 달성 당부`;
    openingLines = [
      `안녕하세요, 교육정보부 정보실무사입니다.`,
      `${monthLabel} 내PC지키미 보안점검 취합 마감이 임박하여 최종 안내드립니다.`,
      cleanDeadline
        ? `금일 취합 마감(${cleanDeadline}) 전까지 취약 항목을 조치하시어 반드시 보안점수 100점을 달성해 주시길 부탁드립니다.`
        : `금일 취합 마감 전까지 취약 항목을 조치하시어 반드시 보안점수 100점을 달성해 주시길 부탁드립니다.`,
      `(현재 100점 미만·미점검 ${nonCompliant.length}명 / 대상 ${targetCount}명 중 100점 달성 ${completedCount}명)`,
    ];
    listHeading = `■ 최종 확인 대상 — 100점 미만(점수 미달) · 미점검 (${nonCompliant.length}명)`;
    actionLines = [
      `■ 100점 달성 조치 방법`,
      `  1. 내PC지키미 실행 → 취약 항목 [조치] 클릭 → 재점검 후 100점 확인`,
      `  2. Windows·오피스 업데이트 적용 후에는 반드시 PC 재부팅 뒤 100점 여부를 다시 확인해 주세요.`,
      `  3. 100점 달성 후 쿨메신저로 회신해 주시면 즉시 완료 처리하겠습니다.`,
    ];
    closingLine = `직접 조치가 어렵거나 PC 오류가 발생하는 경우, 금일 중 지체 없이 쌤PC(pc119.srider.kr)로 요청해 주시면 빠르게 지원해 드리겠습니다.`;
  } else if (stage === 'second') {
    title = `[보안ON · 2차 독촉 안내] ${monthLabel} 내PC지키미 100점 미만 취약 항목 조치 요청`;
    openingLines = [
      `안녕하세요, 교육정보부 정보실무사입니다.`,
      `바쁘신 중에 다시 안내드립니다. ${monthLabel} 내PC지키미 보안점검 결과 현재 100점 미만(점수 미달) 또는 미점검 대상으로 확인되어 2차 안내드립니다.`,
      cleanDeadline
        ? `마감(${cleanDeadline}) 전까지 취약 항목을 조치하시어 보안점수 100점을 달성해 주시면 감사하겠습니다.`
        : `취약 항목을 조치하시어 보안점수 100점을 달성해 주시면 감사하겠습니다.`,
      `(현재 100점 미만·미점검 ${nonCompliant.length}명 / 대상 ${targetCount}명 중 100점 달성 ${completedCount}명)`,
    ];
    listHeading = `■ 100점 미만(점수 미달) · 미점검 대상 (${nonCompliant.length}명)`;
    actionLines = [
      `■ 주요 감점 원인 및 조치 방법`,
      `  1. 내PC지키미 실행 → 취약 항목 [조치] 클릭 → 100점 확인`,
      `  2. 주요 감점 원인: Windows·오피스 업데이트 미적용(업데이트 후 PC 재부팅 필요), 화면보호기 대기 시간 및 암호 설정 미적용 등`,
      `  3. 100점 달성 후 쿨메신저로 회신해 주시면 확인 후 완료 처리하겠습니다. (출장·병가 등 제외 사유 시에도 회신 부탁드립니다)`,
    ];
    closingLine = `직접 조치가 어렵거나 업데이트 오류가 반복되는 경우 쌤PC(pc119.srider.kr)로 요청해 주시면 신속히 지원해 드리겠습니다.`;
  } else {
    title = `[보안ON · 1차 정기 안내] ${monthLabel} 내PC지키미 보안점검 100점 달성 안내`;
    openingLines = [
      `안녕하세요, 교육정보부 정보실무사입니다.`,
      `매월 실시하는 ${monthLabel} '내PC지키미' 정기 보안점검 안내드립니다.`,
      `보안점수가 100점 미만인 경우 점수 미달로 집계되오니, 점검 후 취약 항목을 조치하여 반드시 100점을 달성해 주시기 바랍니다.`,
      cleanDeadline
        ? `점검 기한(${cleanDeadline}) 내에 업무용 PC 보안점수 100점 달성을 완료해 주시면 감사하겠습니다.`
        : `현재 100점 미만(점수 미달) 또는 미점검으로 확인된 선생님께서는 편하신 시간에 조치해 주시기 바랍니다.`,
      `(현재 100점 미만·미점검 ${nonCompliant.length}명 / 대상 ${targetCount}명 중 100점 달성 ${completedCount}명)`,
    ];
    listHeading = `■ 100점 미만(점수 미달) · 미점검 대상 (${nonCompliant.length}명)`;
    actionLines = [
      `■ 보안점검 100점 달성 방법`,
      `  1. 내PC지키미 실행 → 취약 항목 [조치] 클릭 → 100점 확인`,
      `  2. 100점 달성 후 쿨메신저로 회신해 주시면 확인 후 완료 처리하겠습니다.`,
    ];
    closingLine = `직접 조치가 어렵거나 점검 중 오류가 발생하면 언제든 쌤PC(pc119.srider.kr)로 요청해 주시면 지원해 드리겠습니다.`;
  }

  const lines = [
    title,
    '',
    ...openingLines,
    '',
    listHeading,
    ...groupedLines,
    '',
    ...actionLines,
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
