const CHOSUNG_LIST = [
  'ㄱ',
  'ㄲ',
  'ㄴ',
  'ㄷ',
  'ㄸ',
  'ㄹ',
  'ㅁ',
  'ㅂ',
  'ㅃ',
  'ㅅ',
  'ㅆ',
  'ㅇ',
  'ㅈ',
  'ㅉ',
  'ㅊ',
  'ㅋ',
  'ㅌ',
  'ㅍ',
  'ㅎ',
] as const;

const CHOSUNG_SET = new Set<string>(CHOSUNG_LIST);
const HANGUL_SYLLABLE_START = 0xac00;
const HANGUL_SYLLABLE_END = 0xd7a3;
const REPEATED_CONSONANT_REGEX = /([ㄱ-ㅎ])\1/;
const ANY_JAMO_CONSONANT_REGEX = /[ㄱ-ㅎ]/;

function getCharChosung(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code >= HANGUL_SYLLABLE_START && code <= HANGUL_SYLLABLE_END) {
    const chosungIndex = Math.floor((code - HANGUL_SYLLABLE_START) / 588);
    return CHOSUNG_LIST[chosungIndex] ?? ch;
  }
  return ch;
}

export function hasRepeatedConsecutiveConsonant(query: string): boolean {
  const compact = String(query || '').replace(/\s+/g, '');
  return REPEATED_CONSONANT_REGEX.test(compact);
}

function matchWithChosungSequence(target: string, query: string): boolean {
  if (!query || query.length > target.length) return false;
  const maxStart = target.length - query.length;
  for (let start = 0; start <= maxStart; start += 1) {
    let matched = true;
    for (let i = 0; i < query.length; i += 1) {
      const qc = query[i];
      const tc = target[start + i];
      if (CHOSUNG_SET.has(qc)) {
        if (getCharChosung(tc) !== qc) {
          matched = false;
          break;
        }
      } else if (tc !== qc) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

/**
 * Matches a target text against a user search query.
 * - Standard case-insensitive substring matching always works for full strings, IPs, memos, etc.
 * - Korean chosung matching (e.g., 'ㅂㅅㅈ' -> '박수진', 'ㅂ' -> '박수진', '박ㅅ' -> '박수진')
 *   is enabled ONLY when the query does NOT contain repeated consecutive consonants
 *   such as 'ㅋㅋ', 'ㄱㄱ', 'ㅇㅇ', preventing noisy false positives.
 */
export function matchesKoreanSearch(
  rawText: string | null | undefined,
  rawQuery: string
): boolean {
  const query = String(rawQuery || '').trim().toLowerCase();
  if (!query) return true;

  const text = String(rawText || '').toLowerCase();
  if (!text) return false;

  // 1. Direct literal substring match (complete Hangul, IP, numbers, memo text, etc.)
  if (text.includes(query)) {
    return true;
  }

  // 2. Chosung-aware matching only when query actually contains Hangul consonant jamo
  if (!ANY_JAMO_CONSONANT_REGEX.test(query)) {
    return false;
  }

  // 3. Block meaningless repeated consecutive consonants (e.g. 'ㅋㅋ', 'ㄱㄱ', 'ㅇㅇ')
  if (hasRepeatedConsecutiveConsonant(query)) {
    return false;
  }

  if (matchWithChosungSequence(text, query)) {
    return true;
  }

  // Also check whitespace-collapsed forms (e.g. 'ㅂㅅㅈ' vs '박 수진' or '1학년 부')
  const compactQuery = query.replace(/\s+/g, '');
  const compactText = text.replace(/\s+/g, '');
  if (compactQuery && compactQuery !== query) {
    if (compactText.includes(compactQuery)) return true;
  }
  if (compactQuery && compactText.length >= compactQuery.length) {
    return matchWithChosungSequence(compactText, compactQuery);
  }

  return false;
}

export function matchesAnyKoreanSearch(
  fields: Array<string | null | undefined>,
  rawQuery: string
): boolean {
  const query = String(rawQuery || '').trim();
  if (!query) return true;
  return fields.some((field) => matchesKoreanSearch(field, query));
}
