"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Card } from "@/components/ui/card";
import { inputClass } from "@/components/ui/form";
import { saveDailyReportNow, saveDailyReportSettings, sendDailyReportTest } from "@/app/(app)/daily-report/actions";
import type { DailyReportSettings } from "@/lib/daily-ops-send";
import type { Role } from "@/lib/types";

const ROLE_OPTIONS: { role: Role; label: string }[] = [
  { role: "owner", label: "Project manager" },
  { role: "executive", label: "ผู้บริหาร" },
  { role: "staff", label: "Plantation staff" },
  { role: "admin", label: "Admin (ไม่มีเงิน)" },
  { role: "accounting", label: "ฝ่ายบัญชี (ไม่มีเงิน)" },
];

/**
 * Step 49b: the daily report email has its OWN recipients (separate from the sales / PO email above)
 * and goes out automatically every day at 07:00 with yesterday's report.
 */
export function DailyReportEmailSettings({
  ready,
  initial,
  canEdit,
  yesterday,
  today,
  lastSend,
}: {
  ready: boolean;
  initial: DailyReportSettings;
  canEdit: boolean;
  yesterday: string;
  today: string;
  lastSend: { date: string; sentAt: string | null; sent: number; failed: string[]; note: string } | null;
}) {
  const [sendDate, setSendDate] = useState(today);
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const can = canEdit && ready;
  const run = (fn: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg({ ok: r.ok, text: r.ok ? r.message : r.error });
      if (r.ok) router.refresh();
    });

  return (
    <Card
      title="อีเมลรายงานประจำวัน (แยกจากอีเมลยอดขาย)"
      description="ส่งอัตโนมัติทุกวัน 07:00 น. เป็นรายงานของเมื่อวาน พร้อมแนบ PDF รายงานกิจกรรม + ภาพรวม YTD"
      action={
        <Link href="/daily-report" className="text-sm font-medium text-emerald-700 underline">
          ดูตัวอย่างอีเมล
        </Link>
      }
    >
      {!ready ? (
        <p className="text-sm text-amber-700">ยังไม่ได้รัน SQL ของ step 46 (step46-daily-ops-report.sql) ใน Supabase</p>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => saveDailyReportSettings(s));
          }}
        >
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" disabled={!can} checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} />
            ส่งอัตโนมัติทุกวัน 07:00 น. {s.enabled ? <span className="text-emerald-700">(เปิดอยู่)</span> : <span className="text-red-700">(ปิดอยู่)</span>}
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">อีเมลผู้รับรายงานประจำวัน (คั่นด้วย ,)</span>
            <textarea
              rows={2}
              disabled={!can}
              className={inputClass}
              value={s.extraEmails}
              onChange={(e) => setS({ ...s, extraEmails: e.target.value })}
              placeholder="เช่น boss@company.com, manager@company.com"
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" disabled={!can} checked={s.extraWithMoney} onChange={(e) => setS({ ...s, extraWithMoney: e.target.checked })} /> อีเมลในช่องนี้เห็นตัวเลขเงิน (รายได้ / ค่าใช้จ่าย) และได้ไฟล์ภาพรวม YTD
          </label>
          <div>
            <p className="mb-1 text-sm font-medium text-slate-700">ส่งให้ผู้ใช้ในระบบด้วย (ตามบทบาท)</p>
            <div className="flex flex-wrap gap-3 text-sm">
              {ROLE_OPTIONS.map((r) => (
                <label key={r.role} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    disabled={!can}
                    checked={s.includeRoles.includes(r.role)}
                    onChange={() =>
                      setS({ ...s, includeRoles: s.includeRoles.includes(r.role) ? s.includeRoles.filter((x) => x !== r.role) : [...s.includeRoles, r.role] })
                    }
                  />
                  {r.label}
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-500">เอาเครื่องหมายออกทั้งหมด = ส่งเฉพาะอีเมลที่กรอกด้านบน · เลือกรายคนได้ในหน้า “ดูตัวอย่างอีเมล”</p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" disabled={!can} checked={s.skipEmpty} onChange={(e) => setS({ ...s, skipEmpty: e.target.checked })} /> ไม่ส่งวันที่ไม่มีงาน การขาย หรือค่าใช้จ่ายเลย
          </label>
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={pending} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
                {pending ? "กำลังทำ…" : "บันทึก"}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => sendDailyReportTest(yesterday))}
                className="rounded-lg border border-emerald-300 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
              >
                ส่งทดสอบถึงฉัน (รายงานเมื่อวาน)
              </button>
            </div>
          )}
          {canEdit && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
              <p className="text-sm font-semibold text-emerald-900">ส่งให้ผู้รับทั้งหมดตอนนี้ (ไม่ต้องรอ 07:00)</p>
              <p className="mb-2 text-xs text-slate-600">ระบบจะบันทึกการตั้งค่าด้านบนก่อน แล้วส่งรายงานของวันที่เลือกให้ทุกคนในรายชื่อทันที</p>
              <div className="flex flex-wrap items-center gap-2">
                <input type="date" className={clsx(inputClass, "w-auto py-2")} max={today} value={sendDate} onChange={(e) => setSendDate(e.target.value)} />
                <button
                  type="button"
                  disabled={pending || !sendDate}
                  onClick={() => {
                    if (window.confirm(`ส่งรายงานวันที่ ${sendDate} ให้ผู้รับทั้งหมดตอนนี้?`)) run(() => saveDailyReportNow(s, sendDate));
                  }}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {pending ? "กำลังส่ง… (สักครู่)" : "บันทึก + ส่งให้ทุกคนตอนนี้"}
                </button>
              </div>
            </div>
          )}
          {lastSend && (
            <p className="text-xs text-slate-600">
              ส่งล่าสุด: รายงานวันที่ {lastSend.date} ·{" "}
              {lastSend.sentAt
                ? `ส่งถึง ${lastSend.sent} คน เวลา ${new Date(lastSend.sentAt).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Bangkok" })}`
                : "ยังส่งไม่สำเร็จ"}
              {lastSend.failed.length ? <span className="text-red-700"> · ไม่สำเร็จ: {lastSend.failed.join(" · ")}</span> : null}
              {lastSend.note ? ` · ${lastSend.note}` : ""}
            </p>
          )}
          {msg && <p className={clsx("text-sm", msg.ok ? "text-emerald-700" : "text-red-700")}>{msg.text}</p>}
        </form>
      )}
    </Card>
  );
}
