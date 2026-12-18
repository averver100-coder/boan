import React, { useMemo, useState } from 'react';
import { ClipboardPaste, RotateCcw, UserPlus, X } from 'lucide-react';
import type { TeacherRecord } from '../types/boan';

interface QuickNonCompliantModalProps {
  open: boolean;
  month: string;
  teachers: TeacherRecord[];
  onClose: () => void;
  onApply: (payload: {
    matchedTeacherIds: string[];
    newEntries: Array<{ name: string; ipAddress?: string }>;
    markOthersComplete: boolean;
  }) => Promise<void>;
}

interface ParsedInputToken {
  raw: string;
  name: string;
  ipAddress: string;
}

interface MatchedPreviewItem {
  teacher: TeacherRecord;
  matchedBy: 'IP' | '이름';
  sourceRaw: string;
}

interface UnmatchedPreviewItem {
  key: string;
  name: string;
  ipAddress: string;
  sourceRaw: string;
}

const IPV4_REGEX = /\b(?:\d{1,3}\.){3}\d{1,3}\b/;
const HEADER_KEYWORDS = [
  'ip 주소',
  'ip주소',
  'ip',
  '사용자/용도',
  '사용자',
  '이름',
  '성명',
  '교원명',
  '미이행자',
  '미이행',
  '부서',
];

function cleanHonorific(value: string): string {
  return value
    .replace(/\s*(선생님|교사|교감님|교장님|실무사|님)$/g, '')
    .trim();
}

function isHeaderToken(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (!lower) return true;
  return HEADER_KEYWORDS.includes(lower);
}

