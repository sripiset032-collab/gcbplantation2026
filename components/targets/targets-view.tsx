import Link from "next/link";
import clsx from "clsx";
import { CalendarRange, ChevronLeft, ChevronRight, Scale, Target, TrendingUp, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { formatBaht, formatBahtCompact, formatPercent, formatTonNumber, percentOf } from "@/lib/format";
import { pick, type Cell, type TargetsData } from "@/lib/sales-targets";

const MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

export interface TargetFilters {
  product: string | null;
  sourceId: string | null;
  sourceCode: string | null;
}

function href(year: number, f: { product?: string | null; source?: string | null }) {
  const q = new URLSearchParams({ year: String(year) });
  if (f.product) q.set("product", f.product);
  if (f.source) q.set("source", f.source);
  return `/targets?${q.toString()}`;
}

function Chip({ active, href: to, children }: { active: boolean; href: string; children: React.ReactNode }) {
  return (
    <Link
      href={to}
      scroll={false}
      className={clsx(
        "rounded-full px-3 py-1.5 text-sm transition",
        active ? "bg-emerald-700 font-medium text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-emerald-300",
      )}
    >
      {children}
    </Link>
  );
}

function Tile({ icon: Icon, label, value, foot, pct }: { icon: LucideIcon; label: string; value: React.ReactNode; foot?: React.ReactNode; pct?: number }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="flex items-center gap-2 text-xs font-medium text-slate-500">
        <span className="grid size-7 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
          <Icon className="size-3.5" aria-hidden />
        </span>
        {label}
      </p>
      <p className="mt-1 truncate text-xl font-semibold tracking-tight tabular-nums text-slate-900 sm:text-2xl">{value}</p>
      {pct !== undefined && (
        <div className="h-1.5 rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
      )}
      {foot && <p className="text-xs text-slate-500">{foot}</p>}
    </div>
  );
}

function Achieve({ cell }: { cell: Cell }) {
  if (cell.targetAmount <= 0) return <span className="text-slate-300">—</span>;
  const p = percentOf(cell.actualAmount, cell.targetAmount);
  return (
    <span className={clsx("font-semibold tabular-nums", p >= 100 ? "text-emerald-700" : p >= 70 ? "text-amber-700" : "text-rose-700")}>
      {formatPercent(p)}
    </span>
  );
}

