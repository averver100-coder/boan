import type {
  StudentIpCheckRecord,
  StudentZoneRecord,
  TeacherRecord,
} from '../types/boan';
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
  studentIpChecks: StudentIpCheckRecord[] = []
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

  const filename = `보안ON_내PC지키미_점검현황_${data.month}_${data.quarter}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

export function downloadOfficialReportCsv(data: OfficialReportData): string {
  const escapeCsv = (val: string | number) =>
    `"${String(val ?? '').replace(/"/g, '""')}"`;

  const lines: Array<Array<string | number>> = [
    [
      `${SCHOOL_NAME} 내PC지키미 점검 증빙 요약표`,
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

interface PdfPageSlice {
  y: number;
  height: number;
}

function computeRowAwareSlices(
  clone: HTMLElement,
  totalHeightPx: number,
  maxSliceHeightPx: number
): PdfPageSlice[] {
  if (totalHeightPx <= maxSliceHeightPx) {
    return [{ y: 0, height: totalHeightPx }];
  }

  const cloneTop = clone.getBoundingClientRect().top;
  const atomicNodes = clone.querySelectorAll('tr, header, footer, h2, h3');
  const blocks: Array<{ top: number; bottom: number }> = [];

  atomicNodes.forEach((node) => {
    const rect = node.getBoundingClientRect();
    if (rect.height <= 0) return;
    const top = Math.max(0, rect.top - cloneTop);
    const bottom = Math.min(totalHeightPx, rect.bottom - cloneTop);
    if (bottom > top) {
      blocks.push({ top, bottom });
    }
  });

  const slices: PdfPageSlice[] = [];
  let cursorY = 0;

  while (cursorY < totalHeightPx - 2) {
    const rawEnd = Math.min(cursorY + maxSliceHeightPx, totalHeightPx);
    let sliceEnd = rawEnd;

    if (rawEnd < totalHeightPx) {
      let bestBreak = rawEnd;
      for (const block of blocks) {
        if (block.top < bestBreak && block.bottom > bestBreak && block.top > cursorY + 80) {
          bestBreak = Math.floor(block.top) - 2;
        }
      }
      if (bestBreak > cursorY + 40 && bestBreak < rawEnd) {
        sliceEnd = bestBreak;
      }
    }

    const sliceHeight = Math.max(1, Math.ceil(sliceEnd - cursorY));
    slices.push({ y: Math.floor(cursorY), height: sliceHeight });
    cursorY = sliceEnd;
  }

  return slices;
}

const PDF_GENERATION_TIMEOUT_MS = 8000;

/**
 * Skips the main React #root tree and external cross-origin CDN links (e.g. Google Fonts / jsDelivr)
 * inside html2canvas's cloned iframe so iframe.onload and documentClone.fonts.ready never stall
 * in deployed or restricted school-network environments.
 */
function shouldIgnoreElementForPdf(el: Element): boolean {
  if (el.id === 'root') return true;
  if (el.tagName === 'LINK') {
    const rel = (el.getAttribute('rel') || '').toLowerCase();
    const href = (el.getAttribute('href') || '').trim();
    if (
      rel.includes('icon') ||
      rel.includes('manifest') ||
      rel.includes('preconnect') ||
      rel.includes('dns-prefetch')
    ) {
      return true;
    }
    const isExternalUrl =
      /^https?:\/\//i.test(href) &&
      typeof window !== 'undefined' &&
      !href.startsWith(window.location.origin);
    if (isExternalUrl) {
      return true;
    }
  }
  return false;
}

/**
 * Generates an A4 portrait PDF file directly from the official report DOM element
 * using locally bundled html2canvas-pro + jsPDF (no CDN dynamic scripts, no window.print()).
 * Includes an 8-second Promise.race timeout + AbortController safety guard so the UI
 * can never hang indefinitely.
 */
export async function downloadOfficialReportPdf(
  element: HTMLElement,
  options: { month: string; quarter: string }
): Promise<string> {
  const CAPTURE_WIDTH_PX = 1140;
  const SCALE = 1.5;
  const A4_WIDTH_MM = 210;
  const A4_HEIGHT_MM = 297;
  const MARGIN_X_MM = 8;
  const MARGIN_TOP_MM = 9;
  const MARGIN_BOTTOM_MM = 11;
  const PRINTABLE_WIDTH_MM = A4_WIDTH_MM - MARGIN_X_MM * 2; // 194mm
  const PRINTABLE_HEIGHT_MM = A4_HEIGHT_MM - MARGIN_TOP_MM - MARGIN_BOTTOM_MM; // 277mm

  const abortController = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  const wrapper = document.createElement('div');
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.setAttribute('data-pdf-capture-wrapper', 'true');
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-12000px';
  wrapper.style.top = '0';
  wrapper.style.width = `${CAPTURE_WIDTH_PX}px`;
  wrapper.style.backgroundColor = '#ffffff';
  wrapper.style.zIndex = '-1';
  wrapper.style.pointerEvents = 'none';
  wrapper.style.overflow = 'visible';

  const clone = element.cloneNode(true) as HTMLElement;
  clone.style.width = `${CAPTURE_WIDTH_PX}px`;
  clone.style.maxWidth = 'none';
  clone.style.height = 'auto';
  clone.style.maxHeight = 'none';
  clone.style.overflow = 'visible';
  clone.style.margin = '0';
  clone.style.padding = '12px 14px';
  clone.style.border = 'none';
  clone.style.borderRadius = '0';
  clone.style.boxShadow = 'none';
  clone.style.backgroundColor = '#ffffff';

  // Ensure nested tables and scroll containers render completely unclipped
  clone.querySelectorAll<HTMLElement>('*').forEach((child) => {
    const cls = typeof child.className === 'string' ? child.className : '';
    if (
      cls.includes('overflow-x-auto') ||
      cls.includes('overflow-y-auto') ||
      cls.includes('overflow-hidden')
    ) {
      child.style.overflow = 'visible';
      child.style.maxHeight = 'none';
    }
  });

  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);

  const runGeneration = async (): Promise<string> => {
    // Never wait indefinitely on remote web fonts
    if (document.fonts && document.fonts.ready) {
      await Promise.race([
        document.fonts.ready.catch(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, 600)),
      ]);
    }
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });

    if (abortController.signal.aborted) {
      throw new Error('PDF 생성 시간이 초과되었습니다.');
    }

    const contentWidthPx = Math.max(CAPTURE_WIDTH_PX, Math.ceil(clone.scrollWidth));
    const totalHeightPx = Math.max(1, Math.ceil(clone.scrollHeight));
    const pxPerMm = contentWidthPx / PRINTABLE_WIDTH_MM;
    const maxSliceHeightPx = Math.floor(PRINTABLE_HEIGHT_MM * pxPerMm);

    const slices = computeRowAwareSlices(clone, totalHeightPx, maxSliceHeightPx);

    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('html2canvas-pro'),
      import('jspdf'),
    ]);

    if (abortController.signal.aborted) {
      throw new Error('PDF 생성 시간이 초과되었습니다.');
    }

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const baseCanvasOptions = {
      scale: SCALE,
      backgroundColor: '#ffffff',
      useCORS: true,
      allowTaint: true,
      logging: false,
      imageTimeout: 3000,
      windowWidth: contentWidthPx,
      scrollX: 0,
      scrollY: 0,
      ignoreElements: shouldIgnoreElementForPdf,
      signal: abortController.signal,
      onclone: (clonedDoc: Document) => {
        clonedDoc.documentElement.style.height = 'auto';
        clonedDoc.documentElement.style.overflow = 'visible';
        clonedDoc.body.style.height = 'auto';
        clonedDoc.body.style.overflow = 'visible';
        clonedDoc.body.style.background = '#ffffff';
      },
    };

    const useSinglePassCapture = totalHeightPx * SCALE <= 14000;
    let fullCanvas: HTMLCanvasElement | null = null;

    if (useSinglePassCapture) {
      fullCanvas = await html2canvas(clone, {
        ...baseCanvasOptions,
        width: contentWidthPx,
        height: totalHeightPx,
      });
    }

    for (let idx = 0; idx < slices.length; idx += 1) {
      if (abortController.signal.aborted) {
        throw new Error('PDF 생성 시간이 초과되었습니다.');
      }

      const slice = slices[idx];
      if (idx > 0) {
        pdf.addPage('a4', 'portrait');
      }

      let pageCanvas: HTMLCanvasElement;
      if (fullCanvas) {
        const srcY = Math.round(slice.y * SCALE);
        const srcH = Math.min(
          fullCanvas.height - srcY,
          Math.max(1, Math.round(slice.height * SCALE))
        );
        pageCanvas = document.createElement('canvas');
        pageCanvas.width = fullCanvas.width;
        pageCanvas.height = Math.max(1, srcH);
        const ctx = pageCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          ctx.drawImage(
            fullCanvas,
            0,
            srcY,
            fullCanvas.width,
            srcH,
            0,
            0,
            pageCanvas.width,
            srcH
          );
        }
      } else {
        pageCanvas = await html2canvas(clone, {
          ...baseCanvasOptions,
          x: 0,
          y: slice.y,
          width: contentWidthPx,
          height: slice.height,
        });
      }

      const imgData = pageCanvas.toDataURL('image/jpeg', 0.95);
      const renderedHeightMm = Math.min(
        PRINTABLE_HEIGHT_MM,
        (pageCanvas.height / pageCanvas.width) * PRINTABLE_WIDTH_MM
      );

      pdf.addImage(
        imgData,
        'JPEG',
        MARGIN_X_MM,
        MARGIN_TOP_MM,
        PRINTABLE_WIDTH_MM,
        renderedHeightMm,
        undefined,
        'FAST'
      );

      pdf.setFontSize(8);
      pdf.setTextColor(120, 130, 145);
      pdf.text(
        `${idx + 1} / ${slices.length}`,
        A4_WIDTH_MM - MARGIN_X_MM,
        A4_HEIGHT_MM - 5,
        { align: 'right' }
      );
    }

    const filename = `보안ON_증빙요약표_${options.month}_${options.quarter}.pdf`;
    pdf.save(filename);
    return filename;
  };

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      abortController.abort();
      reject(
        new Error(
          'PDF 생성 시간이 초과되었습니다(8초). 우측 상단 [인쇄] 버튼으로 A4 인쇄/PDF 저장을 이용해 주세요.'
        )
      );
    }, PDF_GENERATION_TIMEOUT_MS);
  });

  try {
    return await Promise.race([runGeneration(), timeoutPromise]);
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
    if (wrapper.parentNode) {
      wrapper.parentNode.removeChild(wrapper);
    }
  }
}