function parseQuickNonCompliantText(rawText: string): ParsedInputToken[] {
  const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const tokens: ParsedInputToken[] = [];
  const seen = new Set<string>();

  const pushToken = (name: string, ipAddress: string, raw: string) => {
    const cleanName = cleanHonorific(name);
    const cleanIp = ipAddress.trim();
    if (!cleanName && !cleanIp) return;
    if (!cleanIp && isHeaderToken(cleanName)) return;
    const dedupKey = `${cleanIp.toLowerCase()}|${cleanName.toLowerCase()}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    tokens.push({ raw, name: cleanName, ipAddress: cleanIp });
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Tab-separated row (e.g. "10.120.14.11\t김민수" or "김민수\t10.120.14.11")
    if (line.includes('\t')) {
      const cols = line.split('\t').map((c) => c.trim()).filter(Boolean);
      if (cols.length === 0) continue;
      if (cols.every((c) => isHeaderToken(c))) continue;
      const ipCol = cols.find((c) => IPV4_REGEX.test(c));
      const ipMatch = ipCol ? ipCol.match(IPV4_REGEX)?.[0] || '' : '';
      const nameCol = cols.find((c) => c !== ipCol && !isHeaderToken(c)) || '';
      if (ipMatch || nameCol) {
        pushToken(nameCol, ipMatch, line);
      }
      continue;
    }

    // Comma or semicolon separated: distinguish "IP,Name" pair vs "Name1, Name2, Name3" list
    if (line.includes(',') || line.includes(';')) {
      const parts = line
        .split(/[,;]/)
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length === 2) {
        const firstIsIp = IPV4_REGEX.test(parts[0]);
        const secondIsIp = IPV4_REGEX.test(parts[1]);
        if (firstIsIp !== secondIsIp) {
          const ip = (firstIsIp ? parts[0] : parts[1]).match(IPV4_REGEX)?.[0] || '';
          const name = firstIsIp ? parts[1] : parts[0];
          if (!isHeaderToken(name)) {
            pushToken(name, ip, line);
            continue;
          }
        }
      }
      for (const part of parts) {
        const ipMatch = part.match(IPV4_REGEX)?.[0] || '';
        const rest = part.replace(IPV4_REGEX, '').trim();
        pushToken(rest, ipMatch, part);
      }
      continue;
    }

    // Single line: might contain both IP and name separated by space, or multiple names separated by spaces
    const ipMatch = line.match(IPV4_REGEX)?.[0] || '';
    if (ipMatch) {
      const rest = line.replace(IPV4_REGEX, '').trim();
      pushToken(rest, ipMatch, line);
      continue;
    }

    // Check if header line
    if (isHeaderToken(line)) continue;

    // Multiple short tokens separated by whitespace (e.g. "김민수 박지훈 최유진")
    const spaceParts = line.split(/\s+/).filter(Boolean);
    if (
      spaceParts.length > 1 &&
      spaceParts.every((p) => /^[가-힣]{2,4}(선생님|교사|님)?$/.test(p))
    ) {
      for (const p of spaceParts) {
        pushToken(p, '', p);
      }
    } else {
      pushToken(line, '', line);
    }
  }

  return tokens;
}

export const QuickNonCompliantModal: React.FC<QuickNonCompliantModalProps> = ({
  open,
  month,
  teachers,
  onClose,
  onApply,
}) => {
  const [rawText, setRawText] = useState('');
  const [excludedMatchedIds, setExcludedMatchedIds] = useState<Record<string, boolean>>({});
  const [excludedNewKeys, setExcludedNewKeys] = useState<Record<string, boolean>>({});
  const [markOthersComplete, setMarkOthersComplete] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const { matchedList, unmatchedList } = useMemo(() => {
    const parsed = parseQuickNonCompliantText(rawText);
    const byIp = new Map<string, TeacherRecord>();
    const byName = new Map<string, TeacherRecord>();
    const byCompactName = new Map<string, TeacherRecord>();

    teachers.forEach((t) => {
      const ip = (t.ipAddress || '').trim();
      if (ip && !byIp.has(ip)) byIp.set(ip, t);
      const name = t.name.trim();
      if (name && !byName.has(name)) byName.set(name, t);
      const compact = name.replace(/\s+/g, '');
      if (compact && !byCompactName.has(compact)) byCompactName.set(compact, t);
    });

    const matchedMap = new Map<string, MatchedPreviewItem>();
    const unmatched: UnmatchedPreviewItem[] = [];

    parsed.forEach((token, idx) => {
      let found: TeacherRecord | undefined;
      let matchedBy: 'IP' | '이름' = '이름';

      if (token.ipAddress && byIp.has(token.ipAddress)) {
        found = byIp.get(token.ipAddress);
        matchedBy = 'IP';
      } else if (token.name && byName.has(token.name)) {
        found = byName.get(token.name);
        matchedBy = '이름';
      } else if (token.name) {
        const compact = token.name.replace(/\s+/g, '');
        if (byCompactName.has(compact)) {
          found = byCompactName.get(compact);
          matchedBy = '이름';
        }
      }

      if (found) {
        if (!matchedMap.has(found.id)) {
          matchedMap.set(found.id, {
            teacher: found,
            matchedBy,
            sourceRaw: token.raw,
          });
        }
      } else {
        unmatched.push({
          key: `new-${idx}-${token.ipAddress || token.name}`,
          name: token.name || token.ipAddress,
          ipAddress: token.ipAddress,
          sourceRaw: token.raw,
        });
      }
    });

    return {
      matchedList: Array.from(matchedMap.values()),
      unmatchedList: unmatched,
    };
  }, [rawText, teachers]);

  const activeMatchedIds = useMemo(
    () =>
      matchedList
        .filter((item) => !excludedMatchedIds[item.teacher.id])
        .map((item) => item.teacher.id),
    [matchedList, excludedMatchedIds]
  );

  const activeNewEntries = useMemo(
    () =>
      unmatchedList
        .filter((item) => !excludedNewKeys[item.key])
        .map((item) => ({ name: item.name, ipAddress: item.ipAddress })),
    [unmatchedList, excludedNewKeys]
  );

  const othersToCompleteCount = useMemo(() => {
    const matchedSet = new Set(activeMatchedIds);
    return teachers.filter(
      (t) => !matchedSet.has(t.id) && t.status !== '제외' && t.status !== '이행완료'
    ).length;
  }, [teachers, activeMatchedIds]);

  if (!open) return null;

  const totalApplyCount = activeMatchedIds.length + activeNewEntries.length;

  const handleClose = () => {
    setRawText('');
    setExcludedMatchedIds({});
    setExcludedNewKeys({});
    setMarkOthersComplete(false);
    setErrorMsg('');
    onClose();
  };

  const handleFillSample = () => {
    const sampleLines: string[] = [];
    const candidates = teachers.filter((t) => t.status !== '제외').slice(0, 3);
    if (candidates[0]) sampleLines.push(candidates[0].name);
    if (candidates[1]?.ipAddress) sampleLines.push(candidates[1].ipAddress);
    if (candidates[2]) {
      sampleLines.push(
        candidates[2].ipAddress
          ? `${candidates[2].ipAddress}\t${candidates[2].name}`
          : candidates[2].name
      );
    }
    sampleLines.push('10.120.14.99\t김신규');
    setRawText(sampleLines.join('\n'));
    setExcludedMatchedIds({});
    setExcludedNewKeys({});
    setErrorMsg('');
  };

  const handleSubmit = async () => {
    if (totalApplyCount === 0) {
      setErrorMsg('반영할 미이행 대상이 없습니다. 이름 또는 IP 목록을 붙여넣어 주세요.');
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    try {
      await onApply({
        matchedTeacherIds: activeMatchedIds,
        newEntries: activeNewEntries,
        markOthersComplete,
      });
      handleClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '미이행 대상 반영에 실패했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-6 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-noncompliant-title"
    >
      <div className="w-[90vw] max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 sm:px-7 py-5 border-b border-slate-100 shrink-0">
          <div>
            <h2
              id="quick-noncompliant-title"
              className="text-xl sm:text-2xl font-bold text-slate-900"
            >
              빠른 미이행자 등록
            </h2>
            <p className="text-sm sm:text-[15px] text-slate-500 mt-1">
              내PC지키미에서 확인한 미이행 교원 이름이나 IP만 붙여넣어{' '}
              <span className="font-mono-tabular font-semibold text-slate-700">{month}</span>{' '}
              미이행 대상으로 한 번에 체크·등록합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
            aria-label="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 sm:p-7 space-y-5 overflow-y-auto flex-1">
          {/* Input Textarea */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label
                htmlFor="quick-noncompliant-input"
                className="text-sm sm:text-base font-bold text-slate-800"
              >
                미이행자 이름 또는 IP 붙여넣기
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleFillSample}
                  className="text-sm font-semibold text-blue-700 hover:text-blue-900 underline underline-offset-2 cursor-pointer"
                >
                  입력 예시 채우기
                </button>
                {rawText && (
                  <button
                    type="button"
                    onClick={() => {
                      setRawText('');
                      setExcludedMatchedIds({});
                      setExcludedNewKeys({});
                      setErrorMsg('');
                    }}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    지우기
                  </button>
                )}
              </div>
            </div>

            <textarea
              id="quick-noncompliant-input"
              rows={6}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setErrorMsg('');
              }}
              placeholder={`줄바꿈·쉼표·탭 구분 모두 자동 인식됩니다.\n예)\n김민수, 이서연, 한지민\n10.120.14.21\n10.120.14.30\t황준서`}
              className="w-full min-h-[160px] rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-[15px] sm:text-base leading-relaxed text-slate-900 font-mono-tabular placeholder:font-sans placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          {/* Live Matching Preview */}
          {(matchedList.length > 0 || unmatchedList.length > 0) && (
            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50 text-sm">
                <span className="font-bold text-slate-800">
                  인식 결과 미리보기
                </span>
                <div className="flex items-center gap-2.5 text-sm text-slate-600 font-mono-tabular">
                  <span>기존 명단 매칭 <strong className="text-slate-900">{activeMatchedIds.length}명</strong></span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>신규 미이행 등록 <strong className="text-blue-700">{activeNewEntries.length}명</strong></span>
                </div>
              </div>

              {/* Matched Existing Teachers */}
              {matchedList.length > 0 && (
                <div className="p-4 space-y-2.5">
                  <div className="text-sm font-semibold text-slate-600">
                    기존 명단 매칭 — 미이행으로 체크 ({activeMatchedIds.length}/{matchedList.length}명)
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-lg">
                    {matchedList.map((item) => {
                      const checked = !excludedMatchedIds[item.teacher.id];
                      const alreadyIncomplete = item.teacher.status === '미이행';
                      return (
                        <label
                          key={item.teacher.id}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-slate-50 cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setExcludedMatchedIds((prev) => ({
                                  ...prev,
                                  [item.teacher.id]: !prev[item.teacher.id],
                                }))
                              }
                              className="h-4.5 w-4.5 rounded border-slate-300 text-[#1D4ED8] focus:ring-blue-500 shrink-0"
                            />
                            <span className="text-[15px] font-semibold text-slate-900 whitespace-nowrap">
                              {item.teacher.name}
                            </span>
                            <span className="text-sm font-mono-tabular text-slate-500 truncate">
                              {item.teacher.ipAddress || item.teacher.department || '—'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-sm shrink-0">
                            <span className="text-slate-400">{item.matchedBy} 매칭</span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span
                              className={
                                alreadyIncomplete
                                  ? 'text-slate-500 font-medium'
                                  : 'text-rose-700 font-semibold'
                              }
                            >
                              {alreadyIncomplete
                                ? '이미 미이행'
                                : `${item.teacher.status} → 미이행`}
                            </span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Unmatched -> New Non-Compliant Registration */}
              {unmatchedList.length > 0 && (
                <div className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-blue-800">
                      이번 달 명단에 없는 신규 대상 — 미이행으로 바로 추가 ({activeNewEntries.length}/{unmatchedList.length}명)
                    </span>
                  </div>
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-lg">
                    {unmatchedList.map((item) => {
                      const checked = !excludedNewKeys[item.key];
                      return (
                        <label
                          key={item.key}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-slate-50 cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setExcludedNewKeys((prev) => ({
                                  ...prev,
                                  [item.key]: !prev[item.key],
                                }))
                              }
                              className="h-4.5 w-4.5 rounded border-slate-300 text-[#1D4ED8] focus:ring-blue-500 shrink-0"
                            />
                            <span className="text-[15px] font-semibold text-slate-900 whitespace-nowrap">
                              {item.name}
                            </span>
                            {item.ipAddress && item.ipAddress !== item.name && (
                              <span className="text-sm font-mono-tabular text-slate-500">
                                {item.ipAddress}
                              </span>
                            )}
                          </div>
                          <span className="text-sm font-semibold text-blue-700 shrink-0">
                            신규 등록 (미이행)
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Optional Sync Mode */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={markOthersComplete}
                onChange={(e) => setMarkOthersComplete(e.target.checked)}
                className="mt-1 h-4.5 w-4.5 rounded border-slate-300 text-[#1D4ED8] focus:ring-blue-500 shrink-0"
              />
              <span className="text-sm leading-relaxed text-slate-700">
                <strong className="text-[15px] font-bold text-slate-900 block mb-0.5">
                  붙여넣은 목록 외 나머지 대상은 자동으로 &lsquo;이행완료&rsquo; 처리
                </strong>
                내PC지키미의 이번 달 전체 미이행자 명단을 그대로 붙여넣었을 때 체크하면, &lsquo;제외&rsquo; 인원을 뺀 나머지{' '}
                <span className="font-mono-tabular font-bold text-slate-900">
                  {othersToCompleteCount}명
                </span>
                을 한 번에 이행완료로 정리합니다.
              </span>
            </label>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 font-medium">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 sm:px-7 py-4 border-t border-slate-100 bg-slate-50/60 shrink-0">
          <span className="text-sm text-slate-600 font-mono-tabular">
            {totalApplyCount > 0
              ? `총 ${totalApplyCount}명 미이행 반영 예정`
              : '이름 또는 IP를 입력하면 매칭 결과가 표시됩니다.'}
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              disabled={submitting || totalApplyCount === 0}
              onClick={handleSubmit}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] px-5 py-2.5 text-sm sm:text-[15px] font-bold text-white hover:bg-[#1E40AF] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {activeNewEntries.length > 0 ? (
                <UserPlus className="w-4 h-4" />
              ) : (
                <ClipboardPaste className="w-4 h-4" />
              )}
              {submitting
                ? '반영 중...'
                : `미이행 대상 ${totalApplyCount}명 일괄 반영`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
