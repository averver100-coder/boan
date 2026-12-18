import type {
  StudentIpCheckRecord,
  StudentZoneRecord,
  TeacherRecord,
} from '../types/boan';
import type {
  PrivacyMonthSummary,
  PrivacyReportDetailRow,
  PrivacyStatsBundle,
} from './privacyStatsHelper';
import {
  buildExclusionReasonStats,
  buildStudentStaffStats,
  summarizeStudentZones,
  summarizeTeachers,
} from './statsHelper';

export const SCHOOL_NAME = '상일미디어고등학교';

export const CANONICAL_STAFF_LIST = [
  '김선자',
  '김수지',
  '김승민',
  '김진영',
  '남무현',
  '서유빈',
] as const;

export interface NormalizedReportZone extends StudentZoneRecord {
  resolvedCompleted: number;
  remainingCount: number;
  completionRate: number;
}

export interface ReportIncompletePcRow {
  assignee: string;
  labName: string;
  ip: string;
  computerName: string;
  score: number | null;
  status: '미이행' | '점수미달';
  vulnerableDetail: string;
}

export interface OfficialReportData {
  month: string;
  quarter: string;
  generatedAt: string;
  teacherSummary: ReturnType<typeof summarizeTeachers> & {
    uninspected: number;
  };
  exclusionStats: ReturnType<typeof buildExclusionReasonStats>;
  excludedTeachers: TeacherRecord[];
  incompleteTeachers: TeacherRecord[];
  sortedTeachers: TeacherRecord[];
  studentSummary: ReturnType<typeof summarizeStudentZones>;
  staffStats: ReturnType<typeof buildStudentStaffStats>;
  normalizedZones: NormalizedReportZone[];
  incompleteStudentPcs: ReportIncompletePcRow[];
  privacySummary: PrivacyMonthSummary;
  privacyRows: PrivacyReportDetailRow[];
}

function formatKstNow(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

export function compareStaffName(a: string, b: string): number {
  const nameA = (a || '미배정').trim();
  const nameB = (b || '미배정').trim();
  if (nameA === nameB) return 0;
  if (nameA === '미배정') return 1;
  if (nameB === '미배정') return -1;
  return nameA.localeCompare(nameB, 'ko');
}

export function compareIpAddress(ipA: string, ipB: string): number {
  const partsA = String(ipA || '')
    .trim()
    .split('.')
    .map((n) => Number(n));
  const partsB = String(ipB || '')
    .trim()
    .split('.')
    .map((n) => Number(n));
  const maxLen = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < maxLen; i += 1) {
    const a = Number.isFinite(partsA[i]) ? partsA[i] : -1;
    const b = Number.isFinite(partsB[i]) ? partsB[i] : -1;
    if (a !== b) return a - b;
  }
  return String(ipA || '').localeCompare(String(ipB || ''), 'en');
}

