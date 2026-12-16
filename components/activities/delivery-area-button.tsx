"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { WorkAreaPicker } from "@/components/activities/work-area-picker";
import { saveDeliveryWorkAreas } from "@/app/(app)/activities/work-area-actions";
import type { ActivityEntry } from "@/lib/activities";
import type { WorkCircle } from "@/lib/work-areas";

/**
 * Step 48: "วาดพื้นที่ตัด" on a harvest row that came from a delivery.
 * Saves only the circles (one set per plot) — no second harvest activity.
 */
export function DeliveryAreaButton({ entry }: { entry: ActivityEntry }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, WorkCircle[]>>({});
  if (!entry.deliveryId) return null;
  const deliveryId = entry.deliveryId;
  const many = entry.plots.length > 1;

  return (
    <span className="inline-flex flex-col items-end gap-1">
      {entry.plots.map((p) => {
        const circles = local[p.subPlotId] ?? p.workAreas ?? [];
        return (
          <WorkAreaPicker
            key={p.id}
            subPlotId={p.subPlotId}
            plotName={`${p.subPlotName} · พื้นที่ที่ตัด`}
            groupId={entry.groupId ?? deliveryId}
            circles={circles}
            areaRai={null}
            raiOption={false}
            defaultShape="rect"
            label={many ? `วาดพื้นที่ตัด ${p.subPlotName}` : "วาดพื้นที่ตัด"}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-2.5 text-xs font-medium whitespace-nowrap text-orange-800 hover:bg-orange-100"
            onChange={(next) => {
              setError(null);
              setLocal((s) => ({ ...s, [p.subPlotId]: next }));
              start(async () => {
                const res = await saveDeliveryWorkAreas(deliveryId, p.subPlotId, next);
                if (!res.ok) {
                  setError(res.error);
                  setLocal((s) => {
                    const n = { ...s };
                    delete n[p.subPlotId];
                    return n;
                  });
                } else router.refresh();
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
      {error && <span className="max-w-56 text-right text-[11px] text-rose-700">{error}</span>}
    </span>
  );
}
