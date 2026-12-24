"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheck, CircleX, GitMerge, History, Scissors, Trash2 } from "lucide-react";
import {
  approveCutRequest,
  deleteCutRequest,
  mergeCutRequest,
  mergeManualHarvest,
  rejectCutRequest,
  type RaiFrom,
} from "@/app/(app)/activities/actions";
import { Button, FormError, inputClass } from "@/components/ui/form";
import type { CutHistory, CutReviewData, CutSide, DeliveryCandidate } from "@/lib/cut-review";
import { formatThaiShortDate } from "@/lib/format";
import type { Role } from "@/lib/types";

const num = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f = (x: number | null) => (x === null ? "–" : num.format(x));
const d = (x: string | null) => (x ? formatThaiShortDate(x) : "ไม่มีวันที่");

const STATUS: Record<CutHistory["status"], { label: string; cls: string }> = {
  merged: { label: "รวมกับใบส่งมอบ", cls: "bg-emerald-100 text-emerald-800" },
  approved: { label: "อนุมัติแยก", cls: "bg-sky-100 text-sky-800" },
  rejected: { label: "ไม่อนุมัติ", cls: "bg-rose-100 text-rose-800" },
};

/** ตารางเทียบ กิจกรรม | ใบส่งมอบ | หลังรวม */
function Compare({ mine, dn, raiFrom }: { mine: CutSide; dn: CutSide; raiFrom: RaiFrom }) {
  const ids = [...new Set([...mine.plots.map((p) => p.subPlotId), ...dn.plots.map((p) => p.subPlotId)])];
  const m = new Map(mine.plots.map((p) => [p.subPlotId, p]));
  const x = new Map(dn.plots.map((p) => [p.subPlotId, p]));
  const rows = ids.map((id) => {
    const a = m.get(id);
    const b = x.get(id);
    const afterRai = b ? (raiFrom === "activity" && a && a.rai !== null ? a.rai : b.rai) : null;
    return { id, name: (a ?? b)!.name, a, b, afterRai, afterTons: b ? b.tons : null };
  });
  const tot = (xs: (number | null)[]) => (xs.some((v) => v !== null) ? xs.reduce<number>((s, v) => s + (v ?? 0), 0) : null);
  const aRai = tot(rows.map((r) => r.a?.rai ?? null));
  const bRai = tot(rows.map((r) => r.b?.rai ?? null));
  const bTons = tot(rows.map((r) => r.b?.tons ?? null));
  const afterRai = tot(rows.map((r) => r.afterRai));
  const afterTons = tot(rows.map((r) => r.afterTons));
  const perRai = (t: number | null, r: number | null) => (t !== null && r ? t / r : null);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
            <th className="py-1.5 pr-2 font-medium">แปลง</th>
            <th className="px-2 text-right font-medium">กิจกรรม (ไร่)</th>
            <th className="px-2 text-right font-medium">ใบส่งมอบ (ไร่ / ตัน)</th>
            <th className="px-2 text-right font-medium text-emerald-700">หลังรวม (ไร่ / ตัน)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-slate-100">
              <td className="py-1.5 pr-2 font-medium">
                {r.name}
                {!r.b && <span className="ml-1 text-xs font-normal text-amber-700">(ไม่อยู่ในใบนี้ จะรอรวมกับใบอื่น)</span>}
              </td>
              <td className="px-2 text-right tabular-nums">
                {r.a ? f(r.a.rai) : "–"}
                {r.a && r.a.circles > 0 && <span className="ml-1 text-xs text-slate-500">({r.a.circles} วง)</span>}
              </td>
              <td className="px-2 text-right tabular-nums">{r.b ? `${f(r.b.rai)} / ${r.b.tonsEstimated ? "≈ " : ""}${f(r.b.tons)}` : "–"}</td>
              <td className="px-2 text-right font-semibold tabular-nums text-emerald-800">
                {r.b ? `${f(r.afterRai)} / ${r.b.tonsEstimated ? "≈ " : ""}${f(r.afterTons)}` : "–"}
              </td>
            </tr>
          ))}
          <tr className="bg-slate-50 font-semibold">
            <td className="py-1.5 pr-2">รวม</td>
            <td className="px-2 text-right tabular-nums">{f(aRai)}</td>
            <td className="px-2 text-right tabular-nums">
              {f(bRai)} / {f(bTons)}
              <div className="text-xs font-normal text-slate-500">{f(perRai(bTons, bRai))} ตัน/ไร่</div>
            </td>
            <td className="px-2 text-right tabular-nums text-emerald-800">
              {f(afterRai)} / {f(afterTons)}
              <div className="text-xs font-normal">{f(perRai(afterTons, afterRai))} ตัน/ไร่</div>
            </td>
          </tr>
        </tbody>
      </table>
      <p className="mt-1 text-xs text-slate-500">
        รูป: กิจกรรม {mine.photos} รูป · ใบส่งมอบ {dn.photos} รูป → หลังรวมได้ทั้งหมด · วงพื้นที่ที่วาดไว้รวมเข้าด้วยกัน · ตันใช้ตามใบส่งมอบเสมอ
      </p>
    </div>
  );
}

