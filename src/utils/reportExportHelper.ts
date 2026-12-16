import * as XLSX from 'xlsx';
import type { StudentZoneRecord, TeacherRecord } from '../types/boan';
import {
  buildExclusionReasonStats,
  buildStudentStaffStats,
  formatKoreanMonthLabel,
  formatKoreanQuarterLabel,
  summarizeStudentZones,
  summarizeTeachers,
} from './statsHelper';

export interface OfficialReportData {
  month: string;
  quarter: string;
  generatedAt: string;
  teacherSummary: ReturnType<typeof summarizeTeachers>;
  exclusionStats: ReturnType<typeof buildExclusionReasonStats>;
  excludedTeachers: TeacherRecord[];
  incompleteTeachers: TeacherRecord[];
  studentSummary: ReturnType<typeof summarizeStudentZones>;
  staffStats: ReturnType<typeof buildStudentStaffStats>;
  normalizedZones: Array<
    StudentZoneRecord & {
      resolvedCompleted: number;
      remainingCount: number;
      completionRate: number;
    }
  >;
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

export function buildOfficialReportData(
  month: string,
  quarter: string,
  teachers: TeacherRecord[],
  zones: StudentZoneRecord[]
): OfficialReportData {
  const teacherSummary = summarizeTeachers(teachers);
  const exclusionStats = buildExclusionReasonStats(teachers);
  const excludedTeachers = teachers.filter((t) => t.status === '제외');
  const incompleteTeachers = teachers.filter(
    (t) => t.status === '미이행' || t.status === '점수미달' || t.status === '확인요청'
  );

  const normalizedZones = zones.map((z) => {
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
    const remainingCount = Math.max(0, total - resolvedCompleted);
    const completionRate =
      total > 0 ? Math.round((resolvedCompleted / total) * 1000) / 10 : 0;
    return {
      ...z,
      checkedCount: resolvedCompleted,
      completedCount: resolvedCompleted,
      resolvedCompleted,
      remainingCount,
      completionRate,
    };
  });

  const studentSummary = summarizeStudentZones(normalizedZones);
  const staffStats = buildStudentStaffStats(normalizedZones);

  return {
    month,
    quarter,
    generatedAt: formatKstNow(),
    teacherSummary,
    exclusionStats,
    excludedTeachers,
    incompleteTeachers,
    studentSummary,
    staffStats,
    normalizedZones,
  };
}

export async function downloadOfficialReportXlsx(
  data: OfficialReportData,
  teachers: TeacherRecord[]
): Promise<string> {
  const wb = XLSX.utils.book_new();
  const monthLabel = formatKoreanMonthLabel(data.month);
  const quarterLabel = formatKoreanQuarterLabel(data.quarter);

  // Sheet 1: 종합요약
  const summaryRows: Array<Array<string | number>> = [
    ['보안ON 월간·분기 정보보안 점검 증빙 요약표'],
    [`기준 월: ${monthLabel} (${data.month})`, `기준 분기: ${quarterLabel} (${data.quarter})`, `출력일시: ${data.generatedAt}`],
    [],
    ['1. 월간 교사망 보안점검 요약'],
    ['전체 인원(명)', '점검 대상(명)', '이행 완료(100점)', '100점 미달·미이행', '확인요청', '점검 제외(명)', '이행률(%)'],
    [
      data.teacherSummary.total,
      data.teacherSummary.target,
      data.teacherSummary.completed,
      data.teacherSummary.incomplete,
      data.teacherSummary.pending,
      data.teacherSummary.excluded,
      Number(data.teacherSummary.completedPct.toFixed(1)),
    ],
    [],
    ['1-1. 교사망 점검 제외 사유별 집계'],
    ['제외 사유', '인원(명)', '해당 교원'],
    ...(data.exclusionStats.length > 0
      ? data.exclusionStats.map((item) => [
          item.label,
          item.count,
          item.names.join(', '),
        ])
      : [['제외 인원 없음', 0, '-']]),
    [],
    ['2. 분기별 학생망 보안점검 요약'],
    ['전체 구역(곳)', '완료 구역(곳)', '전체 PC(대)', '점검 완료(대)', '잔여 PC(대)', '이행률(%)'],
    [
      data.studentSummary.totalZones,
      data.studentSummary.completedZones,
      data.studentSummary.totalPcs,
      data.studentSummary.checkedPcs,
      data.studentSummary.remainingPcs,
      Number(data.studentSummary.completionRate.toFixed(1)),
    ],
    [],
    ['2-1. 담당 실무사별 학생망 진행 요약'],
    ['담당 실무사', '담당 구역(곳)', '완료 구역(곳)', '총 대수', '점검 완료', '잔여 대수', '이행률(%)'],
    ...data.staffStats.map((s) => [
      s.staffName,
      s.zoneCount,
      s.completedZoneCount,
      s.totalPcs,
      s.checkedPcs,
      s.remainingPcs,
      Number(s.completionRate.toFixed(1)),
    ]),
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 24 },
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 16 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, '종합요약');

