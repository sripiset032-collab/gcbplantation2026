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

export function formatTons(value: number): string {
  return `${decimalFmt.format(value)} ตัน`;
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