export function buildOfficialReportData(
  month: string,
  quarter: string,
  teachers: TeacherRecord[],
  zones: StudentZoneRecord[],
  studentIpChecks: StudentIpCheckRecord[] = [],
  privacyBundle?: PrivacyStatsBundle | null
): OfficialReportData {
  const baseTeacherSummary = summarizeTeachers(teachers);
  const uninspected = teachers.filter((t) => t.status === '미이행').length;
  const teacherSummary = {
    ...baseTeacherSummary,
    uninspected,
  };

  const exclusionStats = buildExclusionReasonStats(teachers);
  const excludedTeachers = teachers.filter((t) => t.status === '제외');
  const incompleteTeachers = teachers.filter(
    (t) => t.status === '점수미달' || t.status === '미이행' || t.status === '확인요청'
  );

  const sortedTeachers = [...teachers].sort((a, b) => {
    const deptA = (a.department || '').trim();
    const deptB = (b.department || '').trim();
    if (deptA !== deptB) {
      if (!deptA) return 1;
      if (!deptB) return -1;
      return deptA.localeCompare(deptB, 'ko');
    }
    return (a.name || '').localeCompare(b.name || '', 'ko');
  });

  const normalizedZones: NormalizedReportZone[] = zones
    .map((z) => {
      const total = Math.max(0, Number(z.totalCount) || 0);
      const rawCompleted = Number(z.completedCount ?? z.checkedCount);
      const resolvedCompleted = Math.max(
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
      const remainingCount =
        z.status === '제외' ? 0 : Math.max(0, total - resolvedCompleted);
      const completionRate =
        z.status === '제외'
          ? 100
          : total > 0
            ? Math.round((resolvedCompleted / total) * 1000) / 10
            : 0;
      return {
        ...z,
        assignee: (z.assignee || '미배정').trim() || '미배정',
        checkedCount: resolvedCompleted,
        completedCount: resolvedCompleted,
        resolvedCompleted,
        remainingCount,
        completionRate,
      };
    })
    .sort((a, b) => {
      const staffCmp = compareStaffName(a.assignee, b.assignee);
      if (staffCmp !== 0) return staffCmp;
      return (a.name || '').localeCompare(b.name || '', 'ko');
    });

  const excludedZoneKeys = new Set(
    normalizedZones
      .filter((z) => z.status === '제외')
      .map((z) => `${(z.name || '').trim()}||${(z.assignee || '미배정').trim()}`)
  );

  const incompleteStudentPcs: ReportIncompletePcRow[] = studentIpChecks
    .filter((pc) => {
      if (pc.status !== '미이행' && pc.status !== '점수미달') return false;
      const key = `${(pc.labName || '미정').trim()}||${(pc.assignee || '미배정').trim()}`;
      if (excludedZoneKeys.has(key)) return false;
      return true;
    })
    .map((pc) => {
      const vulnerableDetail =
        pc.vulnerableItems && pc.vulnerableItems.length > 0
          ? pc.vulnerableItems.join(', ')
          : (pc.memo || '').trim() || (pc.status === '미이행' ? '미점검' : '80점 미만 취약 항목 확인 필요');
      return {
        assignee: (pc.assignee || '미배정').trim() || '미배정',
        labName: (pc.labName || '미정').trim() || '미정',
        ip: (pc.ip || '').trim(),
        computerName: (pc.computerName || '').trim(),
        score: typeof pc.score === 'number' && Number.isFinite(pc.score) ? pc.score : null,
        status: pc.status as '미이행' | '점수미달',
        vulnerableDetail,
      };
    })
    .sort((a, b) => {
      const staffCmp = compareStaffName(a.assignee, b.assignee);
      if (staffCmp !== 0) return staffCmp;
      const labCmp = a.labName.localeCompare(b.labName, 'ko');
      if (labCmp !== 0) return labCmp;
      return compareIpAddress(a.ip, b.ip);
    });

  const studentSummary = summarizeStudentZones(normalizedZones);
  const staffStats = buildStudentStaffStats(normalizedZones).sort((a, b) =>
    compareStaffName(a.staffName, b.staffName)
  );

  const emptyPrivacySummary: PrivacyMonthSummary = {
    month,
    totalFiles: 0,
    teacherCount: 0,
    notifiedCount: 0,
    resolvedCount: 0,
    notifiedPct: 0,
    resolvedPct: 0,
    consecutiveCount: 0,
    consecutiveTeacherNames: [],
    hasPrevMonth: false,
    prevMonthKey: '',
    prevTotalFiles: null,
    prevTeacherCount: null,
    filesDelta: null,
    teachersDelta: null,
  };

  return {
    month,
    quarter,
    generatedAt: formatKstNow(),
    teacherSummary,
    exclusionStats,
    excludedTeachers,
    incompleteTeachers,
    sortedTeachers,
    studentSummary,
    staffStats,
    normalizedZones,
    incompleteStudentPcs,
    privacySummary: privacyBundle?.currentSummary ?? emptyPrivacySummary,
    privacyRows: privacyBundle?.currentMonthRows ?? [],
  };
}

/**
 * Generates and downloads the 3-sheet Excel workbook:
 *   보안ON_내PC지키미_점검현황_{기준월}_{기준분기}.xlsx
 *   - Sheet 1: 학생망_구역별요약
 *   - Sheet 2: 학생망_미완료_취약PC상세
 *   - Sheet 3: 교사망_월간현황
 */
export async function downloadOfficialReportXlsx(
  data: OfficialReportData,
  teachers: TeacherRecord[]
): Promise<string> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  // Sheet 1: 학생망_구역별요약
  const sheet1Header = [
    '담당 실무사',
    '실습실 이름',
    '총 대수',
    '완료 대수(80점 이상)',
    '미완료 대수',
    '이행률(%)',
    '상태',
    '현장 메모',
  ];
  const sheet1Rows: Array<Array<string | number>> = [
    sheet1Header,
    ...data.normalizedZones.map((z) => [
      z.assignee || '미배정',
      z.name || '미정',
      z.totalCount,
      z.resolvedCompleted,
      z.remainingCount,
      Number(z.completionRate.toFixed(1)),
      z.status,
      z.memo || '',
    ]),
  ];
  const wsStudentSummary = XLSX.utils.aoa_to_sheet(sheet1Rows);
  wsStudentSummary['!cols'] = [
    { wch: 13 },
    { wch: 24 },
    { wch: 10 },
    { wch: 20 },
    { wch: 12 },
    { wch: 11 },
    { wch: 10 },
    { wch: 36 },
  ];
  XLSX.utils.book_append_sheet(wb, wsStudentSummary, '학생망_구역별요약');

  // Sheet 2: 학생망_미완료_취약PC상세
  const sheet2Header = [
    '담당 실무사',
    '실습실 이름',
    'IP 주소',
    '컴퓨터 이름',
    '점수',
    '판정 상태',
    '취약 항목 상세',
  ];
  const sheet2Rows: Array<Array<string | number>> = [
    sheet2Header,
    ...(data.incompleteStudentPcs.length > 0
      ? data.incompleteStudentPcs.map((pc) => [
          pc.assignee,
          pc.labName,
          pc.ip,
          pc.computerName || '-',
          pc.score !== null ? pc.score : '-',
          pc.status,
          pc.vulnerableDetail,
        ])
      : [['미완료·취약 PC 없음 (전원 이행완료)', '', '', '', '', '', '']]),
  ];
  const wsIncompletePcs = XLSX.utils.aoa_to_sheet(sheet2Rows);
  wsIncompletePcs['!cols'] = [
    { wch: 13 },
    { wch: 24 },
    { wch: 16 },
    { wch: 20 },
    { wch: 9 },
    { wch: 11 },
    { wch: 42 },
  ];
  XLSX.utils.book_append_sheet(wb, wsIncompletePcs, '학생망_미완료_취약PC상세');

  // Sheet 3: 교사망_월간현황
  const teacherList = data.sortedTeachers.length > 0 ? data.sortedTeachers : teachers;
  const sheet3Header = [
    '부서/교무실',
    '성명',
    'PC정보(IP)',
    '점검 상태',
    '확인 일시',
    '비고/취약메모',
  ];
  const sheet3Rows: Array<Array<string | number>> = [
    sheet3Header,
    ...teacherList.map((t) => [
      t.department || '-',
      t.name || '-',
      t.ipAddress || t.pcInfo || '-',
      t.status,
      t.updatedAt || '-',
      t.memo || '',
    ]),
  ];
  const wsTeacher = XLSX.utils.aoa_to_sheet(sheet3Rows);
  wsTeacher['!cols'] = [
    { wch: 18 },
    { wch: 14 },
    { wch: 20 },
    { wch: 12 },
    { wch: 18 },
    { wch: 40 },
  ];
  XLSX.utils.book_append_sheet(wb, wsTeacher, '교사망_월간현황');

  // Sheet 4: 개인정보_미처리 (Monthly_Privacy)
  const sheet4Header = [
    '순위',
    '기준 월',
    '교원명(마스터 확정)',
    'IP 주소',
    '미처리 건수',
    '처리율(%)',
    '마스터 대조 결과',
    '연속 미처리',
    '안내 발송 여부',
    '안내 발송 일시',
    '조치 완료 여부',
    '조치 완료 일시',
    '비고(메모)',
  ];
  const sheet4Rows: Array<Array<string | number>> = [
    sheet4Header,
    ...(data.privacyRows.length > 0
      ? data.privacyRows.map((row) => [
          row.rank,
          row.month || data.month,
          row.teacherName,
          row.ipAddress || '-',
          row.unprocessedCount,
          Number(row.completionRate.toFixed(1)),
          row.matchStatusLabel,
          row.consecutiveMonths >= 2 ? `${row.consecutiveMonths}개월 연속` : '-',
          row.sent ? '발송 완료' : '미발송',
          row.sentAt || '-',
          row.resolved ? '조치 완료' : '미조치',
          row.resolvedAt || '-',
          row.memo || '',
        ])
      : [
          [
            '-',
            data.month,
            '미처리 대상 교원 없음',
            '-',
            0,
            100,
            '-',
            '-',
            '-',
            '-',
            '-',
            '-',
            '',
          ],
        ]),
  ];
  const wsPrivacy = XLSX.utils.aoa_to_sheet(sheet4Rows);
  wsPrivacy['!cols'] = [
    { wch: 7 },
    { wch: 11 },
    { wch: 18 },
    { wch: 16 },
    { wch: 12 },
    { wch: 11 },
    { wch: 16 },
    { wch: 13 },
    { wch: 13 },
    { wch: 18 },
    { wch: 13 },
    { wch: 18 },
    { wch: 36 },
  ];
  XLSX.utils.book_append_sheet(wb, wsPrivacy, '개인정보_미처리');

  const filename = `보안ON_내PC지키미_점검현황_${data.month}_${data.quarter}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

export function downloadOfficialReportCsv(data: OfficialReportData): string {
  const escapeCsv = (val: string | number) =>
    `"${String(val ?? '').replace(/"/g, '""')}"`;

  const lines: Array<Array<string | number>> = [
    [
      '내PC지키미 보안점검 보고서',
      `기준월:${data.month}`,
      `기준분기:${data.quarter}`,
      `출력일시:${data.generatedAt}`,
    ],
    [],
    ['[학생망 구역별 요약]'],
    ['담당 실무사', '실습실 이름', '총 대수', '완료 대수(80점 이상)', '미완료 대수', '이행률(%)', '상태', '현장 메모'],
    ...data.normalizedZones.map((z) => [
      z.assignee || '미배정',
      z.name,
      z.totalCount,
      z.resolvedCompleted,
      z.remainingCount,
      z.completionRate.toFixed(1),
      z.status,
      z.memo || '',
    ]),
  ];

  const csvBody = '\uFEFF' + lines.map((row) => row.map(escapeCsv).join(',')).join('\r\n');
  const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const filename = `보안ON_내PC지키미_점검현황_${data.month}_${data.quarter}.csv`;
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}



