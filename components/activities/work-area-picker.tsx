"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { LoaderCircle, MapPinned } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { getWorkMapData, type WorkMapData } from "@/app/(app)/activities/work-area-actions";
import { circlesAreaRai, type WorkCircle } from "@/lib/work-areas";
import { formatRaiNganWa } from "@/lib/geo";
import type { WorkShapeMode } from "@/components/activities/work-area-map";

// The map library loads only when someone opens the drawing dialog.
const WorkAreaMap = dynamic(() => import("@/components/activities/work-area-map"), {
  ssr: false,
  loading: () => <MapLoading />,
});

function MapLoading() {
  return (
    <div className="flex h-[55dvh] min-h-[320px] items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500">
      <LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden /> กำลังโหลดแผนที่…
    </div>
  );
}

/** Button + dialog to draw the worked part of one plot as circles (step 27). */
export function WorkAreaPicker({
  subPlotId,
  plotName,
  groupId,
  circles,
  areaRai,
  onChange,
  raiOption = true,
  defaultShape,
  label,
  className,
}: {
  subPlotId: string;
  plotName: string;
  groupId: string | null;
  circles: WorkCircle[];
  /** area of the drawn circles, when known */
  areaRai: number | null;
  onChange: (circles: WorkCircle[], areaRai: number, useAsRai: boolean) => void;
  raiOption?: boolean;
  /** shape picked when the map opens: circle (default), rect, poly */
  defaultShape?: WorkShapeMode;
  /** button text when nothing is drawn yet */
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  // Area on the button: from the dialog when known, else measured from the shapes (not clipped to the plot).
  const shownArea = areaRai ?? (circles.length ? circlesAreaRai(circles, null) : null);
  const [data, setData] = useState<WorkMapData | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function openDialog() {
    setOpen(true);
    setError(null);
    if (data?.plot.id === subPlotId) return;
    setData(null);
    const res = await getWorkMapData(subPlotId, groupId);
    if (res.ok) setData(res.data);
    else setError(res.error);
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        className={className ?? "inline-flex items-center gap-1 rounded-md border border-orange-300 bg-orange-50 px-2 py-0.5 text-orange-800 hover:bg-orange-100"}
      >
        <MapPinned className="size-3.5" aria-hidden />
        {circles.length
          ? `วาดไว้ ${circles.length} รูป${shownArea !== null ? ` ≈ ${raiText(shownArea)}` : ""} · แก้`
          : (label ?? "วาดพื้นที่ที่ทำบนแผนที่")}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`พื้นที่ที่ทำ · ${plotName}`} size="lg">
        {error ? (
          <p className="text-sm text-rose-700">{error}</p>
        ) : !data ? (
          <MapLoading />
        ) : (
          <WorkAreaMap
            data={data}
            initial={circles}
            raiOption={raiOption}
            defaultShape={defaultShape ?? (circles.some((c) => c.pts) ? "rect" : "circle")}
            onCancel={() => setOpen(false)}
            onConfirm={(c, area, useAsRai) => {
              onChange(c, area, useAsRai);
              setOpen(false);
            }}
          />
        )}
      </Modal>
    </>
  );
}

/** "11.14 ไร่", and for less than 1 ไร่ also งาน-วา so a small area does not read as 0 (step 63). */
function raiText(rai: number): string {
  const r = `${rai.toLocaleString("th-TH", { minimumFractionDigits: rai > 0 && rai < 1 ? 2 : 0, maximumFractionDigits: 2 })} ไร่`;
  return rai > 0 && rai < 1 ? `${r} (${formatRaiNganWa(rai)})` : r;
}
