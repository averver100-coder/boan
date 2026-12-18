export interface ParsedReminderTarget {
  id: string;
  name: string;
  department: string;
  score: number | null;
  statusText: string;
  vulnerabilities: string;
  category: 'score_low' | 'unchecked';
  matchedTeacherId?: string;
}

export interface ReminderPasteParseResult {
  totalParsed: number;
  excluded100Count: number;
  excluded100Names: string[];
  targets: ParsedReminderTarget[];
  lowScoreCount: number;
  uncheckedCount: number;
}

const HEADER_NAME_RE = /^(성명|이름|교원명?|사용자(\/용도)?|대상자|담당자)$/;
const HEADER_DEPT_RE = /^(부서|소속|학년|교실|직위|소속부서)$/;
const HEADER_SCORE_RE = /^(점수|보안점수|총점|내pc지키미점수|점검점수|score)$/i;
const HEADER_STATUS_RE = /^(상태|점검상태|이행상태|결과|여부|이행여부)$/;
const HEADER_REASON_RE = /^(취약항목|취약\s*항목|감점\s*사유|감점\s*항목|미조치\s*항목|사유|내용|메모|비고|상세|원인)$/;

const COMPLETED_STATUS_RE = /^(이행완료|완료|양호|정상|통과|적합|100점?|pass|ok|제외)$/i;
const UNCHECKED_MARKER_RE = /^(미점검|미시행|미실시|미이행|미측정|점검안함|없음|대상|미달|점수미달|-|—|n\/a)$/i;
const IP_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function splitRowColumns(line: string): string[] {
  if (line.includes('\t')) {
    return line.split('\t').map((c) => c.trim());
  }
  if (line.includes('|')) {
    return line.split('|').map((c) => c.trim());
  }
  if (/\s{2,}/.test(line)) {
    return line.split(/\s{2,}/).map((c) => c.trim());
  }
  return [line.trim()];
}

function parseScoreValue(raw: string): number | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  // Exact numeric or "85점", "100 점", "85.0점", "85/100"
  const scoreMatch = trimmed.match(/^(\d{1,3})(?:\.\d+)?\s*(?:점|\/\s*100)?$/);
  if (!scoreMatch) return null;
  const val = Number(scoreMatch[1]);
  if (!Number.isFinite(val) || val < 0 || val > 100) return null;
  return val;
}

function cleanTeacherName(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^(교사|선생님|교감|교장)\s+/, '')
    .replace(/\s*(선생님|교사)$/, '')
    .trim();
}

function isLikelyHeaderRow(cols: string[]): boolean {
  let hits = 0;
  for (const col of cols) {
    const normalized = col.replace(/\s+/g, '').toLowerCase();
    if (
      HEADER_NAME_RE.test(normalized) ||
      HEADER_DEPT_RE.test(normalized) ||
      HEADER_SCORE_RE.test(normalized) ||
      HEADER_STATUS_RE.test(normalized) ||
      HEADER_REASON_RE.test(normalized)
    ) {
      hits += 1;
    }
  }
  return hits >= 2 || (cols.length === 1 && HEADER_NAME_RE.test(cols[0].replace(/\s+/g, '')));
}

function parseSingleCellLine(rawLine: string): {
  name: string;
  department: string;
  score: number | null;
  statusText: string;
  vulnerabilities: string;
} | null {
  let working = rawLine.trim();
  if (!working) return null;

  // Strip leading numbering like "1. " or "1) " or "- " or "· "
  working = working.replace(/^(?:\d+[.)]\s*|[-•·*]\s*)/, '').trim();
  if (!working) return null;

  // Pattern: "홍길동(85점) - Windows 업데이트 미설치" or "홍길동 85점 Windows 업데이트 미설치"
  let score: number | null = null;
  const scoreInline = working.match(/(?:^|[\s(,:/-])(\d{1,3})\s*점(?=$|[\s),:/-])/);
  if (scoreInline) {
    const num = Number(scoreInline[1]);
    if (num >= 0 && num <= 100) {
      score = num;
    }
  }

  // Split by comma only if it looks like "홍길동, 85점, 사유" (not comma-only name list)
  if (working.includes(',') && !scoreInline && !/\s/.test(working.split(',')[0].trim())) {
    // Could be "홍길동, 김철수, 박영희" — handled by caller if needed, here parse first
  }

  const parenMatch = working.match(/^([^\s(,:/-]+)\s*\(([^)]+)\)\s*[-:/]?\s*(.*)$/);
  if (parenMatch) {
    const name = cleanTeacherName(parenMatch[1]);
    const inside = parenMatch[2].trim();
    const rest = parenMatch[3].trim();
    const insideScore = parseScoreValue(inside);
    if (insideScore !== null) {
      score = insideScore;
    }
    const statusText = insideScore !== null ? `${insideScore}점` : inside;
    return {
      name,
      department: '',
      score,
      statusText,
      vulnerabilities: rest || (insideScore === null && !UNCHECKED_MARKER_RE.test(inside) ? inside : ''),
    };
  }

  const tokens = working.split(/\s+/);
  if (tokens.length === 1) {
    const name = cleanTeacherName(tokens[0]);
    if (!name || parseScoreValue(name) !== null || IP_RE.test(name)) return null;
    return {
      name,
      department: '',
      score: null,
      statusText: '미점검',
      vulnerabilities: '',
    };
  }

  const name = cleanTeacherName(tokens[0]);
  if (!name || IP_RE.test(name)) return null;

  let statusText = '';
  const reasonTokens: string[] = [];
  for (let i = 1; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const parsedScore = parseScoreValue(tok);
    if (score === null && parsedScore !== null) {
      score = parsedScore;
      continue;
    }
    if (!statusText && (COMPLETED_STATUS_RE.test(tok) || UNCHECKED_MARKER_RE.test(tok))) {
      statusText = tok;
      continue;
    }
    reasonTokens.push(tok);
  }

  return {
    name,
    department: '',
    score,
    statusText: statusText || (score !== null ? `${score}점` : '미점검'),
    vulnerabilities: reasonTokens.join(' ').trim(),
  };
}

