"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Mail, Send, Settings2 } from "lucide-react";
import { inputClass } from "@/components/ui/form";
import { saveDailyReportSettings, sendDailyReportNow, sendDailyReportTest } from "@/app/(app)/daily-report/actions";
import type { DailyReportSettings } from "@/lib/daily-ops-send";
import type { Role } from "@/lib/types";

/** kept here too (client bundle must not import the server-only send module) */
const ROLE_OPTIONS: { role: Role; label: string }[] = [
  { role: "owner", label: "Project manager" },
  { role: "executive", label: "ผู้บริหาร" },
  { role: "staff", label: "Plantation staff" },
  { role: "admin", label: "Admin (ฉบับไม่มีเงิน)" },
  { role: "accounting", label: "ฝ่ายบัญชี (ฉบับไม่มีเงิน)" },
];
const ROLE_LABEL = Object.fromEntries(ROLE_OPTIONS.map((r) => [r.role, r.label.replace(/ \(.*\)/, "")])) as Record<Role, string>;
const MONEY_ROLES: Role[] = ["owner", "executive", "staff"];

interface Props {
  date: string;
  today: string;
  withMoney: boolean;
  subject: string;
  html: string;
  empty: boolean;
  ready: boolean;
  settings: DailyReportSettings;
  people: { id: string; name: string; role: Role; email: string }[];
  log: { date: string; sentAt: string | null; sent: number; failed: number; note: string }[];
  canManage: boolean;
  /** step 62b: what the 07:00 automatic send needs on the server */
  health?: { cronSecret: boolean; serviceKey: boolean; resend: boolean };
}

