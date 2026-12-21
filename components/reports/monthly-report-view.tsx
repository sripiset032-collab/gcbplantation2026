"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { CalendarRange, Download, Printer, Send, Settings2 } from "lucide-react";
import { inputClass } from "@/components/ui/form";
import { saveMonthlySettings, sendMonthlyNow, sendMonthlyTest } from "@/app/(app)/monthly-report/actions";
import type { MonthlySettings } from "@/lib/monthly-summary-send";
import type { Role } from "@/lib/types";

const ROLE_OPTIONS: { role: Role; label: string }[] = [
  { role: "owner", label: "Project manager" },
  { role: "accounting", label: "ฝ่ายบัญชี" },
  { role: "executive", label: "ผู้บริหาร" },
  { role: "staff", label: "Plantation staff" },
];
const ROLE_LABEL = Object.fromEntries(ROLE_OPTIONS.map((r) => [r.role, r.label])) as Record<string, string>;

interface Props {
  month: string;
  thisMonth: string;
  subject: string;
  html: string;
  printHtml: string;
  salesCsv: string;
  expensesCsv: string;
  empty: boolean;
  ready: boolean;
  settings: MonthlySettings;
  recipients: string[];
  log: { month: string; sentAt: string | null; sent: number; failed: number; note: string }[];
  canManage: boolean;
}

