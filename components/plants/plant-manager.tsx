"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, MapPin, Pencil, Plus, Trash2, UserRound, FileText, Sprout } from "lucide-react";
import { deletePlant, deleteSubPlot, type SubPlotInput } from "@/app/(app)/plants/actions";
import { Modal } from "@/components/ui/modal";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/form";
import { PlantForm } from "@/components/plants/plant-form";
import { SubPlotForm } from "@/components/plants/sub-plot-form";
import { formatBaht, formatNumber, formatThaiShortDate } from "@/lib/format";
import type { Role } from "@/lib/types";
import { PlotLink } from "@/components/plots/plot-link";

export interface ManagedSubPlot {
  id: string;
  plant_id: string;
  name: string;
  crop_type: string;
  area_rai: number;
  planted_rai?: number | string | null;
  budget: number;
  target_tons: number;
  target_revenue: number;
  planting_date: string | null;
  harvest_status_note: string | null;
}

export interface ManagedPlant {
  id: string;
  code: string;
  name: string;
  location: string | null;
  manager_name: string | null;
  dn_label: string | null;
  source: string | null;
  /** missing until the step-16 SQL is run */
  grass_cost_per_ton?: number | string | null;
  /** missing until the step-20 SQL is run */
  grass_cost_scg_per_ton?: number | string | null;
  sub_plots: ManagedSubPlot[];
}

type Dialog =
  | { kind: "plant"; plant?: ManagedPlant }
  | { kind: "sub_plot"; subPlot: SubPlotInput }
  | { kind: "delete_plant"; plant: ManagedPlant }
  | { kind: "delete_sub_plot"; subPlot: ManagedSubPlot }
  | null;

const emptySubPlot = (plantId: string): SubPlotInput => ({
  plant_id: plantId,
  name: "",
  crop_type: "หญ้าเนเปียร์ปากช่อง 1",
  area_rai: 0,
  budget: 0,
  target_tons: 0,
  target_revenue: 0,
  planting_date: null,
  harvest_status_note: "",
});