export function DailyReportView(p: Props) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const go = (date: string, money: boolean) => router.push(`/daily-report?date=${date}${money ? "" : "&money=0"}`);
  const run = (fn: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg({ ok: r.ok, text: r.ok ? r.message : r.error });
      if (r.ok) router.refresh();
    });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <Mail className="size-5 text-emerald-700" aria-hidden /> อีเมลรายงานประจำวัน
        </h1>
        <p className="text-sm text-slate-600">
          ส่งอัตโนมัติทุกวัน 07:00 น. (รายงานของเมื่อวาน) {p.settings.enabled ? "" : "(ปิดอยู่)"} · แนบ PDF 2 ไฟล์: รายงานกิจกรรมประจำวัน + ภาพรวมผู้บริหาร YTD ทุก Plant (ฉบับไม่มีเงินแนบเฉพาะรายงานกิจกรรม)
        </p>
      </div>

      {!p.ready && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          ยังไม่ได้รัน SQL ของ step 46 (step46-daily-ops-report.sql) ใน Supabase · ดูตัวอย่างได้ แต่ยังส่งอัตโนมัติไม่ได้
        </p>
      )}

      <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <label className="text-sm">
          <span className="block text-xs text-slate-500">วันที่</span>
          <input type="date" className={inputClass} value={p.date} max={p.today} onChange={(e) => e.target.value && go(e.target.value, p.withMoney)} />
        </label>
        <div className="text-sm">
          <span className="block text-xs text-slate-500">ฉบับ</span>
          <div className="flex overflow-hidden rounded-lg border border-slate-300">
            {[true, false].map((m) => (
              <button
                key={String(m)}
                type="button"
                onClick={() => go(p.date, m)}
                className={clsx("px-3 py-2.5 text-sm", p.withMoney === m ? "bg-emerald-700 font-semibold text-white" : "bg-white text-slate-700")}
              >
                {m ? "มีตัวเลขเงิน" : "ไม่มีเงิน (Admin)"}
              </button>
            ))}
          </div>
        </div>
        {p.canManage && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending || !p.ready}
              onClick={() => run(() => sendDailyReportTest(p.date))}
              className="rounded-lg border border-emerald-300 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
            >
              ส่งทดสอบถึงฉัน
            </button>
            <button
              type="button"
              disabled={pending || !p.ready}
              onClick={() => {
                if (window.confirm(`ส่งรายงานวันที่ ${p.date} ให้ผู้รับทุกคนตอนนี้?`)) run(() => sendDailyReportNow(p.date));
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
          {p.empty && <span className="ml-2 text-amber-700">· วันนี้ยังไม่มีงาน/การขาย/ค่าใช้จ่าย {p.settings.skipEmpty ? "(ระบบจะไม่ส่ง)" : ""}</span>}
        </p>
        <iframe
          title="ตัวอย่างอีเมล"
          srcDoc={p.html.replace("<head>", '<head><base target="_blank">')}
          className="h-[1400px] w-full rounded-xl border border-slate-200 bg-slate-100"
        />
      </section>

      <Recipients {...p} />

      {p.health && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
          <h2 className="mb-2 font-semibold text-slate-800">ตรวจระบบส่งอัตโนมัติ 07:00</h2>
          <ul className="space-y-1 text-slate-700">
            {[
              { ok: p.settings.enabled, label: "เปิด \"ส่งอัตโนมัติทุกวัน 07:00 น.\" ในหน้าตั้งค่า" },
              { ok: p.health.cronSecret, label: "มีค่า CRON_SECRET ใน Vercel (ถ้าไม่มี Vercel จะเรียกไม่ผ่าน)" },
              { ok: p.health.serviceKey, label: "มีค่า SUPABASE_SERVICE_ROLE_KEY ใน Vercel" },
              { ok: p.health.resend, label: "มีค่า RESEND_API_KEY ใน Vercel (ใช้ส่งอีเมล)" },
            ].map((x) => (
              <li key={x.label} className={x.ok ? "" : "font-semibold text-red-700"}>
                {x.ok ? "✅" : "❌"} {x.label}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">ถ้าครบทุกข้อแต่เช้าไม่มีเมล ดูบรรทัดของเมื่อวานในส่วนประวัติการส่งด้านล่าง ระบบจะเขียนไว้ว่าติดอะไร</p>
        </section>
      )}

      {p.log.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="mb-2 text-sm font-semibold text-slate-800">ประวัติการส่ง</h2>
          <ul className="space-y-1 text-sm text-slate-600">
            {p.log.map((l) => (
              <li key={l.date}>
                {l.date} · {l.sentAt ? `ส่งแล้ว ${l.sent} คน เวลา ${new Date(l.sentAt).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" })} น.` : "ยังไม่ได้ส่ง"}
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
  const togglePerson = (id: string) =>
    setS({ ...s, excludeUserIds: s.excludeUserIds.includes(id) ? s.excludeUserIds.filter((x) => x !== id) : [...s.excludeUserIds, id] });

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex items-center gap-2 text-sm font-semibold text-slate-800">
        <Settings2 className="size-4" aria-hidden /> ผู้รับและการตั้งค่า {can ? "(แก้ได้)" : ""}
      </button>
      {!open ? (
        <ul className="mt-2 space-y-1 text-sm text-slate-600">
          <li>📅 ทุกวัน 07:00 น. ส่งรายงานของเมื่อวาน {s.skipEmpty ? "· วันที่ไม่มีงาน/ขาย/ค่าใช้จ่าย ไม่ส่ง" : "· ส่งทุกวันแม้ไม่มีงาน"}</li>
          <li>👥 ผู้รับ: {s.includeRoles.map((r) => ROLE_LABEL[r]).join(", ") || "—"}{s.extraEmails ? ` + ${s.extraEmails}` : ""}</li>
          <li>💰 เห็นตัวเลขเงิน: PM, ผู้บริหาร, staff{s.extraWithMoney ? " และอีเมลเพิ่มเติม" : ""} · Admin/ฝ่ายบัญชี{s.extraEmails && !s.extraWithMoney ? "/อีเมลเพิ่มเติม" : ""} ได้ฉบับไม่มีเงิน</li>
        </ul>
      ) : (
        <form
          className="mt-3 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await saveDailyReportSettings(s);
              setMsg({ ok: r.ok, text: r.ok ? r.message : r.error });
              if (r.ok) router.refresh();
            });
          }}
        >
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={!can} checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> ส่งอัตโนมัติ 07:00 น.
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={!can} checked={s.skipEmpty} onChange={(e) => setS({ ...s, skipEmpty: e.target.checked })} /> ไม่ส่งวันที่ไม่มีอะไรเลย
            </label>
          </div>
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
          {p.people.length > 0 && (
            <div>
              <p className="mb-1 text-xs text-slate-500">รายชื่อ (เอาเครื่องหมายออก = ไม่ส่งให้คนนี้)</p>
              <ul className="grid gap-1 text-sm sm:grid-cols-2">
                {p.people.map((x) => {
                  const roleOn = s.includeRoles.includes(x.role);
                  return (
                    <li key={x.id} className={clsx(!roleOn && "opacity-50")}>
                      <label className="flex items-center gap-2">
                        <input type="checkbox" disabled={!can || !roleOn} checked={roleOn && !s.excludeUserIds.includes(x.id)} onChange={() => togglePerson(x.id)} />
                        <span>
                          {x.name || x.email} <span className="text-xs text-slate-500">· {ROLE_LABEL[x.role]} · {MONEY_ROLES.includes(x.role) ? "💰 มีเงิน" : "ไม่มีเงิน"}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <label className="block text-sm">
            <span className="block text-xs text-slate-500">อีเมลผู้รับเพิ่มเติม (คนนอกระบบ) คั่นด้วย ,</span>
            <input type="text" disabled={!can} className={inputClass} value={s.extraEmails} onChange={(e) => setS({ ...s, extraEmails: e.target.value })} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" disabled={!can} checked={s.extraWithMoney} onChange={(e) => setS({ ...s, extraWithMoney: e.target.checked })} /> อีเมลเพิ่มเติมเห็นตัวเลขเงินด้วย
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