const download = (name: string, text: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export function MonthlyReportView(p: Props) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg({ ok: r.ok, text: r.ok ? r.message : r.error });
      if (r.ok) router.refresh();
    });
  const print = () => {
    const w = window.open(URL.createObjectURL(new Blob([p.printHtml.replace("</body>", "<script>window.onload=()=>setTimeout(()=>print(),400)</script></body>")], { type: "text/html" })), "_blank");
    if (!w) setMsg({ ok: false, text: "เบราว์เซอร์บล็อกหน้าต่างใหม่ กรุณาอนุญาต pop-up" });
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <CalendarRange className="size-5 text-emerald-700" aria-hidden /> สรุปรายได้–ค่าใช้จ่ายรายเดือน (แยก Plant)
        </h1>
        <p className="text-sm text-slate-600">
          ส่งอีเมลอัตโนมัติทุกวันที่ 1 ของเดือน 08:00 น. (สรุปของเดือนที่แล้ว) {p.settings.enabled ? "" : "(ปิดอยู่)"} · แนบ PDF + รายการขาย CSV + รายการค่าใช้จ่าย CSV
        </p>
      </div>

      {!p.ready && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          ยังไม่ได้รัน SQL ของ step 56 (step56-monthly-summary.sql) ใน Supabase · ระบบยังส่งอัตโนมัติได้ (ให้ Project manager + ฝ่ายบัญชี) แต่ยังแก้ผู้รับและดูประวัติการส่งไม่ได้
        </p>
      )}

      <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <label className="text-sm">
          <span className="block text-xs text-slate-500">เดือน</span>
          <input type="month" className={inputClass} value={p.month} max={p.thisMonth} onChange={(e) => e.target.value && router.push(`/monthly-report?month=${e.target.value}`)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={print} className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <Printer className="size-4" aria-hidden /> พิมพ์ / PDF
          </button>
          <button type="button" onClick={() => download(`GCB_Sales_${p.month}.csv`, p.salesCsv)} className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <Download className="size-4" aria-hidden /> รายการขาย (Excel)
          </button>
          <button type="button" onClick={() => download(`GCB_Expenses_${p.month}.csv`, p.expensesCsv)} className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <Download className="size-4" aria-hidden /> รายการค่าใช้จ่าย (Excel)
          </button>
        </div>
        {p.canManage && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => sendMonthlyTest(p.month))}
              className="rounded-lg border border-emerald-300 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
            >
              ส่งทดสอบถึงฉัน
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (window.confirm(`ส่งสรุปเดือน ${p.month} ให้ผู้รับทุกคนตอนนี้?`)) run(() => sendMonthlyNow(p.month));
              }}
              className="flex items-center gap-1 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Send className="size-4" aria-hidden /> ส่งให้ทุกคนตอนนี้
            </button>
          </div>
        )}
        {pending && <span className="text-sm text-slate-500">กำลังส่ง… (ใช้เวลาสักครู่)</span>}
        {msg && <p className={clsx("w-full text-sm", msg.ok ? "text-emerald-700" : "text-red-700")}>{msg.text}</p>}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-3">
        <p className="mb-2 text-sm text-slate-600">
          หัวข้ออีเมล: <b className="text-slate-900">{p.subject}</b>
          {p.empty && <span className="ml-2 text-amber-700">· เดือนนี้ยังไม่มีการขายหรือค่าใช้จ่าย</span>}
        </p>
        <iframe title="ตัวอย่างอีเมล" srcDoc={p.html.replace("<head>", '<head><base target="_blank">')} className="h-[1500px] w-full rounded-xl border border-slate-200 bg-slate-100" />
      </section>

      <Recipients {...p} />

      {p.log.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="mb-2 text-sm font-semibold text-slate-800">ประวัติการส่ง</h2>
          <ul className="space-y-1 text-sm text-slate-600">
            {p.log.map((l) => (
              <li key={l.month}>
                {l.month} · {l.sentAt ? `ส่งแล้ว ${l.sent} คน ${new Date(l.sentAt).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Bangkok" })}` : "ยังไม่ได้ส่ง"}
                {l.failed ? <span className="text-red-700"> · ไม่สำเร็จ {l.failed}</span> : null} · {l.note}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Recipients(p: Props) {
  const router = useRouter();
  const [s, setS] = useState(p.settings);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const can = p.canManage && p.ready;
  const toggleRole = (r: Role) => setS({ ...s, includeRoles: s.includeRoles.includes(r) ? s.includeRoles.filter((x) => x !== r) : [...s.includeRoles, r] });

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex items-center gap-2 text-sm font-semibold text-slate-800">
        <Settings2 className="size-4" aria-hidden /> ผู้รับและการตั้งค่า {can ? "(แก้ได้)" : ""}
      </button>
      {!open ? (
        <ul className="mt-2 space-y-1 text-sm text-slate-600">
          <li>📅 ทุกวันที่ 1 เวลา 08:00 น. ส่งสรุปของเดือนที่แล้ว {s.enabled ? "" : "(ปิดอยู่)"}</li>
          <li>👥 ผู้รับ: {s.includeRoles.map((r) => ROLE_LABEL[r] ?? r).join(", ") || "—"}{s.extraEmails ? ` + ${s.extraEmails}` : ""}</li>
          {p.recipients.length > 0 && <li className="text-xs text-slate-500">ตอนนี้จะส่งถึง: {p.recipients.join(", ")}</li>}
        </ul>
      ) : (
        <form
          className="mt-3 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await saveMonthlySettings(s);
              setMsg({ ok: r.ok, text: r.ok ? r.message : r.error });
              if (r.ok) router.refresh();
            });
          }}
        >
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" disabled={!can} checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> ส่งอัตโนมัติทุกวันที่ 1
          </label>
          <div>
            <p className="mb-1 text-xs text-slate-500">บทบาทที่ได้รับ</p>
            <div className="flex flex-wrap gap-3 text-sm">
              {ROLE_OPTIONS.map((r) => (
                <label key={r.role} className="flex items-center gap-2">
                  <input type="checkbox" disabled={!can} checked={s.includeRoles.includes(r.role)} onChange={() => toggleRole(r.role)} /> {r.label}
                </label>
              ))}
            </div>
          </div>
          <label className="block text-sm">
            <span className="block text-xs text-slate-500">อีเมลผู้รับเพิ่มเติม (เช่น สำนักงานบัญชีภายนอก) คั่นด้วย ,</span>
            <input type="text" disabled={!can} className={inputClass} value={s.extraEmails} onChange={(e) => setS({ ...s, extraEmails: e.target.value })} />
          </label>
          {can && (
            <button type="submit" disabled={pending} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
              {pending ? "กำลังบันทึก…" : "บันทึกการตั้งค่า"}
            </button>
          )}
          {msg && <p className={clsx("text-sm", msg.ok ? "text-emerald-700" : "text-red-700")}>{msg.text}</p>}
        </form>
      )}
    </section>
  );
}
