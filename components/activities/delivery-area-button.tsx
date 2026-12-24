"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { WorkAreaPicker } from "@/components/activities/work-area-picker";
import { saveActivityWorkAreas, saveDeliveryWorkAreas } from "@/app/(app)/activities/work-area-actions";
import type { ActivityEntry } from "@/lib/activities";
import { workTypeOf, type WorkCircle } from "@/lib/work-areas";

/**
 * Step 48: "วาดพื้นที่ตัด" on a harvest row that came from a delivery.
 * Saves only the circles (one set per plot) — no second harvest activity.
 */
export function DeliveryAreaButton({ entry }: { entry: ActivityEntry }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, WorkCircle[]>>({});
  const [areas, setAreas] = useState<Record<string, number>>({});
  const [saved, setSaved] = useState(false);
  const deliveryId = entry.deliveryId;
  const groupId = entry.groupId;
  if (!deliveryId && !groupId) return null;
  const many = entry.plots.length > 1;
  const isCut = Boolean(deliveryId) || entry.stageIndex === 3 || workTypeOf(entry.taskName) === "cut";
  const word = isCut ? "วาดพื้นที่ตัด" : "วาดพื้นที่ทำงาน";

  return (
    <span className="inline-flex flex-col items-end gap-1">
      {entry.plots.map((p) => {
        const circles = local[p.subPlotId] ?? p.workAreas ?? [];
        return (
          <WorkAreaPicker
            key={p.id}
            subPlotId={p.subPlotId}
            plotName={`${p.subPlotName} · ${isCut ? "พื้นที่ที่ตัด" : "พื้นที่ที่ทำ"}`}
            groupId={groupId ?? deliveryId}
            circles={circles}
            areaRai={areas[p.subPlotId] ?? null}
            raiOption={false}
            defaultShape={isCut ? "rect" : "circle"}
            label={many ? `${word} ${p.subPlotName}` : word}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-2.5 text-xs font-medium whitespace-nowrap text-orange-800 hover:bg-orange-100"
            onChange={(next, drawnRai) => {
              setError(null);
              setSaved(false);
              setLocal((s) => ({ ...s, [p.subPlotId]: next }));
              setAreas((s) => ({ ...s, [p.subPlotId]: drawnRai }));
              start(async () => {
                const res = deliveryId
                  ? await saveDeliveryWorkAreas(deliveryId, p.subPlotId, next, drawnRai)
                  : await saveActivityWorkAreas(groupId!, p.subPlotId, next);
                if (!res.ok) {
                  setError(res.error);
                  setLocal((s) => {
                    const n = { ...s };
                    delete n[p.subPlotId];
                    return n;
                  });
                } else {
                  setSaved(true);
                  router.refresh();
                }
              });
            }}
          />
        );
      })}
      {pending && (
        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
          <LoaderCircle className="size-3 animate-spin" aria-hidden /> กำลังบันทึก…
        </span>
      )}
      {saved && !pending && <span className="text-[11px] font-medium text-emerald-700">บันทึกพื้นที่แล้ว ✓</span>}
      {error && <span className="max-w-60 rounded-md bg-rose-50 px-2 py-1 text-right text-xs font-medium text-rose-700 ring-1 ring-rose-200">บันทึกไม่สำเร็จ: {error}</span>}
    </span>
  );
}
