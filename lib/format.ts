const numberFmt = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });
const decimalFmt = new Intl.NumberFormat("th-TH", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});
const compactFmt = new Intl.NumberFormat("th-TH", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function formatBaht(value: number): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}฿${numberFmt.format(Math.abs(value))}`;
}

export function formatBahtCompact(value: number): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}฿${compactFmt.format(Math.abs(value))}`;
}

export function formatNumber(value: number): string {
  return numberFmt.format(value);
}

const tonFmt = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Tons with exactly 2 decimals, e.g. '1,234.50' (step 24: ทศนิยม 2 ตำแหน่ง). */
export function formatTonNumber(value: number): string {
  return tonFmt.format(value);
}

export function formatTons(value: number): string {
  return `${tonFmt.format(value)} ตัน`;
}

export function formatPercent(value: number): string {
  return `${decimalFmt.format(value)}%`;
}

/** Safe ratio in percent (0 when the denominator is 0). */
export function percentOf(part: number, whole: number): number {
  if (!whole) return 0;
  return (part / whole) * 100;
}

export function formatThaiDate(date: Date): string {
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "long" }).format(date);
}

const shortDateFmt = new Intl.DateTimeFormat("th-TH", {
  day: "numeric",
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
});

/** Formats a 'YYYY-MM-DD' date column, e.g. '3 ธ.ค. 69'. */
export function formatThaiShortDate(isoDate: string): string {
  return shortDateFmt.format(new Date(`${isoDate.slice(0, 10)}T00:00:00Z`));
}

/** ISO timestamp -> 'YYYY-MM-DDTHH:mm' in Bangkok time, for <input type="datetime-local">. */
export function isoToBangkokInput(iso: string | null): string {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** Today's date in Thailand as 'YYYY-MM-DD'. */
export function todayInBangkok(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
}

/** Whole days from `from` to `to` (both 'YYYY-MM-DD'). */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${to.slice(0, 10)}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

const moneyFmt = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Baht with satang, for ledgers and receipts, e.g. '฿3,250.50'. */
export function formatBahtExact(value: number): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}฿${moneyFmt.format(Math.abs(value))}`;
}
