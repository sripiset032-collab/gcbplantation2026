"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TargetsModal } from "@/components/activities/targets-modal";
import clsx from "clsx";
import { BarChart3, ClipboardList, Droplets, LayoutGrid, Plus, Scissors, Sprout, Target, Wallet, Wheat } from "lucide-react";
import { deleteActivity } from "@/app/(app)/activities/actions";
import { findDuplicates } from "@/components/activities/activity-list";
import { isWateringTask, wateringStatus, type WateringRecord } from "@/lib/watering";
import { ActivityForm, newPlotDraft, type ActivityFormState } from "@/components/activities/activity-form";
import { ActFilterBar } from "@/components/activities/act-filter-bar";
import { detailsDraftOf } from "@/components/activities/activity-extra-fields";
import { ActivityTable } from "@/components/activities/activity-table";
import { OverviewTab, type ActTab } from "@/components/activities/overview-tab";
import { FieldProgressTab } from "@/components/activities/field-progress-tab";
import { IrrigationTab } from "@/components/activities/irrigation-tab";
import { HarvestTab } from "@/components/activities/harvest-tab";
import { CostTab } from "@/components/activities/cost-tab";
import { PageHeader } from "@/components/deliveries/page-header";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Lightbox, type LightboxImage } from "@/components/ui/lightbox";
import { Modal } from "@/components/ui/modal";
import { RoleBadge } from "@/components/ui/role-badge";
import type { ActivitiesData, ActivityEntry } from "@/lib/activities";
import {
  EMPTY_ACT_FILTERS,
  applyFilters,
  computeAlerts,
  computeOverview,
  computePipeline,
  costByStage,
  cutDatesByPlot,
  cycleLabel,
  entryDate,
  linkedCostByEntry,
  type ActFilters,
} from "@/lib/activity-dashboard";
import type { Role } from "@/lib/types";

const TABS: [ActTab, string, typeof Sprout][] = [
  ["overview", "ภาพรวม", BarChart3],
  ["list", "รายการกิจกรรม", ClipboardList],
  ["plots", "ความคืบหน้ารายแปลง", LayoutGrid],
  ["water", "การให้น้ำ", Droplets],
  ["harvest", "การเก็บเกี่ยว", Wheat],
  ["cost", "ประสิทธิภาพและต้นทุน", Wallet],
];
/** ชื่อแท็บเดิม (step 24c) ยังใช้ลิงก์ได้ */
const TAB_ALIAS: Record<string, ActTab> = { cut: "harvest", watering: "water" };
const isTab = (v: string | null): v is ActTab => TABS.some(([k]) => k === v);