/**
 * Clean A4 browser print fallback using an isolated hidden print iframe.
 * Copies the current document's local stylesheets + dedicated A4 @media print rules
 * and prints ONLY the official report HTML without popup-blocker issues.
 */
export function printOfficialReport(
  element: HTMLElement,
  options: { title: string }
): void {
  const existing = document.getElementById('boan-print-frame');
  if (existing && existing.parentNode) {
    existing.parentNode.removeChild(existing);
  }

  const iframe = document.createElement('iframe');
  iframe.id = 'boan-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  document.body.appendChild(iframe);

  const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
  const frameWin = iframe.contentWindow;
  if (!frameDoc || !frameWin) {
    if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    throw new Error('인쇄 프레임을 초기화할 수 없습니다.');
  }

  // Copy local <style> blocks and same-origin <link rel="stylesheet"> tags
  const styleMarkupParts: string[] = [];
  document.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => {
    if (node.tagName === 'STYLE') {
      styleMarkupParts.push(`<style>${node.textContent || ''}</style>`);
    } else if (node.tagName === 'LINK') {
      const href = (node.getAttribute('href') || '').trim();
      const isExternal =
        /^https?:\/\//i.test(href) && !href.startsWith(window.location.origin);
      if (!isExternal && href) {
        const absoluteHref = new URL(href, window.location.origin).href;
        styleMarkupParts.push(`<link rel="stylesheet" href="${absoluteHref}" />`);
      }
    }
  });

  const safeTitle = options.title.replace(/[<>&"']/g, '');
  const clonedReport = element.cloneNode(true) as HTMLElement;
  clonedReport.style.maxWidth = 'none';
  clonedReport.style.width = '100%';
  clonedReport.style.margin = '0';
  clonedReport.style.padding = '0';
  clonedReport.style.border = 'none';
  clonedReport.style.borderRadius = '0';
  clonedReport.style.boxShadow = 'none';
  clonedReport.querySelectorAll<HTMLElement>('*').forEach((child) => {
    const cls = typeof child.className === 'string' ? child.className : '';
    if (
      cls.includes('overflow-x-auto') ||
      cls.includes('overflow-y-auto') ||
      cls.includes('overflow-hidden')
    ) {
      child.style.overflow = 'visible';
      child.style.maxHeight = 'none';
    }
  });

  const printCss = `
    @page {
      size: A4 portrait;
      margin: 8mm;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      width: 100% !important;
      height: auto !important;
      min-height: 0 !important;
      overflow: visible !important;
      display: block !important;
      background: #ffffff !important;
      color: #0f172a !important;
      font-family: "Pretendard Variable", "Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    * {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    thead {
      display: table-header-group;
    }
    tr, header, footer {
      break-inside: avoid;
      page-break-inside: avoid;
    }
  `;

  frameDoc.open();
  frameDoc.write(`<!doctype html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle}</title>
  ${styleMarkupParts.join('\n')}
  <style>${printCss}</style>
</head>
<body>
  ${clonedReport.outerHTML}
</body>
</html>`);
  frameDoc.close();

  let printed = false;
  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  };

  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    try {
      frameWin.addEventListener('afterprint', cleanup, { once: true });
      frameWin.focus();
      frameWin.print();
    } finally {
      setTimeout(cleanup, 60000);
    }
  };

  iframe.onload = () => {
    setTimeout(triggerPrint, 120);
  };
  // Fallback if onload already fired synchronously on doc.close()
  setTimeout(triggerPrint, 350);
}


