"use client";

/**
 * Step 52: under the daily report (screen only) — every item that makes up the report, with where it came from
 * and how to fix it: a task report (งานวันนี้ / รายงานผล / แผนรายวัน) can be deleted here,
 * an activity is edited or deleted on the activities page.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteTaskReport } from "@/app/(app)/tasks/report-actions";

export interface ManageItem {
  key: string;
  task: string;
  plots: string;
  status: string;
  source: "report" | "activity" | "delivery";
  reportIds: string[];
  activityGroupId: string | null;
  canDelete: boolean;
}

const SOURCE_LABEL: Record<ManageItem["source"], string> = {
  report: "จากรายงานผล (งานวันนี้ / ปฏิทินงาน / แผนรายวัน)",
  activity: "จากบันทึกกิจกรรม",
  delivery: "จากใบส่งมอบ",
};

export function ReportManage({ items, date }: { items: ManageItem[]; date: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (!items.length) return null;

  const remove = (it: ManageItem) => {
    if (!window.confirm(`ลบ "${it.task}${it.plots ? ` ${it.plots}` : ""}" ออกจากรายงานวันที่ ${date}?\n(ลบเฉพาะรายงานผล ไม่ลบกิจกรรมในบันทึกกิจกรรม)`)) return;
    setBusy(it.key);
    start(async () => {
      for (const id of it.reportIds) {
        const res = await deleteTaskReport(id);
        if (!res.ok) {
          setMsg({ ok: false, text: res.error });
          setBusy(null);
          return;
        }
      }
      setMsg({ ok: true, text: `ลบ "${it.task}" ออกจากรายงานแล้ว` });
      setBusy(null);
      router.refresh();
    });
  };

  return (
    <section className="mx-auto mt-4 w-full max-w-[210mm] rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm print:hidden">
      <h2 className="font-bold text-slate-800">รายการในรายงานนี้มาจากไหน · แก้ไข / ลบ</h2>
      <p className="mt-0.5 text-xs text-slate-500">
        ส่วนนี้ไม่พิมพ์ลง PDF · งานที่ &quot;เลื่อน&quot; หรือ &quot;ไม่ทำ&quot; ไม่มีในบันทึกกิจกรรม เพราะยังไม่ได้ทำ แต่ยังขึ้นในรายงานว่าเลื่อนไปวันไหน
      </p>
      {msg && <p className={`mt-2 rounded-lg px-3 py-1.5 text-xs ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{msg.text}</p>}
      <ul className="mt-2 divide-y divide-slate-100">
        {items.map((it) => (
          <li key={it.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <p className="font-medium text-slate-800">
                {it.task} {it.plots && <span className="text-slate-500">· {it.plots}</span>} <span className="text-xs text-slate-500">({it.status})</span>
              </p>
              <p className="text-[11px] text-slate-500">{SOURCE_LABEL[it.source]}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              {it.activityGroupId && it.source !== "delivery" && (
                <Link href={`/activities?edit=${it.activityGroupId}`} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50">
                  ดูในบันทึกกิจกรรม
                </Link>
              )}
              {it.source === "report" && it.canDelete && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => remove(it)}
                  className="rounded-lg border border-rose-300 px-2.5 py-1 text-xs text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  {busy === it.key ? "กำลังลบ…" : "ลบออกจากรายงาน"}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