export function PlantManager({ plants, role }: { plants: ManagedPlant[]; role: Role }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const isOwner = role === "owner";
  const close = () => setDialog(null);
  const done = () => {
    setDialog(null);
    router.refresh();
  };

  return (
    <div className="space-y-5">
      {isOwner && (
        <Button type="button" onClick={() => setDialog({ kind: "plant" })}>
          <Plus className="size-4" aria-hidden /> เพิ่ม Plant
        </Button>
      )}

      {plants.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          ยังไม่มี Plant {isOwner ? "กดปุ่ม “เพิ่ม Plant” เพื่อเริ่มต้น" : "กรุณาให้ Project manager เพิ่ม Plant ก่อน"}
        </div>
      )}

      {plants.map((plant) => (
        <section key={plant.id} className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div className="min-w-0">
              <p className="flex items-center gap-2 font-semibold text-slate-900">
                <Building2 className="size-4 shrink-0 text-emerald-700" aria-hidden />
                {plant.name}
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{plant.code}</span>
              </p>
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                {plant.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5" aria-hidden /> {plant.location}
                  </span>
                )}
                <span className={plant.dn_label || plant.source ? "inline-flex items-center gap-1" : "inline-flex items-center gap-1 text-amber-700"}>
                  <FileText className="size-3.5" aria-hidden />
                  ใบส่งของ: {plant.dn_label || plant.name}
                  {plant.source ? ` · Source ${plant.source}` : " · ยังไม่ได้ตั้ง Source"}
                </span>
                {plant.grass_cost_per_ton !== undefined && plant.grass_cost_per_ton !== null && (
                  <span className="inline-flex items-center gap-1">
                    <Sprout className="size-3.5" aria-hidden /> ค่าหญ้า ฿{Number(plant.grass_cost_per_ton).toLocaleString("th-TH")}/ตัน
                    {plant.grass_cost_scg_per_ton !== undefined && plant.grass_cost_scg_per_ton !== null && (
                      <> (วิสาหกิจ) · SCG ตัด ฿{Number(plant.grass_cost_scg_per_ton).toLocaleString("th-TH")}/ตัน</>
                    )}
                  </span>
                )}
                {plant.manager_name && (
                  <span className="inline-flex items-center gap-1">
                    <UserRound className="size-3.5" aria-hidden /> {plant.manager_name}
                  </span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {isOwner && (
              <Button type="button" variant="secondary" onClick={() => setDialog({ kind: "sub_plot", subPlot: emptySubPlot(plant.id) })}>
                <Plus className="size-4" aria-hidden /> เพิ่มแปลงย่อย
              </Button>
              )}
              {isOwner && (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={`แก้ไข ${plant.name}`}
                    onClick={() => setDialog({ kind: "plant", plant })}
                  >
                    <Pencil className="size-4" aria-hidden /> แก้ไข
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-rose-700 hover:bg-rose-50"
                    aria-label={`ลบ ${plant.name}`}
                    onClick={() => setDialog({ kind: "delete_plant", plant })}
                  >
                    <Trash2 className="size-4" aria-hidden /> ลบ
                  </Button>
                </>
              )}
            </div>
          </header>

          {plant.sub_plots.length === 0 ? (
            <p className="px-5 py-6 text-center text-sm text-slate-400">ยังไม่มีแปลงย่อยใน Plant นี้</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th scope="col" className="px-5 py-2.5 text-left font-medium">แปลงย่อย</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">พื้นที่ (ไร่)</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">งบประมาณ</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">เป้าตัน</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">เป้ารายได้</th>
                    <th scope="col" className="px-3 py-2.5 text-left font-medium">วันที่ปลูก</th>
                    <th scope="col" className="px-5 py-2.5 text-right font-medium">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {plant.sub_plots.map((sp) => (
                    <tr key={sp.id} className="align-top">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900"><PlotLink id={sp.id} name={sp.name} /></p>
                        <p className="text-xs text-slate-500">{sp.crop_type}</p>
                        {sp.harvest_status_note && <p className="mt-0.5 text-xs text-slate-400">{sp.harvest_status_note}</p>}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{formatNumber(Number(sp.area_rai))}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{formatBaht(Number(sp.budget))}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{formatNumber(Number(sp.target_tons))}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{formatBaht(Number(sp.target_revenue))}</td>
                      <td className="px-3 py-3 text-slate-600">{sp.planting_date ? formatThaiShortDate(sp.planting_date) : "–"}</td>
                      <td className="px-5 py-2 text-right whitespace-nowrap">
                        {isOwner && (
                        <button
                          type="button"
                          onClick={() =>
                            setDialog({
                              kind: "sub_plot",
                              subPlot: {
                                ...sp,
                                area_rai: Number(sp.area_rai),
                                planted_rai: sp.planted_rai === undefined ? undefined : sp.planted_rai === null ? null : Number(sp.planted_rai),
                                budget: Number(sp.budget),
                                target_tons: Number(sp.target_tons),
                                target_revenue: Number(sp.target_revenue),
                                harvest_status_note: sp.harvest_status_note ?? "",
                              },
                            })
                          }
                          className="inline-grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                          aria-label={`แก้ไข ${sp.name}`}
                        >
                          <Pencil className="size-4" />
                        </button>
                        )}
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => setDialog({ kind: "delete_sub_plot", subPlot: sp })}
                            className="inline-grid size-9 place-items-center rounded-lg text-rose-600 hover:bg-rose-50"
                            aria-label={`ลบ ${sp.name}`}
                          >
                            <Trash2 className="size-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}

      <Modal
        open={dialog?.kind === "plant"}
        onClose={close}
        title={dialog?.kind === "plant" && dialog.plant ? "แก้ไข Plant" : "เพิ่ม Plant"}
      >
        {dialog?.kind === "plant" && (
          <PlantForm
            initial={
              dialog.plant
                ? {
                    id: dialog.plant.id,
                    code: dialog.plant.code,
                    name: dialog.plant.name,
                    location: dialog.plant.location ?? "",
                    manager_name: dialog.plant.manager_name ?? "",
                    dn_label: dialog.plant.dn_label ?? "",
                    source: dialog.plant.source ?? "",
                    grass_cost_per_ton:
                      dialog.plant.grass_cost_per_ton === undefined || dialog.plant.grass_cost_per_ton === null
                        ? ""
                        : String(Number(dialog.plant.grass_cost_per_ton)),
                    grass_cost_scg_per_ton:
                      dialog.plant.grass_cost_scg_per_ton === undefined
                        ? null
                        : dialog.plant.grass_cost_scg_per_ton === null
                          ? ""
                          : String(Number(dialog.plant.grass_cost_scg_per_ton)),
                  }
                : undefined
            }
            onDone={done}
            onCancel={close}
          />
        )}
      </Modal>

      <Modal
        open={dialog?.kind === "sub_plot"}
        onClose={close}
        title={dialog?.kind === "sub_plot" && dialog.subPlot.id ? "แก้ไขแปลงย่อย" : "เพิ่มแปลงย่อย"}
        size="lg"
      >
        {dialog?.kind === "sub_plot" && (
          <SubPlotForm plants={plants} initial={dialog.subPlot} onDone={done} onCancel={close} />
        )}
      </Modal>

      <ConfirmDialog
        open={dialog?.kind === "delete_plant"}
        onClose={close}
        title="ลบ Plant"
        message={
          dialog?.kind === "delete_plant" && (
            <>
              ต้องการลบ <strong>{dialog.plant.name}</strong> ใช่หรือไม่? แปลงย่อยและกิจกรรมทั้งหมดใน Plant นี้จะถูกลบด้วย
              (ระบบจะไม่ยอมให้ลบถ้ายังมีค่าใช้จ่ายหรือการส่งมอบอยู่)
            </>
          )
        }
        onConfirm={() => deletePlant(dialog?.kind === "delete_plant" ? dialog.plant.id : "")}
        onDone={() => router.refresh()}
      />

      <ConfirmDialog
        open={dialog?.kind === "delete_sub_plot"}
        onClose={close}
        title="ลบแปลงย่อย"
        message={
          dialog?.kind === "delete_sub_plot" && (
            <>
              ต้องการลบ <strong>{dialog.subPlot.name}</strong> ใช่หรือไม่? กิจกรรมทั้งหมดของแปลงนี้จะถูกลบด้วย
              (ระบบจะไม่ยอมให้ลบถ้ายังมีค่าใช้จ่ายหรือการส่งมอบอยู่)
            </>
          )
        }
        onConfirm={() => deleteSubPlot(dialog?.kind === "delete_sub_plot" ? dialog.subPlot.id : "")}
        onDone={() => router.refresh()}
      />
    </div>
  );
}