export function ActivitiesView({
  data,
  scopeName,
  role,
  pendingCuts = null,
  userId,
}: {
  data: ActivitiesData;
  scopeName: string;
  role: Role;
  /** Step 55: การตัดรออนุมัติ · null = ยังไม่ได้รัน SQL */
  pendingCuts?: number | null;
  userId: string;
}) {
  const router = useRouter();
  const [formInitial, setFormInitial] = useState<ActivityFormState | null>(null);
  const [toDelete, setToDelete] = useState<ActivityEntry | null>(null);
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
  // Step 29: แท็บเริ่มต้น = ภาพรวม · ?tab=list|plots|water|harvest|cost เปิดแท็บนั้นตรง ๆ
  const [tab, setTabState] = useState<ActTab>("overview");
  const [filters, setFilters] = useState<ActFilters>(EMPTY_ACT_FILTERS);

  const writablePlantIds = useMemo(() => new Set(data.form.plants.map((p) => p.id)), [data.form.plants]);
  const canLog = data.form.plants.length > 0 && data.form.subPlots.length > 0;
  const closeLightbox = useCallback(() => setLightbox(null), []);

  const areaOf = useMemo(
    () => new Map(data.groups.flatMap((g) => g.subPlots.map((sp) => [sp.id, sp.areaRai] as const))),
    [data.groups],
  );

  const setTab = useCallback((t: ActTab) => {
    setTabState(t);
    const url = new URL(window.location.href);
    if (t === "overview") url.searchParams.delete("tab");
    else url.searchParams.set("tab", t);
    window.history.replaceState(window.history.state, "", url.toString());
  }, []);
  const patchFilters = useCallback((patch: Partial<ActFilters>) => setFilters((f) => ({ ...f, ...patch })), []);
  const drill = useCallback(
    (patch: Partial<ActFilters>, t?: ActTab) => {
      setFilters((f) => ({ ...f, flag: "", ...patch }));
      setTab(t ?? "list");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [setTab],
  );

  function openNew(plantId = "", subPlotId = "", preset?: { stage: number; task: string; actualRai: number }) {
    const firstPlant = plantId || (data.form.plants.length === 1 ? data.form.plants[0].id : "");
    setFormInitial({
      group_id: null,
      legacy_id: null,
      plant_id: firstPlant,
      stage_index: preset?.stage ?? 0,
      task_name: preset?.task ?? "",
      plan_date: null,
      actual_date: data.today,
      status: "กำลังดำเนินการ",
      photo_url: null,
      plots: subPlotId
        ? [
            {
              sub_plot_id: subPlotId,
              ...newPlotDraft(areaOf.get(subPlotId) ?? 0, preset?.stage ?? 0),
              ...(preset ? { actualRai: String(Math.round(preset.actualRai * 100) / 100) } : {}),
            },
          ]
        : [],
    });
  }

  function openEdit(a: ActivityEntry) {
    const text = (x: number | null) => (x === null ? "" : String(Math.round(x * 100) / 100));
    setFormInitial({
      group_id: a.groupId,
      legacy_id: a.legacyId,
      plant_id: a.plantId,
      stage_index: a.stageIndex,
      task_name: a.taskName,
      plan_date: a.planDate,
      actual_date: a.actualDate,
      status: a.status,
      photo_url: a.photoUrl,
      plots: a.plots.map((p) => ({
        sub_plot_id: p.subPlotId,
        // Older activities only have %: show them as ไร่ of the plot
        planRai: text(p.planRai ?? (p.areaRai > 0 ? (p.areaRai * p.planPercent) / 100 : null)),
        actualRai: text(p.actualRai ?? (p.areaRai > 0 ? (p.areaRai * p.actualPercent) / 100 : null)),
        planPct: text(p.planPercent),
        actualPct: text(p.actualPercent),
        tons: text(p.tons),
        ...(p.workAreas ? { circles: p.workAreas } : {}),
      })),
      details: detailsDraftOf(a.details),
      expense_ids: Object.entries(data.expenseLinks)
        .filter(([, g]) => g === a.key)
        .map(([id]) => id),
    });
  }

  const allSubPlots = data.groups.flatMap((g) => g.subPlots.map((s) => ({ id: s.id, label: data.groups.length > 1 ? `${g.code} · ${s.name}` : s.name })));
  const taskNames = useMemo(() => [...new Set(data.entries.map((e) => e.taskName.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "th")), [data.entries]);
  const creators = useMemo(() => [...new Set(data.entries.map((e) => e.creatorName).filter((x): x is string => Boolean(x)))].sort((a, b) => a.localeCompare(b, "th")), [data.entries]);

  const responsibles = useMemo(
    () => [...new Set([...data.entries.map((e) => e.details?.responsibleName), ...creators].filter((x): x is string => Boolean(x)))].sort((a, b) => a.localeCompare(b, "th")),
    [data.entries, creators],
  );
  const contractors = useMemo(
    () => [...new Set(data.entries.map((e) => e.details?.contractor).filter((x): x is string => Boolean(x)))].sort((a, b) => a.localeCompare(b, "th")),
    [data.entries],
  );
  const duplicates = useMemo(() => findDuplicates(data.entries), [data.entries]);
  const watering = useMemo(() => {
    const records: WateringRecord[] = data.activities
      .filter((a) => isWateringTask(a.taskName) && (a.actualDate || a.planDate))
      .map((a) => ({
        key: a.groupId ?? a.id,
        subPlotId: a.subPlotId,
        date: (a.actualDate ?? a.planDate) as string,
        rai: a.actualRai ?? (a.areaRai * a.actualPercent) / 100,
      }));
    return { records, status: wateringStatus(records, areaOf) };
  }, [data.activities, areaOf]);

  const filtered = useMemo(() => applyFilters(data.entries, filters, data.today, duplicates), [data.entries, filters, data.today, duplicates]);
  const stats = useMemo(
    () => computeOverview({ data, entries: filtered, from: filters.from, to: filters.to, subPlot: filters.subPlot, areaOf }),
    [data, filtered, filters.from, filters.to, filters.subPlot, areaOf],
  );
  const pipeline = useMemo(() => computePipeline(data, filtered, filters.subPlot), [data, filtered, filters.subPlot]);
  const stageCost = useMemo(() => (data.expensesReady ? costByStage(data.expenses, filters.from, filters.to, filters.subPlot) : null), [data, filters.from, filters.to, filters.subPlot]);
  const alerts = useMemo(
    () => computeAlerts({ data, entries: filtered, duplicates, subPlot: filters.subPlot, from: filters.from, to: filters.to }),
    [data, filtered, duplicates, filters.subPlot, filters.from, filters.to],
  );
  const upcoming = useMemo(
    () =>
      filtered
        .filter((e) => e.planDate && e.planDate >= data.today && e.status !== "เสร็จสิ้น")
        .sort((a, b) => ((a.planDate ?? "") < (b.planDate ?? "") ? -1 : 1)),
    [filtered, data.today],
  );
  const calendar = useMemo(
    () => data.calendarTasks.filter((t) => !filters.subPlot || t.subPlotId === filters.subPlot).sort((a, b) => a.daysToDue - b.daysToDue),
    [data.calendarTasks, filters.subPlot],
  );

  const canEdit = (a: ActivityEntry) =>
    role === "owner" || (a.createdBy === userId && writablePlantIds.has(a.plantId));

  // ?tab= และ ?edit=<key> (ลิงก์จากหน้าแปลง) — ?edit เปิดฟอร์มแก้ไขของรายการนั้น
  const openedFromLink = useRef(false);
  useEffect(() => {
    if (openedFromLink.current) return;
    openedFromLink.current = true;
    const params = new URLSearchParams(window.location.search);
    const rawTab = params.get("tab");
    const t = rawTab && (TAB_ALIAS[rawTab] ?? rawTab);
    if (isTab(t)) setTabState(t);
    const key = params.get("edit");
    const target = key ? data.entries.find((a) => a.key === key) : undefined;
    if (!target) return;
    setTabState("list");
    setFilters({ ...EMPTY_ACT_FILTERS, search: target.taskName });
    if (canEdit(target) && !target.deliveryId) openEdit(target);
    setTimeout(() => (document.getElementById(`act-${target.key}`) ?? document.getElementById(`act-m-${target.key}`))?.scrollIntoView({ block: "center", behavior: "smooth" }), 250);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.entries]);

  const [targetsOpen, setTargetsOpen] = useState(false);
  const noPlots = data.groups.every((g) => g.subPlots.length === 0);

  // Step 29b (ตามภาพตัวอย่าง): การ์ดความคืบหน้าการให้น้ำของแปลงที่เลือก (หรือทุกแปลง) — รอบปัจจุบัน
  const focus = useMemo(() => {
    const plots = data.groups.flatMap((g) => g.subPlots).filter((s) => !filters.subPlot || s.id === filters.subPlot);
    const area = plots.reduce((s, x) => s + x.areaRai, 0);
    let watered = 0;
    let rounds = 0;
    for (const sp of plots) {
      const st = watering.status.get(sp.id);
      if (!st) continue;
      watered += Math.min(st.currentRai, sp.areaRai);
      rounds += st.completedRounds;
    }
    const title = filters.subPlot ? (allSubPlots.find((x) => x.id === filters.subPlot)?.label ?? "แปลงที่เลือก") : `ทุกแปลง (${plots.length} แปลง)`;
    return {
      title,
      area,
      watered,
      roundNote: rounds > 0 ? `ให้น้ำครบแล้ว ${rounds} รอบ (นับรวมทุกแปลง)` : "รอบปัจจุบัน",
      harvestRai: stats.harvestRaiUnique > 0 ? stats.harvestRaiUnique : stats.harvestTons ? null : 0,
      harvestTons: stats.deliveredTons ?? stats.harvestTons,
    };
  }, [data.groups, filters.subPlot, watering.status, allSubPlots, stats]);
  const linkedCost = useMemo(() => linkedCostByEntry(data), [data]);
  const cycleOf = useMemo(() => {
    const cuts = cutDatesByPlot(data);
    const planting = new Map(data.groups.flatMap((g) => g.subPlots.map((s) => [s.id, s.plantingDate] as const)));
    return (a: ActivityEntry) => {
      const p = a.plots[0];
      if (!p || a.deliveryId) return null;
      return cycleLabel(cuts, p.subPlotId, entryDate(a), planting.get(p.subPlotId) ?? null).label;
    };
  }, [data]);
  const recent = useMemo(
    () => [...filtered].filter((e) => (e.actualDate ?? e.planDate ?? "") <= data.today).sort((a, b) => ((b.actualDate ?? b.planDate ?? "") < (a.actualDate ?? a.planDate ?? "") ? -1 : 1)).slice(0, 8),
    [filtered, data.today],
  );

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Sprout}
        title="ความคืบหน้าแปลง & กิจกรรม"
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            {scopeName}
            <RoleBadge role={role} />
          </span>
        }
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {role === "owner" && (
            <button
              type="button"
              onClick={() => setTargetsOpen(true)}
              disabled={!data.targetsReady}
              title={data.targetsReady ? undefined : "ต้องรัน SQL step 29b ก่อน"}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-4 text-[15px] font-semibold text-[#064E3B] transition hover:bg-[#E8F5EE] disabled:opacity-50 sm:w-auto"
            >
              <Target className="size-5" aria-hidden /> ตั้งเป้าหมาย
            </button>
          )}
          {role !== "executive" && (
          <button
            type="button"
            onClick={() => openNew()}
            disabled={!canLog}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-5 text-[15px] font-semibold text-white shadow-[0_6px_16px_-6px_rgba(6,78,59,0.6)] transition hover:bg-[#007F5F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] disabled:opacity-60 sm:w-auto"
          >
            <Plus className="size-5" aria-hidden /> บันทึกกิจกรรม
          </button>
          )}
          </div>
        }
      />

      {pendingCuts !== null && (pendingCuts > 0 || role === "owner") && (
        <Link
          href="/activities/cut-review"
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${pendingCuts > 0 ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100" : "border-[#E2E8F0] bg-white text-slate-600 hover:bg-slate-50"}`}
        >
          <span className="flex items-center gap-2">
            <Scissors className="size-4" aria-hidden />
            {pendingCuts > 0
              ? `การตัดรอ Project manager อนุมัติ ${pendingCuts} รายการ (ยังไม่นับในพื้นที่ตัด)`
              : "รออนุมัติการตัด / รวมรายการเก็บเกี่ยวที่ซ้ำกับใบส่งมอบ"}
          </span>
          <span className="font-semibold underline">เปิดดู</span>
        </Link>
      )}

      {noPlots && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          ยังไม่มีแปลงย่อย{" "}
          {role !== "owner" ? "กรุณาให้ Project manager เพิ่มแปลงย่อยก่อน" : "เพิ่มได้ที่เมนู “จัดการ Plant & แปลงย่อย”"}
        </div>
      )}

      <div role="tablist" aria-label="มุมมอง" className="flex gap-1 overflow-x-auto rounded-2xl border border-[#E2E8F0] bg-white p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04)] [scrollbar-width:none]">
        {TABS.filter(([k]) => role !== "admin" || k !== "cost").map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={clsx(
              "inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition",
              tab === k ? "bg-[#007F5F] text-white shadow-sm" : "text-[#64748B] hover:bg-[#E8F5EE] hover:text-[#064E3B]",
            )}
          >
            <Icon className="size-4" aria-hidden /> {label}
            {k === "list" && <span className={tab === k ? "text-emerald-100" : "text-slate-400"}>({filtered.length})</span>}
          </button>
        ))}
      </div>

      <div className="z-20 lg:sticky lg:top-[66px]">
        <ActFilterBar
          value={filters}
          onChange={patchFilters}
          onClear={() => setFilters(EMPTY_ACT_FILTERS)}
          today={data.today}
          subPlots={allSubPlots}
          tasks={taskNames}
          creators={creators}
          responsibles={[...new Set(data.entries.map((e) => e.details?.responsibleName).filter((x): x is string => Boolean(x)))].sort((a, b) => a.localeCompare(b, "th"))}
          contractors={contractors}
          detailsReady={Boolean(data.form.detailsReady)}
          resultCount={filtered.length}
          totalCount={data.entries.length}
        />
      </div>

      {tab === "overview" && (
        <OverviewTab
          stats={stats}
          pipeline={pipeline}
          stageCost={stageCost}
          alerts={alerts}
          entries={filtered}
          today={data.today}
          from={filters.from}
          to={filters.to}
          upcoming={upcoming}
          calendar={calendar}
          onDrill={drill}
          onTab={setTab}
          focus={focus}
          recent={recent}
        />
      )}

      {tab === "list" && (
        <section aria-label="รายการกิจกรรม" className="space-y-3">
          <p className="text-sm text-[#64748B]">
            กดปุ่ม <b>แก้ไข</b> ทางขวาของแต่ละรายการเพื่อแก้ {role === "owner" ? "หรือ ลบ เพื่อลบรายการที่ซ้ำ" : "(ลบได้เฉพาะ Project manager)"} · รายการเก็บเกี่ยวจากใบส่งมอบ: ตันแก้ที่ใบส่งมอบ · กด <b>วาดพื้นที่ตัด</b> แล้วไร่ที่ตัดขึ้นให้เอง · <b>แนบรูปการตัด</b> ได้เลย (ไม่ต้องบันทึกกิจกรรมซ้ำ)
          </p>
          {filtered.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">ยังไม่มีกิจกรรมที่ตรงกับตัวกรอง</p>
          ) : (
            <ActivityTable
              entries={filtered}
              today={data.today}
              duplicates={duplicates}
              canEdit={canEdit}
              canDelete={role === "owner"}
              onEdit={openEdit}
              onDelete={setToDelete}
              onPhoto={(a) =>
                a.photoUrl && setLightbox({ url: a.photoUrl, caption: `${a.taskName} · ${a.plots.map((p) => p.subPlotName).join(", ")} · ${a.plantName}` })
              }
              linkedCost={data.linksReady ? linkedCost : undefined}
              cycleOf={cycleOf}
              canDrawArea={(a) => role === "owner" || writablePlantIds.has(a.plantId)}
            />
          )}
        </section>
      )}

      {tab === "plots" && (
        <FieldProgressTab
          data={data}
          entries={filtered}
          subPlotFilter={filters.subPlot}
          watering={watering.status}
          canLog={(plantId) => writablePlantIds.has(plantId)}
          onLog={(plantId, subPlotId) => openNew(plantId, subPlotId)}
          onDrill={(patch) => drill(patch, "list")}
        />
      )}

      {tab === "water" && (
        <IrrigationTab
          data={data}
          entries={filtered}
          from={filters.from}
          to={filters.to}
          subPlot={filters.subPlot}
          areaOf={areaOf}
          status={watering.status}
          canLog={(plantId) => writablePlantIds.has(plantId)}
          onLog={(plantId, subPlotId, remaining) => openNew(plantId, subPlotId, { stage: 2, task: "ให้น้ำ", actualRai: remaining })}
        />
      )}

      {tab === "harvest" && <HarvestTab data={data} entries={filtered} from={filters.from} to={filters.to} subPlot={filters.subPlot} areaOf={areaOf} />}

      {tab === "cost" && role !== "admin" && <CostTab data={data} entries={filtered} from={filters.from} to={filters.to} subPlot={filters.subPlot} />}

      <Modal
        open={formInitial !== null}
        onClose={() => setFormInitial(null)}
        title={formInitial?.group_id || formInitial?.legacy_id ? "แก้ไขกิจกรรม" : "บันทึกกิจกรรม"}
        description="เลือกได้หลายแปลง · % คิดจากจำนวนไร่ · ขั้นเก็บเกี่ยวใส่ตันของแต่ละแปลงได้"
        size="lg"
      >
        {formInitial && (
          <ActivityForm
            key={formInitial.group_id ?? formInitial.legacy_id ?? "new"}
            initial={formInitial}
            cutCosts={data.cutCosts}
            watering={watering.records}
            extra={{ expenses: data.expenses, links: data.expenseLinks, linksReady: data.linksReady, people: responsibles, contractors }}
            options={
              (formInitial.group_id || formInitial.legacy_id) && !writablePlantIds.has(formInitial.plant_id)
                ? {
                    plants: [{ id: formInitial.plant_id, name: data.groups.find((g) => g.id === formInitial.plant_id)?.name ?? "" }],
                    subPlots: data.groups
                      .filter((g) => g.id === formInitial.plant_id)
                      .flatMap((g) => g.subPlots.map((s) => ({ id: s.id, plantId: g.id, name: s.name, areaRai: s.areaRai }))),
                  }
                : data.form
            }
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
        title="ลบกิจกรรม"
        message={
          toDelete && (
            <>
              ต้องการลบกิจกรรม <strong>{toDelete.taskName}</strong> ({toDelete.plots.map((p) => p.subPlotName).join(", ")}) ใช่หรือไม่?
              {toDelete.plots.length > 1 && <> ทั้ง {toDelete.plots.length} แปลงจะถูกลบพร้อมกัน</>}
            </>
          )
        }
        onConfirm={() => deleteActivity({ groupId: toDelete?.groupId ?? null, legacyId: toDelete?.legacyId ?? null })}
        onDone={() => router.refresh()}
      />

      <Lightbox image={lightbox} onClose={closeLightbox} />
      {role === "owner" && data.targetsReady && <TargetsModal open={targetsOpen} onClose={() => setTargetsOpen(false)} plants={data.groups} targets={data.targets} />}
    </div>
  );
}
