export const WIB_TIMEZONE = "Asia/Jakarta";
const WIB_OFFSET_HOURS = 7;
const WIB_OFFSET_MS = WIB_OFFSET_HOURS * 60 * 60 * 1000;

export interface WibDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
}

function toDate(input?: Date | string | number): Date {
  if (input === undefined) return new Date();
  return input instanceof Date ? input : new Date(input);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Mengonversi instant UTC ke komponen kalender lokal Asia/Jakarta (UTC+7).
 * WIB tidak memiliki Daylight Saving Time, sehingga offset +07:00 selalu tetap.
 */
export function getWibParts(input?: Date | string | number): WibDateParts {
  const date = toDate(input);
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
  };
}

/**
 * Membentuk objek Date (UTC) dari komponen tanggal/waktu Asia/Jakarta (WIB).
 */
export function fromWibParts(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0
): Date {
  const utcMs =
    Date.UTC(year, month - 1, day, hour, minute, second, ms) - WIB_OFFSET_MS;
  return new Date(utcMs);
}

/**
 * Awal hari (00:00:00.000 WIB) dalam objek Date UTC untuk query database.
 */
export function getStartOfDayWIB(input?: Date | string | number): Date {
  const { year, month, day } = getWibParts(input);
  return fromWibParts(year, month, day, 0, 0, 0, 0);
}

/**
 * Akhir hari (23:59:59.999 WIB) dalam objek Date UTC untuk query database.
 */
export function getEndOfDayWIB(input?: Date | string | number): Date {
  const { year, month, day } = getWibParts(input);
  return fromWibParts(year, month, day, 23, 59, 59, 999);
}

/**
 * Awal bulan (tanggal 1 pukul 00:00:00.000 WIB) dalam objek Date UTC.
 */
export function getStartOfMonthWIB(
  dateOrYear?: Date | string | number,
  month1Based?: number
): Date {
  if (typeof dateOrYear === "number" && typeof month1Based === "number") {
    return fromWibParts(dateOrYear, month1Based, 1, 0, 0, 0, 0);
  }
  const { year, month } = getWibParts(dateOrYear);
  return fromWibParts(year, month, 1, 0, 0, 0, 0);
}

/**
 * Akhir bulan (hari terakhir pukul 23:59:59.999 WIB) dalam objek Date UTC.
 */
export function getEndOfMonthWIB(
  dateOrYear?: Date | string | number,
  month1Based?: number
): Date {
  let year: number;
  let month: number;
  if (typeof dateOrYear === "number" && typeof month1Based === "number") {
    year = dateOrYear;
    month = month1Based;
  } else {
    const parts = getWibParts(dateOrYear);
    year = parts.year;
    month = parts.month;
  }
  // Hari ke-0 dari bulan berikutnya adalah hari terakhir bulan ini
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return fromWibParts(year, month, lastDay, 23, 59, 59, 999);
}

/**
 * Menghasilkan rentang awal dan akhir bulan WIB dari string "YYYY-MM".
 */
export function getMonthRangeWIB(monthKey?: string | null): {
  start: Date;
  end: Date;
  monthKey: string;
  label: string;
} {
  let year: number;
  let month: number;

  if (monthKey && /^\d{4}-\d{2}$/.test(monthKey)) {
    const [y, m] = monthKey.split("-").map(Number);
    year = y;
    month = m;
  } else {
    const nowParts = getWibParts();
    year = nowParts.year;
    month = nowParts.month;
  }

  const normalizedKey = `${year}-${pad2(month)}`;
  const start = getStartOfMonthWIB(year, month);
  const end = getEndOfMonthWIB(year, month);

  return {
    start,
    end,
    monthKey: normalizedKey,
    label: formatMonthLabelWIB(normalizedKey),
  };
}

/**
 * Mengurai string tanggal input "YYYY-MM-DD" (dan opsional "HH:mm") sebagai waktu WIB.
 */
export function parseWibDateInput(dateStr: string, timeStr?: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    const parsed = new Date(dateStr);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
    return new Date();
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  let hour = 12;
  let minute = 0;
  if (timeStr && /^\d{2}:\d{2}/.test(timeStr.trim())) {
    const [h, m] = timeStr.trim().split(":").map(Number);
    hour = Number.isFinite(h) ? h : 12;
    minute = Number.isFinite(m) ? m : 0;
  } else {
    const nowWib = getWibParts();
    hour = nowWib.hour;
    minute = nowWib.minute;
  }

  return fromWibParts(year, month, day, hour, minute, 0, 0);
}