/** เลือกใบส่งมอบ + เลือกไร่ + ปุ่มรวม */
function MergeBox({
  mine,
  candidates,
  busy,
  onMerge,
}: {
  mine: CutSide;
  candidates: DeliveryCandidate[];
  busy: boolean;
  onMerge: (deliveryId: string, raiFrom: RaiFrom) => void;
}) {
  const group = useId();
  const [pick, setPick] = useState(candidates[0]?.deliveryId ?? "");
  const [raiFrom, setRaiFrom] = useState<RaiFrom>(mine.totalRai !== null ? "activity" : "delivery");
  const chosen = candidates.find((c) => c.deliveryId === pick);
  if (!candidates.length)
    return (
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
        ไม่พบใบส่งมอบของแปลงเดียวกันในช่วง ±2 วัน ถ้าตัดแล้วยังไม่ได้ส่ง กด อนุมัติแยก ได้
      </p>
    );
  return (
    <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
      <div className="space-y-1.5">
        <p className="text-sm font-medium text-slate-700">พบใบส่งมอบที่อาจเป็นการตัดเดียวกัน</p>
        {candidates.map((c) => (
          <label key={c.deliveryId} className="flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="radio"
              name={`dn-${group}`}
              checked={pick === c.deliveryId}
              onChange={() => setPick(c.deliveryId)}
              className="mt-1"
            />
            <span>
              <strong>{c.label}</strong> · {d(c.side.date)} · ตรงกัน {c.overlap} แปลง
              {c.dayDiff ? ` · ห่าง ${c.dayDiff} วัน` : " · วันเดียวกัน"}
            </span>
          </label>
        ))}
      </div>
      {chosen && <Compare mine={mine} dn={chosen.side} raiFrom={raiFrom} />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="text-slate-600">ไร่ที่ตัด ใช้จาก:</span>
        <label className="flex items-center gap-1.5">
          <input type="radio" name={`rai-${group}`} checked={raiFrom === "activity"} onChange={() => setRaiFrom("activity")} />
          กิจกรรม (วาดบนแผนที่)
        </label>
        <label className="flex items-center gap-1.5">
          <input type="radio" name={`rai-${group}`} checked={raiFrom === "delivery"} onChange={() => setRaiFrom("delivery")} />
          ใบส่งมอบ
        </label>
      </div>
      <Button type="button" disabled={busy || !pick} onClick={() => onMerge(pick, raiFrom)}>
        <GitMerge className="size-4" aria-hidden /> รวมกับใบส่งมอบ
      </Button>
    </div>
  );
}

function Head({ title, plant, side, by }: { title: string; plant: string; side: CutSide; by: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <div>
        <p className="font-semibold text-slate-900">
          {d(side.date)} · {side.plots.map((p) => p.name).join(", ")} <span className="font-normal text-slate-500">{plant}</span>
        </p>
        <p className="text-xs text-slate-500">
          {title} · โดย {by} · {f(side.totalRai)} ไร่{side.photos ? ` · ${side.photos} รูป` : ""}
        </p>
      </div>
    </div>
  );
}

export function CutReviewView({ data, role, userId }: { data: CutReviewData; role: Role; userId: string }) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});
  const [showHistory, setShowHistory] = useState(false);
  const pm = role === "owner";

  function run(fn: () => Promise<{ ok: boolean; error?: string; left?: number }>, done: string) {
    setError(null);
    setInfo(null);
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error ?? "ทำรายการไม่สำเร็จ");
      else {
        setInfo(r.left ? `${done} · อีก ${r.left} แปลงไม่อยู่ในใบนี้ ยังรออนุมัติอยู่` : done);
        router.refresh();
      }
    });
  }

  if (!data.ready)
    return (
      <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
        ยังไม่ได้รัน SQL ของ step 55 (step55-cut-requests.sql) ใน Supabase
      </p>
    );

  const pending = pm ? data.pending : data.pending.filter((p) => p.creatorId === userId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <Scissors className="size-5 text-emerald-700" aria-hidden /> รออนุมัติการตัด
          </h1>
          <p className="text-sm text-slate-500">
            การตัดที่บันทึกจากหน้ากิจกรรม ยังไม่นับในพื้นที่ตัดและรายงาน จนกว่า Project manager จะรวมกับใบส่งมอบหรืออนุมัติ
          </p>
        </div>
        <Link href="/activities" className="text-sm font-medium text-emerald-700 underline">
          กลับหน้ากิจกรรม
        </Link>
      </div>

      <FormError message={error} />
      {info && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{info}</p>}

      <section className="space-y-3">
        <h2 className="font-semibold text-slate-800">
          รออนุมัติ <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs text-white">{pending.length}</span>
        </h2>
        {pending.length === 0 && <p className="text-sm text-slate-500">ไม่มีการตัดที่รออนุมัติ</p>}
        {pending.map((p) => (
          <article key={p.id} className="space-y-3 rounded-2xl border border-amber-200 bg-white p-4 shadow-sm">
            <Head title={p.taskName} plant={p.plantName} side={p.side} by={p.creatorName} />
            {pm ? (
              <>
                <MergeBox
                  mine={p.side}
                  candidates={p.candidates}
                  busy={busy}
                  onMerge={(dn, rf) => run(() => mergeCutRequest(p.id, dn, rf), "รวมกับใบส่งมอบแล้ว")}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={note[p.id] ?? ""}
                    onChange={(e) => setNote({ ...note, [p.id]: e.target.value })}
                    placeholder="หมายเหตุ (ถ้ามี)"
                    className={`${inputClass} max-w-xs`}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => run(() => approveCutRequest(p.id, note[p.id] ?? ""), "อนุมัติแยกแล้ว")}
                  >
                    <CircleCheck className="size-4" aria-hidden /> อนุมัติแยก (ตัดแล้วยังไม่ได้ส่ง)
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    disabled={busy}
                    onClick={() => run(() => rejectCutRequest(p.id, note[p.id] ?? ""), "ไม่อนุมัติแล้ว")}
                  >
                    <CircleX className="size-4" aria-hidden /> ไม่อนุมัติ
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">รอ Project manager อนุมัติ</span>
                {p.creatorId === userId && (
                  <Button type="button" variant="secondary" disabled={busy} onClick={() => run(() => deleteCutRequest(p.id), "ยกเลิกแล้ว")}>
                    <Trash2 className="size-4" aria-hidden /> ยกเลิกคำขอ
                  </Button>
                )}
              </div>
            )}
          </article>
        ))}
      </section>

      {pm && data.duplicates.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold text-slate-800">
            รายการเก็บเกี่ยวที่บันทึกเองไว้ก่อน อาจซ้ำกับใบส่งมอบ{" "}
            <span className="rounded-full bg-rose-500 px-2 py-0.5 text-xs text-white">{data.duplicates.length}</span>
          </h2>
          <p className="text-sm text-slate-500">กดรวมแล้ว รายการที่บันทึกเองจะถูกลบ เหลือรายการเดียวจากใบส่งมอบ (ไร่/วงพื้นที่/รูป ตามที่เลือก)</p>
          {data.duplicates.map((m) => (
            <article key={m.key} className="space-y-3 rounded-2xl border border-rose-200 bg-white p-4 shadow-sm">
              <Head title={m.taskName} plant={m.plantName} side={m.side} by={m.creatorName} />
              <MergeBox
                mine={m.side}
                candidates={m.candidates}
                busy={busy}
                onMerge={(dn, rf) =>
                  run(() => mergeManualHarvest({ groupId: m.groupId, legacyId: m.legacyId }, dn, rf), "รวมรายการซ้ำแล้ว")
                }
              />
            </article>
          ))}
        </section>
      )}

      {data.history.length > 0 && (
        <section className="space-y-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="flex items-center gap-1.5 text-sm font-medium text-slate-700"
          >
            <History className="size-4" aria-hidden /> ประวัติการอนุมัติ ({data.history.length}) {showHistory ? "▴" : "▾"}
          </button>
          {showHistory && (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm">
              {data.history.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS[h.status].cls}`}>{STATUS[h.status].label}</span>
                  <span>
                    {d(h.date)} · {h.plantName} · {f(h.totalRai)} ไร่ · บันทึกโดย {h.creatorName}
                  </span>
                  {h.dnLabel && (
                    <span className="text-slate-500">
                      → {h.dnLabel} (ไร่จาก{h.raiFrom === "activity" ? "กิจกรรม" : "ใบส่งมอบ"})
                    </span>
                  )}
                  <span className="text-slate-500">
                    โดย {h.reviewerName}
                    {h.reviewedAt
                      ? ` · ${new Date(h.reviewedAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
                      : ""}
                  </span>
                  {h.note && <span className="text-slate-500">“{h.note}”</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
