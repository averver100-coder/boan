export const MIN_QUARTER_YEAR = 2026;
export const MIN_QUARTER_NUM = 4;
export const MIN_QUARTER = `${MIN_QUARTER_YEAR}-${MIN_QUARTER_NUM}Q`;

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;
const QUARTER_PATTERN = /^(\d{4})-([1-4])Q$/;

export function isValidMonthKey(month?: string | null): boolean {
  return MONTH_PATTERN.test(String(month || '').trim());
}

export function getDefaultMonth(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function normalizeSelectedMonth(month?: string | null): string {
  const raw = String(month || '').trim();
  return isValidMonthKey(raw) ? raw : getDefaultMonth();
}

export function parseQuarter(quarter: string): { year: number; q: number } | null {
  const match = QUARTER_PATTERN.exec(String(quarter || '').trim());
  if (!match) return null;
  return {
    year: Number(match[1]),
    q: Number(match[2]),
  };
}

export function isQuarterAtLeastMin(quarter: string): boolean {
  const parsed = parseQuarter(quarter);
  if (!parsed) return false;
  return (
    parsed.year > MIN_QUARTER_YEAR ||
    (parsed.year === MIN_QUARTER_YEAR && parsed.q >= MIN_QUARTER_NUM)
  );
}

export function clampQuarterToMin(quarter?: string | null): string {
  const raw = String(quarter || '').trim();
  if (isQuarterAtLeastMin(raw)) {
    return raw;
  }
  return MIN_QUARTER;
}

export function getDefaultQuarter(now: Date = new Date()): string {
  const y = now.getFullYear();
  const q = Math.floor(now.getMonth() / 3) + 1;
  return clampQuarterToMin(`${y}-${q}Q`);
}

export function buildQuarterOptions(baseYear: number, selectedQuarter?: string): string[] {
  const nowYear = new Date().getFullYear();
  const parsedSelected = selectedQuarter ? parseQuarter(selectedQuarter) : null;
  const safeBaseYear = Number.isFinite(baseYear) && baseYear > 0 ? baseYear : MIN_QUARTER_YEAR;
  const maxYear =
    Math.max(MIN_QUARTER_YEAR, safeBaseYear, nowYear, parsedSelected?.year ?? MIN_QUARTER_YEAR) + 1;

  const options: string[] = [];
  for (let y = MIN_QUARTER_YEAR; y <= maxYear; y += 1) {
    const startQ = y === MIN_QUARTER_YEAR ? MIN_QUARTER_NUM : 1;
    for (let q = startQ; q <= 4; q += 1) {
      options.push(`${y}-${q}Q`);
    }
  }
  return options;
}
