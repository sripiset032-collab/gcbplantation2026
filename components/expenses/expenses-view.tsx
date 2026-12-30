"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import clsx from "clsx";
import {
  AlertTriangle,
  ArrowDownUp,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  Clock3,
  Coins,
  Columns3,
  Eye,
  FileX2,
  List,
  ListFilter,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sprout,
  Trash2,
  X,
} from "lucide-react";
import { deleteExpense, setCostKindBulk, setExpenseVerified, verifyExpensesBulk, type ExpenseInput } from "@/app/(app)/expenses/actions";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { ExpenseKpis } from "@/components/expenses/expense-kpis";
import { ExpenseDrawer } from "@/components/expenses/expense-drawer";
import { CategoryCell, CheckBadge, PlantPlot, ReceiptThumb, StatusPill, isPdf, money2, shortThaiDate } from "@/components/expenses/expense-bits";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, inputClass } from "@/components/ui/form";
import { Lightbox, type LightboxImage } from "@/components/ui/lightbox";
import { Modal } from "@/components/ui/modal";
import type { ExpenseItem, ExpensesData } from "@/lib/expenses";
import {
  EMPTY_FILTERS,
  OVERHEAD_KEY,
  billStatus,
  checkReasons,
  expensesCsv,
  kpiSummary,
  matchBase,
  matchKpi,
  matchTab,
  missingReceipt,
  presetRange,
  type CategorySlice,
  type DatePreset,
  type ExpenseFilters,
  type StatusTab,
  expenseKind,
} from "@/lib/expense-dashboard";
import { COST_KINDS, COST_KIND_LABEL, type CostKind } from "@/lib/cost-kind";
import { downloadCsv } from "@/lib/delivery-export";
import { formatBaht, formatBahtExact, formatNumber } from "@/lib/format";
import type { Role } from "@/lib/types";

const ExpenseAnalytics = dynamic(() => import("@/components/expenses/expense-analytics").then((m) => m.ExpenseAnalytics), {
  ssr: false,
  loading: () => (
    <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3" aria-busy="true" aria-label="กำลังโหลดกราฟ">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-64 animate-pulse rounded-[14px] bg-white ring-1 ring-[#E2E8F0]" />
      ))}
    </div>
  ),
});

const DAY_MS = 24 * 60 * 60 * 1000;

const PRESETS: { key: DatePreset; label: string }[] = [
  { key: "today", label: "วันนี้" },
  { key: "month", label: "เดือนนี้" },
  { key: "lastMonth", label: "เดือนก่อน" },
  { key: "ytd", label: "YTD" },
  { key: "all", label: "ทั้งหมด" },
];

type OptCol = "stage" | "qty" | "unitPrice" | "equipment" | "creator" | "verifier" | "created" | "verifiedAt";
const OPT_COLS: { key: OptCol; label: string }[] = [
  { key: "stage", label: "กิจกรรม / ขั้นตอน" },
  { key: "qty", label: "ปริมาณ" },
  { key: "unitPrice", label: "ราคาต่อหน่วย" },
  { key: "equipment", label: "รถ / เครื่องจักร" },
  { key: "creator", label: "ผู้บันทึก" },
  { key: "verifier", label: "ผู้ยืนยัน" },
  { key: "created", label: "วันที่บันทึก" },
  { key: "verifiedAt", label: "วันที่ยืนยัน" },
];

type SortKey = "date" | "doc" | "amount";
const STATUS_TH = { pending: "รอยืนยัน", verified: "ยืนยันแล้ว", auto: "อัตโนมัติ" } as const;

function remember(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode */
  }
}

/** Step 69: ป้ายเงินลงทุน (ค่าดำเนินงานไม่ต้องมีป้าย) */
function KindChip({ e }: { e: ExpenseItem }) {
  const c = COST_KINDS.find((k) => k.key === expenseKind(e));
  if (!c || c.key === "operating") return null;
  return <span className={clsx("mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset", c.chip)}>{c.label}</span>;
}

