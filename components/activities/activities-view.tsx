"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Building2, ClipboardList, Copy, Droplets, LayoutGrid, Plus, Scissors, Search, UserRound, Wallet } from "lucide-react";
import { deleteActivity } from "@/app/(app)/activities/actions";
import { ActivityList, findDuplicates } from "@/components/activities/activity-list";
import { WateringPanel } from "@/components/activities/watering-panel";
import { isWateringTask, wateringStatus, type WateringRecord } from "@/lib/watering";
import { ActivityForm, newPlotDraft, type ActivityFormState } from "@/components/activities/activity-form";
import { SubPlotCard } from "@/components/activities/sub-plot-card";
import { CutProgress } from "@/components/activities/cut-progress";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, inputClass } from "@/components/ui/form";
import { Lightbox, type LightboxImage } from "@/components/ui/lightbox";
import { Modal } from "@/components/ui/modal";
import { ProgressLegend } from "@/components/ui/progress";
import type { ActivitiesData, ActivityEntry } from "@/lib/activities";
import { ACTIVITY_STATUSES, STAGES } from "@/lib/constants";
import { formatBaht } from "@/lib/format";
import type { Role } from "@/lib/types";

export function ActivitiesView({
  data,
  scopeName,
  role,
  userId,
}: {
  data: ActivitiesData;
  scopeName: string;
  role: Role;
  userId: string;
}) {
  const router = useRouter();
  const [formInitial, setFormInitial] = useState<ActivityFormState | null>(null);
  const [toDelete, setToDelete] = useState<ActivityEntry | null>(null);
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
  const [subPlotFilter, setSubPlotFilter] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  // Step 24c: รายการกิจกรรม (แก้ไข/ลบ) อยู่แท็บแรก · ความคืบหน้าแปลง · การให้น้ำ · การตัด
  const [tab, setTab] = useState<"list" | "plots" | "water" | "cut">("list");
  const [search, setSearch] = useState("");
  const [onlyDup, setOnlyDup] = useState(false);
  const [visible, setVisible] = useState(60);

  const writablePlantIds = useMemo(() => new Set(data.form.plants.map((p) => p.id)), [data.form.plants]);
  const canLog = data.form.plants.length > 0 && data.form.subPlots.length > 0;
  const closeLightbox = useCallback(() => setLightbox(null), []);

  const areaOf = useMemo(
    () => new Map(data.groups.flatMap((g) => g.subPlots.map((sp) => [sp.id, sp.areaRai] as const))),
    [data.groups],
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
    });
  }

  const allSubPlots = data.groups.flatMap((g) => g.subPlots.map((s) => ({ id: s.id, label: data.groups.length > 1 ? `${g.code} · ${s.name}` : s.name })));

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
  const q = search.trim().toLowerCase();
  const filtered = data.entries.filter(
    (a) =>
      (!onlyDup || duplicates.has(a.key)) &&
      (!q || a.taskName.toLowerCase().includes(q) || a.plots.some((p) => p.subPlotName.toLowerCase().includes(q)) || (a.creatorName ?? "").toLowerCase().includes(q)) &&
      (!subPlotFilter || a.plots.some((p) => p.subPlotId === subPlotFilter)) &&
      (!stageFilter || a.stageIndex === Number(stageFilter)) &&
      (!statusFilter || a.status === statusFilter),
  );

  const canEdit = (a: ActivityEntry) =>
    role === "owner" || role === "admin" || (a.createdBy === userId && writablePlantIds.has(a.plantId));

  // Step 24: /activities?edit=<key> (from the plot page) opens that activity's edit form
  const openedFromLink = useRef(false);
  useEffect(() => {
    if (openedFromLink.current) return;
    const key = new URLSearchParams(window.location.search).get("edit");
    const target = key ? data.entries.find((a) => a.key === key) : undefined;
    if (!target) return;
    openedFromLink.current = true;
    if (canEdit(target) && !target.deliveryId) openEdit(target);
    setTimeout(() => document.getElementById(`act-${target.key}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 200);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.entries]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">ความคืบหน้าแปลง & กิจกรรม</h1>
          <p className="mt-1 text-sm text-slate-500">{scopeName}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ProgressLegend />
          <Button type="button" onClick={() => openNew()} disabled={!canLog}>
            <Plus className="size-4" aria-hidden /> บันทึกกิจกรรม
          </Button>
        </div>
      </div>

      {data.groups.every((g) => g.subPlots.length === 0) && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          ยังไม่มีแปลงย่อย{" "}
          {role === "staff" ? "กรุณาให้ผู้บริหารเพิ่มแปลงย่อยก่อน" : "เพิ่มได้ที่เมนู “จัดการ Plant & แปลงย่อย”"}
        </div>
      )}

      <div role="tablist" aria-label="มุมมอง" className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm [scrollbar-width:none]">
        {(
          [
            ["list", "รายการกิจกรรม (แก้ไข/ลบ)", ClipboardList, data.entries.length],
            ["plots", "ความคืบหน้ารายแปลง", LayoutGrid, null],
            ["water", "การให้น้ำ", Droplets, null],
            ["cut", "ความคืบหน้าการตัด", Scissors, null],
          ] as const
        ).map(([k, label, Icon, count]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={clsx(
              "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition",
              tab === k ? "bg-emerald-700 text-white" : "text-slate-600 hover:bg-slate-100",
            )}
          >
            <Icon className="size-4" aria-hidden /> {label}
            {count !== null && <span className={tab === k ? "text-emerald-100" : "text-slate-400"}>({count})</span>}
          </button>
        ))}
      </div>

      {tab === "plots" &&
        data.groups.map((group) =>
          group.subPlots.length === 0 ? null : (
            <section key={group.id} className="space-y-4" aria-labelledby={`plant-${group.id}`}>
              <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-emerald-50 px-4 py-3">
                <h2 id={`plant-${group.id}`} className="flex items-center gap-2 font-semibold text-emerald-900">
                  <Building2 className="size-4" aria-hidden /> {group.name}
                </h2>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-emerald-900/80">
                  <span className="inline-flex items-center gap-1">
                    <UserRound className="size-4" aria-hidden /> ผู้จัดการ {group.managerName ?? "–"}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Wallet className="size-4" aria-hidden /> ค่าใช้จ่ายส่วนกลาง {formatBaht(group.overheadCost)}
                  </span>
                </p>
              </header>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {group.subPlots.map((sp) => (
                  <SubPlotCard
                    key={sp.id}
                    subPlot={sp}
                    onLog={writablePlantIds.has(group.id) ? () => openNew(group.id, sp.id) : undefined}
                  />
                ))}
              </div>
            </section>
          ),
        )}

      {tab === "water" && (
        <WateringPanel
          groups={data.groups}
          status={watering.status}
          canLog={(plantId) => writablePlantIds.has(plantId)}
          onLog={(plantId, subPlotId, remaining) => openNew(plantId, subPlotId, { stage: 2, task: "ให้น้ำ", actualRai: remaining })}
        />
      )}

      {tab === "cut" && <CutProgress rows={data.cutLog} today={data.today} />}

      {tab === "list" && (
      <section aria-label="รายการกิจกรรม" className="space-y-3">
        {duplicates.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p className="flex items-center gap-2">
              <Copy className="size-4 shrink-0" aria-hidden />
              พบ {duplicates.size} รายการที่อาจบันทึกซ้ำ (แปลง วันที่ ขั้นตอน และชื่องานเดียวกัน หรือเก็บเกี่ยวที่ซ้ำกับใบส่งมอบ)
            </p>
            <button type="button" onClick={() => setOnlyDup((v) => !v)} className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-medium hover:bg-amber-100">
              {onlyDup ? "แสดงทั้งหมด" : "ดูเฉพาะรายการที่อาจซ้ำ"}
            </button>
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="relative">
            <span className="sr-only">ค้นหากิจกรรม</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาชื่องาน / แปลง / ผู้บันทึก" className={`${inputClass} pl-9`} />
          </label>
          <select aria-label="กรองแปลงย่อย" value={subPlotFilter} onChange={(e) => setSubPlotFilter(e.target.value)} className={inputClass}>
            <option value="">ทุกแปลงย่อย</option>
            {allSubPlots.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <select aria-label="กรองขั้นตอน" value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className={inputClass}>
            <option value="">ทุกขั้นตอน</option>
            {STAGES.map((name, i) => (
              <option key={name} value={i}>
                {i + 1}. {name}
              </option>
            ))}
          </select>
          <select aria-label="กรองสถานะ" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={inputClass}>
            <option value="">ทุกสถานะ</option>
            {ACTIVITY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <p className="text-sm text-slate-500">
          {filtered.length} รายการ · กดปุ่ม <b>แก้ไข</b> ทางขวาของแต่ละรายการเพื่อแก้ {role === "owner" ? "หรือ ลบ เพื่อลบรายการที่ซ้ำ" : "(ลบได้เฉพาะผู้บริหาร)"}
        </p>

        {filtered.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            ยังไม่มีกิจกรรมที่ตรงกับตัวกรอง
          </p>
        ) : (
          <>
            <ActivityList
              entries={filtered.slice(0, visible)}
              duplicates={duplicates}
              canEdit={canEdit}
              canDelete={role === "owner"}
              onEdit={openEdit}
              onDelete={setToDelete}
              onPhoto={(a) =>
                a.photoUrl &&
                setLightbox({ url: a.photoUrl, caption: `${a.taskName} · ${a.plots.map((p) => p.subPlotName).join(", ")} · ${a.plantName}` })
              }
            />
            {filtered.length > visible && (
              <div className="text-center">
                <Button type="button" variant="secondary" onClick={() => setVisible((v) => v + 60)}>
                  แสดงเพิ่ม ({filtered.length - visible} รายการ)
                </Button>
              </div>
            )}
          </>
        )}
      </section>
      )}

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
    </div>
  );
}
