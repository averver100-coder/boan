import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Copy,
  Send,
  User,
  Users,
  X,
} from 'lucide-react';
import type { RemindStage, TeacherRecord } from '../types/boan';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  applyNoticeTemplateVariables,
  buildIndividualTeacherNotice,
  buildTeacherCoolMessengerNotice,
  formatNonCompliantFlatNames,
  formatRemindCountBadge,
  REMIND_STAGE_OPTIONS,
  sortNonCompliantScoreFirst,
} from '../utils/messengerHelper.js';
import {
  parsePastedReminderTargets,
  type ParsedReminderTarget,
} from '../utils/reminderTargetParser';

type NoticeMode = 'common' | 'individual';
type RecipientSeparator = 'comma' | 'newline';

interface TeacherReminderModalProps {
  open: boolean;
  month: string;
  teachers: TeacherRecord[];
  stage: RemindStage;
  onChangeStage: (stage: RemindStage) => void;
  onClose: () => void;
  onCopyAndRecord: (payload: {
    text: string;
    targetIds: string[];
    stage: RemindStage;
  }) => Promise<boolean | void> | boolean | void;
  onCopiedOnly: () => void;
  onNotify?: (message: string, tone?: 'default' | 'error') => void;
}

export const TeacherReminderModal: React.FC<TeacherReminderModalProps> = ({
  open,
  month,
  teachers,
  stage,
  onChangeStage,
  onClose,
  onCopyAndRecord,
  onCopiedOnly,
  onNotify,
}) => {
  const nonCompliantTeachers = useMemo(
    () => teachers.filter((t) => t.status === '미이행' || t.status === '점수미달'),
    [teachers]
  );

  // Paste input & target selection state
  const [pastedText, setPastedText] = useState('');
  const [excludedPasteIds, setExcludedPasteIds] = useState<Record<string, boolean>>({});
  const [excludedRosterIds, setExcludedRosterIds] = useState<Record<string, boolean>>({});

  // Notice mode & recipient copy options
  const [noticeMode, setNoticeMode] = useState<NoticeMode>('common');
  const [recipientSeparator, setRecipientSeparator] = useState<RecipientSeparator>('comma');
  const [deadlineText, setDeadlineText] = useState('');

  // Common notice editing state
  const [editedText, setEditedText] = useState('');
  const [isCustomEdited, setIsCustomEdited] = useState(false);

  // Copy / submit UI feedback state
  const [submitting, setSubmitting] = useState(false);
  const [justCopiedCommon, setJustCopiedCommon] = useState(false);
  const [justCopiedRecipients, setJustCopiedRecipients] = useState(false);
  const [copiedCardIds, setCopiedCardIds] = useState<Record<string, boolean>>({});
  const [recentCopiedCardId, setRecentCopiedCardId] = useState<string | null>(null);

  const hasPastedInput = pastedText.trim().length > 0;

  const pasteParseResult = useMemo(
    () => parsePastedReminderTargets(pastedText, teachers),
    [pastedText, teachers]
  );

  // Unified active target list:
  // If user pasted Excel/Sheets/text data, use parsed (<100pt & unchecked) targets;
  // otherwise fall back to 보안ON current-month non-compliant teachers.
  const activeTargets = useMemo<ParsedReminderTarget[]>(() => {
    const list: ParsedReminderTarget[] = hasPastedInput
      ? pasteParseResult.targets.filter((t) => !excludedPasteIds[t.id])
      : nonCompliantTeachers
          .filter((t) => !excludedRosterIds[t.id])
          .map((t) => {
            const memoText = (t.memo || '').trim();
            const scoreMatch = memoText.match(/(\d{1,3})\s*점/);
            const parsedScore =
              scoreMatch && Number(scoreMatch[1]) >= 0 && Number(scoreMatch[1]) < 100
                ? Number(scoreMatch[1])
                : null;
            return {
              id: t.id,
              name: t.name,
              department: t.department || '',
              score: parsedScore,
              statusText: t.status,
              vulnerabilities: memoText,
              category:
                t.status === '점수미달' || parsedScore !== null
                  ? ('score_low' as const)
                  : ('unchecked' as const),
              matchedTeacherId: t.id,
            };
          });
    return sortNonCompliantScoreFirst(list);
  }, [
    hasPastedInput,
    pasteParseResult.targets,
    excludedPasteIds,
    nonCompliantTeachers,
    excludedRosterIds,
  ]);

  // Matched teacher IDs in 보안ON roster for +1 reminder count logging
  const recordableTargetIds = useMemo(() => {
    const ids = new Set<string>();
    activeTargets.forEach((t) => {
      if (t.matchedTeacherId) ids.add(t.matchedTeacherId);
    });
    return Array.from(ids);
  }, [activeTargets]);

  const appUrl = useMemo(
    () =>
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : '',
    []
  );

  // Common notice text (with {YYYY}, {MM}, {대상자수} automatically substituted)
  const generatedCommonText = useMemo(() => {
    if (hasPastedInput) {
      return buildTeacherCoolMessengerNotice({
        month,
        teachers,
        appUrl,
        stage,
        deadlineText,
        customTargets: activeTargets,
      });
    }
    return buildTeacherCoolMessengerNotice({
      month,
      teachers,
      appUrl,
      stage,
      deadlineText,
      targetIds:
        nonCompliantTeachers.length > 0 && recordableTargetIds.length > 0
          ? recordableTargetIds
          : undefined,
    });
  }, [
    hasPastedInput,
    month,
    teachers,
    appUrl,
    stage,
    deadlineText,
    activeTargets,
    nonCompliantTeachers.length,
    recordableTargetIds,
  ]);

  // Individual personalized notices
  const individualCards = useMemo(
    () =>
      activeTargets.map((target) => ({
        target,
        text: buildIndividualTeacherNotice({
          month,
          stage,
          deadlineText,
          target,
          appUrl,
        }),
      })),
    [activeTargets, month, stage, deadlineText, appUrl]
  );

  useEffect(() => {
    if (open) {
      setExcludedRosterIds({});
      setExcludedPasteIds({});
      setIsCustomEdited(false);
      setJustCopiedCommon(false);
      setJustCopiedRecipients(false);
      setCopiedCardIds({});
      setRecentCopiedCardId(null);
    }
  }, [open]);

  useEffect(() => {
    if (!isCustomEdited) {
      setEditedText(generatedCommonText);
    }
  }, [generatedCommonText, isCustomEdited]);

  if (!open) return null;

  const resolveOutgoingCommonText = () => {
    const completedCount = teachers.filter((t) => t.status === '이행완료').length;
    const excludedCount = teachers.filter((t) => t.status === '제외').length;
    const totalTargetCount = Math.max(0, teachers.length - excludedCount);
    return applyNoticeTemplateVariables(editedText, {
      month,
      targetCount: activeTargets.length,
      totalTargetCount,
      completedCount,
      targetListWithScore: formatNonCompliantFlatNames(activeTargets),
    });
  };

  const handleStageSwitch = (nextStage: RemindStage) => {
    onChangeStage(nextStage);
    setIsCustomEdited(false);
  };

  const handleCopyRecipients = async () => {
    if (activeTargets.length === 0) return;
    const sep = recipientSeparator === 'comma' ? ', ' : '\n';
    const recipientText = activeTargets.map((t) => t.name).join(sep);
    const ok = await copyTextToClipboard(recipientText);
    if (ok) {
      setJustCopiedRecipients(true);
      onNotify?.(
        `쿨메신저 수신자 ${activeTargets.length}명(${
          recipientSeparator === 'comma' ? '쉼표 구분' : '줄바꿈 구분'
        })을 복사했습니다.`
      );
      setTimeout(() => setJustCopiedRecipients(false), 2200);
    } else {
      onNotify?.('클립보드 복사에 실패했습니다.', 'error');
    }
  };

  const handleCopyCommonOnly = async () => {
    const resolved = resolveOutgoingCommonText();
    if (resolved !== editedText) {
      setEditedText(resolved);
    }
    const ok = await copyTextToClipboard(resolved);
    if (ok) {
      setJustCopiedCommon(true);
      onCopiedOnly();
      setTimeout(() => setJustCopiedCommon(false), 2200);
    }
  };

  const handleCopyAndRecordClick = async () => {
    const resolved = resolveOutgoingCommonText();
    if (resolved !== editedText) {
      setEditedText(resolved);
    }
    setSubmitting(true);
    try {
      const completed = await onCopyAndRecord({
        text: resolved,
        targetIds: recordableTargetIds,
        stage,
      });
      if (completed !== false) {
        setJustCopiedCommon(true);
        setTimeout(() => setJustCopiedCommon(false), 2200);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyIndividualCard = async (cardId: string, name: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedCardIds((prev) => ({ ...prev, [cardId]: true }));
      setRecentCopiedCardId(cardId);
      onNotify?.(`${name} 선생님 개별 맞춤 안내문을 복사했습니다.`);
      setTimeout(() => {
        setRecentCopiedCardId((curr) => (curr === cardId ? null : curr));
      }, 2200);
    } else {
      onNotify?.('클립보드 복사에 실패했습니다.', 'error');
    }
  };

  const handleCopyAllIndividualCards = async () => {
    if (individualCards.length === 0) return;
    const combined = individualCards
      .map((c) => `==============================\n${c.text}`)
      .join('\n\n');
    const ok = await copyTextToClipboard(combined);
    if (ok) {
      const nextMap: Record<string, boolean> = {};
      individualCards.forEach((c) => {
        nextMap[c.target.id] = true;
      });
      setCopiedCardIds(nextMap);
      onNotify?.(`개별 맞춤 안내문 ${individualCards.length}건을 모두 복사했습니다.`);
    } else {
      onNotify?.('클립보드 복사에 실패했습니다.', 'error');
    }
  };

  const copiedIndividualCount = individualCards.filter((c) => copiedCardIds[c.target.id]).length;
  const hasManualPasteExclusions = Object.values(excludedPasteIds).some(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-6 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="teacher-reminder-modal-title"
    >
      <div className="w-[92vw] max-w-5xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 sm:px-7 py-5 border-b border-slate-200/80 bg-white shrink-0">
          <div className="min-w-0">
            <h2
              id="teacher-reminder-modal-title"
              className="text-xl sm:text-2xl font-bold text-slate-900"
            >
              단계별 쿨메신저 보안점검 안내문
            </h2>
            <p className="text-sm sm:text-[15px] text-slate-500 mt-1 num-tabular">
              기준 월 <span className="font-bold text-slate-700">{month}</span> ·{' '}
              {hasPastedInput ? '붙여넣기 명단 기준 ' : '보안ON 명단 기준 '}
              <span className="font-extrabold text-rose-700">{activeTargets.length}명</span> 발송 대상
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            aria-label="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 sm:p-7 space-y-6 overflow-y-auto flex-1">
          {/* 1. Target Paste Input Area (Excel / Sheets / Text) */}
          <section className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="reminder-paste-input"
                className="inline-flex flex-wrap items-center gap-2 text-sm sm:text-base font-bold text-slate-800"
              >
                <ClipboardPaste className="w-4.5 h-4.5 text-[#2563EB] shrink-0" />
                <span>대상자 명단 붙여넣기</span>
                <span className="text-sm font-medium text-slate-500">
                  (엑셀 · 구글 시트 복사 시 100점 자동 제외)
                </span>
              </label>
              <div className="flex items-center gap-2.5">
                {hasManualPasteExclusions && (
                  <button
                    type="button"
                    onClick={() => {
                      setExcludedPasteIds({});
                      setIsCustomEdited(false);
                    }}
                    className="text-sm font-bold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    수동 제외 복원
                  </button>
                )}
                {hasPastedInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setPastedText('');
                      setExcludedPasteIds({});
                      setIsCustomEdited(false);
                      setCopiedCardIds({});
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    명단 비우기
                  </button>
                )}
              </div>
            </div>

            <textarea
              id="reminder-paste-input"
              value={pastedText}
              onChange={(e) => {
                setPastedText(e.target.value);
                setExcludedPasteIds({});
                setIsCustomEdited(false);
                setCopiedCardIds({});
              }}
              rows={3}
              placeholder={
                '엑셀·시트에서 복사한 명단을 그대로 붙여넣으세요. (비워두면 현재 보안ON 미이행 명단 자동 사용)\n예) 홍길동\t85점\tWindows 업데이트 미설치, 화면보호기 미설정\n    김영희\t100점\t완료 (자동 제외) / 박철수\t미점검'
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
            />

            {/* Live Parsed Summary & Target Badges */}
            {hasPastedInput && (
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm num-tabular">
                  <span className="font-semibold text-slate-600">
                    파싱 <strong className="text-slate-900">{pasteParseResult.totalParsed}명</strong>
                  </span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="font-semibold text-emerald-700">
                    100점 자동 제외 <strong>{pasteParseResult.excluded100Count}명</strong>
                  </span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="font-extrabold text-rose-700">
                    발송 대상 {activeTargets.length}명
                    <span className="ml-1.5 font-semibold text-slate-600">
                      (100점 미만 {pasteParseResult.lowScoreCount} · 미점검 {pasteParseResult.uncheckedCount})
                    </span>
                  </span>
                </div>

                {activeTargets.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 max-h-32 overflow-y-auto pr-1">
                    {activeTargets.map((t) => (
                      <span
                        key={t.id}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-sm font-bold num-tabular ${
                          t.category === 'score_low'
                            ? 'border-rose-200 bg-rose-50 text-rose-800'
                            : 'border-amber-200 bg-amber-50 text-amber-900'
                        }`}
                        title={t.vulnerabilities || t.statusText}
                      >
                        <span>{t.name}</span>
                        <span className="opacity-80">
                          {t.score !== null ? `${t.score}점` : '미점검'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setExcludedPasteIds((prev) => ({ ...prev, [t.id]: true }));
                            setIsCustomEdited(false);
                          }}
                          aria-label={`${t.name} 대상 제외`}
                          className="ml-0.5 opacity-60 hover:opacity-100 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm font-semibold text-emerald-700">
                    붙여넣은 명단 중 100점 미만 또는 미점검 대상자가 없습니다. (모두 100점 완료)
                  </p>
                )}
              </div>
            )}
          </section>

          {/* 2. One-Click CoolMessenger Recipient List Copy Bar */}
          {activeTargets.length > 0 && (
            <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-blue-200/90 bg-blue-50/70 px-4 sm:px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm sm:text-[15px] font-bold text-blue-950">
                  <Users className="w-4 h-4 text-[#2563EB] shrink-0" />
                  <span className="num-tabular">
                    쿨메신저 수신자 일괄 복사 ({activeTargets.length}명)
                  </span>
                </div>
                <p className="mt-1 text-sm font-medium text-blue-900/80 truncate">
                  {activeTargets.map((t) => t.name).join(recipientSeparator === 'comma' ? ', ' : ' / ')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div
                  className="inline-flex items-center rounded-lg border border-blue-200 bg-white p-1 text-sm font-bold"
                  role="group"
                  aria-label="수신자 구분자 선택"
                >
                  <button
                    type="button"
                    onClick={() => setRecipientSeparator('comma')}
                    className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                      recipientSeparator === 'comma'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    쉼표
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecipientSeparator('newline')}
                    className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                      recipientSeparator === 'newline'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    줄바꿈
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopyRecipients}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold transition-colors whitespace-nowrap cursor-pointer shadow-2xs ${
                    justCopiedRecipients
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                  }`}
                >
                  {justCopiedRecipients ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  {justCopiedRecipients ? '수신자 복사됨' : '수신자 명단 복사'}
                </button>
              </div>
            </section>
          )}

          {/* 3. Stage Tabs + Common/Individual Mode Toggle + Optional Deadline */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="inline-flex items-center gap-1.5 p-1.5 bg-slate-100 rounded-xl overflow-x-auto max-w-full"
                role="tablist"
                aria-label="안내 단계 선택"
              >
                {REMIND_STAGE_OPTIONS.map((opt) => {
                  const active = stage === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleStageSwitch(opt.id as RemindStage)}
                      className={`px-4 py-2.5 rounded-lg text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? opt.id === 'final'
                            ? 'bg-white text-rose-700 shadow-xs'
                            : 'bg-white text-[#1D4ED8] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                value={deadlineText}
                onChange={(e) => {
                  setDeadlineText(e.target.value);
                  setIsCustomEdited(false);
                }}
                placeholder="마감 기한 (선택, 예: 오늘 17시)"
                aria-label="마감 기한 문구"
                className="w-full sm:w-64 rounded-xl border border-slate-300 bg-slate-50/70 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            {/* Common vs Individual Personalized Mode Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
              <div
                className="inline-flex items-center gap-1.5 p-1 bg-white border border-slate-200 rounded-xl"
                role="tablist"
                aria-label="안내문 생성 모드 선택"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={noticeMode === 'common'}
                  onClick={() => setNoticeMode('common')}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold transition-colors cursor-pointer ${
                    noticeMode === 'common'
                      ? 'bg-[#2563EB] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-4 h-4" />
                  공통 안내문 모드
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={noticeMode === 'individual'}
                  onClick={() => setNoticeMode('individual')}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold transition-colors cursor-pointer ${
                    noticeMode === 'individual'
                      ? 'bg-[#2563EB] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <User className="w-4 h-4" />
                  개별 맞춤 안내 모드
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-extrabold num-tabular ${
                      noticeMode === 'individual'
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {activeTargets.length}
                  </span>
                </button>
              </div>

              <span className="text-sm font-medium text-slate-500">
                {noticeMode === 'common'
                  ? '여러 명에게 한 번에 발송 · {YYYY}, {MM}, {대상자수} 자동 치환'
                  : '1명씩 개별 발송 · {성명}, {점수}, {취약항목} 자동 반영'}
              </span>
            </div>
          </div>

          {/* Existing 보안ON Roster Checklist (shown when paste box is empty) */}
          {!hasPastedInput && nonCompliantTeachers.length > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 bg-slate-50 border-b border-slate-100 text-sm">
                <span className="font-bold text-slate-800 num-tabular">
                  보안ON 명단 발송 대상 ({activeTargets.length}/{nonCompliantTeachers.length}명)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (activeTargets.length === nonCompliantTeachers.length) {
                      const allEx: Record<string, boolean> = {};
                      nonCompliantTeachers.forEach((t) => {
                        allEx[t.id] = true;
                      });
                      setExcludedRosterIds(allEx);
                    } else {
                      setExcludedRosterIds({});
                    }
                    setIsCustomEdited(false);
                  }}
                  className="text-sm font-bold text-[#2563EB] hover:underline cursor-pointer"
                >
                  {activeTargets.length === nonCompliantTeachers.length
                    ? '전체 해제'
                    : '전체 선택'}
                </button>
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                {nonCompliantTeachers.map((t) => {
                  const checked = !excludedRosterIds[t.id];
                  const count = Number(t.remindCount) || 0;
                  return (
                    <label
                      key={t.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-slate-50 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setExcludedRosterIds((prev) => ({
                              ...prev,
                              [t.id]: !prev[t.id],
                            }));
                            setIsCustomEdited(false);
                          }}
                          className="h-4.5 w-4.5 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB] shrink-0"
                        />
                        <span className="text-[15px] font-semibold text-slate-900 whitespace-nowrap">
                          {t.name}
                        </span>
                        <span className="text-sm text-slate-500 truncate num-tabular">
                          {t.department || t.ipAddress || ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-sm num-tabular shrink-0">
                        <span
                          className={
                            count >= 2
                              ? 'font-semibold text-rose-700'
                              : count === 1
                                ? 'font-medium text-amber-700'
                                : 'text-slate-400'
                          }
                        >
                          {formatRemindCountBadge(count)}
                        </span>
                        {t.lastRemindedAt && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="text-slate-400">{t.lastRemindedAt.slice(5)}</span>
                          </>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4A. Common Notice Editor */}
          {noticeMode === 'common' ? (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <label
                  htmlFor="teacher-reminder-textarea"
                  className="text-sm sm:text-base font-bold text-slate-800"
                >
                  공통 안내문 미리보기 (직접 수정 가능)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm text-slate-500">
                    변수: <code className="font-semibold text-slate-700">{'{YYYY}'}</code>{' '}
                    <code className="font-semibold text-slate-700">{'{MM}'}</code>{' '}
                    <code className="font-semibold text-slate-700">{'{대상자수}'}</code>
                  </span>
                  {isCustomEdited && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomEdited(false);
                        setEditedText(generatedCommonText);
                      }}
                      className="text-sm font-bold text-[#2563EB] hover:underline cursor-pointer"
                    >
                      자동 생성 문구로 복원
                    </button>
                  )}
                </div>
              </div>
              <textarea
                id="teacher-reminder-textarea"
                value={editedText}
                onChange={(e) => {
                  setEditedText(e.target.value);
                  setIsCustomEdited(true);
                }}
                rows={12}
                className="w-full min-h-[280px] rounded-xl border border-slate-300 bg-slate-50/70 p-4 sm:p-5 text-[15px] sm:text-base leading-relaxed text-slate-800 font-sans focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
              />
            </div>
          ) : (
            /* 4B. Individual Personalized Notice Cards */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm sm:text-base font-bold text-slate-800 num-tabular">
                  개인별 맞춤 안내 카드 ({individualCards.length}명 · 복사 완료 {copiedIndividualCount}/{individualCards.length})
                </span>
                {individualCards.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCopyAllIndividualCards}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Copy className="w-4 h-4" />
                    전체 개별 문구 복사
                  </button>
                )}
              </div>

              {individualCards.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-5 py-10 text-center text-sm font-semibold text-slate-600">
                  개별 안내를 생성할 100점 미만 또는 미점검 대상자가 없습니다.
                </div>
              ) : (
                <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                  {individualCards.map(({ target, text }) => {
                    const isCopiedEver = Boolean(copiedCardIds[target.id]);
                    const isJustCopied = recentCopiedCardId === target.id;
                    return (
                      <div
                        key={target.id}
                        className={`rounded-xl border transition-colors overflow-hidden ${
                          isCopiedEver
                            ? 'border-emerald-200 bg-emerald-50/25'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50/90 border-b border-slate-200/75">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="text-[15px] font-bold text-slate-900">
                              {target.name} 선생님
                            </span>
                            {target.department && (
                              <span className="text-sm font-medium text-slate-500">
                                ({target.department})
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 text-sm font-bold num-tabular ${
                                target.score !== null
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {target.score !== null ? `${target.score}점` : '미점검'}
                            </span>
                            {target.vulnerabilities && (
                              <span className="text-sm font-medium text-slate-600 truncate max-w-[300px] sm:max-w-[420px]">
                                · {target.vulnerabilities}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              handleCopyIndividualCard(target.id, target.name, text)
                            }
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              isJustCopied
                                ? 'bg-emerald-600 text-white'
                                : isCopiedEver
                                  ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                  : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                            }`}
                          >
                            {isJustCopied || isCopiedEver ? (
                              <Check className="w-4 h-4" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                            {isJustCopied
                              ? '복사됨'
                              : isCopiedEver
                                ? '다시 복사'
                                : '문구 복사'}
                          </button>
                        </div>

                        <pre className="px-4 py-3.5 text-[15px] leading-relaxed text-slate-700 font-sans whitespace-pre-wrap break-words">
                          {text}
                        </pre>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 sm:px-7 py-4 border-t border-slate-200/80 bg-slate-50/70 shrink-0">
          <span className="text-sm text-emerald-700 font-semibold num-tabular">
            {justCopiedCommon
              ? '클립보드에 복사되었습니다.'
              : noticeMode === 'individual' && copiedIndividualCount > 0
                ? `개별 안내문 ${copiedIndividualCount}/${individualCards.length}명 복사 완료`
                : ''}
          </span>

          <div className="flex flex-wrap items-center gap-2.5">
            {noticeMode === 'common' && (
              <button
                type="button"
                onClick={handleCopyCommonOnly}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm sm:text-[15px] font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {justCopiedCommon ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                문구만 복사
              </button>
            )}

            {recordableTargetIds.length > 0 && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleCopyAndRecordClick}
                className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm sm:text-[15px] font-bold text-white transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                  stage === 'final'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                }`}
              >
                <Send className="w-4 h-4" />
                {submitting
                  ? '기록 중...'
                  : noticeMode === 'common'
                    ? `안내문 복사 및 발송 횟수 +1 기록 (${recordableTargetIds.length}명)`
                    : `매칭 대상 발송 횟수 +1 기록 (${recordableTargetIds.length}명)`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