export function ExpensesView({
  data,
  scopeName,
  role,
  userId,
  plants,
  plantCode,
  extraAction,
}: {
  data: ExpensesData;
  scopeName: string;
  role: Role;
  userId: string;
  plants: { code: string; name: string }[];
  plantCode: string;
  /** step 30b: ปุ่มเบิกน้ำมันจากแกลลอน */
  extraAction?: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const nowMs = useMemo(() => Date.parse(data.now), [data.now]);
  const today = data.today;
  // step 43: ยืนยันบิล / ลบ = Project manager เท่านั้น
  const isAdminLike = role === "owner";
  const canAdd = data.form.plants.length > 0;

  const [preset, setPreset] = useState<DatePreset>("month");
  const [f, setF] = useState<ExpenseFilters>(() => ({ ...EMPTY_FILTERS, ...presetRange("month", today) }));
  const set = useCallback(<K extends keyof ExpenseFilters>(k: K, v: ExpenseFilters[K]) => setF((s) => ({ ...s, [k]: v })), []);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showDates, setShowDates] = useState(false);
  const [showCols, setShowCols] = useState(false);
  const [cols, setCols] = useState<OptCol[]>([]);
  const [analyticsOpen, setAnalyticsOpen] = useState(true);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "date", dir: -1 });
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [formInitial, setFormInitial] = useState<ExpenseInput | null>(null);
  const [toDelete, setToDelete] = useState<ExpenseItem | null>(null);
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [kindBusy, setKindBusy] = useState(false);
  const [, startTransition] = useTransition();
  const [focusId, setFocusId] = useState<string | null>(null);
  const tableTop = useRef<HTMLElement>(null);

  // จำการตั้งค่าที่เลือกไว้ในเครื่อง
  useEffect(() => {
    try {
      const c = JSON.parse(localStorage.getItem("gcb-exp-cols") ?? "[]");
      if (Array.isArray(c)) setCols(c.filter((x) => OPT_COLS.some((o) => o.key === x)));
      const a = localStorage.getItem("gcb-exp-analytics");
      // มือถือ: ย่อกราฟไว้ก่อน (กดเปิดได้) เพื่อให้เห็นรายการเร็วขึ้น
      if (a === "closed" || (a === null && window.innerWidth < 768)) setAnalyticsOpen(false);
      const raw = localStorage.getItem("gcb-exp-pagesize");
      if (raw !== null && [25, 50, 100, 0].includes(Number(raw))) setPageSize(Number(raw));
    } catch {
      /* ignore */
    }
  }, []);

  // ลิงก์จากหน้าอื่น: /expenses?category=… หรือ ?focus=<id>
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const cat = params.get("category");
    const focus = params.get("focus");
    if (!cat && !focus) return;
    setPreset("all");
    setF((s) => ({ ...s, from: "", to: "", category: cat ?? s.category }));
    if (focus && data.expenses.some((x) => x.id === focus)) {
      setFocusId(focus);
      setDrawerId(focus);
      setPageSize(0);
      setTimeout(() => document.getElementById(`exp-${focus}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 400);
    }
  }, [data.expenses]);

  useEffect(() => setPage(0), [f, pageSize, sort]);

  const docNo = useCallback((e: ExpenseItem) => e.dnNumber ?? "", []);

  /** Hours left before a staff member's own row locks (null = locked / not theirs) */
  const staffHoursLeft = useCallback(
    (e: ExpenseItem): number | null => {
      if (e.createdBy !== userId || e.locked || e.verified) return null;
      const left = Date.parse(e.createdAt) + DAY_MS - nowMs;
      return left > 0 ? Math.ceil(left / 3_600_000) : null;
    },
    [userId, nowMs],
  );
  const canEdit = (e: ExpenseItem) => !e.deliveryId && (isAdminLike || staffHoursLeft(e) !== null);
  const canDelete = (e: ExpenseItem) => !e.deliveryId && role === "owner";
  const selectable = (e: ExpenseItem) => isAdminLike && !e.deliveryId;

  // ---------- ข้อมูลตามตัวกรอง ----------
  const base = useMemo(() => data.expenses.filter((e) => matchBase(e, f, docNo)), [data.expenses, f, docNo]);
  const kpis = useMemo(() => kpiSummary(base), [base]);
  const kindTotals = useMemo(() => {
    const out = { planting: { sum: 0, n: 0 }, repair: { sum: 0, n: 0 }, operating: { sum: 0, n: 0 } };
    for (const e of base) {
      const k = out[expenseKind(e)];
      k.sum += e.amount;
      k.n++;
    }
    return out;
  }, [base]);
  const scoped = useMemo(() => base.filter((e) => matchKpi(e, f)), [base, f]);
  const trendList = useMemo(() => data.expenses.filter((e) => matchBase(e, f, docNo, { skipDate: true }) && matchKpi(e, f)), [data.expenses, f, docNo]);
  const tabCounts = useMemo(() => {
    const c: Record<StatusTab, number> = { all: scoped.length, pending: 0, verified: 0, auto: 0, nodoc: 0, check: 0 };
    for (const e of scoped) {
      c[billStatus(e)]++;
      if (missingReceipt(e)) c.nodoc++;
      if (checkReasons(e, today).length) c.check++;
    }
    return c;
  }, [scoped, today]);
  const rows = useMemo(() => {
    const list = scoped.filter((e) => matchTab(e, f.tab, today));
    const k = sort.key;
    return [...list].sort((a, b) => {
      let d = 0;
      if (k === "amount") d = a.amount - b.amount;
      else if (k === "doc") d = docNo(a).localeCompare(docNo(b));
      else d = a.expenseDate.localeCompare(b.expenseDate) || a.createdAt.localeCompare(b.createdAt);
      return d * sort.dir;
    });
  }, [scoped, f.tab, today, sort, docNo]);
  const rowsTotal = useMemo(() => rows.reduce((s, e) => s + e.amount, 0), [rows]);
  const pageCount = pageSize ? Math.max(1, Math.ceil(rows.length / pageSize)) : 1;
  const shown = pageSize ? rows.slice(page * pageSize, page * pageSize + pageSize) : rows;
  const shownTotal = shown.reduce((s, e) => s + e.amount, 0);

  const drawerExpense = drawerId ? (data.expenses.find((x) => x.id === drawerId) ?? null) : null;

  // ---------- ตัวกรอง ----------
  function choosePreset(p: DatePreset) {
    setPreset(p);
    setF((s) => ({ ...s, ...presetRange(p, today) }));
  }
  function resetAll() {
    setPreset("all");
    setF({ ...EMPTY_FILTERS });
  }
  function choosePlant(code: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (code) params.set("plant", code);
    else params.delete("plant");
    params.delete("focus");
    const q = params.toString();
    router.push(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }
  function onCategory(s: CategorySlice | null) {
    if (!s) set("category", "");
    else if (s.members.length === 1) set("category", s.members[0]);
  }

  const chips: { label: string; clear: () => void }[] = [];
  if (f.from || f.to) chips.push({ label: `${f.from ? shortThaiDate(f.from) : "…"} – ${f.to ? shortThaiDate(f.to) : "…"}`, clear: () => choosePreset("all") });
  if (f.subPlot) chips.push({ label: f.subPlot === OVERHEAD_KEY ? "ส่วนกลาง Plant" : `แปลง ${data.filterSubPlots.find((s) => s.id === f.subPlot)?.label ?? ""}`, clear: () => set("subPlot", "") });
  if (f.plantId) chips.push({ label: `Plant ${data.expenses.find((e) => e.plantId === f.plantId)?.plantName ?? ""}`, clear: () => set("plantId", "") });
  if (f.category) chips.push({ label: `หมวด ${f.category}`, clear: () => set("category", "") });
  if (f.kpi) chips.push({ label: STATUS_TH[f.kpi], clear: () => set("kpi", "") });
  if (f.dimension !== "all") chips.push({ label: f.dimension === "overhead" ? "เฉพาะส่วนกลาง Plant" : "เฉพาะแปลงย่อย", clear: () => set("dimension", "all") });
  if (f.costKind) chips.push({ label: COST_KIND_LABEL[f.costKind], clear: () => set("costKind", "") });
  if (f.stage) chips.push({ label: `ขั้นตอน ${f.stage}`, clear: () => set("stage", "") });
  if (f.receipt) chips.push({ label: f.receipt === "has" ? "มีใบเสร็จ" : "ไม่มีใบเสร็จ", clear: () => set("receipt", "") });
  if (f.minAmount || f.maxAmount) chips.push({ label: `ยอด ${f.minAmount || 0} – ${f.maxAmount || "∞"}`, clear: () => setF((s) => ({ ...s, minAmount: "", maxAmount: "" })) });
  if (f.creator) chips.push({ label: `ผู้บันทึก ${f.creator}`, clear: () => set("creator", "") });
  if (f.search) chips.push({ label: `ค้นหา “${f.search}”`, clear: () => set("search", "") });

  const stages = useMemo(() => [...new Set(data.expenses.map((e) => e.stageName).filter((x): x is string => Boolean(x)))], [data.expenses]);
  const creators = useMemo(
    () => [...new Set(data.expenses.map((e) => (e.deliveryId ? "ระบบ (จากการขาย)" : (e.creatorName ?? "ไม่ระบุ"))))].sort((a, b) => a.localeCompare(b, "th")),
    [data.expenses],
  );

  // ---------- การทำงาน ----------
  function openNew() {
    setFormInitial({
      expense_date: today,
      plant_id: data.form.plants.length === 1 ? data.form.plants[0].id : "",
      sub_plot_id: null,
      stage_name: null,
      category: "",
      description: "",
      amount: 0,
      receipt_url: null,
      fuel_type: null,
      fuel_price_per_liter: null,
      fuel_allocation: [],
      plot_split: null,
    });
  }

  function openEdit(e: ExpenseItem) {
    setFormInitial({
      id: e.id,
      expense_date: e.expenseDate,
      plant_id: e.plantId,
      sub_plot_id: e.subPlotId,
      stage_name: e.stageName,
      category: e.category,
      description: e.description,
      amount: e.amount,
      receipt_url: e.receiptUrl,
      fuel_type: e.fuelType,
      fuel_price_per_liter: e.fuelPricePerLiter,
      fuel_allocation: e.fuelAllocation,
      plot_split: e.plotSplit
        ? {
            mode: e.plotSplit.mode,
            plots: e.plotSplit.plots.map((p) => ({ sub_plot_id: p.subPlotId, value: (e.plotSplit!.mode === "percent" ? p.percent : p.tons) ?? Math.round(p.share * 10000) / 100 })),
          }
        : null,
    });
  }

  function toggleVerified(e: ExpenseItem) {
    setError(null);
    setBusyId(e.id);
    startTransition(async () => {
      const result = await setExpenseVerified(e.id, !e.verified);
      setBusyId(null);
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  function openReceipt(e: ExpenseItem) {
    if (!e.receiptUrl) return;
    if (isPdf(e.receiptUrl)) window.open(e.receiptUrl, "_blank", "noopener");
    else setLightbox({ url: e.receiptUrl, caption: `${e.category} · ${formatBaht(e.amount)} · ${shortThaiDate(e.expenseDate)}` });
  }

  function exportCsv() {
    downloadCsv(`ค่าใช้จ่าย-${today}.csv`, expensesCsv(rows, docNo, today));
  }

  const pageSelectable = shown.filter(selectable);
  const allPageSelected = pageSelectable.length > 0 && pageSelectable.every((e) => selected.has(e.id));
  function toggleSel(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  function togglePage() {
    setSelected((s) => {
      const n = new Set(s);
      if (allPageSelected) pageSelectable.forEach((e) => n.delete(e.id));
      else pageSelectable.forEach((e) => n.add(e.id));
      return n;
    });
  }
  const selectedRows = data.expenses.filter((e) => selected.has(e.id));
  const pendingSelected = selectedRows.filter((e) => billStatus(e) === "pending");
  function applyKind(kind: CostKind) {
    setError(null);
    setNotice(null);
    setKindBusy(true);
    startTransition(async () => {
      const r = await setCostKindBulk(selectedRows.map((e) => e.id), kind);
      setKindBusy(false);
      if (!r.ok) return setError(r.error);
      setSelected(new Set());
      setNotice(r.count ? `เปลี่ยนเป็น “${COST_KIND_LABEL[kind]}” แล้ว ${r.count} รายการ` : "รายการที่เลือกเป็นค่าดำเนินงานอยู่แล้ว");
      router.refresh();
    });
  }

  const formOptions =
    formInitial?.id && !data.form.plants.some((p) => p.id === formInitial.plant_id)
      ? {
          plants: [{ id: formInitial.plant_id, name: data.expenses.find((x) => x.id === formInitial.id)?.plantName ?? "" }],
          subPlots: [],
          categories: data.form.categories,
          fuelMachines: data.form.fuelMachines,
          cutters: data.form.cutters,
          machineTypes: data.form.machineTypes,
          purposes: data.form.purposes,
          cutCosts: data.form.cutCosts,
        }
      : data.form;

  const has = (c: OptCol) => cols.includes(c);
  const TABS: { key: StatusTab; label: string; icon: typeof List; cls: string; on: string }[] = [
    { key: "all", label: "รายการทั้งหมด", icon: List, cls: "text-[#064E3B] ring-[#CFE8DA]", on: "bg-gradient-to-r from-[#064E3B] to-[#007D60] text-white ring-transparent" },
    { key: "pending", label: "รอยืนยัน", icon: Clock3, cls: "text-[#D97706] ring-amber-200 bg-amber-50/60", on: "bg-[#F59E0B] text-white ring-transparent" },
    { key: "verified", label: "ยืนยันแล้ว", icon: CircleCheck, cls: "text-[#16A34A] ring-emerald-200 bg-emerald-50/60", on: "bg-[#16A34A] text-white ring-transparent" },
    { key: "auto", label: "อัตโนมัติ", icon: Settings, cls: "text-[#0284C7] ring-sky-200 bg-sky-50/60", on: "bg-[#0284C7] text-white ring-transparent" },
    { key: "nodoc", label: "ไม่มีเอกสาร", icon: FileX2, cls: "text-[#DC2626] ring-red-200 bg-red-50/60", on: "bg-[#DC2626] text-white ring-transparent" },
    { key: "check", label: "ต้องตรวจสอบ", icon: AlertTriangle, cls: "text-[#B91C1C] ring-red-200 bg-red-50/60", on: "bg-[#B91C1C] text-white ring-transparent" },
  ];

  function sortBtn(k: SortKey, label: string) {
    return (
      <button type="button" onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : -1 }))} className="inline-flex items-center gap-1 hover:text-[#007D60]">
        {label}
        {sort.key === k ? sort.dir === 1 ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" /> : <ArrowDownUp className="size-3 opacity-50" />}
      </button>
    );
  }

  const dateInputs = (
    <>
      <input type="date" aria-label="ตั้งแต่วันที่" value={f.from} onChange={(e) => { setPreset("custom"); set("from", e.target.value); }} className={inputClass} />
      <input type="date" aria-label="ถึงวันที่" value={f.to} onChange={(e) => { setPreset("custom"); set("to", e.target.value); }} className={inputClass} />
    </>
  );

  return (
    <div className="space-y-4" data-wide-page>
      <div className="space-y-4 print:hidden">
        {/* ---------- HERO ---------- */}
        <section className="relative overflow-hidden rounded-[18px] border border-[#DCEFE3] bg-white shadow-[0_6px_24px_-14px_rgba(6,78,59,0.35)]">
          <div className="absolute inset-y-0 right-0 hidden w-[64%] bg-cover bg-right sm:block" style={{ backgroundImage: "url(/expenses/hero-harvest.webp)" }} aria-hidden />
          <div className="absolute inset-0 hidden sm:block" style={{ backgroundImage: "linear-gradient(90deg,#fff 0%,#fff 36%,rgba(255,255,255,0.85) 46%,rgba(255,255,255,0) 64%)" }} aria-hidden />
          <div className="relative flex min-h-[104px] items-center gap-4 px-5 py-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#16A34A] to-[#064E3B] sm:size-16 text-white shadow-[0_10px_20px_-8px_rgba(6,78,59,0.7)]">
              <Coins className="size-9" aria-hidden />
            </span>
            <div className="min-w-0">
              <h1 className="text-[24px] leading-tight font-extrabold tracking-tight text-[#064E3B] sm:text-[34px]">Expense Management</h1>
              <p className="text-[15px] font-semibold text-[#0F172A] sm:text-lg">บริหารจัดการค่าใช้จ่ายโครงการ Plantation</p>
              <p className="text-xs text-[#64748B]">{scopeName}</p>
            </div>
          </div>
        </section>

        {/* ---------- TOOLBAR ---------- */}
        <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-2.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative">
              <span className="sr-only">เลือก Plant</span>
              <Sprout className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#16A34A]" aria-hidden />
              <select value={plantCode} onChange={(e) => choosePlant(e.target.value)} className="h-10 appearance-none rounded-xl border border-[#E2E8F0] bg-white pr-8 pl-9 text-sm font-medium text-[#0F172A] shadow-sm outline-none focus:border-[#007D60]">
                <option value="">ทุก Plant</option>
                {plants.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-[#64748B]" aria-hidden />
            </label>
            <label className="relative">
              <span className="sr-only">เลือกแปลง</span>
              <select value={f.subPlot} onChange={(e) => set("subPlot", e.target.value)} className="h-10 max-w-48 appearance-none rounded-xl border border-[#E2E8F0] bg-white pr-8 pl-3 text-sm text-[#0F172A] shadow-sm outline-none focus:border-[#007D60]">
                <option value="">ทุกแปลง + ส่วนกลาง</option>
                <option value={OVERHEAD_KEY}>เฉพาะส่วนกลาง Plant</option>
                {data.filterSubPlots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-[#64748B]" aria-hidden />
            </label>
            <div className="relative">
              <button type="button" onClick={() => setShowDates((v) => !v)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] shadow-sm hover:border-[#007D60]/40" aria-expanded={showDates}>
                <CalendarDays className="size-4 text-[#007D60]" aria-hidden />
                {f.from || f.to ? `${f.from ? shortThaiDate(f.from) : "…"} – ${f.to ? shortThaiDate(f.to) : "…"}` : "ทุกช่วงเวลา"}
                <ChevronDown className="size-4 text-[#64748B]" aria-hidden />
              </button>
              {showDates && (
                <div className="absolute top-12 left-0 z-30 w-72 space-y-2 rounded-xl border border-[#E2E8F0] bg-white p-3 shadow-xl">
                  <p className="text-xs text-[#64748B]">ตั้งแต่ – ถึง</p>
                  {dateInputs}
                  <Button type="button" variant="secondary" className="w-full py-1.5" onClick={() => setShowDates(false)}>
                    ตกลง
                  </Button>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#F1F5F9] p-1">
              {PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => choosePreset(p.key)}
                  className={clsx("rounded-lg px-3 py-1.5 text-sm font-medium transition", preset === p.key ? "bg-gradient-to-r from-[#064E3B] to-[#007D60] text-white shadow" : "text-[#334155] hover:bg-white")}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={resetAll} className="inline-flex h-10 items-center gap-1 rounded-xl px-2.5 text-sm text-[#64748B] hover:bg-[#F1F5F9]" title="ล้างตัวกรองทั้งหมด">
              <RotateCcw className="size-4" aria-hidden /> ล้าง
            </button>
            <div className="flex flex-wrap items-center gap-2 xl:ml-auto">
              <button type="button" onClick={exportCsv} className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#0F172A] shadow-sm hover:bg-[#F4F8F5]">
                <span className="grid size-5 place-items-center rounded bg-[#1D6F42] text-[10px] font-bold text-white">X</span> Export Excel
              </button>
              <button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#0F172A] shadow-sm hover:bg-[#F4F8F5]">
                <span className="grid h-5 w-6 place-items-center rounded bg-[#DC2626] text-[8px] font-bold text-white">PDF</span> Export PDF
              </button>
              {extraAction}
              {canAdd && <button
                type="button"
                onClick={openNew}
                disabled={data.form.plants.length === 0}
                className="hidden h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#007D60] to-[#064E3B] px-4 text-sm font-semibold text-white shadow-[0_6px_14px_-6px_rgba(6,78,59,0.8)] hover:brightness-110 disabled:opacity-50 md:inline-flex"
              >
                <Plus className="size-5" aria-hidden /> บันทึกค่าใช้จ่าย
              </button>}
            </div>
          </div>
          {chips.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[#F1F5F9] pt-2">
              <span className="text-xs text-[#64748B]">ตัวกรอง:</span>
              {chips.map((c) => (
                <button key={c.label} type="button" onClick={c.clear} className="inline-flex items-center gap-1 rounded-full bg-[#E8F5E9] px-2.5 py-0.5 text-xs font-medium text-[#064E3B] hover:bg-[#D3EDD9]">
                  {c.label} <X className="size-3" aria-label="เอาออก" />
                </button>
              ))}
            </div>
          )}
        </section>

        {/* ---------- KPI ---------- */}
        <ExpenseKpis k={kpis} kpi={f.kpi} dimension={f.dimension} onKpi={(v) => set("kpi", v)} onDimension={(v) => set("dimension", v)} />

        {/* ---------- ประเภทต้นทุน (step 69) ---------- */}
        <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="กรองตามประเภทต้นทุน">
          {COST_KINDS.map((c) => {
            const on = f.costKind === c.key;
            const t = kindTotals[c.key];
            return (
              <button
                key={c.key}
                type="button"
                aria-pressed={on}
                onClick={() => set("costKind", on ? "" : c.key)}
                className={clsx("flex items-center justify-between gap-3 rounded-[14px] border border-l-4 bg-white px-4 py-3 text-left shadow-sm transition hover:bg-[#F4F8F5]", on ? "border-[#007D60] ring-2 ring-emerald-100" : "border-[#E2E8F0]")}
                style={{ borderLeftColor: c.color }}
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-[#0F172A]">{c.label}</span>
                  <span className="block text-xs text-[#64748B]">{formatNumber(t.n)} รายการ{c.key === "operating" ? " · รวมค่าหญ้าอัตโนมัติ" : ""}</span>
                </span>
                <span className="shrink-0 text-lg font-bold text-[#0F172A] tabular-nums">{formatBaht(t.sum)}</span>
              </button>
            );
          })}
        </div>

        {/* ---------- ANALYTICS ---------- */}
        <div>
          {analyticsOpen && (
            <ExpenseAnalytics
              list={scoped}
              trendList={trendList}
              today={today}
              activeCategory={f.category}
              activePlant={f.plantId}
              onCategory={onCategory}
              onPlant={(id) => set("plantId", id)}
            />
          )}
          <div className="mt-1 flex justify-end">
            <button
              type="button"
              onClick={() => {
                remember("gcb-exp-analytics", analyticsOpen ? "closed" : "open");
                setAnalyticsOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#007D60] hover:bg-[#E8F5E9]"
            >
              {analyticsOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
              {analyticsOpen ? "ย่อกราฟ (โหมดกะทัดรัด)" : "แสดงกราฟวิเคราะห์"}
            </button>
          </div>
        </div>

        {/* ---------- TABLE ---------- */}
        <section ref={tableTop} className="scroll-mt-28 rounded-[14px] border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-10px_rgba(15,23,42,0.18)]">
          <div className="flex flex-wrap items-center gap-2 p-3">
            <h2 className="sr-only">รายการค่าใช้จ่ายทั้งหมด</h2>
            <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
              {TABS.map((t) => {
                const Icon = t.icon;
                const on = f.tab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => set("tab", t.key)}
                    className={clsx("inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold ring-1 transition ring-inset", on ? t.on : t.cls)}
                  >
                    <Icon className="size-4" aria-hidden /> {t.label} ({formatNumber(tabCounts[t.key])})
                  </button>
                );
              })}
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 2xl:ml-auto 2xl:w-auto">
              <label className="relative min-w-0 flex-1 2xl:w-80 2xl:flex-none">
                <span className="sr-only">ค้นหา</span>
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#94A3B8]" aria-hidden />
                <input
                  value={f.search}
                  onChange={(e) => set("search", e.target.value)}
                  placeholder="ค้นหารายการ, เลขที่เอกสาร, หมวด, แปลง, ผู้บันทึก, รถ…"
                  className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white pr-3 pl-9 text-sm outline-none focus:border-[#007D60] focus:ring-4 focus:ring-emerald-50"
                />
              </label>
              <button type="button" onClick={() => setShowAdvanced((v) => !v)} className={clsx("inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium", showAdvanced ? "border-[#007D60] bg-[#E8F5E9] text-[#064E3B]" : "border-[#E2E8F0] text-[#0F172A] hover:bg-[#F4F8F5]")} aria-expanded={showAdvanced}>
                <ListFilter className="size-4" aria-hidden /> ตัวกรอง <ChevronDown className="size-4" aria-hidden />
              </button>
              <div className="relative">
                <button type="button" onClick={() => setShowCols((v) => !v)} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E2E8F0] px-3 text-sm font-medium text-[#0F172A] hover:bg-[#F4F8F5]" aria-expanded={showCols}>
                  <Columns3 className="size-4" aria-hidden /> คอลัมน์
                </button>
                {showCols && (
                  <div className="absolute top-12 right-0 z-30 w-56 space-y-1 rounded-xl border border-[#E2E8F0] bg-white p-3 shadow-xl">
                    <p className="mb-1 text-xs text-[#64748B]">แสดงคอลัมน์เพิ่ม</p>
                    {OPT_COLS.map((c) => (
                      <label key={c.key} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={has(c.key)}
                          onChange={() => {
                            const next = has(c.key) ? cols.filter((x) => x !== c.key) : [...cols, c.key];
                            setCols(next);
                            remember("gcb-exp-cols", JSON.stringify(next));
                          }}
                          className="size-4 accent-[#007D60]"
                        />
                        {c.label}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {showAdvanced && (
            <div className="grid gap-2 border-t border-[#F1F5F9] bg-[#FAFCFB] p-3 sm:grid-cols-2 lg:grid-cols-4">
              <select aria-label="หมวด" value={f.category} onChange={(e) => set("category", e.target.value)} className={inputClass}>
                <option value="">ทุกหมวด</option>
                {data.filterCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select aria-label="ขั้นตอน/กิจกรรม" value={f.stage} onChange={(e) => set("stage", e.target.value)} className={inputClass}>
                <option value="">ทุกขั้นตอน / กิจกรรม</option>
                {stages.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select aria-label="สถานะบิล" value={f.kpi} onChange={(e) => set("kpi", e.target.value as ExpenseFilters["kpi"])} className={inputClass}>
                <option value="">ทุกสถานะบิล</option>
                <option value="pending">รอยืนยัน</option>
                <option value="verified">ยืนยันแล้ว</option>
                <option value="auto">อัตโนมัติจากการขาย</option>
              </select>
              <select aria-label="ใบเสร็จ" value={f.receipt} onChange={(e) => set("receipt", e.target.value as ExpenseFilters["receipt"])} className={inputClass}>
                <option value="">มี/ไม่มีใบเสร็จ</option>
                <option value="has">มีใบเสร็จ</option>
                <option value="none">ไม่มีใบเสร็จ</option>
              </select>
              <select aria-label="ผู้บันทึก" value={f.creator} onChange={(e) => set("creator", e.target.value)} className={inputClass}>
                <option value="">ผู้บันทึกทุกคน</option>
                {creators.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-2">
                <input inputMode="decimal" aria-label="ยอดตั้งแต่" placeholder="ยอดตั้งแต่ (บาท)" value={f.minAmount} onChange={(e) => set("minAmount", e.target.value.replace(/[^\d.]/g, ""))} className={inputClass} />
                <span className="text-[#94A3B8]">–</span>
                <input inputMode="decimal" aria-label="ยอดถึง" placeholder="ถึง" value={f.maxAmount} onChange={(e) => set("maxAmount", e.target.value.replace(/[^\d.]/g, ""))} className={inputClass} />
              </div>
              <div className="flex items-center gap-2 text-sm text-[#64748B] lg:col-span-2">
                <CalendarDays className="size-4 shrink-0" />
                {dateInputs}
              </div>
            </div>
          )}

          {(error || notice) && (
            <p role="alert" className={clsx("mx-3 mb-2 rounded-lg border px-3 py-2 text-sm", error ? "border-rose-200 bg-rose-50 text-rose-700" : "border-emerald-200 bg-emerald-50 text-emerald-800")}>
              {error ?? notice}
              <button type="button" className="ml-2 underline" onClick={() => { setError(null); setNotice(null); }}>
                ปิด
              </button>
            </p>
          )}

          {isAdminLike && selected.size > 0 && (
            <div className="mx-3 mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-[#E8F5E9] px-3 py-2 text-sm text-[#064E3B]">
              เลือก {formatNumber(selected.size)} รายการ · {formatBahtExact(selectedRows.reduce((s, e) => s + e.amount, 0))}
              <span className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
                <span className="text-xs">ตั้งเป็น:</span>
                {COST_KINDS.map((c) => (
                  <button key={c.key} type="button" disabled={kindBusy} onClick={() => applyKind(c.key)} className={clsx("rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset hover:brightness-95 disabled:opacity-50", c.chip)}>
                    {c.label}
                  </button>
                ))}
              </span>
              <Button type="button" disabled={pendingSelected.length === 0} onClick={() => setBulkOpen(true)} className="bg-[#007D60] py-1.5">
                <CircleCheck className="size-4" /> ยืนยันบิลที่เลือก ({formatNumber(pendingSelected.length)})
              </Button>
              <button type="button" onClick={() => setSelected(new Set())} className="text-xs underline">
                ยกเลิกการเลือก
              </button>
            </div>
          )}

          {rows.length === 0 ? (
            <p className="p-12 text-center text-sm text-[#64748B]">{data.expenses.length === 0 ? "ยังไม่มีการบันทึกค่าใช้จ่าย" : "ไม่มีรายการที่ตรงกับตัวกรอง — ลองกด “ทั้งหมด” หรือ “ล้าง”"}</p>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden max-h-[70vh] overflow-auto md:block">
                <table className="w-full min-w-[1100px] text-sm">
                  <thead className="sticky top-0 z-10 bg-[#E8F5E9] text-[13px] font-semibold whitespace-nowrap text-[#064E3B] shadow-[0_1px_0_#CFE8DA]">
                    <tr>
                      <th scope="col" className="w-10 px-3 py-3">
                        {isAdminLike && pageSelectable.length > 0 && <input type="checkbox" checked={allPageSelected} onChange={togglePage} aria-label="เลือกทั้งหน้า" className="size-4 accent-[#007D60]" />}
                      </th>
                      <th scope="col" className="px-2 py-3 text-left">{sortBtn("date", "วันที่")}</th>
                      <th scope="col" className="px-2 py-3 text-left">{sortBtn("doc", "เลขที่เอกสาร")}</th>
                      <th scope="col" className="px-2 py-3 text-left">Plant / แปลง</th>
                      <th scope="col" className="px-2 py-3 text-left">หมวดค่าใช้จ่าย</th>
                      <th scope="col" className="px-2 py-3 text-left">รายละเอียด</th>
                      {has("stage") && <th scope="col" className="px-2 py-3 text-left">กิจกรรม</th>}
                      {has("qty") && <th scope="col" className="px-2 py-3 text-right">ปริมาณ</th>}
                      {has("unitPrice") && <th scope="col" className="px-2 py-3 text-right">ราคา/หน่วย</th>}
                      {has("equipment") && <th scope="col" className="px-2 py-3 text-left">รถ/เครื่องจักร</th>}
                      <th scope="col" className="px-2 py-3 text-right">{sortBtn("amount", "จำนวนเงิน (บาท)")}</th>
                      <th scope="col" className="px-2 py-3 text-center">VAT</th>
                      <th scope="col" className="px-2 py-3 text-right">รวมสุทธิ (บาท)</th>
                      <th scope="col" className="px-2 py-3 text-center">สถานะ</th>
                      <th scope="col" className="px-2 py-3 text-center">เอกสาร</th>
                      {has("creator") && <th scope="col" className="px-2 py-3 text-left">ผู้บันทึก</th>}
                      {has("verifier") && <th scope="col" className="px-2 py-3 text-left">ผู้ยืนยัน</th>}
                      {has("created") && <th scope="col" className="px-2 py-3 text-left">วันที่บันทึก</th>}
                      {has("verifiedAt") && <th scope="col" className="px-2 py-3 text-left">วันที่ยืนยัน</th>}
                      <th scope="col" className="px-3 py-3 text-center">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((e, i) => {
                      const reasons = checkReasons(e, today);
                      const liters = e.fuelPricePerLiter ? e.amount / e.fuelPricePerLiter : null;
                      return (
                        <tr
                          key={e.id}
                          id={`exp-${e.id}`}
                          onClick={() => setDrawerId(e.id)}
                          className={clsx(
                            "cursor-pointer border-b border-[#EEF2F6] transition hover:bg-[#E8F5E9]/70",
                            i % 2 ? "bg-[#F7FBF8]" : "bg-white",
                            focusId === e.id && "!bg-amber-50 ring-2 ring-amber-300 ring-inset",
                          )}
                        >
                          <td className="px-3 py-2.5" onClick={(ev) => ev.stopPropagation()}>
                            {selectable(e) && <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggleSel(e.id)} aria-label="เลือกรายการ" className="size-4 accent-[#007D60]" />}
                          </td>
                          <td className="px-2 py-2.5 whitespace-nowrap text-[#0F172A]">{shortThaiDate(e.expenseDate)}</td>
                          <td className="px-2 py-2.5 whitespace-nowrap text-[#334155]">{docNo(e) || "-"}</td>
                          <td className="px-2 py-2.5" onClick={(ev) => ev.stopPropagation()}>
                            <PlantPlot e={e} />
                          </td>
                          <td className="px-2 py-2.5 whitespace-nowrap">
                            <CategoryCell name={e.category} />
                            <div><KindChip e={e} /></div>
                          </td>
                          <td className="max-w-[320px] min-w-[200px] px-2 py-2.5 text-[#334155]">
                            <p className="line-clamp-2">{e.description || "-"}</p>
                            {reasons.length > 0 && <CheckBadge reasons={reasons} />}
                          </td>
                          {has("stage") && <td className="px-2 py-2.5 text-[#334155]">{e.stageName ?? "-"}</td>}
                          {has("qty") && <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums">{liters ? `${money2(liters)} ลิตร` : "-"}</td>}
                          {has("unitPrice") && <td className="px-2 py-2.5 text-right tabular-nums">{e.fuelPricePerLiter ? money2(e.fuelPricePerLiter) : "-"}</td>}
                          {has("equipment") && <td className="px-2 py-2.5 text-xs text-[#334155]">{e.fuelAllocation.map((a) => a.machine).join(", ") || "-"}</td>}
                          <td className="px-2 py-2.5 text-right tabular-nums text-[#0F172A]">{money2(e.amount)}</td>
                          <td className="px-2 py-2.5 text-center text-[#94A3B8]" title="ระบบยังไม่เก็บ VAT แยก">-</td>
                          <td className="px-2 py-2.5 text-right font-bold tabular-nums text-[#0F172A]">{money2(e.amount)}</td>
                          <td className="px-2 py-2.5 text-center">
                            <StatusPill e={e} />
                          </td>
                          <td className="px-2 py-2.5 text-center">
                            <ReceiptThumb e={e} onOpen={() => openReceipt(e)} size="sm" />
                          </td>
                          {has("creator") && <td className="px-2 py-2.5 text-xs">{e.deliveryId ? "ระบบ" : (e.creatorName ?? "-")}</td>}
                          {has("verifier") && <td className="px-2 py-2.5 text-xs">{e.verified && !e.deliveryId ? (e.verifiedByName ?? "-") : "-"}</td>}
                          {has("created") && <td className="px-2 py-2.5 text-xs whitespace-nowrap">{shortThaiDate(e.createdAt)}</td>}
                          {has("verifiedAt") && <td className="px-2 py-2.5 text-xs whitespace-nowrap">{e.verifiedAt && !e.deliveryId ? shortThaiDate(e.verifiedAt) : "-"}</td>}
                          <td className="px-3 py-2" onClick={(ev) => ev.stopPropagation()}>
                            <RowIcons
                              e={e}
                              onView={() => setDrawerId(e.id)}
                              onEdit={canEdit(e) ? () => openEdit(e) : undefined}
                              onDelete={canDelete(e) ? () => setToDelete(e) : undefined}
                              hoursLeft={role === "staff" ? staffHoursLeft(e) : null}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <ul className="space-y-2 p-3 md:hidden">
                {shown.map((e) => (
                  <li key={e.id} id={`exp-m-${e.id}`}>
                    <button
                      type="button"
                      onClick={() => setDrawerId(e.id)}
                      className={clsx("flex w-full gap-3 rounded-xl border border-[#E2E8F0] bg-white p-3 text-left shadow-sm", focusId === e.id && "ring-2 ring-amber-300")}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <CategoryCell name={e.category} />
                          <span className="font-bold whitespace-nowrap tabular-nums">{formatBahtExact(e.amount)}</span>
                        </div>
                        {e.description && <p className="line-clamp-2 text-sm text-[#334155]">{e.description}</p>}
                        <p className="text-xs text-[#64748B]">
                          {shortThaiDate(e.expenseDate)} · {e.plantName} / {e.plotSplit ? `แบ่ง ${e.plotSplit.plots.length} แปลง` : (e.subPlotName ?? "ส่วนกลาง")}
                          {docNo(e) ? ` · ${docNo(e)}` : ""}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <StatusPill e={e} small />
                          <KindChip e={e} />
                          {missingReceipt(e) && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-[#DC2626]">
                              <FileX2 className="size-3" /> ไม่มีเอกสาร
                            </span>
                          )}
                          <CheckBadge reasons={checkReasons(e, today)} />
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>

              {/* Pagination */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2F6] px-3 py-2 text-sm text-[#64748B]">
                <label className="flex items-center gap-2">
                  แสดง
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      remember("gcb-exp-pagesize", e.target.value);
                    }}
                    className="rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-sm"
                  >
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={0}>ทั้งหมด</option>
                  </select>
                  รายการ/หน้า
                </label>
                <span>
                  ยอดเฉพาะหน้านี้ {formatNumber(shown.length)} รายการ · {formatBahtExact(shownTotal)}
                </span>
                {pageSize > 0 && pageCount > 1 && (
                  <div className="flex items-center gap-1">
                    <button type="button" disabled={page === 0} onClick={() => { setPage((p) => p - 1); tableTop.current?.scrollIntoView({ block: "start" }); }} className="grid size-8 place-items-center rounded-lg hover:bg-[#F1F5F9] disabled:opacity-40" aria-label="หน้าก่อน">
                      <ChevronLeft className="size-4" />
                    </button>
                    <span>
                      หน้า {page + 1} / {pageCount}
                    </span>
                    <button type="button" disabled={page >= pageCount - 1} onClick={() => { setPage((p) => p + 1); tableTop.current?.scrollIntoView({ block: "start" }); }} className="grid size-8 place-items-center rounded-lg hover:bg-[#F1F5F9] disabled:opacity-40" aria-label="หน้าถัดไป">
                      <ChevronRight className="size-4" />
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Sticky total summary */}
          <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-b-[14px] border-t border-[#CFE8DA] bg-gradient-to-r from-[#E8F5E9] to-[#F1FAF3] px-4 py-3">
            <div>
              <p className="text-[15px] font-bold text-[#064E3B]">รวมทั้งหมด {formatNumber(rows.length)} รายการ</p>
              <p className="text-[11px] text-[#64748B]">ตามตัวกรอง · จากทั้งหมด {formatNumber(data.expenses.length)} รายการในระบบ</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 sm:ml-auto">
              <p className="hidden text-sm text-[#334155] sm:block">
                ยอดตามบิล <span className="ml-1 text-lg font-bold text-[#0F172A] tabular-nums">{formatBahtExact(rowsTotal)}</span>
              </p>
              <p className="hidden text-sm text-[#334155] sm:block" title="ระบบยังไม่เก็บ VAT แยก ยอดที่บันทึกถือเป็นยอดตามบิล">
                VAT <span className="ml-1 font-semibold text-[#64748B]">ไม่ระบุ</span>
              </p>
              <div className="flex items-center gap-3">
                <span className="text-[15px] font-bold text-[#064E3B]">รวมสุทธิ</span>
                <span className="rounded-xl bg-gradient-to-r from-[#064E3B] to-[#007D60] px-5 py-2 text-xl font-extrabold text-white tabular-nums shadow-[0_8px_18px_-8px_rgba(6,78,59,0.8)] sm:text-2xl">
                  {formatBahtExact(rowsTotal)}
                </span>
              </div>
            </div>
          </div>
        </section>

        {data.truncated && <p className="text-center text-xs text-[#94A3B8]">แสดง 2,000 รายการล่าสุด เลือก Plant ด้านบนเพื่อดูเฉพาะ Plant นั้น</p>}
        <div className="h-16 md:hidden" aria-hidden />
      </div>

      {/* ---------- PRINT / PDF ---------- */}
      <div className="hidden print:block">
        <h1 className="text-lg font-bold">รายงานค่าใช้จ่าย — {scopeName}</h1>
        <p className="mb-2 text-xs">
          ช่วงวันที่ {f.from ? shortThaiDate(f.from) : "ทั้งหมด"} – {f.to ? shortThaiDate(f.to) : "ล่าสุด"} · {formatNumber(rows.length)} รายการ · รวม {formatBahtExact(rowsTotal)}
          {chips.length ? ` · ตัวกรอง: ${chips.map((c) => c.label).join(", ")}` : ""}
        </p>
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr className="bg-[#E8F5E9]">
              {["วันที่", "เลขที่เอกสาร", "Plant / แปลง", "หมวด", "รายละเอียด", "จำนวนเงิน", "สถานะ", "ใบเสร็จ"].map((h) => (
                <th key={h} className="border border-slate-300 px-1 py-0.5 text-left">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td className="border border-slate-300 px-1">{shortThaiDate(e.expenseDate)}</td>
                <td className="border border-slate-300 px-1">{docNo(e) || "-"}</td>
                <td className="border border-slate-300 px-1">
                  {e.plantName} / {e.plotSplit ? `แบ่ง ${e.plotSplit.plots.length} แปลง` : (e.subPlotName ?? "ส่วนกลาง")}
                </td>
                <td className="border border-slate-300 px-1">{e.category}</td>
                <td className="border border-slate-300 px-1">{e.description}</td>
                <td className="border border-slate-300 px-1 text-right">{money2(e.amount)}</td>
                <td className="border border-slate-300 px-1">{STATUS_TH[billStatus(e)]}</td>
                <td className="border border-slate-300 px-1">{e.deliveryId ? "-" : e.receiptUrl ? "มี" : "ไม่มี"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold">
              <td colSpan={5} className="border border-slate-300 px-1 text-right">
                รวมสุทธิ
              </td>
              <td className="border border-slate-300 px-1 text-right">{money2(rowsTotal)}</td>
              <td colSpan={2} className="border border-slate-300" />
            </tr>
          </tfoot>
        </table>
      </div>

      {/* ปุ่มลอยบนมือถือ */}
      {canAdd && <button
        type="button"
        onClick={openNew}
        disabled={data.form.plants.length === 0}
        className="fixed right-4 bottom-5 z-40 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#007D60] to-[#064E3B] px-5 py-3.5 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(6,78,59,0.9)] md:hidden print:hidden"
      >
        <Plus className="size-5" /> บันทึกค่าใช้จ่าย
      </button>}

      <ExpenseDrawer
        e={drawerExpense}
        docNo={drawerExpense ? docNo(drawerExpense) : ""}
        today={today}
        isAdminLike={isAdminLike}
        busy={busyId !== null && busyId === drawerExpense?.id}
        cutters={data.form.cutters}
        cutCosts={data.form.cutCosts}
        onClose={() => setDrawerId(null)}
        onZoom={() => drawerExpense && openReceipt(drawerExpense)}
        onVerify={() => drawerExpense && toggleVerified(drawerExpense)}
        onEdit={drawerExpense && canEdit(drawerExpense) ? () => openEdit(drawerExpense) : undefined}
        onDelete={drawerExpense && canDelete(drawerExpense) ? () => setToDelete(drawerExpense) : undefined}
      />

      <Modal
        open={formInitial !== null}
        onClose={() => setFormInitial(null)}
        title={formInitial?.id ? "แก้ไขค่าใช้จ่าย" : "บันทึกค่าใช้จ่าย"}
        description="เลือกแปลงย่อย หรือ “ส่วนกลาง Plant” สำหรับค่าใช้จ่ายที่ไม่ผูกกับแปลงใด"
        size="lg"
      >
        {formInitial && (
          <ExpenseForm
            key={formInitial.id ?? "new"}
            initial={formInitial}
            options={formOptions}
            onDone={() => {
              setFormInitial(null);
              router.refresh();
            }}
            onCancel={() => setFormInitial(null)}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        title="ลบค่าใช้จ่าย"
        message={
          toDelete && (
            <>
              ต้องการลบ <strong>{toDelete.category}</strong> {formatBahtExact(toDelete.amount)} ({shortThaiDate(toDelete.expenseDate)}) ใช่หรือไม่?
            </>
          )
        }
        onConfirm={() => deleteExpense(toDelete?.id ?? "")}
        onDone={() => {
          setDrawerId(null);
          router.refresh();
        }}
      />

      <BulkVerifyDialog
        open={bulkOpen}
        rows={pendingSelected}
        onClose={() => setBulkOpen(false)}
        onDone={(count) => {
          setBulkOpen(false);
          setSelected(new Set());
          setNotice(`ยืนยันบิลแล้ว ${formatNumber(count)} รายการ`);
          router.refresh();
        }}
      />

      <Lightbox image={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}

function RowIcons({
  e,
  onView,
  onEdit,
  onDelete,
  hoursLeft,
}: {
  e: ExpenseItem;
  onView: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  hoursLeft: number | null;
}) {
  return (
    <div className="flex items-center justify-center gap-0.5">
      <button type="button" onClick={onView} className="grid size-8 place-items-center rounded-lg text-[#0F172A] hover:bg-[#E8F5E9]" aria-label={`ดูรายละเอียด ${e.category}`} title="ดูรายละเอียด">
        <Eye className="size-[18px]" />
      </button>
      {onEdit ? (
        <button type="button" onClick={onEdit} className="grid size-8 place-items-center rounded-lg text-[#0F172A] hover:bg-[#E8F5E9]" aria-label={`แก้ไข ${e.category}`} title={hoursLeft !== null ? `แก้ไขได้อีก ${hoursLeft} ชม.` : "แก้ไข"}>
          <Pencil className="size-[17px]" />
        </button>
      ) : (
        <span className="grid size-8 place-items-center text-[#CBD5E1]" title={e.deliveryId ? "แก้ที่รายการขาย" : "ล็อกแล้ว"}>
          <Lock className="size-4" />
        </span>
      )}
      {onDelete && (
        <button type="button" onClick={onDelete} className="grid size-8 place-items-center rounded-lg text-[#DC2626] hover:bg-red-50" aria-label={`ลบ ${e.category}`} title="ลบ">
          <Trash2 className="size-[17px]" />
        </button>
      )}
    </div>
  );
}

/** Step 31: กล่องยืนยันก่อนยืนยันบิลหลายรายการ */
function BulkVerifyDialog({ open, rows, onClose, onDone }: { open: boolean; rows: ExpenseItem[]; onClose: () => void; onDone: (count: number) => void }) {
  const [includeNoDoc, setIncludeNoDoc] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const ineligible = rows.filter((e) => billStatus(e) !== "pending");
  const eligible = rows.filter((e) => billStatus(e) === "pending");
  const noDoc = eligible.filter((e) => !e.receiptUrl);
  const toConfirm = includeNoDoc ? eligible : eligible.filter((e) => e.receiptUrl);
  const total = toConfirm.reduce((s, e) => s + e.amount, 0);

  function confirm() {
    setError(null);
    startTransition(async () => {
      const r = await verifyExpensesBulk(toConfirm.map((e) => e.id));
      if (!r.ok) setError(r.error);
      else onDone(("count" in r && r.count) || toConfirm.length);
    });
  }

  return (
    <Modal open={open} onClose={onClose} title="ยืนยันบิลหลายรายการ" size="sm">
      <div className="space-y-3 text-sm">
        <dl className="divide-y divide-[#EEF2F6] rounded-lg border border-[#E2E8F0]">
          <div className="flex justify-between px-3 py-2">
            <dt>เลือกไว้</dt>
            <dd className="font-semibold">{formatNumber(rows.length)} รายการ</dd>
          </div>
          <div className="flex justify-between px-3 py-2">
            <dt>ไม่มีใบเสร็จ</dt>
            <dd className={clsx("font-semibold", noDoc.length ? "text-[#DC2626]" : "")}>{formatNumber(noDoc.length)} รายการ</dd>
          </div>
          <div className="flex justify-between px-3 py-2">
            <dt>ยืนยันไม่ได้ (ยืนยันแล้ว/อัตโนมัติ)</dt>
            <dd className="font-semibold">{formatNumber(ineligible.length)} รายการ</dd>
          </div>
          <div className="flex justify-between bg-[#E8F5E9] px-3 py-2 text-[#064E3B]">
            <dt className="font-semibold">จะยืนยัน</dt>
            <dd className="font-bold">
              {formatNumber(toConfirm.length)} รายการ · {formatBahtExact(total)}
            </dd>
          </div>
        </dl>
        {noDoc.length > 0 && (
          <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-2 text-amber-900">
            <input type="checkbox" checked={includeNoDoc} onChange={(e) => setIncludeNoDoc(e.target.checked)} className="mt-0.5 size-4 accent-[#F59E0B]" />
            รวมรายการที่ไม่มีใบเสร็จ {formatNumber(noDoc.length)} รายการด้วย (ปกติจะข้ามไว้ให้ตรวจก่อน)
          </label>
        )}
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button type="button" onClick={confirm} pending={pending} disabled={toConfirm.length === 0} className="bg-[#007D60]">
            <CircleCheck className="size-4" /> ยืนยัน {formatNumber(toConfirm.length)} รายการ
          </Button>
        </div>
      </div>
    </Modal>
  );
}
