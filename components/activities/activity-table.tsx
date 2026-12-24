"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronLeft, ChevronRight, Copy, ImageIcon, MapPinned, Pencil, Trash2, Truck } from "lucide-react";
import { DerivedStatusBadge } from "@/components/activities/derived-status-badge";
import { DeliveryAreaButton } from "@/components/activities/delivery-area-button";
import { DeliveryPhotoButton } from "@/components/activities/delivery-photo-button";
import { PlotLink } from "@/components/plots/plot-link";
import { baht, num, num2, pct } from "@/components/activities/act-format";
import type { ActivityEntry } from "@/lib/activities";
import { actualRaiOf, daysLate, derivedStatus, entryDate, planRaiOf, ratio } from "@/lib/activity-dashboard";
import { formatThaiShortDate } from "@/lib/format";

type SortKey = "date" | "plot" | "task" | "plan" | "actual" | "ach" | "status";
const PAGE = 25;

interface Row {
  e: ActivityEntry;
  date: string | null;
  plan: number;
  actual: number;
  ach: number | null;
  st: ReturnType<typeof derivedStatus>;
  late: number | null;
}

/** Step 29: ตารางกิจกรรม — เรียง · แบ่งหน้า · ขยายดูรายแปลง · บนมือถือเป็นการ์ด */
export function ActivityTable({
  entries,
  today,
  duplicates,
  canEdit,
  canDelete,
  onEdit,
  onDelete,
  onPhoto,
  linkedCost,
  cycleOf,
  canDrawArea,
}: {
  entries: ActivityEntry[];
  today: string;
  duplicates: Set<string>;
  canEdit: (a: ActivityEntry) => boolean;
  canDelete: boolean;
  onEdit: (a: ActivityEntry) => void;
  onDelete: (a: ActivityEntry) => void;
  onPhoto: (a: ActivityEntry) => void;
  /** Step 29b: ค่าใช้จ่ายที่ผูกกับกิจกรรม (บาท) และรอบการปลูก */
  linkedCost?: Map<string, number>;
  cycleOf?: (a: ActivityEntry) => string | null;
  /** Step 48: may draw the cut area on a harvest row that came from a delivery */
  canDrawArea?: (a: ActivityEntry) => boolean;
}) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "date", dir: -1 });
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<Set<string>>(new Set());

  const rows = useMemo<Row[]>(() => {
    const list = entries.map((e) => {
      const planned = e.plots.filter((p) => planRaiOf(p) > 0);
      const plan = planned.reduce((s, p) => s + planRaiOf(p), 0);
      return {
        e,
        date: entryDate(e),
        plan,
        actual: e.plots.reduce((s, p) => s + actualRaiOf(p), 0),
        ach: ratio(planned.reduce((s, p) => s + actualRaiOf(p), 0) * 100, plan),
        st: derivedStatus(e, today),
        late: daysLate(e, today),
      };
    });
    const rank = { overdue: 0, active: 1, planned: 2, hold: 3, done: 4, cancelled: 5 };
    const val = (r: Row): string | number => {
      switch (sort.key) {
        case "date":
          return r.date ?? "";
        case "plot":
          return r.e.plots[0]?.subPlotName ?? "";
        case "task":
          return r.e.taskName;
        case "plan":
          return r.plan;
        case "actual":
          return r.actual;
        case "ach":
          return r.ach ?? -1;
        case "status":
          return rank[r.st];
      }
    };
    return list.sort((a, b) => {
      const x = val(a);
      const y = val(b);
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "th", { numeric: true });
      return c * sort.dir || (a.e.createdAt < b.e.createdAt ? 1 : -1);
    });
  }, [entries, sort, today]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const current = Math.min(page, pages - 1);
  const shown = rows.slice(current * PAGE, current * PAGE + PAGE);
  const toggle = (k: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const Th = ({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) => {
    const on = sort.key === k;
    const Icon = !on ? ArrowUpDown : sort.dir === 1 ? ArrowUp : ArrowDown;
    return (
      <th scope="col" aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className={clsx("px-3 py-2.5 font-medium", className)}>
        <button type="button" onClick={() => setSort({ key: k, dir: on ? (sort.dir === 1 ? -1 : 1) : k === "date" ? -1 : 1 })} className="inline-flex items-center gap-1 hover:text-[#0F172A]">
          {children}
          <Icon className={clsx("size-3.5", !on && "opacity-40")} aria-hidden />
        </button>
      </th>
    );
  };

  const actions = (a: ActivityEntry) =>
    a.deliveryId ? (
      <span className="inline-flex flex-col items-end gap-1.5">
        <Link href={`/deliveries?focus=${a.deliveryId}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-sm font-medium whitespace-nowrap text-sky-800 hover:bg-sky-100">
          <Pencil className="size-4" aria-hidden /> แก้ที่ใบส่งมอบ
        </Link>
        {canDrawArea?.(a) && (
          <>
            <DeliveryAreaButton entry={a} />
            <DeliveryPhotoButton entry={a} />
          </>
        )}
      </span>
    ) : (
      <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
        {canEdit(a) && a.groupId && <DeliveryAreaButton entry={a} />}
        {canEdit(a) ? (
          <button type="button" onClick={() => onEdit(a)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-sm font-medium text-emerald-800 hover:bg-emerald-100">
            <Pencil className="size-4" aria-hidden /> แก้ไข
          </button>
        ) : (
          <span className="text-[11px] text-slate-400">แก้ได้เฉพาะผู้บันทึก/Project manager</span>
        )}
        {canDelete && (
          <button type="button" onClick={() => onDelete(a)} aria-label="ลบ" className="inline-flex h-9 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 text-sm font-medium text-rose-700 hover:bg-rose-50">
            <Trash2 className="size-4" aria-hidden /> ลบ
          </button>
        )}
      </span>
    );

  const badges = (a: ActivityEntry) => (
    <>
      {a.deliveryId && (
        <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-800 ring-1 ring-sky-200 ring-inset">
          <Truck className="size-3" aria-hidden /> อัตโนมัติจากการส่งมอบ
        </span>
      )}
      {duplicates.has(a.key) && (
        <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
          <Copy className="size-3" aria-hidden /> อาจบันทึกซ้ำ
        </span>
      )}
    </>
  );

  const STAGE_TH: Record<string, string> = { before: "ก่อนทำ", during: "ระหว่างทำ", after: "หลังทำ", doc: "เอกสาร" };
  const extraInfo = (a: ActivityEntry) => {
    const d = a.details;
    const cost = linkedCost?.get(a.key);
    const cycle = cycleOf?.(a) ?? null;
    const items: [string, string][] = [];
    if (cycle) items.push(["รอบการปลูก", cycle]);
    if (d?.planEndDate) items.push(["แผนเสร็จ", formatThaiShortDate(d.planEndDate)]);
    if (d?.actualEndDate) items.push(["เสร็จจริง", formatThaiShortDate(d.actualEndDate)]);
    if (d?.laborCount !== null && d?.laborCount !== undefined) items.push(["แรงงาน", `${num(d.laborCount, 0)} คน${d.laborHours ? ` · ${num(d.laborHours)} ชม.` : ""}`]);
    if (d?.machineName || d?.machineHours) items.push(["เครื่องจักร", `${d?.machineName ?? ""}${d?.machineHours ? ` ${num(d.machineHours)} ชม.` : ""}`.trim()]);
    if (d?.fuelLiters) items.push(["น้ำมัน", `${num(d.fuelLiters)} ลิตร`]);
    if (d?.waterM3) items.push(["ปริมาณน้ำ", `${num(d.waterM3)} ลบ.ม.`]);
    if (d?.pumpHours) items.push(["ชั่วโมงปั๊ม", `${num(d.pumpHours)} ชม.`]);
    if (d?.fertilizerType || d?.fertilizerKg) items.push(["ปุ๋ย", `${d?.fertilizerType ?? ""}${d?.fertilizerKg ? ` ${num(d.fertilizerKg)} กก.` : ""}`.trim()]);
    if (cost !== undefined) items.push(["ค่าใช้จ่ายที่ผูกไว้", baht(cost)]);
    if (items.length === 0 && !d?.resultNote && !d?.issueNote && !d?.evidence.length) return null;
    return (
      <div className="space-y-2 rounded-xl bg-white p-3 ring-1 ring-[#E2E8F0]">
        {items.length > 0 && (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3 lg:grid-cols-4">
            {items.map(([k, v]) => (
              <div key={k}>
                <dt className="text-[11px] text-[#94A3B8]">{k}</dt>
                <dd className="font-medium text-[#0F172A]">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {d?.resultNote && <p><b>ผลการทำงาน:</b> {d.resultNote}</p>}
        {d?.issueNote && <p className="text-[#B45309]"><b>ปัญหา/อุปสรรค:</b> {d.issueNote}</p>}
        {d && d.evidence.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {d.evidence.map((ev) => (
              <a key={ev.url} href={ev.url} target="_blank" rel="noreferrer" className="group relative block size-16 overflow-hidden rounded-lg ring-1 ring-[#E2E8F0]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ev.url} alt={STAGE_TH[ev.stage]} className="size-full object-cover" loading="lazy" />
                <span className="absolute inset-x-0 bottom-0 bg-black/55 text-center text-[10px] text-white">{STAGE_TH[ev.stage]}</span>
              </a>
            ))}
          </div>
        )}
      </div>
    );
  };

  const detail = (a: ActivityEntry) => {
    const drawn = a.plots.find((p) => p.workAreas?.length);
    return (
      <div className="space-y-2 text-xs text-[#334155]">
        <table className="w-full text-left">
          <thead className="text-[#64748B]">
            <tr>
              <th className="py-1 pr-3 font-medium">แปลงย่อย</th>
              <th className="py-1 pr-3 text-right font-medium">พื้นที่</th>
              <th className="py-1 pr-3 text-right font-medium">แผน (ไร่)</th>
              <th className="py-1 pr-3 text-right font-medium">ทำจริง (ไร่)</th>
              <th className="py-1 pr-3 text-right font-medium">% ของแปลง</th>
              <th className="py-1 text-right font-medium">ตัน</th>
            </tr>
          </thead>
          <tbody>
            {a.plots.map((p) => (
              <tr key={p.id} className="border-t border-[#E2E8F0]">
                <td className="py-1 pr-3">
                  <PlotLink id={p.subPlotId} name={p.subPlotName} />
                </td>
                <td className="py-1 pr-3 text-right tabular-nums">{p.areaRai > 0 ? num(p.areaRai) : "ไม่มีข้อมูล"}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{planRaiOf(p) > 0 ? num(planRaiOf(p)) : "–"}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{num(actualRaiOf(p))}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{pct(p.actualPercent)}</td>
                <td className="py-1 text-right tabular-nums">{p.tons === null ? "–" : `${p.tonsEstimated ? "≈ " : ""}${num2(p.tons)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {extraInfo(a)}
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-[#64748B]">
          <span>วันแผน: {a.planDate ? formatThaiShortDate(a.planDate) : "ไม่ได้ระบุ"}</span>
          <span>วันทำจริง: {a.actualDate ? formatThaiShortDate(a.actualDate) : "ยังไม่ได้ทำ"}</span>
          <span>สถานะที่บันทึก: {a.status}</span>
          <span>บันทึกเมื่อ {formatThaiShortDate(a.createdAt)}</span>
          {drawn && (
            <Link href={`/map?focus=${drawn.subPlotId}&layer=work`} className="inline-flex items-center gap-0.5 text-orange-700 underline">
              <MapPinned className="size-3" aria-hidden /> ดูพื้นที่บนแผนที่
            </Link>
          )}
          {a.photoUrl && (
            <button type="button" onClick={() => onPhoto(a)} className="inline-flex items-center gap-0.5 text-emerald-700 underline">
              <ImageIcon className="size-3" aria-hidden /> ดูรูปหลักฐาน
            </button>
          )}
          {a.deliveryId && (
            <Link href={`/deliveries?focus=${a.deliveryId}`} className="text-sky-700 underline">
              เปิดใบส่งมอบ
            </Link>
          )}
        </p>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* คอม/แท็บเล็ต */}
      <div className="hidden max-h-[70vh] overflow-auto rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:block">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="sticky top-0 z-10 bg-[#F8FAF9] text-left text-xs text-[#64748B] shadow-[0_1px_0_#E2E8F0]">
            <tr>
              <th className="w-8 px-2" aria-label="ขยาย" />
              <Th k="date">วันที่</Th>
              <Th k="plot">แปลง</Th>
              <Th k="task">ขั้นตอน / งาน</Th>
              <Th k="plan" className="text-right">
                แผน (ไร่)
              </Th>
              <Th k="actual" className="text-right">
                ทำจริง
              </Th>
              <Th k="ach" className="text-right">
                สำเร็จ
              </Th>
              <Th k="status">สถานะ</Th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">
                จัดการ
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const a = r.e;
              const isOpen = open.has(a.key);
              return (
                <Fragment key={a.key}>
                  <tr id={`act-${a.key}`} className={clsx("border-t border-[#E2E8F0] align-top transition hover:bg-[#F4F7F6]", duplicates.has(a.key) && "bg-amber-50/60")}>
                    <td className="px-2 py-2.5">
                      <button type="button" onClick={() => toggle(a.key)} aria-expanded={isOpen} aria-label="ดูรายละเอียด" className="grid size-7 place-items-center rounded-md text-[#64748B] hover:bg-slate-100">
                        <ChevronDown className={clsx("size-4 transition", isOpen && "rotate-180")} aria-hidden />
                      </button>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                      <span className="block text-[#0F172A]">{r.date ? formatThaiShortDate(r.date) : "ไม่มีวันที่"}</span>
                      <span className="block text-[11px] text-[#94A3B8]">{a.actualDate ? (a.planDate ? `แผน ${formatThaiShortDate(a.planDate)}` : "ไม่มีวันแผน") : "วันแผน"}</span>
                    </td>
                    <td className="max-w-[220px] px-3 py-2.5">
                      <span className="block truncate font-medium text-[#0F172A]">
                        {a.plots.slice(0, 2).map((p, i) => (
                          <span key={p.id}>
                            {i > 0 && ", "}
                            <PlotLink id={p.subPlotId} name={p.subPlotName} />
                          </span>
                        ))}
                        {a.plots.length > 2 && <span className="text-[#64748B]"> +{a.plots.length - 2}</span>}
                      </span>
                      <span className="block truncate text-[11px] text-[#94A3B8]">{a.plantName}</span>
                    </td>
                    <td className="max-w-[280px] px-3 py-2.5">
                      <span className="block truncate font-medium text-[#0F172A]">{a.taskName}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-[#64748B]">
                        <span className="rounded bg-[#E8F5EE] px-1.5 py-0.5 font-medium text-[#064E3B]">
                          {a.stageIndex + 1}. {a.stageName}
                        </span>
                        {a.creatorName && <span>โดย {a.creatorName}</span>}
                        {a.details?.responsibleName && <span>· ผู้รับผิดชอบ {a.details.responsibleName}</span>}
                        {a.details?.contractor && <span>· {a.details.contractor}</span>}
                        {badges(a)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right text-[#0EA5E9] tabular-nums">{r.plan > 0 ? num(r.plan) : "–"}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      <span className="block font-medium text-[#007F5F]">{num(r.actual)} ไร่</span>
                      {a.totalTons !== null && <span className="block text-[11px] text-[#64748B]">{num2(a.totalTons)} ตัน</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{pct(r.ach)}</td>
                    <td className="px-3 py-2.5">
                      <DerivedStatusBadge status={r.st} late={r.late} />
                    </td>
                    <td className="px-3 py-2 text-right">{actions(a)}</td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-[#F8FAF9]">
                      <td />
                      <td colSpan={8} className="px-3 pt-1 pb-3">
                        {detail(a)}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* มือถือ: การ์ด */}
      <ul className="space-y-2 md:hidden">
        {shown.map((r) => {
          const a = r.e;
          const isOpen = open.has(a.key);
          return (
            <li key={a.key} id={`act-m-${a.key}`} className={clsx("rounded-2xl border border-[#E2E8F0] bg-white p-3.5 shadow-sm", duplicates.has(a.key) && "border-amber-300 bg-amber-50/60")}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-[#64748B] tabular-nums">
                    {r.date ? formatThaiShortDate(r.date) : "ไม่มีวันที่"} · {a.stageIndex + 1}. {a.stageName}
                  </p>
                  <p className="font-semibold text-[#0F172A]">{a.taskName}</p>
                  <p className="truncate text-xs text-[#334155]">{a.plots.map((p) => p.subPlotName).join(", ")}</p>
                </div>
                <DerivedStatusBadge status={r.st} late={r.late} />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">{badges(a)}</div>
              <dl className="mt-2 grid grid-cols-3 gap-2 rounded-xl bg-[#F4F7F6] p-2 text-center text-xs">
                <div>
                  <dt className="text-[#64748B]">แผน</dt>
                  <dd className="font-semibold text-[#0EA5E9] tabular-nums">{r.plan > 0 ? `${num(r.plan)} ไร่` : "–"}</dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">ทำจริง</dt>
                  <dd className="font-semibold text-[#007F5F] tabular-nums">{num(r.actual)} ไร่</dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">สำเร็จ</dt>
                  <dd className="font-semibold tabular-nums">{pct(r.ach)}</dd>
                </div>
              </dl>
              {isOpen && <div className="mt-2 overflow-x-auto">{detail(a)}</div>}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <button type="button" onClick={() => toggle(a.key)} className="h-9 text-sm font-medium text-[#007F5F]">
                  {isOpen ? "ซ่อนรายละเอียด" : "ดูรายละเอียด"}
                </button>
                {actions(a)}
              </div>
            </li>
          );
        })}
      </ul>

      {pages > 1 && (
        <nav aria-label="หน้า" className="flex items-center justify-between gap-2 text-sm text-[#64748B]">
          <span className="tabular-nums">
            {current * PAGE + 1}–{Math.min(rows.length, current * PAGE + PAGE)} จาก {rows.length.toLocaleString("th-TH")}
          </span>
          <span className="flex items-center gap-1">
            <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)} className="grid size-9 place-items-center rounded-lg border border-[#E2E8F0] bg-white disabled:opacity-40" aria-label="หน้าก่อน">
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <span className="px-2 tabular-nums">
              {current + 1}/{pages}
            </span>
            <button type="button" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="grid size-9 place-items-center rounded-lg border border-[#E2E8F0] bg-white disabled:opacity-40" aria-label="หน้าถัดไป">
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </span>
        </nav>
      )}
    </div>
  );
}

