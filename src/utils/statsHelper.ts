import type {
  StudentZoneRecord,
  TeacherRecord,
} from '../types/boan';

export interface TeacherMonthlyStatRow {
  month: string;
  total: number;
  excluded: number;
  target: number;
  completed: number;
  pending: number;
  incomplete: number;
  completionRate: number;
}

export interface ExclusionReasonBucket {
  key: string;
  label: string;
  count: number;
  pct: number;
  names: string[];
}

export interface RemindDistributionBucket {
  key: 'unreminded' | 'first' | 'second' | 'final';
  label: string;
  description: string;
  totalCount: number;
  nonCompliantCount: number;
  nonCompliantNames: string[];
}

export interface StudentStaffStatRow {
  staffName: string;
  zoneCount: number;
  completedZoneCount: number;
  totalPcs: number;
  checkedPcs: number;
  remainingPcs: number;
  completionRate: number;
}

export interface StudentQuarterlyStatRow {
  quarter: string;
  zoneCount: number;
  completedZoneCount: number;
  totalPcs: number;
  checkedPcs: number;
  remainingPcs: number;
  completionRate: number;
}

export function calcPct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}

export function formatKoreanMonthLabel(month: string): string {
  const m = String(month || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return month || '기준 월';
  return `${m[1]}년 ${Number(m[2])}월`;
}

export function formatKoreanQuarterLabel(quarter: string): string {
  const m = String(quarter || '').match(/^(\d{4})-([1-4])Q$/);
  if (!m) return quarter || '기준 분기';
  return `${m[1]}년 ${m[2]}분기`;
}

export function summarizeTeachers(teachers: TeacherRecord[]) {
  const total = teachers.length;
  const completed = teachers.filter((t) => t.status === '이행완료').length;
  const pending = teachers.filter((t) => t.status === '확인요청').length;
  const underScore = teachers.filter((t) => t.status === '점수미달').length;
  const incomplete = teachers.filter(
    (t) => t.status === '미이행' || t.status === '점수미달'
  ).length;
  const excluded = teachers.filter((t) => t.status === '제외').length;
  const target = Math.max(0, total - excluded);

  return {
    total,
    target,
    completed,
    pending,
    underScore,
    incomplete,
    excluded,
    completedPct: calcPct(completed, target),
    pendingPct: calcPct(pending, target),
    incompletePct: calcPct(incomplete, target),
    excludedPct: calcPct(excluded, total),
  };
}

export function buildTeacherRemindBuckets(
  teachers: TeacherRecord[]
): RemindDistributionBucket[] {
  const activeTargets = teachers.filter((t) => t.status !== '제외');
  const buckets: Record<
    RemindDistributionBucket['key'],
    RemindDistributionBucket
  > = {
    unreminded: {
      key: 'unreminded',
      label: '미발송 (0회)',
      description: '아직 독촉 안내를 보내지 않은 인원',
      totalCount: 0,
      nonCompliantCount: 0,
      nonCompliantNames: [],
    },
    first: {
      key: 'first',
      label: '1차 발송',
      description: '1차 정기 안내 발송 완료',
      totalCount: 0,
      nonCompliantCount: 0,
      nonCompliantNames: [],
    },
    second: {
      key: 'second',
      label: '2차 독촉',
      description: '2차 미이행 재안내 발송',
      totalCount: 0,
      nonCompliantCount: 0,
      nonCompliantNames: [],
    },
    final: {
      key: 'final',
      label: '최종 안내 (3차+)',
      description: '3회 이상 독촉 또는 최종 마감 안내 발송',
      totalCount: 0,
      nonCompliantCount: 0,
      nonCompliantNames: [],
    },
  };

  activeTargets.forEach((t) => {
    const count = Math.max(0, Number(t.remindCount) || 0);
    let key: RemindDistributionBucket['key'] = 'unreminded';
    if (count === 0) {
      key = 'unreminded';
    } else if (t.lastRemindStage === 'final' || count >= 3) {
      key = 'final';
    } else if (t.lastRemindStage === 'second' || count === 2) {
      key = 'second';
    } else {
      key = 'first';
    }

    buckets[key].totalCount += 1;
    if (t.status === '미이행' || t.status === '점수미달') {
      buckets[key].nonCompliantCount += 1;
      buckets[key].nonCompliantNames.push(t.name);
    }
  });

  return [buckets.unreminded, buckets.first, buckets.second, buckets.final];
}

const EXCLUSION_RULES: Array<{ key: string; label: string; keywords: string[] }> = [
  {
    key: 'public',
    label: '공용 · 시설PC',
    keywords: [
      '공용',
      '시설',
      '성적처리',
      '이사장',
      '문서',
      '회의실',
      '방송',
      '프린터',
      '복합기',
      '키오스크',
      '행정',
      '당직',
      '경비',
      '서버',
      '교무실 공용',
    ],
  },
  {
    key: 'sick',
    label: '병가',
    keywords: ['병가', '입원', '치료', '병휴'],
  },
  {
    key: 'annual',
    label: '연가 · 휴가',
    keywords: ['연가', '휴가', '반가', '특별휴가', '출산', '경조'],
  },
  {
    key: 'trip',
    label: '출장 · 연수',
    keywords: ['출장', '연수', '파견', '교육청'],
  },
  {
    key: 'leave',
    label: '휴직',
    keywords: ['휴직', '육아', '질병휴직'],
  },
  {
    key: 'transfer',
    label: '전출 · 퇴직',
    keywords: ['전출', '퇴직', '면직', '계약만료', '퇴사'],
  },
];

export function buildExclusionReasonStats(
  teachers: TeacherRecord[]
): ExclusionReasonBucket[] {
  const excluded = teachers.filter((t) => t.status === '제외');
  if (excluded.length === 0) return [];

  const map = new Map<string, { label: string; names: string[] }>();

  excluded.forEach((t) => {
    const combined = `${t.memo || ''} ${t.name || ''} ${t.department || ''}`.trim();
    const matchedRule = EXCLUSION_RULES.find((rule) =>
      rule.keywords.some((kw) => combined.includes(kw))
    );
    const key = matchedRule ? matchedRule.key : t.memo?.trim() ? 'other' : 'unspecified';
    const label = matchedRule
      ? matchedRule.label
      : t.memo?.trim()
        ? '기타 사유'
        : '사유 미입력';

    const entry = map.get(key) || { label, names: [] };
    entry.names.push(t.memo?.trim() ? `${t.name}(${t.memo.trim()})` : t.name);
    map.set(key, entry);
  });

  return Array.from(map.entries())
    .map(([key, entry]) => ({
      key,
      label: entry.label,
      count: entry.names.length,
      pct: calcPct(entry.names.length, excluded.length),
      names: entry.names,
    }))
    .sort((a, b) => b.count - a.count);
}

export function buildTeacherMonthlyTrend(
  allTeachers: TeacherRecord[],
  currentMonth: string,
  currentMonthTeachers: TeacherRecord[]
): TeacherMonthlyStatRow[] {
  const monthMap = new Map<string, TeacherRecord[]>();

  allTeachers.forEach((t) => {
    const m = (t.month || '').trim();
    if (!m) return;
    const list = monthMap.get(m) || [];
    list.push(t);
    monthMap.set(m, list);
  });

  // Always ensure current selectedMonth reflects the live state
  if (currentMonth && currentMonthTeachers.length > 0) {
    monthMap.set(currentMonth, currentMonthTeachers);
  } else if (currentMonth && !monthMap.has(currentMonth)) {
    monthMap.set(currentMonth, []);
  }

  return Array.from(monthMap.entries())
    .map(([month, rows]) => {
      const s = summarizeTeachers(rows);
      return {
        month,
        total: s.total,
        excluded: s.excluded,
        target: s.target,
        completed: s.completed,
        pending: s.pending,
        incomplete: s.incomplete,
        completionRate: s.completedPct,
      };
    })
    .sort((a, b) => b.month.localeCompare(a.month));
}

export function summarizeStudentZones(zones: StudentZoneRecord[]) {
  const totalZones = zones.length;
  const completedZones = zones.filter(
    (z) => z.totalCount > 0 && z.checkedCount >= z.totalCount
  ).length;
  const inProgressZones = zones.filter(
    (z) => z.checkedCount > 0 && z.checkedCount < z.totalCount
  ).length;
  const uncheckedZones = zones.filter(
    (z) => z.totalCount > 0 && z.checkedCount <= 0
  ).length;

  const totalPcs = zones.reduce((sum, z) => sum + (Number(z.totalCount) || 0), 0);
  const checkedPcs = zones.reduce(
    (sum, z) =>
      sum + Math.min(Number(z.totalCount) || 0, Math.max(0, Number(z.checkedCount) || 0)),
    0
  );
  const remainingPcs = Math.max(0, totalPcs - checkedPcs);

  return {
    totalZones,
    completedZones,
    inProgressZones,
    uncheckedZones,
    incompleteZonesCount: Math.max(0, totalZones - completedZones),
    totalPcs,
    checkedPcs,
    remainingPcs,
    completionRate: calcPct(checkedPcs, totalPcs),
    zoneCompletionRate: calcPct(completedZones, totalZones),
  };
}

export function buildStudentStaffStats(
  zones: StudentZoneRecord[]
): StudentStaffStatRow[] {
  const map = new Map<string, StudentStaffStatRow>();

  zones.forEach((z) => {
    const staffName = (z.assignee || '미배정').trim();
    const entry = map.get(staffName) || {
      staffName,
      zoneCount: 0,
      completedZoneCount: 0,
      totalPcs: 0,
      checkedPcs: 0,
      remainingPcs: 0,
      completionRate: 0,
    };

    const total = Math.max(0, Number(z.totalCount) || 0);
    const checked = Math.max(0, Math.min(total, Number(z.checkedCount) || 0));
    entry.zoneCount += 1;
    if (total > 0 && checked >= total) {
      entry.completedZoneCount += 1;
    }
    entry.totalPcs += total;
    entry.checkedPcs += checked;
    entry.remainingPcs += Math.max(0, total - checked);
    map.set(staffName, entry);
  });

  return Array.from(map.values())
    .map((item) => ({
      ...item,
      completionRate: calcPct(item.checkedPcs, item.totalPcs),
    }))
    .sort((a, b) => {
      if (b.remainingPcs !== a.remainingPcs) return b.remainingPcs - a.remainingPcs;
      return a.staffName.localeCompare(b.staffName, 'ko');
    });
}

export function buildStudentQuarterlyTrend(
  allZones: StudentZoneRecord[],
  currentQuarter: string,
  currentQuarterZones: StudentZoneRecord[]
): StudentQuarterlyStatRow[] {
  const quarterMap = new Map<string, StudentZoneRecord[]>();

  allZones.forEach((z) => {
    const q = (z.quarter || '').trim();
    if (!q) return;
    const list = quarterMap.get(q) || [];
    list.push(z);
    quarterMap.set(q, list);
  });

  if (currentQuarter && currentQuarterZones.length > 0) {
    quarterMap.set(currentQuarter, currentQuarterZones);
  } else if (currentQuarter && !quarterMap.has(currentQuarter)) {
    quarterMap.set(currentQuarter, []);
  }

  return Array.from(quarterMap.entries())
    .map(([quarter, rows]) => {
      const s = summarizeStudentZones(rows);
      return {
        quarter,
        zoneCount: s.totalZones,
        completedZoneCount: s.completedZones,
        totalPcs: s.totalPcs,
        checkedPcs: s.checkedPcs,
        remainingPcs: s.remainingPcs,
        completionRate: s.completionRate,
      };
    })
    .sort((a, b) => b.quarter.localeCompare(a.quarter));
}

export type HabitualFilterKey = 'ge2' | 'ge3' | 'rate50' | 'all';

export interface TeacherMonthHistoryEntry {
  month: string;
  status: TeacherRecord['status'];
  memo: string;
  remindCount: number;
  updatedAt: string;
}

export interface HabitualNonCompliantTeacherRow {
  key: string;
  name: string;
  ipAddress: string;
  department: string;
  targetMonthsCount: number;
  excludedMonthsCount: number;
  totalMonthsCount: number;
  nonCompliantCount: number;
  nonCompliantRate: number;
  nonCompliantMonths: string[];
  latestNonCompliantMonth: string;
  latestMemo: string;
  latestStatus: TeacherRecord['status'];
  latestMonth: string;
  monthlyHistory: TeacherMonthHistoryEntry[];
}

export interface MonthlyNonCompliantTrendPoint {
  month: string;
  target: number;
  incomplete: number;
  incompleteRate: number;
  deltaFromPrev: number | null;
}

export interface HabitualNonComplianceSummary {
  availableMonths: string[];
  monthCount: number;
  totalTrackedTeachers: number;
  anyNonCompliantCount: number;
  ge2Count: number;
  ge3Count: number;
  rate50Count: number;
  teachers: HabitualNonCompliantTeacherRow[];
  monthlyNonCompliantTrend: MonthlyNonCompliantTrendPoint[];
}

const STATUS_SEVERITY_FOR_DEDUP: Record<TeacherRecord['status'], number> = {
  점수미달: 5,
  미이행: 4,
  확인요청: 3,
  이행완료: 2,
  제외: 1,
};

export function getHabitualFilterLabel(filter: HabitualFilterKey): string {
  switch (filter) {
    case 'ge2':
      return '2회 이상 미이행';
    case 'ge3':
      return '3회 이상 미이행';
    case 'rate50':
      return '미이행률 50% 이상';
    case 'all':
      return '전체 보기 (1회 이상)';
  }
}

export function buildHabitualNonCompliantStats(
  allTeachers: TeacherRecord[],
  currentMonth: string,
  currentMonthTeachers: TeacherRecord[]
): HabitualNonComplianceSummary {
  const monthRowsMap = new Map<string, TeacherRecord[]>();

  allTeachers.forEach((t) => {
    const m = (t.month || '').trim();
    if (!m) return;
    const list = monthRowsMap.get(m) || [];
    list.push(t);
    monthRowsMap.set(m, list);
  });

  // Always reflect live state for the currently selected month
  if (currentMonth && currentMonthTeachers.length > 0) {
    monthRowsMap.set(currentMonth, currentMonthTeachers);
  } else if (currentMonth && !monthRowsMap.has(currentMonth)) {
    monthRowsMap.set(currentMonth, []);
  }

  const availableMonths = Array.from(monthRowsMap.keys()).sort((a, b) =>
    a.localeCompare(b)
  );

  // Build chronological monthly non-compliant trend
  const monthlyNonCompliantTrend: MonthlyNonCompliantTrendPoint[] = [];
  let prevIncomplete: number | null = null;
  availableMonths.forEach((m) => {
    const rows = monthRowsMap.get(m) || [];
    const s = summarizeTeachers(rows);
    monthlyNonCompliantTrend.push({
      month: m,
      target: s.target,
      incomplete: s.incomplete,
      incompleteRate: calcPct(s.incomplete, s.target),
      deltaFromPrev: prevIncomplete === null ? null : s.incomplete - prevIncomplete,
    });
    prevIncomplete = s.incomplete;
  });

  // Aggregate per teacher (teacherName + pcInfo/ipAddress key)
  interface Accumulator {
    key: string;
    name: string;
    ipAddress: string;
    department: string;
    monthMap: Map<string, TeacherMonthHistoryEntry>;
  }

  const teacherMap = new Map<string, Accumulator>();

  availableMonths.forEach((m) => {
    const rows = monthRowsMap.get(m) || [];
    rows.forEach((t) => {
      const name = (t.name || '').trim();
      const ip = (t.ipAddress || t.pcInfo || '').trim();
      if (!name && !ip) return;

      const key = `${name.toLowerCase()}::${ip.toLowerCase()}`;
      let acc = teacherMap.get(key);
      if (!acc) {
        acc = {
          key,
          name: name || ip,
          ipAddress: ip,
          department: (t.department || '').trim(),
          monthMap: new Map(),
        };
        teacherMap.set(key, acc);
      } else {
        if (!acc.department && t.department) {
          acc.department = t.department.trim();
        }
        if (!acc.ipAddress && ip) {
          acc.ipAddress = ip;
        }
      }

      const incoming: TeacherMonthHistoryEntry = {
        month: m,
        status: t.status,
        memo: (t.memo || '').trim(),
        remindCount: Math.max(0, Number(t.remindCount) || 0),
        updatedAt: (t.updatedAt || '').trim(),
      };

      const existing = acc.monthMap.get(m);
      if (
        !existing ||
        STATUS_SEVERITY_FOR_DEDUP[incoming.status] >
          STATUS_SEVERITY_FOR_DEDUP[existing.status]
      ) {
        acc.monthMap.set(m, incoming);
      } else if (existing && !existing.memo && incoming.memo) {
        acc.monthMap.set(m, { ...existing, memo: incoming.memo });
      }
    });
  });

  const rows: HabitualNonCompliantTeacherRow[] = [];

  teacherMap.forEach((acc) => {
    const historyAsc = Array.from(acc.monthMap.values()).sort((a, b) =>
      a.month.localeCompare(b.month)
    );
    const nonCompliantEntries = historyAsc.filter(
      (h) => h.status === '미이행' || h.status === '점수미달'
    );
    const excludedMonthsCount = historyAsc.filter((h) => h.status === '제외').length;
    const targetMonthsCount = Math.max(0, historyAsc.length - excludedMonthsCount);
    const nonCompliantCount = nonCompliantEntries.length;
    const nonCompliantMonths = nonCompliantEntries.map((h) => h.month);
    const latestNonCompliantMonth =
      nonCompliantMonths.length > 0
        ? nonCompliantMonths[nonCompliantMonths.length - 1]
        : '';

    const latestEntry = historyAsc[historyAsc.length - 1];
    // Prefer the most recent memo from non-compliant months; fall back to latest memo across any month
    const latestNonCompliantMemo =
      [...nonCompliantEntries]
        .reverse()
        .find((h) => Boolean(h.memo))?.memo || '';
    const latestAnyMemo =
      [...historyAsc]
        .reverse()
        .find((h) => Boolean(h.memo))?.memo || '';

    rows.push({
      key: acc.key,
      name: acc.name,
      ipAddress: acc.ipAddress,
      department: acc.department,
      targetMonthsCount,
      excludedMonthsCount,
      totalMonthsCount: historyAsc.length,
      nonCompliantCount,
      nonCompliantRate: calcPct(nonCompliantCount, targetMonthsCount),
      nonCompliantMonths,
      latestNonCompliantMonth,
      latestMemo: latestNonCompliantMemo || latestAnyMemo,
      latestStatus: latestEntry ? latestEntry.status : '미이행',
      latestMonth: latestEntry ? latestEntry.month : '',
      monthlyHistory: [...historyAsc].reverse(),
    });
  });

  rows.sort((a, b) => {
    if (b.nonCompliantCount !== a.nonCompliantCount) {
      return b.nonCompliantCount - a.nonCompliantCount;
    }
    if (b.latestNonCompliantMonth !== a.latestNonCompliantMonth) {
      return b.latestNonCompliantMonth.localeCompare(a.latestNonCompliantMonth);
    }
    if (b.nonCompliantRate !== a.nonCompliantRate) {
      return b.nonCompliantRate - a.nonCompliantRate;
    }
    return a.name.localeCompare(b.name, 'ko');
  });

  const nonCompliantOnly = rows.filter((r) => r.nonCompliantCount > 0);
  const ge2Count = nonCompliantOnly.filter((r) => r.nonCompliantCount >= 2).length;
  const ge3Count = nonCompliantOnly.filter((r) => r.nonCompliantCount >= 3).length;
  const rate50Count = nonCompliantOnly.filter(
    (r) => r.targetMonthsCount > 0 && r.nonCompliantRate >= 50
  ).length;

  return {
    availableMonths,
    monthCount: availableMonths.length,
    totalTrackedTeachers: rows.length,
    anyNonCompliantCount: nonCompliantOnly.length,
    ge2Count,
    ge3Count,
    rate50Count,
    teachers: nonCompliantOnly,
    monthlyNonCompliantTrend,
  };
}

export function filterHabitualNonCompliantTeachers(
  rows: HabitualNonCompliantTeacherRow[],
  filter: HabitualFilterKey,
  searchQuery = ''
): HabitualNonCompliantTeacherRow[] {
  const q = searchQuery.trim().toLowerCase();
  return rows.filter((row) => {
    if (filter === 'ge2' && row.nonCompliantCount < 2) return false;
    if (filter === 'ge3' && row.nonCompliantCount < 3) return false;
    if (
      filter === 'rate50' &&
      !(row.targetMonthsCount > 0 && row.nonCompliantRate >= 50)
    ) {
      return false;
    }
    if (filter === 'all' && row.nonCompliantCount < 1) return false;

    if (q) {
      const hay = `${row.name} ${row.ipAddress} ${row.latestMemo} ${row.nonCompliantMonths.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function buildHabitualNonCompliantReportText(options: {
  summary: HabitualNonComplianceSummary;
  filter: HabitualFilterKey;
  filteredRows: HabitualNonCompliantTeacherRow[];
}): string {
  const { summary, filter, filteredRows } = options;
  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;

  const months = summary.availableMonths;
  const periodLabel =
    months.length === 0
      ? '데이터 없음'
      : months.length === 1
        ? `${months[0]} (1개월 누적)`
        : `${months[0]} ~ ${months[months.length - 1]} (총 ${months.length}개월 누적)`;

  const filterLabel = getHabitualFilterLabel(filter);

  const lines: string[] = [
    `[보안ON 습관적 미이행 교원 현황 보고]`,
    `기준 시각: ${stamp}`,
    `분석 기간: ${periodLabel}`,
    `조회 기준: ${filterLabel}`,
    `해당 인원: ${filteredRows.length}명 (누적 1회 이상 미이행 ${summary.anyNonCompliantCount}명 / 전체 분석 교원 ${summary.totalTrackedTeachers}명)`,
  ];

  if (summary.monthlyNonCompliantTrend.length > 0) {
    lines.push('');
    lines.push('1. 월별 미이행 인원 추이');
    const trendSummary = summary.monthlyNonCompliantTrend
      .map((pt) => `${pt.month}: ${pt.incomplete}명(${pt.incompleteRate.toFixed(1)}%)`)
      .join(' → ');
    lines.push(`- ${trendSummary}`);
  }

  lines.push('');
  lines.push(`2. 습관적 미이행 교원 명단 (${filterLabel} · ${filteredRows.length}명)`);

  if (filteredRows.length === 0) {
    lines.push(
      summary.monthCount <= 1
        ? '- 현재 1개월치 데이터만 누적되어 선택한 기준에 해당하는 교원이 없습니다.'
        : '- 선택한 기준에 해당하는 미이행 교원이 없습니다.'
    );
  } else {
    filteredRows.forEach((row, idx) => {
      const ipPart = row.ipAddress ? ` (${row.ipAddress})` : '';
      const monthsText = row.nonCompliantMonths.join(', ');
      const memoPart = row.latestMemo ? ` | 최근 사유: ${row.latestMemo}` : '';
      lines.push(
        `${idx + 1}. ${row.name}${ipPart} — ${row.nonCompliantCount}회 / ${row.targetMonthsCount}개월 (${row.nonCompliantRate.toFixed(1)}%) | 발생 월: ${monthsText}${memoPart}`
      );
    });
  }

  return lines.join('\n').trim();
}

export type ExecutiveReportScope =
  | 'combined_privacy'
  | 'teacher_privacy'
  | 'privacy'
  | 'combined'
  | 'teacher'
  | 'student';

export function getExecutiveReportScopeLabel(
  scope: ExecutiveReportScope,
  month: string,
  quarter: string
): string {
  switch (scope) {
    case 'combined_privacy':
      return '교사망·개인정보·학생망 통합 보고서';
    case 'teacher_privacy':
      return `${month} 교사망·개인정보 보고서`;
    case 'privacy':
      return `${month} 개인정보보안 보고서`;
    case 'combined':
      return '교사망·학생망 통합 보고서';
    case 'teacher':
      return `${month} 교사망 보고서`;
    case 'student':
      return `${quarter} 학생망 보고서`;
  }
}

export const PRIVACY_SSAMPC_RESET_GUIDE_LINE =
  '※ 개인정보보안 처리 상 비밀번호를 분실하신 분은 쌤PC( https://pc119.srider.kr )에 접속해 1번 항목(내PC지키미 비번 초기화)으로 접수해 주시면 원격으로 초기화해 드리겠습니다.';

export interface ExecutivePrivacyReportInput {
  totalFiles: number;
  teacherCount: number;
  notifiedCount: number;
  resolvedCount: number;
  notifiedPct: number;
  resolvedPct: number;
  consecutiveCount: number;
  consecutiveTeacherNames?: string[];
  hasPrevMonth?: boolean;
  prevMonthKey?: string;
  filesDelta?: number | null;
  teachersDelta?: number | null;
  topTeachers?: Array<{
    teacherName: string;
    unprocessedMonthsCount: number;
    totalUnprocessedFiles: number;
    latestCount: number;
  }>;
}

export function formatPrivacyDeltaText(delta: number | null | undefined, unit: string): string {
  if (delta === null || delta === undefined) return '';
  if (delta > 0) return `전월 대비 ▲${delta}${unit}`;
  if (delta < 0) return `전월 대비 ▼${Math.abs(delta)}${unit}`;
  return '전월과 동일';
}

export function buildExecutiveReportText(options: {
  month: string;
  quarter: string;
  teachers: TeacherRecord[];
  zones: StudentZoneRecord[];
  scope?: ExecutiveReportScope;
  privacySummary?: ExecutivePrivacyReportInput | null;
}): string {
  const {
    month,
    quarter,
    teachers,
    zones,
    scope = 'combined_privacy',
    privacySummary = null,
  } = options;
  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;

  const tStats = summarizeTeachers(teachers);
  const remindBuckets = buildTeacherRemindBuckets(teachers);
  const unremindedNonCompliant = remindBuckets[0];
  const exclusionStats = buildExclusionReasonStats(teachers);
  const nonCompliantNames = teachers
    .filter((t) => t.status === '미이행' || t.status === '점수미달')
    .map((t) => (t.status === '점수미달' ? `${t.name}(점수미달)` : t.name));

  const sStats = summarizeStudentZones(zones);
  const staffStats = buildStudentStaffStats(zones);
  const incompleteZones = zones.filter((z) => z.checkedCount < z.totalCount);

  const includeTeacher =
    scope === 'combined_privacy' ||
    scope === 'teacher_privacy' ||
    scope === 'combined' ||
    scope === 'teacher';
  const includePrivacy =
    scope === 'combined_privacy' ||
    scope === 'teacher_privacy' ||
    scope === 'privacy';
  const includeStudent =
    scope === 'combined_privacy' ||
    scope === 'combined' ||
    scope === 'student';

  const lines: string[] = [];

  if (scope === 'combined_privacy') {
    lines.push(
      `[보안ON 정기 보안점검·개인정보보안 통합 보고] (${formatKoreanMonthLabel(month)} / ${formatKoreanQuarterLabel(quarter)})`
    );
  } else if (scope === 'teacher_privacy') {
    lines.push(
      `[보안ON 월간 교사망·개인정보보안 점검 보고] (${formatKoreanMonthLabel(month)})`
    );
  } else if (scope === 'combined') {
    lines.push(
      `[보안ON 정기 보안점검 현황 보고] (${formatKoreanMonthLabel(month)} / ${formatKoreanQuarterLabel(quarter)})`
    );
  } else if (scope === 'teacher') {
    lines.push(
      `[보안ON 월간 교사망 보안점검 현황 보고] (${formatKoreanMonthLabel(month)})`
    );
  } else if (scope === 'privacy') {
    lines.push(
      `[보안ON 월말 개인정보보안 미처리 점검 보고] (${formatKoreanMonthLabel(month)})`
    );
  } else {
    lines.push(
      `[보안ON 분기별 학생망 보안점검 현황 보고] (${formatKoreanQuarterLabel(quarter)})`
    );
  }
  lines.push(`기준 시각: ${stamp}`);

  let sectionIdx = 0;

  if (includeTeacher) {
    sectionIdx += 1;
    lines.push('');
    lines.push(`${sectionIdx}. 월간 교사망 점검 현황 (${month})`);
    lines.push(
      `- 점검 완료율: ${tStats.completedPct.toFixed(1)}% (대상 ${tStats.target}명 중 이행완료 ${tStats.completed}명)`
    );
    lines.push(
      `- 세부 인원: 이행완료 ${tStats.completed}명 / 미이행 ${tStats.incomplete}명${tStats.pending > 0 ? ` / 확인요청 ${tStats.pending}명` : ''} / 제외 ${tStats.excluded}명 (전체 등록 ${tStats.total}명)`
    );
    if (tStats.incomplete > 0) {
      lines.push(
        `- 미이행자 독촉 현황: 미발송 ${unremindedNonCompliant.nonCompliantCount}명 / 1차 발송 ${remindBuckets[1].nonCompliantCount}명 / 2차 독촉 ${remindBuckets[2].nonCompliantCount}명 / 최종 안내 ${remindBuckets[3].nonCompliantCount}명`
      );
      lines.push(`- 현재 미이행 교원(${nonCompliantNames.length}명): ${nonCompliantNames.join(', ')}`);
    } else {
      lines.push(`- 현재 미이행 교원: 없음 (전원 이행완료)`);
    }
    if (exclusionStats.length > 0) {
      const reasonSummary = exclusionStats
        .map((b) => `${b.label} ${b.count}명`)
        .join(', ');
      lines.push(`- 제외 사유(${tStats.excluded}명): ${reasonSummary}`);
    }
  }

  if (includePrivacy) {
    sectionIdx += 1;
    lines.push('');
    lines.push(`${sectionIdx}. 월말 개인정보 미처리 점검 현황 (${month})`);
    if (!privacySummary || privacySummary.teacherCount === 0) {
      lines.push(`- ${month} 기준 저장된 개인정보 미처리 대상이 없습니다.`);
    } else {
      const filesDeltaText = formatPrivacyDeltaText(privacySummary.filesDelta, '건');
      const deltaSuffix = filesDeltaText ? ` (${filesDeltaText})` : '';
      lines.push(
        `- 미처리 현황: 총 ${privacySummary.totalFiles.toLocaleString()}건${deltaSuffix} / 미처리 교원 ${privacySummary.teacherCount}명`
      );
      lines.push(
        `- 안내·조치 현황: 안내 발송 ${privacySummary.notifiedCount}/${privacySummary.teacherCount}명 (${privacySummary.notifiedPct.toFixed(1)}%) · 조치 완료 ${privacySummary.resolvedCount}/${privacySummary.teacherCount}명 (${privacySummary.resolvedPct.toFixed(1)}%)`
      );
      if (privacySummary.consecutiveCount > 0) {
        const namesPart =
          privacySummary.consecutiveTeacherNames &&
          privacySummary.consecutiveTeacherNames.length > 0
            ? ` (${privacySummary.consecutiveTeacherNames.join(', ')})`
            : '';
        lines.push(
          `- 연속 미처리 교원: ${privacySummary.consecutiveCount}명${namesPart}`
        );
      } else {
        lines.push(`- 연속 미처리 교원: 없음`);
      }
      if (privacySummary.topTeachers && privacySummary.topTeachers.length > 0) {
        const topList = privacySummary.topTeachers
          .slice(0, 5)
          .map(
            (t) =>
              `${t.teacherName}(${t.unprocessedMonthsCount}개월·총 ${t.totalUnprocessedFiles}건)`
          )
          .join(', ');
        lines.push(`- 누적 미처리 상위 교원: ${topList}`);
      }
    }
  }

  if (includeStudent) {
    sectionIdx += 1;
    lines.push('');
    lines.push(`${sectionIdx}. 분기별 학생망 점검 현황 (${quarter})`);
    lines.push(
      `- 전체 완료율: ${sStats.completionRate.toFixed(1)}% (점검 완료 ${sStats.checkedPcs}대 / 전체 ${sStats.totalPcs}대 · 잔여 ${sStats.remainingPcs}대)`
    );
    lines.push(
      `- 구역 진행: 완료 ${sStats.completedZones}곳 / 전체 ${sStats.totalZones}곳 (미완료 ${sStats.incompleteZonesCount}곳)`
    );
    if (staffStats.length > 0) {
      lines.push(`- 담당 실무사별 현황:`);
      staffStats.forEach((st) => {
        lines.push(
          `  · ${st.staffName}: ${st.checkedPcs}/${st.totalPcs}대 (${st.completionRate.toFixed(1)}%, 구역 ${st.completedZoneCount}/${st.zoneCount} 완료${st.remainingPcs > 0 ? `, 잔여 ${st.remainingPcs}대` : ''})`
        );
      });
    }
    if (incompleteZones.length > 0) {
      lines.push(`- 미완료 구역(${incompleteZones.length}곳):`);
      incompleteZones.forEach((z) => {
        const rem = Math.max(0, z.totalCount - z.checkedCount);
        lines.push(
          `  · ${z.name} (${z.assignee || '미배정'}): ${z.checkedCount}/${z.totalCount}대, 잔여 ${rem}대${z.memo ? ` [${z.memo}]` : ''}`
        );
      });
    } else if (sStats.totalZones > 0) {
      lines.push(`- 미완료 구역: 없음 (전 구역 점검 완료)`);
    }
  }

  if (includePrivacy) {
    lines.push('');
    lines.push(PRIVACY_SSAMPC_RESET_GUIDE_LINE);
  }

  return lines.join('\n').trim();
}