  // Sheet 2: 교사망 상세 (제외·미이행·전체)
  const teacherRows: Array<Array<string | number>> = [
    [`${monthLabel} 교사망 보안점검 상세 명단 (${data.month})`],
    [],
    ['[제외 인원 상세 명단]'],
    ['번호', '성명', '소속/부서', 'IP / PC 정보', '제외 사유 / 메모', '최근 변경일시'],
    ...(data.excludedTeachers.length > 0
      ? data.excludedTeachers.map((t, i) => [
          i + 1,
          t.name,
          t.department || '',
          t.ipAddress || t.pcInfo || '',
          t.memo || '사유 미기재',
          t.updatedAt || '',
        ])
      : [['-', '제외 인원 없음', '', '', '', '']]),
    [],
    ['[100점 미달 · 미이행 상세 명단]'],
    ['번호', '성명', '소속/부서', 'IP / PC 정보', '점검 상태', '독촉 횟수', '사유 / 메모'],
    ...(data.incompleteTeachers.length > 0
      ? data.incompleteTeachers.map((t, i) => [
          i + 1,
          t.name,
          t.department || '',
          t.ipAddress || t.pcInfo || '',
          t.status,
          Number(t.remindCount) || 0,
          t.memo || '',
        ])
      : [['-', '100점 미달·미이행 인원 없음 (전원 달성)', '', '', '', '', '']]),
    [],
    ['[전체 교사망 점검 현황]'],
    ['번호', '성명', '소속/부서', 'IP / PC 정보', '점검 상태', '사유 / 메모', '최근 변경일시', '처리자'],
    ...teachers.map((t, i) => [
      i + 1,
      t.name,
      t.department || '',
      t.ipAddress || t.pcInfo || '',
      t.status,
      t.memo || '',
      t.updatedAt || '',
      t.updatedBy || '',
    ]),
  ];

  const wsTeacher = XLSX.utils.aoa_to_sheet(teacherRows);
  wsTeacher['!cols'] = [
    { wch: 8 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 28 },
    { wch: 18 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsTeacher, '교사망_상세명단');

  // Sheet 3: 학생망 구역별 상세
  const studentRows: Array<Array<string | number>> = [
    [`${quarterLabel} 학생망 구역별 보안점검 상세 현황 (${data.quarter})`],
    [],
    ['번호', '담당 실무사', '구역 / 실습실명', '위치', '총 대수', '점검 완료', '잔여 대수', '이행률(%)', '상태', '현장 메모', '최종 수정일시'],
    ...data.normalizedZones.map((z, i) => [
      i + 1,
      z.assignee || '미배정',
      z.name,
      z.building || '',
      z.totalCount,
      z.resolvedCompleted,
      z.remainingCount,
      Number(z.completionRate.toFixed(1)),
      z.status,
      z.memo || '',
      z.updatedAt || '',
    ]),
  ];

  const wsStudent = XLSX.utils.aoa_to_sheet(studentRows);
  wsStudent['!cols'] = [
    { wch: 7 },
    { wch: 13 },
    { wch: 24 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 11 },
    { wch: 10 },
    { wch: 30 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, wsStudent, '학생망_구역별현황');

  const filename = `보안ON_증빙요약표_${data.month}_${data.quarter}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

export function downloadOfficialReportCsv(data: OfficialReportData): string {
  const escapeCsv = (val: string | number) =>
    `"${String(val ?? '').replace(/"/g, '""')}"`;

  const lines: Array<Array<string | number>> = [
    ['보안ON 월간·분기 정보보안 점검 증빙 요약표', `기준월:${data.month}`, `기준분기:${data.quarter}`, `출력일시:${data.generatedAt}`],
    [],
    ['[1. 월간 교사망 요약]'],
    ['전체인원', '점검대상', '이행완료(100점)', '100점미달·미이행', '확인요청', '점검제외', '이행률(%)'],
    [
      data.teacherSummary.total,
      data.teacherSummary.target,
      data.teacherSummary.completed,
      data.teacherSummary.incomplete,
      data.teacherSummary.pending,
      data.teacherSummary.excluded,
      data.teacherSummary.completedPct.toFixed(1),
    ],
    [],
    ['[1-1. 교사망 제외 사유별 명단]'],
    ['성명', '소속/부서', 'IP/PC정보', '제외사유'],
    ...(data.excludedTeachers.length > 0
      ? data.excludedTeachers.map((t) => [
          t.name,
          t.department || '',
          t.ipAddress || t.pcInfo || '',
          t.memo || '사유 미기재',
        ])
      : [['제외 인원 없음', '', '', '']]),
    [],
    ['[2. 분기별 학생망 실무사별 요약]'],
    ['담당실무사', '담당구역', '완료구역', '총대수', '점검완료', '잔여대수', '이행률(%)'],
    ...data.staffStats.map((s) => [
      s.staffName,
      s.zoneCount,
      s.completedZoneCount,
      s.totalPcs,
      s.checkedPcs,
      s.remainingPcs,
      s.completionRate.toFixed(1),
    ]),
    [],
    ['[2-1. 분기별 학생망 구역별 상세]'],
    ['담당실무사', '구역명', '총대수', '점검완료', '잔여대수', '이행률(%)', '상태', '현장메모', '수정일시'],
    ...data.normalizedZones.map((z) => [
      z.assignee || '미배정',
      z.name,
      z.totalCount,
      z.resolvedCompleted,
      z.remainingCount,
      z.completionRate.toFixed(1),
      z.status,
      z.memo || '',
      z.updatedAt || '',
    ]),
  ];

  const csvBody = '\uFEFF' + lines.map((row) => row.map(escapeCsv).join(',')).join('\r\n');
  const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const filename = `보안ON_증빙요약표_${data.month}_${data.quarter}.csv`;
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}
