"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Card } from "@/components/ui/card";
import { saveMonthlySettings, sendMonthlyTest } from "@/app/(app)/monthly-report/actions";
import type { MonthlySettings } from "@/lib/monthly-summary-send";
import type { Role } from "@/lib/types";

const ROLE_OPTIONS: { role: Role; label: string }[] = [
  { role: "owner", label: "Project manager" },
  { role: "accounting", label: "ฝ่ายบัญชี" },
  { role: "executive", label: "ผู้บริหาร" },
  { role: "staff", label: "Plantation staff" },
];

/**
 * Step 56b: the monthly revenue / cost summary has its OWN recipients (separate from the sales / PO email
 * and the daily report) and goes out automatically on the 1st of each month at 08:00.
 */
export function MonthlySummaryEmailSettings({ ready, initial, canEdit, lastMonth }: { ready: boolean; initial: MonthlySettings; canEdit: boolean; lastMonth: string }) {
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
  const toggleRole = (r: Role) => setS({ ...s, includeRoles: s.includeRoles.includes(r) ? s.includeRoles.filter((x) => x !== r) : [...s.includeRoles, r] });

  return (
    <Card
      title="อีเมลสรุปรายได้–ค่าใช้จ่ายรายเดือน (แยกจากอีเมลยอดขาย)"
      description="ส่งอัตโนมัติทุกวันที่ 1 ของเดือน 08:00 น. สรุปของเดือนที่แล้ว แยก Plant แนบ PDF + รายการขาย/ค่าใช้จ่าย (Excel) ให้ฝ่ายบัญชีปิดยอด"
      action={
        <Link href="/monthly-report" className="text-sm font-medium text-emerald-700 underline">
          ดูตัวอย่างอีเมล
        </Link>
      }
    >
      {!ready ? (
        <p className="text-sm text-amber-700">ยังไม่ได้รัน SQL ของ step 56 (step56-monthly-summary.sql) ใน Supabase · ตอนนี้ระบบส่งให้ Project manager + ฝ่ายบัญชี</p>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => saveMonthlySettings(s));
          }}
        >
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" disabled={!can} checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} />
            ส่งอัตโนมัติทุกวันที่ 1 เวลา 08:00 น. {s.enabled ? <span className="text-emerald-700">(เปิดอยู่)</span> : <span className="text-red-700">(ปิดอยู่)</span>}
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">อีเมลผู้รับสรุปรายเดือน (คั่นด้วย ,) เช่น อีเมลฝ่ายบัญชี / สำนักงานบัญชี</span>
            <textarea
              rows={2}
              disabled={!can}
              value={s.extraEmails}
              onChange={(e) => setS({ ...s, extraEmails: e.target.value })}
              placeholder="account@example.com, office@example.com"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-50"
            />
          </label>
          <div>
            <p className="mb-1 text-sm font-medium text-slate-700">ส่งให้ผู้ใช้ในระบบตามบทบาทด้วย</p>
            <div className="flex flex-wrap gap-4 text-sm">
              {ROLE_OPTIONS.map((r) => (
                <label key={r.role} className="flex items-center gap-2">
                  <input type="checkbox" disabled={!can} checked={s.includeRoles.includes(r.role)} onChange={() => toggleRole(r.role)} /> {r.label}
                </label>
              ))}
            </div>
          </div>
          {can && (
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={pending} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
                {pending ? "กำลังทำงาน…" : "บันทึก"}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => sendMonthlyTest(lastMonth))}
                className="rounded-lg border border-emerald-300 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
              >
                ส่งทดสอบถึงฉัน (เดือน {lastMonth})
              </button>
            </div>
          )}
          {msg && <p className={clsx("text-sm", msg.ok ? "text-emerald-700" : "text-red-700")}>{msg.text}</p>}
        </form>
      )}
    </Card>
  );
}
