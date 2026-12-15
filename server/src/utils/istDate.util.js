export const IST_TIMEZONE = 'Asia/Kolkata';
export const IST_OFFSET_MS = 330 * 60 * 1000;
export const IST_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const IST_MONTH_REGEX = /^\d{4}-\d{2}$/;

function pad2(num) {
  return String(num).padStart(2, '0');
}

function formatUTCDateString(utcDate) {
  const year = utcDate.getUTCFullYear();
  const month = pad2(utcDate.getUTCMonth() + 1);
  const day = pad2(utcDate.getUTCDate());
  return `${year}-${month}-${day}`;
}

/**
 * Parses a YYYY-MM-DD IST calendar date into a UTC midnight Date object
 * for timezone-immune calendar arithmetic.
 */
export function parseISTDate(istDateStr) {
  if (typeof istDateStr !== 'string' || !IST_DATE_REGEX.test(istDateStr)) {
    throw new Error(`Invalid IST date string "${istDateStr}". Expected YYYY-MM-DD.`);
  }
  const [year, month, day] = istDateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    throw new Error(`Non-existent calendar date "${istDateStr}".`);
  }
  return utc;
}

/**
 * Converts a Date (or timestamp/ISO string) into YYYY-MM-DD in Asia/Kolkata (UTC+05:30)
 * by shifting UTC timestamp by +330 minutes and reading UTC getters.
 */
export function getISTDateString(date = new Date()) {
  const baseDate = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(baseDate.getTime())) {
    throw new Error('Invalid date provided to getISTDateString.');
  }
  const shifted = new Date(baseDate.getTime() + IST_OFFSET_MS);
  return formatUTCDateString(shifted);
}

/**
 * Returns ISO day of week for an IST YYYY-MM-DD string:
 * 1 = Monday ... 7 = Sunday.
 */
export function getISTDayOfWeek(istDateStr) {
  const utc = parseISTDate(istDateStr);
  const day = utc.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
  return day === 0 ? 7 : day;
}

/**
 * Returns true if the IST YYYY-MM-DD date falls on Saturday (6) or Sunday (7).
 */
export function isISTWeekend(istDateStr) {
  const dow = getISTDayOfWeek(istDateStr);
  return dow === 6 || dow === 7;
}

/**
 * Returns YYYY-MM for an IST YYYY-MM-DD string.
 */
export function getISTMonthKey(istDateStr) {
  parseISTDate(istDateStr);
  return istDateStr.slice(0, 7);
}

/**
 * Returns ISO 8601 week key (YYYY-Www) for an IST YYYY-MM-DD string.
 */
export function getISTWeekKey(istDateStr) {
  const utc = parseISTDate(istDateStr);
  const target = new Date(utc.getTime());
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const isoYear = target.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${isoYear}-W${pad2(weekNo)}`;
}

/**
 * Adds (or subtracts) calendar days to a YYYY-MM-DD IST date string.
 */
export function addISTDays(istDateStr, days) {
  const utc = parseISTDate(istDateStr);
  utc.setUTCDate(utc.getUTCDate() + Number(days));
  return formatUTCDateString(utc);
}

/**
 * Returns Monday and Sunday YYYY-MM-DD bounds for the week containing istDateStr.
 */
export function getISTWeekRange(istDateStr) {
  const dow = getISTDayOfWeek(istDateStr);
  const monday = addISTDays(istDateStr, -(dow - 1));
  const friday = addISTDays(monday, 4);
  const sunday = addISTDays(monday, 6);
  return { monday, friday, sunday };
}

/**
 * Returns { startDate, endDate, daysInMonth } for a YYYY-MM month key.
 */
export function getISTMonthRange(monthKey) {
  if (typeof monthKey !== 'string' || !IST_MONTH_REGEX.test(monthKey)) {
    throw new Error(`Invalid IST month key "${monthKey}". Expected YYYY-MM.`);
  }
  const [year, month] = monthKey.split('-').map(Number);
  const lastDayDate = new Date(Date.UTC(year, month, 0));
  const daysInMonth = lastDayDate.getUTCDate();
  return {
    startDate: `${monthKey}-01`,
    endDate: `${monthKey}-${pad2(daysInMonth)}`,
    daysInMonth,
  };
}

/**
 * Returns current IST wall-clock components (hours, minutes, dateString).
 */
export function getISTClockNow(date = new Date()) {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    dateString: formatUTCDateString(shifted),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
    timeString: `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`,
  };
}
