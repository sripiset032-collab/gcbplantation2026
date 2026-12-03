"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, ClipboardList, Plus, UserRound, Wallet } from "lucide-react";
import { deleteActivity, type ActivityInput } from "@/app/(app)/activities/actions";
import { ActivityCard } from "@/components/activities/activity-card";
import { ActivityForm } from "@/components/activities/activity-form";
import { SubPlotCard } from "@/components/activities/sub-plot-card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, inputClass } from "@/components/ui/form";
import { Lightbox, type LightboxImage } from "@/components/ui/lightbox";
import { Modal } from "@/components/ui/modal";
import { ProgressLegend } from "@/components/ui/progress";
import type { ActivitiesData, ActivityItem } from "@/lib/activities";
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
  const [formInitial, setFormInitial] = useState<ActivityInput | null>(null);
  const [toDelete, setToDelete] = useState<ActivityItem | null>(null);
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
  const [subPlotFilter, setSubPlotFilter] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const writablePlantIds = useMemo(() => new Set(data.form.plants.map((p) => p.id)), [data.form.plants]);
  const canLog = data.form.plants.length > 0 && data.form.subPlots.length > 0;
  const closeLightbox = useCallback(() => setLightbox(null), []);

  function openNew(plantId = "", subPlotId = "") {
    const firstPlant = plantId || (data.form.plants.length === 1 ? data.form.plants[0].id : "");
    setFormInitial({
      plant_id: firstPlant,
      sub_plot_id: subPlotId,
      stage_index: 0,
      task_name: "",
      plan_date: null,
      actual_date: data.today,
      plan_percent: 0,
      actual_percent: 0,
      status: "กำลังดำเนินการ",
      photo_url: null,
    });
  }

  function openEdit(a: ActivityItem) {
    setFormInitial({
      id: a.id,
      plant_id: a.plantId,
      sub_plot_id: a.subPlotId,
      stage_index: a.stageIndex,
      task_name: a.taskName,
      plan_date: a.planDate,
      actual_date: a.actualDate,
      plan_percent: a.planPercent,
      actual_percent: a.actualPercent,
      status: a.status,
      photo_url: a.photoUrl,
    });
  }

  const allSubPlots = data.groups.flatMap((g) => g.subPlots.map((s) => ({ id: s.id, label: data.groups.length > 1 ? `${g.code} · ${s.name}` : s.name })));

  const filtered = data.activities.filter(
    (a) =>
      (!subPlotFilter || a.subPlotId === subPlotFilter) &&
      (!stageFilter || a.stageIndex === Number(stageFilter)) &&
      (!statusFilter || a.status === statusFilter),
  );

  const canEdit = (a: ActivityItem) =>
    role === "owner" || role === "admin" || (a.createdBy === userId && writablePlantIds.has(a.plantId));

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

      {data.groups.map((group) =>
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

      <section aria-labelledby="timeline-title" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="timeline-title" className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <ClipboardList className="size-5 text-emerald-700" aria-hidden /> ไทม์ไลน์กิจกรรม
            <span className="text-sm font-normal text-slate-500">({filtered.length} รายการ)</span>
          </h2>
          <div className="grid w-full grid-cols-1 gap-2 sm:w-auto sm:grid-cols-3">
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
        </div>

        {filtered.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            ยังไม่มีกิจกรรมที่ตรงกับตัวกรอง
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((a) => (
              <ActivityCard
                key={a.id}
                activity={a}
                onOpenPhoto={() =>
                  a.photoUrl && setLightbox({ url: a.photoUrl, caption: `${a.taskName} · ${a.subPlotName} · ${a.plantName}` })
                }
                onEdit={canEdit(a) ? () => openEdit(a) : undefined}
                onDelete={role === "owner" ? () => setToDelete(a) : undefined}
              />
            ))}
          </div>
        )}
      </section>

      <Modal
        open={formInitial !== null}
        onClose={() => setFormInitial(null)}
        title={formInitial?.id ? "แก้ไขกิจกรรม" : "บันทึกกิจกรรม"}
        description="บันทึกแผนเทียบกับผลจริง พร้อมรูปถ่ายหน้างาน"
        size="lg"
      >
        {formInitial && (
          <ActivityForm
            key={formInitial.id ?? "new"}
            initial={formInitial}
            options={
              formInitial.id && !writablePlantIds.has(formInitial.plant_id)
                ? {
                    plants: [{ id: formInitial.plant_id, name: data.groups.find((g) => g.id === formInitial.plant_id)?.name ?? "" }],
                    subPlots: data.groups
                      .filter((g) => g.id === formInitial.plant_id)
                      .flatMap((g) => g.subPlots.map((s) => ({ id: s.id, plantId: g.id, name: s.name }))),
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
              ต้องการลบกิจกรรม <strong>{toDelete.taskName}</strong> ({toDelete.subPlotName}) ใช่หรือไม่?
            </>
          )
        }
        onConfirm={() => deleteActivity(toDelete?.id ?? "")}
        onDone={() => router.refresh()}
      />

      <Lightbox image={lightbox} onClose={closeLightbox} />
    </div>
  );
}
