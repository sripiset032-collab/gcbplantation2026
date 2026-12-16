import Link from "next/link";
import clsx from "clsx";
import { Fuel } from "lucide-react";
import { Card } from "@/components/ui/card";
import { purposeInfo, UNKNOWN_PURPOSE, VEHICLE_ICON, type FuelPurpose, type VehicleType } from "@/lib/fuel";
import {
  addDays,
  DEFAULT_PLAN_KEYS,
  inPeriod,
  monthsOfYear,
  NO_MACHINE,
  occurrences,
  perTon,
  planFor,
  purchasesIn,
  sumUses,
  tonsIn,
  totalCutPlan,
  VEHICLE_ROWS,
  weekLabel,
  type FuelReportData,
  type FuelUse,
  type Period,
} from "@/lib/fuel-report";
import { FuelPlanEditor } from "@/components/fuel/fuel-plan-editor";
import { PurposeSelect } from "@/components/fuel/purpose-select";

type Unit = "l" | "b";

const n0 = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });
const n2 = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const baht = (v: number) => `฿${n0.format(v)}`;
const liters = (v: number) => `${n0.format(v)} ล.`;
const fmt2 = (v: number | null) => (v == null ? null : n2.format(v));
const DOW = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const dayMonth = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });
const dayLabel = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${DOW[d.getUTCDay()]} ${dayMonth.format(d)}`;
};

function vehicleLabel(v: string) {
  return v === NO_MACHINE ? `❔ ${v}` : `${VEHICLE_ICON[v as VehicleType] ?? "⚙️"} ${v}`;
}

function PurposeTag({ purpose, list }: { purpose: string; list: FuelPurpose[] }) {
  const p = purposeInfo(purpose, list);
  return <span className={clsx("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs", p.tone)}>{p.label}</span>;
}

const heat = (v: number, max: number) =>
  v <= 0 || max <= 0 ? "" : v / max > 0.75 ? "bg-emerald-300/70" : v / max > 0.4 ? "bg-emerald-200/70" : "bg-emerald-100/70";

const th = "whitespace-nowrap bg-slate-50 px-2.5 py-2 text-right text-xs font-semibold text-slate-600 first:sticky first:left-0 first:z-10 first:text-left";
const td = "whitespace-nowrap border-t border-slate-100 px-2.5 py-1.5 text-right tabular-nums first:sticky first:left-0 first:z-10 first:bg-white first:text-left";
const NA = <span className="text-xs font-normal text-slate-400">ไม่มีตัด</span>;

function Diff({ actual, plan }: { actual: number | null; plan: number | null | undefined }) {
  if (actual == null || actual <= 0 || plan == null || plan <= 0) return <span className="text-slate-400">–</span>;
  const pct = ((actual - plan) / plan) * 100;
  const over = pct > 0.5;
  return (
    <span className={clsx("font-semibold", over ? "text-rose-600" : "text-emerald-700")}>
      {over ? "▲" : "▼"} {n0.format(Math.abs(pct))}%
    </span>
  );
}

export function FuelView({
  data,
  today,
  weeks,
  selectedWeek,
  unit,
  scope,
  weeksN,
  plants,
  plantCode,
  drawPanel,
  canEdit = true,
}: {
  /** step 43: เปลี่ยน "ใช้ทำอะไร" ได้เฉพาะ PM */
  canEdit?: boolean;
  data: FuelReportData;
  today: string;
  weeks: Period[];
  selectedWeek: string;
  unit: Unit;
  scope: "month" | "ytd";
  weeksN: number;
  plants: { code: string; name: string }[];
  plantCode: string | null;
  drawPanel?: React.ReactNode;
}) {
  const params = { plant: plantCode, weeks: String(weeksN), unit, week: selectedWeek, scope };
  const href = (patch: Partial<Record<keyof typeof params, string | null>>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...patch })) if (v) q.set(k, v);
    return `/fuel?${q.toString()}`;
  };

  const { uses, tons } = data;
  const P = data.purposes;
  const thisWeek = weeks[weeks.length - 1];
  const prevWeek = { from: addDays(thisWeek.from, -7), to: addDays(thisWeek.from, -1) };
  const thisMonth = { from: `${today.slice(0, 7)}-01`, to: today };
  const ytd = { from: `${today.slice(0, 4)}-01-01`, to: today };
  const months = monthsOfYear(today);
  const scopePeriod = scope === "ytd" ? ytd : thisMonth;
  const thaiYear = Number(today.slice(0, 4)) + 543;

  const usesIn = (p: { from: string; to: string }, f?: (u: FuelUse) => boolean) => uses.filter((u) => inPeriod(u.date, p) && (!f || f(u)));
  const cut = (u: FuelUse) => u.forCut;

  // ---------- KPIs (this week) ----------
  const buyW = purchasesIn(data.purchases, thisWeek);
  const useW = sumUses(usesIn(thisWeek));
  const cutW = sumUses(usesIn(thisWeek, cut));
  const tonsW = tonsIn(tons, thisWeek);
  const cutPrev = sumUses(usesIn(prevWeek, cut));
  const tonsPrev = tonsIn(tons, prevWeek);
  const cutPerTonW = perTon(cutW.baht, tonsW);
  const cutPerTonPrev = perTon(cutPrev.baht, tonsPrev);
  const change = cutPerTonW != null && cutPerTonPrev ? ((cutPerTonW - cutPerTonPrev) / cutPerTonPrev) * 100 : null;
  const planAll = totalCutPlan(data.plans, P);
  const deliveriesW = Object.keys(tons).filter((d) => inPeriod(d, thisWeek)).length;

  // ---------- step 30d: ค่าตัด กับ ค่าแทรคเตอร์ แยกกัน ----------
  const isCutterType = (v: string) => v === "รถตัด" || v === "เครื่องตัดหญ้า";
  const GROUPS = [
    { key: "cut", label: "ค่าตัด (รถตัด)", sub: "น้ำมันรถตัด/เครื่องตัดหญ้า ÷ ตัน", match: (u: FuelUse) => u.forCut && isCutterType(u.vehicleType), planMatch: isCutterType },
    { key: "tractor", label: "ค่าแทรคเตอร์", sub: "ทอยในแปลง + ขนส่งไปหาลูกค้า ÷ ตัน", match: (u: FuelUse) => u.forCut && u.vehicleType === "แทรคเตอร์", planMatch: (v: string) => v === "แทรคเตอร์" },
    {
      key: "truck",
      label: "ค่ารถขนส่งอื่น",
      sub: "รถบรรทุก/อื่นๆ ที่ใช้กับงานตัด ÷ ตัน",
      match: (u: FuelUse) => u.forCut && !isCutterType(u.vehicleType) && u.vehicleType !== "แทรคเตอร์",
      planMatch: (v: string) => !isCutterType(v) && v !== "แทรคเตอร์",
    },
  ];
  const groupPlan = (g: (typeof GROUPS)[number]) => {
    const rows = data.plans.filter((p) => g.planMatch(p.vehicleType) && purposeInfo(p.purpose, P).forCut && p.bahtPerTon != null);
    return rows.length ? rows.reduce((s2, p) => s2 + (p.bahtPerTon ?? 0), 0) : null;
  };
  const shownGroups = GROUPS.filter((g) => g.key !== "truck" || uses.some((u) => g.match(u)) || groupPlan(g) != null);

  // ---------- Table 1: vehicle × week ----------
  const cell = (v: string, p: Period) => sumUses(usesIn(p, (u) => u.vehicleType === v));
  const rowsV = VEHICLE_ROWS.filter((v) => uses.some((u) => u.vehicleType === v && inPeriod(u.date, { from: weeks[0].from, to: thisWeek.to })));
  const allWeeks = { from: weeks[0].from, to: thisWeek.to };
  const pick = (s: { baht: number; liters: number }) => (unit === "l" ? s.liters : s.baht);
  const showMain = (v: number) => (unit === "l" ? n0.format(v) : baht(v));
  const showOther = (s: { baht: number; liters: number }) => (unit === "l" ? baht(s.baht) : liters(s.liters));
  const maxV = Math.max(0, ...rowsV.flatMap((v) => weeks.map((w) => pick(cell(v, w)))));

  // ---------- Table 2: vehicle type + job, ÷ tons, vs plan ----------
  type Combo = { vehicleType: string; purpose: string; machines: Set<string> };
  const combos = new Map<string, Combo>();
  for (const u of usesIn(ytd)) {
    if (u.vehicleType === NO_MACHINE) continue;
    const k = `${u.vehicleType}|${u.purpose}`;
    const c = combos.get(k) ?? { vehicleType: u.vehicleType, purpose: u.purpose, machines: new Set<string>() };
    c.machines.add(u.machine);
    combos.set(k, c);
  }
  for (const [vt, p] of DEFAULT_PLAN_KEYS)
    if (planFor(data.plans, vt, p) && !combos.has(`${vt}|${p}`)) combos.set(`${vt}|${p}`, { vehicleType: vt, purpose: p, machines: new Set() });
  const comboRows = [...combos.values()].sort(
    (a, b) =>
      Number(purposeInfo(b.purpose, P).forCut) - Number(purposeInfo(a.purpose, P).forCut) ||
      VEHICLE_ROWS.indexOf(a.vehicleType) - VEHICLE_ROWS.indexOf(b.vehicleType) ||
      P.findIndex((x) => x.key === a.purpose) - P.findIndex((x) => x.key === b.purpose),
  );
  const tonsMonth = tonsIn(tons, thisMonth);
  const tonsYtd = tonsIn(tons, ytd);
  const comboOf = (c: Combo) => (u: FuelUse) => u.vehicleType === c.vehicleType && u.purpose === c.purpose;

  // ---------- Table 3: job × week ----------
  const purposeRows = [...P.map((p) => p.key), ...new Set(uses.map((u) => u.purpose).filter((k) => !P.some((x) => x.key === k) && k !== UNKNOWN_PURPOSE)), UNKNOWN_PURPOSE].filter((p) =>
    uses.some((u) => u.purpose === p && inPeriod(u.date, allWeeks)),
  );
  const shownWeeks = weeks.slice(-4);

  // ---------- Daily ----------
  const sel = { from: selectedWeek, to: addDays(selectedWeek, 6) };
  const daily = usesIn(sel).sort((a, b) => a.date.localeCompare(b.date) || a.machine.localeCompare(b.machine, "th"));

  // ---------- Monthly / YTD ----------
  const monthRows = months.map((m) => {
    const s = sumUses(usesIn(m, cut));
    const all = sumUses(usesIn(m));
    const t = tonsIn(tons, m);
    return { m, s, all, t };
  });
  const ytdCut = sumUses(usesIn(ytd, cut));
  const ytdAll = sumUses(usesIn(ytd));
  const repairIn = (p: { from: string; to: string }) => data.repairs.filter((r) => inPeriod(r.date, p)).reduce((a, r) => a + r.baht, 0);
  const repairRows = months
    .map((m) => ({ m, r: repairIn(m), f: sumUses(usesIn(m, cut)).baht, t: tonsIn(tons, m) }))
    .filter((x) => x.r > 0 || x.t > 0 || x.f > 0);
  const repairYtd = repairIn(ytd);
  const repairMonth = repairIn(thisMonth);
  const repairsMonth = data.repairs.filter((r) => inPeriod(r.date, thisMonth)).sort((a, b) => b.date.localeCompare(a.date));
  const occ = occurrences(uses, tons, scopePeriod, P);

  const noData = uses.length === 0;
  const unknown = uses.filter((u) => u.purpose === UNKNOWN_PURPOSE && u.machine !== NO_MACHINE).sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <Fuel className="size-6 text-emerald-700" aria-hidden /> น้ำมัน ÷ ตันที่ตัด
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            ซื้อ · เบิกจากแกลลอน · ใช้ตามประเภทรถ · ใช้ทำงานอะไร · เทียบกับตันที่ตัดได้ (สัปดาห์ จันทร์–อาทิตย์ / เดือน / ทั้งปี)
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
        {drawPanel}
        <nav className="flex flex-wrap gap-1.5 text-sm" aria-label="ตัวเลือกการแสดงผล">
          {[4, 8, 13].map((n) => (
            <Chip key={n} on={weeksN === n} href={href({ weeks: String(n) })}>
              {n} สัปดาห์
            </Chip>
          ))}
          <span className="mx-1 w-px bg-slate-200" aria-hidden />
          <Chip on={unit === "l"} href={href({ unit: "l" })}>
            ลิตร
          </Chip>
          <Chip on={unit === "b"} href={href({ unit: "b" })}>
            บาท
          </Chip>
          {plants.length > 1 && (
            <>
              <span className="mx-1 w-px bg-slate-200" aria-hidden />
              <Chip on={!plantCode} href={href({ plant: null })}>
                ทุก Plant
              </Chip>
              {plants.map((p) => (
                <Chip key={p.code} on={plantCode === p.code} href={href({ plant: p.code })}>
                  {p.code}
                </Chip>
              ))}
            </>
          )}
        </nav>
        </div>
      </div>

      {!data.typesReady && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          ตอนนี้ประเภทรถยังเป็นค่าที่ระบบเดาจากชื่อ · รัน SQL ขั้นที่ 30 แล้วตรวจประเภทรถได้ที่{" "}
          <Link href="/settings" className="font-medium underline">
            ตั้งค่า → เครื่องจักรที่เติมน้ำมัน
          </Link>
        </p>
      )}
      {noData && (
        <p className="rounded-lg border border-slate-200 bg-white px-3 py-6 text-center text-sm text-slate-500">
          ยังไม่มีรายการค่าน้ำมันในช่วงนี้ · บันทึกได้ที่หน้า{" "}
          <Link href="/expenses" className="font-medium text-emerald-700 underline">
            ค่าใช้จ่าย
          </Link>{" "}
          หมวดค่าน้ำมัน
        </p>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="ซื้อน้ำมัน สัปดาห์นี้" value={baht(buyW.baht)} sub={`${liters(buyW.liters)} · ${weekLabel(thisWeek.from)}`} />
        <Kpi label="ใช้น้ำมัน สัปดาห์นี้" value={liters(useW.liters)} sub={`${baht(useW.baht)}${useW.litersPartial ? " · บางรายการไม่มีราคา/ลิตร" : ""}`} />
        <Kpi label="ตันที่ตัด สัปดาห์นี้" value={`${n2.format(tonsW)} ตัน`} sub={`ตัด ${deliveriesW} วัน`} />
        <Kpi
          label="รวมงานตัด ÷ ตัน"
          value={cutPerTonW == null ? "ไม่มีตัด" : `฿${n2.format(cutPerTonW)}/ตัน`}
          tone={change == null ? undefined : change > 0 ? "bad" : "good"}
          sub={`ค่าตัด+ค่าแทรคเตอร์${change == null ? "" : ` · ${change > 0 ? "▲" : "▼"} ${n0.format(Math.abs(change))}% จากสัปดาห์ก่อน`}${planAll.baht != null ? ` · แผน ฿${n2.format(planAll.baht)}` : ""}`}
        />
        <Kpi
          label="น้ำมันทั้งหมด ÷ ตัน"
          value={tonsW > 0 ? `฿${n2.format(useW.baht / tonsW)}/ตัน` : "ไม่มีตัด"}
          sub={tonsW > 0 ? `รวมให้น้ำ/ไถ · ${n2.format(useW.liters / tonsW)} ล./ตัน` : "รวมให้น้ำ/ไถ"}
        />
        <Kpi
          label={`ค่าซ่อม ÷ ตัน (ปี ${thaiYear})`}
          value={repairYtd > 0 && tonsYtd > 0 ? `฿${n2.format(repairYtd / tonsYtd)}/ตัน` : "–"}
          sub={`เดือนนี้ ${repairMonth > 0 && tonsMonth > 0 ? `฿${n2.format(repairMonth / tonsMonth)}/ตัน` : "–"} · ดูตารางค่าซ่อมด้านล่าง`}
        />
      </div>

      {/* step 30d: แยกค่าตัด กับ ค่าแทรคเตอร์ */}
      <div className={clsx("grid gap-3", shownGroups.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2")}>
        {shownGroups.map((g) => {
          const w = sumUses(usesIn(thisWeek, g.match));
          const pw = sumUses(usesIn(prevWeek, g.match));
          const m = sumUses(usesIn(thisMonth, g.match));
          const y = sumUses(usesIn(ytd, g.match));
          const perW = w.baht > 0 ? perTon(w.baht, tonsW) : null;
          const perPrev = pw.baht > 0 ? perTon(pw.baht, tonsPrev) : null;
          const perM = m.baht > 0 ? perTon(m.baht, tonsIn(tons, thisMonth)) : null;
          const perY = y.baht > 0 ? perTon(y.baht, tonsIn(tons, ytd)) : null;
          const ch = perW != null && perPrev ? ((perW - perPrev) / perPrev) * 100 : null;
          const plan = groupPlan(g);
          return (
            <div key={g.key} className="rounded-2xl border border-emerald-800 bg-emerald-800 p-4 text-white shadow-sm">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-semibold">{g.label}</p>
                <p className="text-xs text-emerald-100">{g.sub}</p>
              </div>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {perW == null ? (w.baht > 0 ? "ไม่มีตัด" : "–") : `฿${n2.format(perW)}`}
                <span className="ml-1 text-sm font-normal text-emerald-100">/ตัน สัปดาห์นี้</span>
              </p>
              <p className="text-xs text-emerald-100">
                {w.baht > 0 ? `${liters(w.liters)} · ${baht(w.baht)}` : "ไม่มีน้ำมันสัปดาห์นี้"}
                {perW != null && tonsW > 0 ? ` · ${n2.format(w.liters / tonsW)} ล./ตัน` : ""}
              </p>
              <dl className="mt-3 grid grid-cols-4 gap-2 rounded-xl bg-white/10 p-2 text-center text-xs">
                <div>
                  <dt className="text-emerald-100">เดือนนี้</dt>
                  <dd className="font-semibold tabular-nums">{perM == null ? "–" : n2.format(perM)}</dd>
                </div>
                <div>
                  <dt className="text-emerald-100">ปี {thaiYear}</dt>
                  <dd className="font-semibold tabular-nums">{perY == null ? "–" : n2.format(perY)}</dd>
                </div>
                <div>
                  <dt className="text-emerald-100">แผน</dt>
                  <dd className="font-semibold tabular-nums">{plan == null ? "–" : n2.format(plan)}</dd>
                </div>
                <div>
                  <dt className="text-emerald-100">vs สัปดาห์ก่อน</dt>
                  <dd className={clsx("font-semibold", ch == null ? "" : ch > 0 ? "text-rose-200" : "text-lime-200")}>
                    {ch == null ? "–" : `${ch > 0 ? "▲" : "▼"} ${n0.format(Math.abs(ch))}%`}
                  </dd>
                </div>
              </dl>
              {plan != null && perM != null && (
                <p className={clsx("mt-2 text-xs font-semibold", perM > plan ? "text-rose-200" : "text-lime-200")}>
                  เดือนนี้{perM > plan ? "เกินแผน" : "ต่ำกว่าแผน"} {n2.format(Math.abs(perM - plan))} บาท/ตัน ({n0.format((Math.abs(perM - plan) / plan) * 100)}%)
                </p>
              )}
            </div>
          );
        })}
      </div>

      {data.stock && (data.stock.inLiters > 0 || data.stock.outLiters > 0) && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="font-semibold">🛢️ น้ำมันในแกลลอน/สต็อก</span>
          <span>ซื้อเข้า {n0.format(data.stock.inLiters)} ล. ({baht(data.stock.inBaht)})</span>
          <span>เบิกไปเติมรถแล้ว {n0.format(data.stock.outLiters)} ล. ({baht(data.stock.outBaht)})</span>
          <span className="font-semibold">
            คงเหลือ {n0.format(Math.max(0, data.stock.liters))} ล. ({baht(Math.max(0, data.stock.baht))})
          </span>
          {data.stock.avgPrice != null && <span>เฉลี่ย {n2.format(data.stock.avgPrice)} บาท/ลิตร</span>}
        </div>
      )}

      {unknown.length > 0 && (
        <Card
          className="border-rose-200"
          title={`⚠️ น้ำมัน ${unknown.length} รายการยังไม่ระบุว่าใช้ทำอะไร`}
          description="เลือกงานให้แต่ละรายการ (บันทึกทันที) · เฉพาะงานที่ติ๊ก “หารตัน” เช่น ทอยในแปลง และขนส่งไปหาลูกค้า จะถูกนำไปหารตันของวันนั้น · เพิ่มงานใหม่ได้ที่ตั้งค่า → งานที่ใช้น้ำมัน"
        >
          <ul className="-my-2 divide-y divide-slate-100 text-sm">
            {unknown.map((u, i) => (
              <li key={`${u.expenseId}-${u.machine}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="w-24 shrink-0 text-slate-500">{dayLabel(u.date)}</span>
                <span className="min-w-0 flex-1">
                  {vehicleLabel(u.vehicleType)} · {u.machine}
                  <span className="ml-2 text-slate-500">
                    {u.liters == null ? "" : `${n0.format(u.liters)} ล. · `}
                    {baht(u.baht)}
                    {tons[u.date] ? ` · วันนั้นตัด ${n2.format(tons[u.date])} ตัน` : " · วันนั้นไม่มีตัด"}
                  </span>
                </span>
                <PurposeSelect source={u.source} id={u.expenseId} machine={u.machine} purpose={u.purpose} purposes={P} readOnly={!canEdit} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Table 1 */}
      <Card
        title="ตาราง 1 · การใช้น้ำมันตามประเภทรถ × สัปดาห์"
        description={`ตัวใหญ่ = ${unit === "l" ? "ลิตร" : "บาท"}, ตัวเล็ก = ${unit === "l" ? "บาท" : "ลิตร"} · สีเข้ม = ใช้มาก · คลิกหัวสัปดาห์เพื่อดูรายวัน`}
      >
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr>
                <th className={th}>ประเภทรถ</th>
                {weeks.map((w) => (
                  <th key={w.key} className={clsx(th, w.from === selectedWeek && "bg-emerald-50 text-emerald-800")}>
                    <Link href={`${href({ week: w.from })}#daily`} className="hover:underline">
                      {w.label}
                    </Link>
                  </th>
                ))}
                <th className={th}>รวม {weeks.length} สัปดาห์</th>
              </tr>
            </thead>
            <tbody>
              {rowsV.map((v) => (
                <tr key={v}>
                  <td className={td}>{vehicleLabel(v)}</td>
                  {weeks.map((w) => {
                    const s = cell(v, w);
                    return (
                      <td key={w.key} className={clsx(td, heat(pick(s), maxV))}>
                        {s.baht > 0 ? (
                          <>
                            {showMain(pick(s))}
                            <small className="block text-[11px] text-slate-500">{showOther(s)}</small>
                          </>
                        ) : (
                          <span className="text-slate-300">0</span>
                        )}
                      </td>
                    );
                  })}
                  <td className={clsx(td, "font-medium")}>
                    {(() => {
                      const s = cell(v, allWeeks as Period);
                      return (
                        <>
                          {showMain(pick(s))}
                          <small className="block text-[11px] text-slate-500">{showOther(s)}</small>
                        </>
                      );
                    })()}
                  </td>
                </tr>
              ))}
              <FooterRow label="รวมใช้" className="border-t-2 border-slate-300 font-semibold" weeks={weeks} all={allWeeks}
                value={(p) => showMain(pick(sumUses(usesIn(p))))} />
              <FooterRow label="ตันที่ตัด" className="font-semibold text-sky-700" weeks={weeks} all={allWeeks}
                value={(p) => n2.format(tonsIn(tons, p))} />
              {shownGroups.map((g) => (
                <FooterRow key={g.key} label={`${g.label} บาท/ตัน`} className="bg-emerald-50/70" weeks={weeks} all={allWeeks}
                  value={(p) => {
                    const b = sumUses(usesIn(p, g.match)).baht;
                    return b > 0 ? (fmt2(perTon(b, tonsIn(tons, p))) ?? NA) : <span className="text-slate-300">–</span>;
                  }} />
              ))}
              <FooterRow label="รวมงานตัด บาท/ตัน" className="bg-amber-50 font-semibold" weeks={weeks} all={allWeeks}
                value={(p) => fmt2(perTon(sumUses(usesIn(p, cut)).baht, tonsIn(tons, p))) ?? NA} />
              <FooterRow label="รวมงานตัด ลิตร/ตัน" className="bg-amber-50" weeks={weeks} all={allWeeks}
                value={(p) => fmt2(perTon(sumUses(usesIn(p, cut)).liters, tonsIn(tons, p))) ?? NA} />
              <FooterRow label="น้ำมันทั้งหมด บาท/ตัน" className="bg-yellow-50/60" weeks={weeks} all={allWeeks}
                value={(p) => fmt2(perTon(sumUses(usesIn(p)).baht, tonsIn(tons, p))) ?? NA} />
              <FooterRow label="ซื้อน้ำมัน (รวม)" className="text-xs text-slate-500" weeks={weeks} all={allWeeks}
                value={(p) => showMain(pick(purchasesIn(data.purchases, p)))} />
              {Object.keys(data.stockIn).length > 0 && (
                <FooterRow label="🛢️ ซื้อเข้าแกลลอน (ยังไม่ใช้)" className="text-xs text-amber-800" weeks={weeks} all={allWeeks}
                  value={(p) => showMain(pick(purchasesIn(data.stockIn, p)))} />
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Table 2 */}
      <Card
        title="บาท/ตัน แยกตามประเภทรถ และงานที่ทำ · เทียบแผน"
        description="งานตัด ทอยหญ้าขึ้นรถ (ในแปลง) และขนส่งไปหาลูกค้า หารด้วยตันที่ตัดในช่วงเดียวกัน · งานที่ไม่เกี่ยวกับการตัดไม่หาร"
        action={<FuelPlanEditor purposes={P} plans={data.plans} ready={data.plansReady} extraKeys={comboRows.filter((c) => purposeInfo(c.purpose, P).forCut).map((c) => [c.vehicleType, c.purpose] as [string, string])} />}
      >
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr>
                <th className={th}>ประเภทรถ · งาน</th>
                <th className={th}>สัปดาห์นี้</th>
                <th className={th}>บาท/ตัน สัปดาห์นี้</th>
                <th className={th}>บาท/ตัน เดือนนี้</th>
                <th className={th}>บาท/ตัน ปี {thaiYear}</th>
                <th className={th}>ลิตร/ตัน เดือนนี้</th>
                <th className={th}>แผน บาท/ตัน</th>
                <th className={th}>เดือนนี้ เทียบแผน</th>
              </tr>
            </thead>
            <tbody>
              {comboRows.map((c) => {
                const f = comboOf(c);
                const w = sumUses(usesIn(thisWeek, f));
                const m = sumUses(usesIn(thisMonth, f));
                const y = sumUses(usesIn(ytd, f));
                const forCut = purposeInfo(c.purpose, P).forCut;
                const plan = planFor(data.plans, c.vehicleType, c.purpose);
                const mPer = m.baht > 0 ? perTon(m.baht, tonsMonth) : null;
                const notDiv = <span className="text-xs text-slate-400">ไม่หาร</span>;
                const dash = <span className="text-slate-300">–</span>;
                const per = (v: number, t: number) => (v > 0 ? (fmt2(perTon(v, t)) ?? NA) : dash);
                return (
                  <tr key={`${c.vehicleType}|${c.purpose}`}>
                    <td className={td}>
                      <span className="mr-1.5">{vehicleLabel(c.vehicleType)}</span> <PurposeTag list={P} purpose={c.purpose} />
                      {c.machines.size > 0 && <small className="block text-[11px] text-slate-500">{[...c.machines].join(", ")}</small>}
                    </td>
                    <td className={td}>
                      {w.baht > 0 ? (
                        <>
                          {liters(w.liters)}
                          <small className="block text-[11px] text-slate-500">{baht(w.baht)}</small>
                        </>
                      ) : (
                        dash
                      )}
                    </td>
                    <td className={td}>{forCut ? per(w.baht, tonsW) : notDiv}</td>
                    <td className={clsx(td, forCut && "font-semibold")}>{forCut ? per(m.baht, tonsMonth) : notDiv}</td>
                    <td className={td}>{forCut ? per(y.baht, tonsYtd) : notDiv}</td>
                    <td className={td}>{forCut ? per(m.liters, tonsMonth) : notDiv}</td>
                    <td className={td}>
                      {plan?.bahtPerTon != null ? n2.format(plan.bahtPerTon) : <span className="text-slate-400">–</span>}
                      {plan?.litersPerTon != null && <small className="block text-[11px] text-slate-500">{n2.format(plan.litersPerTon)} ล./ตัน</small>}
                    </td>
                    <td className={td}>{forCut ? <Diff actual={mPer} plan={plan?.bahtPerTon} /> : <span className="text-slate-400">–</span>}</td>
                  </tr>
                );
              })}
              {(() => {
                const w = sumUses(usesIn(thisWeek, cut));
                const m = sumUses(usesIn(thisMonth, cut));
                const y = sumUses(usesIn(ytd, cut));
                const mPer = perTon(m.baht, tonsMonth);
                return (
                  <tr className="bg-amber-50 font-semibold">
                    <td className={clsx(td, "!bg-amber-50")}>รวมน้ำมันงานตัด ÷ ตัน</td>
                    <td className={td}>
                      {liters(w.liters)}
                      <small className="block text-[11px] font-normal text-slate-500">{baht(w.baht)}</small>
                    </td>
                    <td className={td}>{fmt2(perTon(w.baht, tonsW)) ?? NA}</td>
                    <td className={td}>{fmt2(mPer) ?? NA}</td>
                    <td className={td}>{fmt2(perTon(y.baht, tonsYtd)) ?? NA}</td>
                    <td className={td}>{fmt2(perTon(m.liters, tonsMonth)) ?? NA}</td>
                    <td className={td}>{planAll.baht != null ? n2.format(planAll.baht) : "–"}</td>
                    <td className={td}>
                      <Diff actual={mPer} plan={planAll.baht} />
                    </td>
                  </tr>
                );
              })()}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          ตันที่ตัด: สัปดาห์นี้ {n2.format(tonsW)} · เดือนนี้ {n2.format(tonsMonth)} · ปี {thaiYear} {n2.format(tonsYtd)} ตัน (จากใบส่งมอบ · วันที่ไม่มีใบส่งมอบใช้ตันจากกิจกรรมเก็บเกี่ยว)
        </p>
      </Card>

      <div className="grid gap-6 2xl:grid-cols-2">
        {/* Table 3 */}
        <Card title="ตาราง 2 · ใช้น้ำมันทำงานอะไร × สัปดาห์" description="วันไหนไม่มีการตัด ก็ยังเห็นว่าน้ำมันไปใช้กับงานอะไร">
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr>
                  <th className={th}>งาน</th>
                  {shownWeeks.map((w) => (
                    <th key={w.key} className={th}>
                      {w.label}
                    </th>
                  ))}
                  <th className={th}>บาท/ตัน สัปดาห์นี้</th>
                </tr>
              </thead>
              <tbody>
                {purposeRows.map((p) => (
                  <tr key={p}>
                    <td className={td}>
                      <PurposeTag list={P} purpose={p} />
                    </td>
                    {shownWeeks.map((w) => {
                      const s = sumUses(usesIn(w, (u) => u.purpose === p));
                      return (
                        <td key={w.key} className={td}>
                          {s.baht > 0 ? showMain(pick(s)) : <span className="text-slate-300">0</span>}
                        </td>
                      );
                    })}
                    <td className={td}>
                      {purposeInfo(p, P).forCut ? (
                        (fmt2(perTon(sumUses(usesIn(thisWeek, (u) => u.purpose === p)).baht, tonsW)) ?? NA)
                      ) : (
                        <span className="text-xs text-slate-400">ไม่หาร</span>
                      )}
                    </td>
                  </tr>
                ))}
                {purposeRows.length === 0 && (
                  <tr>
                    <td className={td} colSpan={shownWeeks.length + 2}>
                      <span className="text-slate-400">ยังไม่มีข้อมูล</span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">หน่วย: {unit === "l" ? "ลิตร" : "บาท"} · &quot;ไม่ระบุ&quot; = รายการเก่าที่ระบบเดาไม่ได้ แก้ได้ที่หน้าค่าใช้จ่าย</p>
        </Card>

        {/* Daily */}
        <Card
          title={`รายวัน · สัปดาห์ ${weekLabel(selectedWeek)}`}
          description="คลิกหัวสัปดาห์ในตาราง 1 เพื่อเปลี่ยนสัปดาห์"
          className="scroll-mt-20"
        >
          <div id="daily" className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr>
                  <th className={th}>วันที่</th>
                  <th className={clsx(th, "!text-left")}>รถ</th>
                  <th className={th}>ลิตร</th>
                  <th className={th}>บาท</th>
                  <th className={clsx(th, "!text-left")}>ใช้ทำ</th>
                  <th className={th}>ตันวันนั้น</th>
                </tr>
              </thead>
              <tbody>
                {daily.map((u, i) => (
                  <tr key={`${u.expenseId}-${u.machine}-${i}`}>
                    <td className={td}>
                      {u.source === "bill" ? (
                        <Link href={`/expenses?focus=${u.expenseId}`} className="hover:underline">
                          {dayLabel(u.date)}
                        </Link>
                      ) : (
                        dayLabel(u.date)
                      )}
                    </td>
                    <td className={clsx(td, "!text-left")}>
                      {u.machine}
                      {u.source === "draw" && <small className="block text-[11px] text-amber-700">🛢️ เบิกจากแกลลอน</small>}
                    </td>
                    <td className={td}>{u.liters == null ? "–" : n0.format(u.liters)}</td>
                    <td className={td}>{baht(u.baht)}</td>
                    <td className={clsx(td, "!text-left")}>
                      {u.machine === NO_MACHINE ? (
                        <PurposeTag list={P} purpose={u.purpose} />
                      ) : (
                        <PurposeSelect source={u.source} id={u.expenseId} machine={u.machine} purpose={u.purpose} purposes={P} readOnly={!canEdit} />
                      )}
                      {(u.plotName || u.note) && (
                        <span className="ml-1 text-xs text-slate-500">{[u.plotName, u.note].filter(Boolean).join(" · ")}</span>
                      )}
                    </td>
                    <td className={td}>{tons[u.date] ? n2.format(tons[u.date]) : NA}</td>
                  </tr>
                ))}
                {daily.length === 0 && (
                  <tr>
                    <td className={td} colSpan={6}>
                      <span className="text-slate-400">ไม่มีรายการค่าน้ำมันในสัปดาห์นี้</span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <div className="grid gap-6 2xl:grid-cols-2">
        {/* Monthly / YTD */}
        <Card title={`สรุปรายเดือน / ทั้งปี ${thaiYear} · น้ำมันงานตัด ÷ ตัน`} description="ครบเดือนรวมน้ำมันงานตัด (ตัด+ทอย+ขนส่ง) หารตันทั้งเดือน และสะสมทั้งปี (YTD)">
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr>
                  <th className={th}>เดือน</th>
                  <th className={th}>ลิตร</th>
                  <th className={th}>บาท</th>
                  <th className={th}>ตันที่ตัด</th>
                  {shownGroups.map((g) => (
                    <th key={g.key} className={th}>
                      {g.label} /ตัน
                    </th>
                  ))}
                  <th className={th}>รวม บาท/ตัน</th>
                  <th className={th}>ลิตร/ตัน</th>
                  <th className={th}>เทียบแผน</th>
                  <th className={th}>ทั้งหมด บาท/ตัน</th>
                </tr>
              </thead>
              <tbody>
                {monthRows
                  .filter((r) => r.all.baht > 0 || r.t > 0)
                  .map(({ m, s, all, t }) => (
                    <tr key={m.key}>
                      <td className={td}>
                        {m.label}
                        {m.to >= today && <span className="text-xs text-slate-400"> (ถึงวันนี้)</span>}
                      </td>
                      <td className={td}>{n0.format(s.liters)}</td>
                      <td className={td}>{baht(s.baht)}</td>
                      <td className={td}>{n2.format(t)}</td>
                      {shownGroups.map((g) => {
                        const b = sumUses(usesIn(m, g.match)).baht;
                        return (
                          <td key={g.key} className={td}>
                            {b > 0 ? (fmt2(perTon(b, t)) ?? NA) : <span className="text-slate-300">–</span>}
                          </td>
                        );
                      })}
                      <td className={clsx(td, "font-semibold")}>{fmt2(perTon(s.baht, t)) ?? NA}</td>
                      <td className={td}>{fmt2(perTon(s.liters, t)) ?? NA}</td>
                      <td className={td}>
                        <Diff actual={perTon(s.baht, t)} plan={planAll.baht} />
                      </td>
                      <td className={clsx(td, "text-slate-500")}>{fmt2(perTon(all.baht, t)) ?? NA}</td>
                    </tr>
                  ))}
                <tr className="bg-amber-50 font-bold">
                  <td className={clsx(td, "!bg-amber-50")}>YTD {thaiYear}</td>
                  <td className={td}>{n0.format(ytdCut.liters)}</td>
                  <td className={td}>{baht(ytdCut.baht)}</td>
                  <td className={td}>{n2.format(tonsYtd)}</td>
                  {shownGroups.map((g) => {
                    const b = sumUses(usesIn(ytd, g.match)).baht;
                    return (
                      <td key={g.key} className={td}>
                        {b > 0 ? (fmt2(perTon(b, tonsYtd)) ?? NA) : "–"}
                      </td>
                    );
                  })}
                  <td className={td}>{fmt2(perTon(ytdCut.baht, tonsYtd)) ?? NA}</td>
                  <td className={td}>{fmt2(perTon(ytdCut.liters, tonsYtd)) ?? NA}</td>
                  <td className={td}>
                    <Diff actual={perTon(ytdCut.baht, tonsYtd)} plan={planAll.baht} />
                  </td>
                  <td className={clsx(td, "font-normal text-slate-500")}>{fmt2(perTon(ytdAll.baht, tonsYtd)) ?? NA}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {planAll.baht == null && <p className="mt-3 text-xs text-slate-500">ยังไม่ได้ตั้งแผน · กด &quot;ตั้งแผนน้ำมัน/ตัน&quot; ในตารางด้านบน</p>}
        </Card>

        {/* Average per occurrence */}
        <Card
          title={`ค่าน้ำมันเฉลี่ยต่อครั้ง (${scope === "ytd" ? `ปี ${thaiYear}` : "เดือนนี้"})`}
          description="1 ครั้ง = 1 วันที่รถคันหนึ่งทำงานนั้น"
          action={
            <div className="flex gap-1.5 text-sm">
              <Chip on={scope === "month"} href={href({ scope: "month" })}>
                เดือนนี้
              </Chip>
              <Chip on={scope === "ytd"} href={href({ scope: "ytd" })}>
                ทั้งปี
              </Chip>
            </div>
          }
        >
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[460px] text-sm">
              <thead>
                <tr>
                  <th className={th}>งาน</th>
                  <th className={th}>จำนวนครั้ง</th>
                  <th className={th}>ลิตร/ครั้ง</th>
                  <th className={th}>บาท/ครั้ง</th>
                  <th className={th}>ตัน/ครั้ง</th>
                </tr>
              </thead>
              <tbody>
                {occ.map((o) => (
                  <tr key={o.purpose}>
                    <td className={td}>
                      <PurposeTag list={P} purpose={o.purpose} />
                    </td>
                    <td className={td}>{o.count}</td>
                    <td className={td}>{n0.format(o.liters)}</td>
                    <td className={td}>{baht(o.baht)}</td>
                    <td className={td}>{o.tonsPer == null ? "–" : n2.format(o.tonsPer)}</td>
                  </tr>
                ))}
                {occ.length === 0 && (
                  <tr>
                    <td className={td} colSpan={5}>
                      <span className="text-slate-400">ยังไม่มีข้อมูล</span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* step 30e: ค่าซ่อม ÷ ตัน */}
      <Card
        title={`ค่าซ่อม ÷ ตันที่ตัด (รายเดือน / ปี ${thaiYear})`}
        description="ค่าใช้จ่ายหมวดที่มีคำว่า “ซ่อม” เช่น ค่าซ่อมเครื่องจักร · รายเดือน = ค่าซ่อมเดือนนั้น ÷ ตันเดือนนั้น · YTD = ค่าซ่อมทั้งปี ÷ ตันทั้งปี"
      >
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr>
                <th className={th}>เดือน</th>
                <th className={th}>ค่าซ่อม</th>
                <th className={th}>ตันที่ตัด</th>
                <th className={th}>ค่าซ่อม บาท/ตัน</th>
                <th className={th}>น้ำมันงานตัด บาท/ตัน</th>
                <th className={th}>รวม น้ำมัน+ซ่อม บาท/ตัน</th>
              </tr>
            </thead>
            <tbody>
              {repairRows.map(({ m, r, f, t }) => (
                <tr key={m.key}>
                  <td className={td}>
                    {m.label}
                    {m.to >= today && <span className="text-xs text-slate-400"> (ถึงวันนี้)</span>}
                  </td>
                  <td className={td}>{r > 0 ? baht(r) : <span className="text-slate-300">–</span>}</td>
                  <td className={td}>{n2.format(t)}</td>
                  <td className={clsx(td, "font-semibold")}>{r > 0 ? (fmt2(perTon(r, t)) ?? NA) : <span className="text-slate-300">–</span>}</td>
                  <td className={td}>{f > 0 ? (fmt2(perTon(f, t)) ?? NA) : <span className="text-slate-300">–</span>}</td>
                  <td className={td}>{r + f > 0 ? (fmt2(perTon(r + f, t)) ?? NA) : <span className="text-slate-300">–</span>}</td>
                </tr>
              ))}
              <tr className="bg-amber-50 font-bold">
                <td className={clsx(td, "!bg-amber-50")}>YTD {thaiYear}</td>
                <td className={td}>{baht(repairYtd)}</td>
                <td className={td}>{n2.format(tonsYtd)}</td>
                <td className={td}>{repairYtd > 0 ? (fmt2(perTon(repairYtd, tonsYtd)) ?? NA) : "–"}</td>
                <td className={td}>{fmt2(perTon(ytdCut.baht, tonsYtd)) ?? NA}</td>
                <td className={td}>{fmt2(perTon(repairYtd + ytdCut.baht, tonsYtd)) ?? NA}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {repairsMonth.length > 0 && (
          <div className="mt-4">
            <p className="mb-1 text-sm font-semibold text-slate-700">รายการซ่อมเดือนนี้</p>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
              {repairsMonth.map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-3 py-1.5">
                  <span className="w-20 shrink-0 text-slate-500">{dayLabel(r.date)}</span>
                  <Link href={`/expenses?focus=${r.id}`} className="min-w-0 flex-1 truncate hover:underline">
                    {r.description || r.category}
                  </Link>
                  <span className="tabular-nums">{baht(r.baht)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    </div>
  );
}

function Chip({ on, href, children }: { on: boolean; href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={on ? "true" : undefined}
      className={clsx(
        "rounded-full px-3 py-1 ring-1 ring-inset",
        on ? "bg-emerald-700 text-white ring-emerald-700" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50",
      )}
    >
      {children}
    </Link>
  );
}

function Kpi({
  label,
  value,
  sub,
  highlight,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  highlight?: boolean;
  tone?: "good" | "bad";
}) {
  return (
    <div className={clsx("rounded-2xl border p-4 shadow-sm", highlight ? "border-emerald-800 bg-emerald-800 text-white" : "border-slate-200 bg-white")}>
      <p className={clsx("text-xs", highlight ? "text-emerald-100" : "text-slate-500")}>{label}</p>
      <p
        className={clsx(
          "mt-1 text-xl font-bold tabular-nums",
          tone === "good" && "text-emerald-700",
          tone === "bad" && "text-rose-600",
        )}
      >
        {value}
      </p>
      {sub && <p className={clsx("mt-0.5 text-xs", highlight ? "text-emerald-100" : "text-slate-500")}>{sub}</p>}
    </div>
  );
}

function FooterRow({
  label,
  className,
  weeks,
  all,
  value,
}: {
  label: string;
  className?: string;
  weeks: Period[];
  all: { from: string; to: string };
  value: (p: { from: string; to: string }) => React.ReactNode;
}) {
  return (
    <tr className={className}>
      <td className={clsx(td, "!bg-inherit")}>{label}</td>
      {weeks.map((w) => (
        <td key={w.key} className={td}>
          {value(w)}
        </td>
      ))}
      <td className={td}>{value(all)}</td>
    </tr>
  );
}