/**
 * Batas awal & akhir hari dari input string "YYYY-MM-DD" (WIB).
 */
export function parseStartOfDayWIB(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  return fromWibParts(Number(match[1]), Number(match[2]), Number(match[3]), 0, 0, 0, 0);
}

export function parseEndOfDayWIB(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  return fromWibParts(Number(match[1]), Number(match[2]), Number(match[3]), 23, 59, 59, 999);
}

export function formatDateInputWIB(input?: Date | string | number): string {
  const { year, month, day } = getWibParts(input);
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function formatTimeInputWIB(input?: Date | string | number): string {
  const { hour, minute } = getWibParts(input);
  return `${pad2(hour)}:${pad2(minute)}`;
}

export function formatMonthInputWIB(input?: Date | string | number): string {
  const { year, month } = getWibParts(input);
  return `${year}-${pad2(month)}`;
}

export function formatDisplayDateWIB(input: Date | string | number): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: WIB_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(toDate(input));
}

export function formatDisplayDateTimeWIB(input: Date | string | number): string {
  const formatted = new Intl.DateTimeFormat("id-ID", {
    timeZone: WIB_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(toDate(input));
  return `${formatted} WIB`;
}

export function formatMonthLabelWIB(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const date = fromWibParts(Number(match[1]), Number(match[2]), 15, 12, 0, 0, 0);
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: WIB_TIMEZONE,
    month: "long",
    year: "numeric",
  }).format(date);
}

export function formatTodayLabelWIB(): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: WIB_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date());
}

/**
 * Menggeser monthKey "YYYY-MM" sebanyak deltaMonths (positif atau negatif).
 */
export function shiftMonthKeyWIB(monthKey: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  const baseYear = match ? Number(match[1]) : getWibParts().year;
  const baseMonth = match ? Number(match[2]) : getWibParts().month;
  const d = new Date(Date.UTC(baseYear, baseMonth - 1 + deltaMonths, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
}

export function formatShortMonthLabelWIB(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const date = fromWibParts(Number(match[1]), Number(match[2]), 15, 12, 0, 0, 0);
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: WIB_TIMEZONE,
    month: "short",
    year: "2-digit",
  }).format(date);
}

/**
 * Menghitung tanggal jadwal berulang berikutnya dalam zona waktu WIB.
 * Untuk frekuensi bulanan/tahunan, tanggal dijaga tetap valid pada akhir bulan
 * (misal 31 Jan -> 28/29 Feb).
 */
export function computeNextRecurringDateWIB(
  currentRunDate: Date,
  frequency: "daily" | "weekly" | "monthly" | "yearly"
): Date {
  const { year, month, day, hour, minute, second } = getWibParts(currentRunDate);

  if (frequency === "daily") {
    const next = new Date(Date.UTC(year, month - 1, day + 1));
    return fromWibParts(
      next.getUTCFullYear(),
      next.getUTCMonth() + 1,
      next.getUTCDate(),
      hour,
      minute,
      second,
      0
    );
  }

  if (frequency === "weekly") {
    const next = new Date(Date.UTC(year, month - 1, day + 7));
    return fromWibParts(
      next.getUTCFullYear(),
      next.getUTCMonth() + 1,
      next.getUTCDate(),
      hour,
      minute,
      second,
      0
    );
  }

  if (frequency === "monthly") {
    const targetMonthIndex = month; // month is 1-based, so this is next month's 0-based index
    const targetYear = year + Math.floor(targetMonthIndex / 12);
    const targetMonth1Based = (targetMonthIndex % 12) + 1;
    const maxDay = new Date(Date.UTC(targetYear, targetMonth1Based, 0)).getUTCDate();
    return fromWibParts(
      targetYear,
      targetMonth1Based,
      Math.min(day, maxDay),
      hour,
      minute,
      second,
      0
    );
  }

  // yearly
  const targetYear = year + 1;
  const maxDay = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
  return fromWibParts(
    targetYear,
    month,
    Math.min(day, maxDay),
    hour,
    minute,
    second,
    0
  );
}

/**
 * Jumlah bulan tersisa (minimal 1 jika tenggat di masa depan) dalam zona WIB.
 */
export function getRemainingMonthsWIB(deadline: Date | string): number {
  const now = getWibParts();
  const target = getWibParts(deadline);
  const diffMonths =
    (target.year - now.year) * 12 +
    (target.month - now.month) +
    (target.day >= now.day ? 0 : -1);
  if (diffMonths < 0) return 0;
  return Math.max(1, diffMonths + (target.day > now.day ? 1 : 0));
}