/** Step 25b — แผนเป้ายอดขายรายเดือน vs ขายจริง, แยกสินค้า × แหล่ง */
export function TargetsView({
  data,
  filters,
  currentMonth,
  editor,
  readOnlyNote = null,
}: {
  data: TargetsData;
  filters: TargetFilters;
  /** 0–11 when the year shown is this year, else null */
  currentMonth: number | null;
  editor?: React.ReactNode;
  /** shown when the viewer can't edit the plan */
  readOnlyNote?: string | null;
}) {
  const f = { plantId: filters.sourceId, product: filters.product };
  const year = data.year;
  const yearCell = pick(data, f);
  const months = MONTHS_SHORT.map((_, m) => pick(data, { ...f, month: m }));
  const nowCell = currentMonth !== null ? months[currentMonth] : null;
  const ytdCell =
    currentMonth !== null
      ? months.slice(0, currentMonth + 1).reduce(
          (a, c) => ({ ...a, targetAmount: a.targetAmount + c.targetAmount, actualAmount: a.actualAmount + c.actualAmount }),
          { targetTons: 0, targetAmount: 0, actualTons: 0, actualAmount: 0 },
        )
      : yearCell;
  const maxV = Math.max(1, ...months.map((c) => Math.max(c.targetAmount, c.actualAmount)));
  const step = niceStep(maxV / 4);
  const top = Math.ceil(maxV / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

  const sources = filters.sourceId ? data.sources.filter((s) => s.id === filters.sourceId) : data.sources;
  const products = filters.product ? data.products.filter((p) => p === filters.product) : data.products;
  const planRows = data.targets
    .filter((t) => (!filters.product || t.product === filters.product) && (!filters.sourceId || t.plant_id === filters.sourceId))
    .sort(
      (a, b) =>
        a.month.localeCompare(b.month) ||
        (data.sources.findIndex((x) => x.id === a.plant_id) - data.sources.findIndex((x) => x.id === b.plant_id)) ||
        data.products.indexOf(a.product) - data.products.indexOf(b.product),
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">แผนเป้ายอดขายรายเดือน</h1>
          <p className="mt-1 text-sm text-slate-500">เป้าตันและยอดเงิน เทียบกับยอดส่งมอบจริง แยกตามสินค้าและแหล่ง</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
            <Link href={href(year - 1, { product: filters.product, source: filters.sourceCode })} className="grid size-10 place-items-center text-slate-500 hover:text-emerald-700" aria-label="ปีก่อน">
              <ChevronLeft className="size-4" />
            </Link>
            <span className="px-2 text-sm font-semibold tabular-nums text-slate-900">ปี {year + 543}</span>
            <Link href={href(year + 1, { product: filters.product, source: filters.sourceCode })} className="grid size-10 place-items-center text-slate-500 hover:text-emerald-700" aria-label="ปีถัดไป">
              <ChevronRight className="size-4" />
            </Link>
          </div>
          {editor}
        </div>
      </div>
      {readOnlyNote && <p className="-mt-3 text-right text-xs text-slate-400">{readOnlyNote}</p>}

      {!data.tableReady && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          ยังไม่ได้รัน SQL ขั้นที่ 25b (step25b-sales-targets.sql) ใน Supabase จึงยังบันทึกเป้าไม่ได้ ยอดขายจริงยังแสดงตามปกติ
        </p>
      )}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-14 text-xs font-medium text-slate-500">สินค้า</span>
          <Chip active={!filters.product} href={href(year, { source: filters.sourceCode })}>ทั้งหมด</Chip>
          {data.products.map((p) => (
            <Chip key={p} active={filters.product === p} href={href(year, { product: p, source: filters.sourceCode })}>{p}</Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-14 text-xs font-medium text-slate-500">แหล่ง</span>
          <Chip active={!filters.sourceId} href={href(year, { product: filters.product })}>ทั้งหมด</Chip>
          {data.sources.map((s) => (
            <Chip key={s.id} active={filters.sourceId === s.id} href={href(year, { product: filters.product, source: s.code })}>{s.label}</Chip>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Tile icon={Target} label={`เป้ายอดขายทั้งปี ${year + 543}`} value={formatBaht(yearCell.targetAmount)} foot={<>{formatTonNumber(yearCell.targetTons)} ตัน</>} />
        <Tile
          icon={TrendingUp}
          label="ขายจริงทั้งปี"
          value={formatBaht(yearCell.actualAmount)}
          pct={percentOf(yearCell.actualAmount, yearCell.targetAmount)}
          foot={yearCell.targetAmount > 0 ? <>{formatPercent(percentOf(yearCell.actualAmount, yearCell.targetAmount))} ของเป้าทั้งปี</> : "ยังไม่ได้ตั้งเป้า"}
        />
        <Tile
          icon={CalendarRange}
          label={currentMonth !== null ? `เดือนนี้ (${MONTHS[currentMonth]})` : "เป้าถึงสิ้นปี"}
          value={nowCell ? formatBaht(nowCell.actualAmount) : formatBaht(ytdCell.actualAmount)}
          pct={nowCell ? percentOf(nowCell.actualAmount, nowCell.targetAmount) : undefined}
          foot={nowCell ? (nowCell.targetAmount > 0 ? <>เป้า {formatBaht(nowCell.targetAmount)} · {formatPercent(percentOf(nowCell.actualAmount, nowCell.targetAmount))}</> : "ยังไม่ได้ตั้งเป้าเดือนนี้") : undefined}
        />
        <Tile
          icon={Scale}
          label="ตันจริง / เป้า (ทั้งปี)"
          value={<>{formatTonNumber(yearCell.actualTons)} <span className="text-base font-normal text-slate-400">ตัน</span></>}
          pct={percentOf(yearCell.actualTons, yearCell.targetTons)}
          foot={yearCell.targetTons > 0 ? <>เป้า {formatTonNumber(yearCell.targetTons)} ตัน · {formatPercent(percentOf(yearCell.actualTons, yearCell.targetTons))}</> : undefined}
        />
      </div>

      <Card title="ยอดขายจริงเทียบเป้า รายเดือน (บาท)" description={`${filters.product ?? "ทุกสินค้า"} · ${sources.length === 1 ? sources[0].label : "ทุกแหล่ง"}`}>
        <div className="mb-3 flex flex-wrap justify-end gap-4 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-gradient-to-t from-[#1f5a2e] to-emerald-400" aria-hidden />ขายจริง</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-slate-800" aria-hidden />เป้า</span>
        </div>
        <div className="relative grid grid-cols-[auto_1fr] gap-2">
          <div className="relative h-64 w-12 text-right text-[11px] tabular-nums text-slate-400">
            {ticks.map((t) => (
              <span key={t} className="absolute right-0 -translate-y-1/2" style={{ bottom: `calc(${(t / top) * 100}% - 0px)`, transform: "translateY(50%)" }}>
                {t === 0 ? "0" : formatBahtCompact(t)}
              </span>
            ))}
          </div>
          <div className="relative h-64">
            {ticks.map((t) => (
              <div key={t} className="absolute inset-x-0 border-t border-slate-100" style={{ bottom: `${(t / top) * 100}%` }} />
            ))}
            <ul className="absolute inset-0 grid grid-cols-12 gap-1.5 sm:gap-3">
              {months.map((c, m) => {
                const pct = c.targetAmount > 0 ? percentOf(c.actualAmount, c.targetAmount) : null;
                return (
                  <li
                    key={m}
                    className={clsx("group relative h-full", currentMonth === m && "rounded-md bg-emerald-50/60")}
                    title={`${MONTHS[m]}: ขายจริง ${formatBaht(c.actualAmount)} · เป้า ${formatBaht(c.targetAmount)}${pct !== null ? ` (${formatPercent(pct)})` : ""}`}
                  >
                    <div
                      className="absolute inset-x-[18%] bottom-0 rounded-t-[4px] bg-gradient-to-t from-[#1f5a2e] to-emerald-400"
                      style={{ height: `${(c.actualAmount / top) * 100}%` }}
                    />
                    {c.targetAmount > 0 && (
                      <div className="absolute inset-x-[6%] h-0.5 rounded bg-slate-800 ring-2 ring-white" style={{ bottom: `${(c.targetAmount / top) * 100}%` }} />
                    )}
                    {pct !== null && c.actualAmount > 0 && (
                      <span
                        className="absolute inset-x-0 text-center text-[10px] font-semibold tabular-nums text-slate-700 max-sm:hidden"
                        style={{ bottom: `calc(${(Math.max(c.actualAmount, c.targetAmount) / top) * 100}% + 4px)` }}
                      >
                        {Math.round(pct)}%
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
          <span />
          <ul className="grid grid-cols-12 gap-1.5 text-center text-[11px] text-slate-500 sm:gap-3">
            {MONTHS_SHORT.map((m, i) => (
              <li key={m} className={clsx(currentMonth === i && "font-semibold text-emerald-800")}>
                <span className="sm:hidden">{i + 1}</span>
                <span className="max-sm:hidden">{m}</span>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      <Card title={`ตารางแผน ปี ${year + 543}`} description="เดือน/ปี · สินค้า · ราคาต่อหน่วย · Volume เทียบกับที่ขายได้จริง">
        {planRows.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">ยังไม่ได้ตั้งแผนของปีนี้{filters.product || filters.sourceId ? " (ตามตัวกรอง)" : ""}</p>
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="px-5 py-2 font-medium">เดือน/ปี</th>
                  <th className="px-3 py-2 font-medium">แหล่ง</th>
                  <th className="px-3 py-2 font-medium">สินค้า</th>
                  <th className="px-3 py-2 text-right font-medium">ราคาต่อหน่วย (บาท/ตัน)</th>
                  <th className="px-3 py-2 text-right font-medium">Volume (ตัน)</th>
                  <th className="px-3 py-2 text-right font-medium">ยอดเงินตามแผน</th>
                  <th className="px-3 py-2 text-right font-medium">ขายจริง (ตัน)</th>
                  <th className="px-3 py-2 text-right font-medium">ขายจริง (บาท)</th>
                  <th className="px-5 py-2 text-right font-medium">ราคาเฉลี่ยจริง</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {planRows.map((r) => {
                  const m = Number(r.month.slice(5, 7)) - 1;
                  const act = data.grid[m]?.[r.plant_id]?.[r.product];
                  const avg = act && act.actualTons > 0 ? act.actualAmount / act.actualTons : null;
                  return (
                    <tr key={`${r.month}|${r.plant_id}|${r.product}`} className={clsx("text-slate-700", currentMonth === m && "bg-emerald-50/50")}>
                      <td className="px-5 py-2 font-medium text-slate-900">{MONTHS_SHORT[m]} {year + 543}</td>
                      <td className="px-3 py-2">{data.sources.find((x) => x.id === r.plant_id)?.label ?? "—"}</td>
                      <td className="px-3 py-2">{r.product}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatBaht(r.price_per_ton)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatTonNumber(r.target_tons)}</td>
                      <td className="px-3 py-2 text-right font-medium tabular-nums text-slate-900">{formatBaht(r.target_amount)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatTonNumber(act?.actualTons ?? 0)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatBaht(act?.actualAmount ?? 0)}</td>
                      <td className={clsx("px-5 py-2 text-right tabular-nums", avg !== null && avg < r.price_per_ton ? "text-rose-700" : "text-slate-700")}>
                        {avg === null ? "—" : formatBaht(avg)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title={`แยกตามแหล่งและสินค้า · ทั้งปี ${year + 543}`}>
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="px-5 py-2 font-medium">แหล่ง / สินค้า</th>
                <th className="px-3 py-2 text-right font-medium">เป้า (ตัน)</th>
                <th className="px-3 py-2 text-right font-medium">จริง (ตัน)</th>
                <th className="px-3 py-2 text-right font-medium">เป้า (บาท)</th>
                <th className="px-3 py-2 text-right font-medium">ขายจริง (บาท)</th>
                <th className="px-5 py-2 text-right font-medium">บรรลุ</th>
              </tr>
            </thead>
            {sources.map((s) => {
              const sc = pick(data, { plantId: s.id, product: filters.product });
              return (
                <tbody key={s.id} className="border-b border-slate-100">
                  <tr className="bg-slate-50/70 font-semibold text-slate-900">
                    <td className="px-5 py-2">{s.label}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatTonNumber(sc.targetTons)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatTonNumber(sc.actualTons)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatBaht(sc.targetAmount)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatBaht(sc.actualAmount)}</td>
                    <td className="px-5 py-2 text-right"><Achieve cell={sc} /></td>
                  </tr>
                  {products.map((p) => {
                    const c = pick(data, { plantId: s.id, product: p });
                    return (
                      <tr key={p} className="text-slate-700">
                        <td className="px-5 py-2 pl-9">{p}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatTonNumber(c.targetTons)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatTonNumber(c.actualTons)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatBaht(c.targetAmount)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatBaht(c.actualAmount)}</td>
                        <td className="px-5 py-2 text-right"><Achieve cell={c} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
          </table>
        </div>
      </Card>

      <Card title="รายเดือน" description="ตามตัวกรองด้านบน">
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="px-5 py-2 font-medium">เดือน</th>
                <th className="px-3 py-2 text-right font-medium">เป้า (ตัน)</th>
                <th className="px-3 py-2 text-right font-medium">จริง (ตัน)</th>
                <th className="px-3 py-2 text-right font-medium">เป้า (บาท)</th>
                <th className="px-3 py-2 text-right font-medium">ขายจริง (บาท)</th>
                <th className="px-3 py-2 text-right font-medium">ส่วนต่าง</th>
                <th className="px-5 py-2 text-right font-medium">บรรลุ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {months.map((c, m) => {
                const diff = c.actualAmount - c.targetAmount;
                return (
                  <tr key={m} className={clsx("text-slate-700", currentMonth === m && "bg-emerald-50/50")}>
                    <td className="px-5 py-2 font-medium text-slate-900">{MONTHS[m]}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatTonNumber(c.targetTons)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatTonNumber(c.actualTons)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatBaht(c.targetAmount)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatBaht(c.actualAmount)}</td>
                    <td className={clsx("px-3 py-2 text-right tabular-nums", c.targetAmount <= 0 ? "text-slate-300" : diff < 0 ? "text-rose-700" : "text-emerald-700")}>
                      {c.targetAmount <= 0 ? "—" : `${diff >= 0 ? "+" : ""}${formatBaht(diff)}`}
                    </td>
                    <td className="px-5 py-2 text-right"><Achieve cell={c} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function niceStep(raw: number): number {
  const pow = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const f = raw / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
}
