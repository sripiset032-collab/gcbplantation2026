"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Droplets, LoaderCircle, RefreshCw } from "lucide-react";
import { MoistureChart } from "@/components/map/moisture-chart";
import { formatThaiShortDate } from "@/lib/format";
import { formatRai, type PolygonGeometry } from "@/lib/geo";
import { plotHref } from "@/lib/plot-links";
import {
  CONFIDENCE_LABEL,
  MIN_PASSES,
  MOISTURE,
  MOISTURE_ORDER,
  moistureClass,
  type MoistureClass,
  type PlotMoisture,
} from "@/lib/soil-moisture";

const MoistureMap = dynamic(() => import("@/components/map/moisture-map"), {
  ssr: false,
  loading: () => <div className="flex size-full items-center justify-center bg-slate-200/70 text-sm text-slate-500">กำลังโหลดแผนที่…</div>,
});

export interface MoisturePlot {
  id: string;
  name: string;
  plantName: string;
  areaRai: number;
  boundary: PolygonGeometry;
  lastCutDate: string | null;
  moisture: PlotMoisture | null;
}

interface PullResponse {
  ok: boolean;
  error?: string;
  updated?: number;
  remaining?: number;
  failed?: { id: string; name: string; error: string }[];
}

const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : "0");

export function MoistureView({
  ready,
  configured,
  canRefresh,
  scopeName,
  plants,
  plots,
}: {
  ready: boolean;
  configured: boolean;
  canRefresh: boolean;
  scopeName: string;
  plants: { id: string; name: string }[];
  plots: MoisturePlot[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [filter, setFilter] = useState<MoistureClass | "all">("all");
  const [picked, setPicked] = useState<string | null>(null);

  const measured = useMemo(
    () =>
      plots
        .filter((p) => p.moisture?.latest)
        .sort((a, b) => a.moisture!.latest!.index - b.moisture!.latest!.index || a.name.localeCompare(b.name, "th", { numeric: true })),
    [plots],
  );
  const groups = useMemo(() => {
    const g = Object.fromEntries(MOISTURE_ORDER.map((c) => [c, { n: 0, rai: 0 }])) as Record<MoistureClass, { n: number; rai: number }>;
    for (const p of measured) {
      const c = g[moistureClass(p.moisture!.latest!.index)];
      c.n++;
      c.rai += p.areaRai;
    }
    return g;
  }, [measured]);
  const rows = filter === "all" ? measured : measured.filter((p) => moistureClass(p.moisture!.latest!.index) === filter);
  const selected = plots.find((p) => p.id === picked) ?? null;
  const newest = measured.reduce((d, p) => (p.moisture!.latest!.date > d ? p.moisture!.latest!.date : d), "");
  const lowCount = measured.filter((p) => p.moisture!.confidence === "low").length;
  const missing = plots.length - measured.length;

  async function refresh() {
    setMsg(null);
    let total = 0;
    const problems: string[] = [];
    for (const plant of plants) {
      const skip: string[] = [];
      setBusy(`กำลังดึงข้อมูล ${plant.name}…`);
      for (;;) {
        let r: PullResponse;
        try {
          const res = await fetch("/api/soil-moisture/refresh", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ plantId: plant.id, skip }),
          });
          r = (await res.json()) as PullResponse;
        } catch {
          r = { ok: false, error: "เซิร์ฟเวอร์ไม่ตอบ กรุณากดใหม่ ระบบจะทำต่อจากแปลงที่ค้างอยู่" };
        }
        if (!r.ok) {
          problems.push(`${plant.name}: ${r.error ?? "ไม่สำเร็จ"}`);
          break;
        }
        total += r.updated ?? 0;
        for (const f of r.failed ?? []) {
          skip.push(f.id);
          problems.push(`${f.name}: ${f.error}`);
        }
        if (!r.remaining || (!r.updated && !r.failed?.length)) break;
        setBusy(`กำลังดึงข้อมูล ${plant.name}… เสร็จแล้ว ${total} แปลง เหลืออีก ${r.remaining} แปลง`);
      }
    }
    setBusy(null);
    setMsg({
      ok: problems.length === 0,
      text: [total ? `อัปเดตแล้ว ${total} แปลง` : problems.length ? "" : "ข้อมูลเป็นรอบล่าสุดอยู่แล้ว", ...problems.slice(0, 6)].filter(Boolean).join("\n"),
    });
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <Droplets className="size-5 text-emerald-700" aria-hidden /> ความชื้นดินจากดาวเทียม
          </h1>
          <p className="text-sm text-slate-500">
            {scopeName}
            {newest ? ` · ดาวเทียมผ่านล่าสุด ${formatThaiShortDate(newest)}` : ""} · อัปเดตเองทุกเช้าเมื่อมีภาพใหม่
          </p>
        </div>
        {canRefresh && ready && configured && plants.length > 0 && (
          <button
            type="button"
            disabled={!!busy}
            onClick={refresh}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <RefreshCw className="size-4" aria-hidden /> ดึงข้อมูลล่าสุด
          </button>
        )}
      </header>

      {!ready && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          ยังไม่ได้รัน SQL ของ step 59 (step59-soil-moisture.sql) ใน Supabase
        </p>
      )}
      {!configured && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          ยังไม่ได้ตั้งค่า CDSE_CLIENT_ID และ CDSE_CLIENT_SECRET ใน Vercel (ใช้ค่าเดียวกับ NDVI)
        </p>
      )}
      {busy && (
        <p className="flex items-center gap-2 text-sm text-slate-700" role="status">
          <LoaderCircle className="size-4 animate-spin" aria-hidden /> {busy} · อย่าเพิ่งปิดหน้านี้
        </p>
      )}
      {msg && (
        <p
          role="status"
          className={clsx(
            "rounded-xl border p-3 text-sm whitespace-pre-line",
            msg.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900",
          )}
        >
          {msg.text}
        </p>
      )}

      {plots.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          ยังไม่มีแปลงที่วาดขอบเขต ·{" "}
          <Link href="/map" className="font-medium text-emerald-700 underline">
            ไปวาดที่หน้าแผนที่
          </Link>
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {MOISTURE_ORDER.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={filter === c}
                onClick={() => setFilter(filter === c ? "all" : c)}
                className={clsx(
                  "rounded-xl border bg-white p-3 text-left transition",
                  filter === c ? "border-emerald-600 ring-2 ring-emerald-200" : "border-slate-200 hover:border-slate-300",
                )}
              >
                <span className="flex items-center gap-1.5 text-xs text-slate-600">
                  <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: MOISTURE[c].color }} aria-hidden />
                  {MOISTURE[c].label} ({MOISTURE[c].range})
                </span>
                <span className="mt-1 block text-xl font-bold text-slate-900">
                  {groups[c].n} <span className="text-sm font-normal text-slate-500">แปลง · {formatRai(groups[c].rai)} ไร่</span>
                </span>
              </button>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <div className="isolate h-[52dvh] min-h-[340px] overflow-hidden rounded-2xl border border-slate-200">
                <MoistureMap plots={plots} selectedId={picked} onSelect={setPicked} />
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                กดที่แปลงเพื่อดูกราฟ · เส้นประ = ความเชื่อมั่นต่ำ{lowCount ? ` (${lowCount} แปลง)` : ""}
                {missing ? ` · สีเทาเข้ม = ยังไม่มีข้อมูล (${missing} แปลง)` : ""}
              </p>
            </div>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-2">
              {selected ? (
                <div className="space-y-4">
                  <PlotPanel plot={selected} />
                  <details className="border-t border-slate-100 pt-3">
                    <summary className="cursor-pointer text-sm font-medium text-emerald-700">อ่านค่าอย่างไร</summary>
                    <div className="mt-2">
                      <HowToRead />
                    </div>
                  </details>
                </div>
              ) : (
                <HowToRead />
              )}
            </section>
          </div>

          {measured.length > 0 && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">
                เรียงจากแห้งที่สุด{" "}
                <span className="text-sm font-normal text-slate-500">
                  {rows.length} แปลง{filter !== "all" ? ` · เฉพาะ${MOISTURE[filter].label}` : ""}
                </span>
              </h2>
              <div className="max-h-[60dvh] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-2 font-medium">แปลง</th>
                      <th className="px-3 py-2 font-medium">ความชื้น</th>
                      <th className="px-3 py-2 text-right font-medium">จากรอบก่อน</th>
                      <th className="hidden px-3 py-2 font-medium sm:table-cell">วันที่วัด</th>
                      <th className="px-3 py-2 font-medium">ความเชื่อมั่น</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((p) => {
                      const m = p.moisture!;
                      const c = moistureClass(m.latest!.index);
                      return (
                        <tr key={p.id} className={clsx("border-t border-slate-100", picked === p.id && "bg-emerald-50")}>
                          <td className="min-w-20 px-4 py-2">
                            <button type="button" onClick={() => setPicked(p.id)} className="text-left font-medium text-emerald-800 hover:underline">
                              {p.name}
                            </button>
                            {plants.length > 1 && <span className="block text-xs text-slate-500">{p.plantName}</span>}
                          </td>
                          <td className="px-3 py-2">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: MOISTURE[c].color }} aria-hidden />
                              <b className="w-7 text-right text-slate-900 tabular-nums">{m.latest!.index}</b>
                              <span className="text-slate-600">{MOISTURE[c].label}</span>
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right text-slate-700 tabular-nums">{m.delta === null ? "—" : signed(m.delta)}</td>
                          <td className="hidden px-3 py-2 text-slate-600 sm:table-cell">{formatThaiShortDate(m.latest!.date)}</td>
                          <td className={clsx("px-3 py-2 whitespace-nowrap", m.confidence === "low" ? "text-amber-800" : "text-slate-600")} title={m.reasons.join(" · ")}>
                            {CONFIDENCE_LABEL[m.confidence]}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function PlotPanel({ plot }: { plot: MoisturePlot }) {
  const m = plot.moisture;
  const latest = m?.latest;
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold text-slate-900">{plot.name}</h2>
          <p className="text-xs text-slate-500">
            {plot.plantName} · {formatRai(plot.areaRai)} ไร่
          </p>
        </div>
        <Link href={plotHref(plot.id)} className="shrink-0 text-sm font-medium text-emerald-700 hover:underline">
          รายละเอียดแปลง
        </Link>
      </div>
      {!m || !latest ? (
        <p className="text-sm text-slate-500">
          {m ? `ยังมีภาพย้อนหลังไม่ถึง ${MIN_PASSES} รอบ จึงยังเทียบแห้ง–ชื้นไม่ได้` : "ยังไม่ได้ดึงข้อมูลแปลงนี้ กด “ดึงข้อมูลล่าสุด” ด้านบน"}
        </p>
      ) : (
        <>
          <p className="flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900">{latest.index}</span>
            <span className="inline-flex items-center gap-1.5 text-sm text-slate-700">
              <span className="size-3 rounded-sm" style={{ backgroundColor: MOISTURE[moistureClass(latest.index)].color }} aria-hidden />
              {MOISTURE[moistureClass(latest.index)].label}
            </span>
          </p>
          <p className="text-xs text-slate-500">
            วัดเมื่อ {formatThaiShortDate(latest.date)}
            {m.delta !== null && m.prevDate ? ` · ${signed(m.delta)} จาก ${formatThaiShortDate(m.prevDate)}` : ""}
          </p>
          <MoistureChart points={m.points} lastCutDate={plot.lastCutDate} />
          <p className={clsx("text-xs", m.confidence === "low" ? "text-amber-800" : "text-slate-500")}>
            ความเชื่อมั่น{CONFIDENCE_LABEL[m.confidence]}
            {m.reasons.length ? `: ${m.reasons.join(" · ")}` : ""}
          </p>
        </>
      )}
    </div>
  );
}

function HowToRead() {
  return (
    <div className="space-y-2 text-sm text-slate-600">
      <h2 className="font-semibold text-slate-900">อ่านค่าอย่างไร</h2>
      <p>
        ตัวเลข 0–100 เทียบแปลงนั้น<b>กับตัวเองในรอบปี</b> 0 คือแห้งที่สุดที่เคยวัดได้ 100 คือชื้นที่สุด ไม่ใช่เปอร์เซ็นต์น้ำในดิน
      </p>
      <p>เรดาร์ Sentinel-1 มองทะลุเมฆ วัดเฉพาะผิวดินลึกประมาณ 5 ซม. ไม่ใช่ชั้นราก</p>
      <p>
        แปลงที่<b>เพิ่งตัดหรือหญ้ายังเตี้ย</b>เชื่อถือได้มากที่สุด แปลงที่หญ้าสูงแน่นเรดาร์จะเห็นใบแทนดิน ระบบจึงขึ้นว่าความเชื่อมั่นต่ำ
      </p>
      <p>ใช้เลือกว่าควรไปดูแปลงไหนก่อน แล้วตรวจดินจริงก่อนตัดสินใจให้น้ำ</p>
    </div>
  );
}