/**
 * Parses pasted Excel / Google Sheets / plain text teacher lists.
 * - Automatically excludes rows with score === 100 (or explicit completed/excluded status when no score < 100).
 * - Keeps score < 100 (점수 미달) and unchecked (미점검) teachers with extracted vulnerability reasons.
 */
export function parsePastedReminderTargets(
  rawText: string,
  rosterTeachers: Array<{ id: string; name: string; department?: string }> = []
): ReminderPasteParseResult {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return {
      totalParsed: 0,
      excluded100Count: 0,
      excluded100Names: [],
      targets: [],
      lowScoreCount: 0,
      uncheckedCount: 0,
    };
  }

  // Handle single-line comma-separated name list (e.g. "홍길동, 김철수, 박영희")
  const rawLines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const normalizedLines: string[] = [];
  for (const line of rawLines) {
    if (
      !line.includes('\t') &&
      !line.includes('|') &&
      !/\s{2,}/.test(line) &&
      line.includes(',') &&
      !/\d+\s*점/.test(line)
    ) {
      const parts = line
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const allShortNames = parts.length >= 2 && parts.every((p) => p.length <= 10 && !/\s/.test(p));
      if (allShortNames) {
        normalizedLines.push(...parts);
        continue;
      }
    }
    normalizedLines.push(line);
  }

  // Header detection
  let startIdx = 0;
  let colMap: {
    nameIdx: number;
    deptIdx: number;
    scoreIdx: number;
    statusIdx: number;
    reasonIdx: number;
  } | null = null;

  if (normalizedLines.length > 0) {
    const firstCols = splitRowColumns(normalizedLines[0]);
    if (isLikelyHeaderRow(firstCols)) {
      startIdx = 1;
      colMap = {
        nameIdx: -1,
        deptIdx: -1,
        scoreIdx: -1,
        statusIdx: -1,
        reasonIdx: -1,
      };
      firstCols.forEach((col, i) => {
        const key = col.replace(/\s+/g, '').toLowerCase();
        if (colMap!.nameIdx === -1 && HEADER_NAME_RE.test(key)) colMap!.nameIdx = i;
        else if (colMap!.deptIdx === -1 && HEADER_DEPT_RE.test(key)) colMap!.deptIdx = i;
        else if (colMap!.scoreIdx === -1 && HEADER_SCORE_RE.test(key)) colMap!.scoreIdx = i;
        else if (colMap!.statusIdx === -1 && HEADER_STATUS_RE.test(key)) colMap!.statusIdx = i;
        else if (colMap!.reasonIdx === -1 && HEADER_REASON_RE.test(key)) colMap!.reasonIdx = i;
      });
    }
  }

  const rosterByName = new Map<string, { id: string; name: string; department?: string }>();
  rosterTeachers.forEach((t) => {
    const key = cleanTeacherName(t.name);
    if (key && !rosterByName.has(key)) {
      rosterByName.set(key, t);
    }
  });

  const targetMap = new Map<string, ParsedReminderTarget>();
  const excluded100Set = new Set<string>();
  let totalParsed = 0;

  for (let i = startIdx; i < normalizedLines.length; i += 1) {
    const line = normalizedLines[i];
    const cols = splitRowColumns(line);

    let name = '';
    let department = '';
    let score: number | null = null;
    let statusText = '';
    let vulnerabilities = '';

    if (cols.length === 1) {
      const parsed = parseSingleCellLine(cols[0]);
      if (!parsed || !parsed.name) continue;
      name = parsed.name;
      department = parsed.department;
      score = parsed.score;
      statusText = parsed.statusText;
      vulnerabilities = parsed.vulnerabilities;
    } else if (colMap) {
      const rawName = colMap.nameIdx >= 0 ? cols[colMap.nameIdx] || '' : '';
      name = cleanTeacherName(rawName);
      department = colMap.deptIdx >= 0 ? (cols[colMap.deptIdx] || '').trim() : '';
      const rawScore = colMap.scoreIdx >= 0 ? cols[colMap.scoreIdx] || '' : '';
      score = parseScoreValue(rawScore);
      statusText = colMap.statusIdx >= 0 ? (cols[colMap.statusIdx] || '').trim() : '';
      if (score === null && statusText) {
        score = parseScoreValue(statusText);
      }

      const reasonParts: string[] = [];
      if (colMap.reasonIdx >= 0 && cols[colMap.reasonIdx]) {
        reasonParts.push(cols[colMap.reasonIdx].trim());
      }
      cols.forEach((c, idx) => {
        if (!c) return;
        if (
          idx === colMap!.nameIdx ||
          idx === colMap!.deptIdx ||
          idx === colMap!.scoreIdx ||
          idx === colMap!.statusIdx ||
          idx === colMap!.reasonIdx
        ) {
          return;
        }
        if (IP_RE.test(c) || /^\d+$/.test(c)) return;
        reasonParts.push(c);
      });
      vulnerabilities = reasonParts.filter(Boolean).join(', ');
    } else {
      // Headerless multi-column row (e.g. "홍길동\t85점\tWindows 업데이트 미설치, 화면보호기 미설정")
      const unusedCols: string[] = [];
      for (const col of cols) {
        if (!col) continue;
        if (IP_RE.test(col)) continue;

        const parsedScore = parseScoreValue(col);
        if (score === null && parsedScore !== null) {
          score = parsedScore;
          continue;
        }

        if (!name && !COMPLETED_STATUS_RE.test(col) && !UNCHECKED_MARKER_RE.test(col)) {
          // Check if first column looks like a department (ends with 부/실/팀/학년) when second col looks like Korean name
          const candidate = cleanTeacherName(col);
          if (candidate) {
            name = candidate;
            continue;
          }
        }

        if (!statusText && (COMPLETED_STATUS_RE.test(col) || UNCHECKED_MARKER_RE.test(col))) {
          statusText = col;
          continue;
        }

        unusedCols.push(col);
      }

      // If first column was department (e.g., "교무부\t홍길동\t85점\t...") and unusedCols[0] is a 2~4 char Korean name
      if (
        name &&
        /(부|실|팀|학년|반|과)$/.test(name) &&
        unusedCols.length > 0 &&
        /^[가-힣]{2,4}$/.test(cleanTeacherName(unusedCols[0]))
      ) {
        department = name;
        name = cleanTeacherName(unusedCols.shift() || '');
      }

      vulnerabilities = unusedCols.join(', ').trim();
    }

    if (!name) continue;

    // Skip rows that are clearly just pure numbers or headers
    if (/^\d+$/.test(name)) continue;

    totalParsed += 1;

    // Exclude 100-point teachers (or explicit completed/excluded without low score)
    const is100Point =
      (score !== null && score >= 100) ||
      (score === null && COMPLETED_STATUS_RE.test(statusText.replace(/\s+/g, '')));

    if (is100Point) {
      excluded100Set.add(name);
      targetMap.delete(name);
      continue;
    }

    const matchedRoster = rosterByName.get(name);
    const resolvedDept = department || matchedRoster?.department || '';
    const category: 'score_low' | 'unchecked' =
      score !== null && score < 100 ? 'score_low' : 'unchecked';

    // Clean vulnerability string (avoid repeating generic status labels)
    let cleanVuln = vulnerabilities;
    if (!cleanVuln && statusText && !UNCHECKED_MARKER_RE.test(statusText) && parseScoreValue(statusText) === null) {
      cleanVuln = statusText;
    }

    const existing = targetMap.get(name);
    if (!existing) {
      targetMap.set(name, {
        id: matchedRoster?.id || `PASTE_${i}_${name}`,
        name,
        department: resolvedDept,
        score,
        statusText: statusText || (score !== null ? `${score}점` : '미점검'),
        vulnerabilities: cleanVuln,
        category,
        matchedTeacherId: matchedRoster?.id,
      });
    } else {
      // Merge: prefer lower score and richer vulnerability text
      const mergedScore =
        existing.score !== null && score !== null
          ? Math.min(existing.score, score)
          : score ?? existing.score;
      const mergedVuln = [existing.vulnerabilities, cleanVuln]
        .filter(Boolean)
        .filter((v, idx, arr) => arr.indexOf(v) === idx)
        .join(', ');
      targetMap.set(name, {
        ...existing,
        score: mergedScore,
        category: mergedScore !== null && mergedScore < 100 ? 'score_low' : 'unchecked',
        vulnerabilities: mergedVuln,
      });
    }
  }

  const targets = Array.from(targetMap.values());
  const lowScoreCount = targets.filter((t) => t.category === 'score_low').length;
  const uncheckedCount = targets.filter((t) => t.category === 'unchecked').length;

  return {
    totalParsed,
    excluded100Count: excluded100Set.size,
    excluded100Names: Array.from(excluded100Set),
    targets,
    lowScoreCount,
    uncheckedCount,
  };
}
