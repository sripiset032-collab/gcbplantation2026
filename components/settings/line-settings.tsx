"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, CircleAlert, CircleCheck, Copy, Link2Off, MessageCircle, RefreshCw, Send } from "lucide-react";
import { createLineLinkCode, sendLineTest, sendTaskDigestNow, setLineNotify, setTaskReminders, unlinkLineGroup } from "@/app/(app)/settings/line-actions";
import { Card } from "@/components/ui/card";
import { Button, FormError } from "@/components/ui/form";

export interface LineSettingsProps {
  canLink: boolean;
  canTest: boolean;
  hasToken: boolean;
  hasSecret: boolean;
  ready: boolean;
  groupName: string | null;
  linked: boolean;
  linkedAt: string | null;
  webhookUrl: string;
  webhookIsHttps: boolean;
  /** null = SQL not run yet */
  taskReminders: boolean | null;
  notifySales: boolean | null;
  notifyReports: boolean | null;
  hasCronSecret: boolean;
}

const dateTime = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });

function Check({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? (
        <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
      ) : (
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden />
      )}
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-800">{label}</p>
        <p className="break-all text-xs text-slate-500">{detail}</p>
      </div>
    </li>
  );
}

export function LineSettings(p: LineSettingsProps) {
  const router = useRouter();
  const [codeState, setCode] = useState<{ code: string; expiresAt: string; createdAt: string } | null>(null);
  // Hide the code once the group was linked after it was made
  const code = codeState && !(p.linkedAt && p.linkedAt > codeState.createdAt) ? codeState : null;
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const configured = p.hasToken && p.hasSecret && p.ready;

  function act(fn: () => Promise<void>) {
    setError(null);
    setNotice(null);
    start(fn);
  }

  const makeCode = () =>
    act(async () => {
      const r = await createLineLinkCode();
      if (!r.ok) return setError(r.error);
      setCode({ code: r.code, expiresAt: r.expiresAt, createdAt: new Date().toISOString() });
    });

  const test = () =>
    act(async () => {
      const r = await sendLineTest();
      if (!r.ok) return setError(r.error);
      setNotice("ส่งข้อความทดสอบเข้ากลุ่ม LINE แล้ว ลองเปิดดูในกลุ่มได้เลย");
    });

  const unlink = () =>
    act(async () => {
      const r = await unlinkLineGroup();
      if (!r.ok) return setError(r.error);
      setNotice("ยกเลิกการเชื่อมกลุ่มแล้ว จะไม่แจ้งเตือนทาง LINE จนกว่าจะเชื่อมกลุ่มใหม่");
      router.refresh();
    });

  const toggleReminders = (on: boolean) =>
    act(async () => {
      const r = await setTaskReminders(on);
      if (!r.ok) return setError(r.error);
      setNotice(on ? "เปิดแผนงานตอนเช้าแล้ว ระบบจะส่งทุกเช้าประมาณ 7 โมง" : "ปิดแผนงานตอนเช้าแล้ว");
      router.refresh();
    });

  const toggleNotify = (kind: "sales" | "reports", on: boolean) =>
    act(async () => {
      const r = await setLineNotify(kind, on);
      if (!r.ok) return setError(r.error);
      setNotice(on ? "เปิดแล้ว" : "ปิดแล้ว");
      router.refresh();
    });

  const sendDigest = () =>
    act(async () => {
      const r = await sendTaskDigestNow();
      if (!r.ok) return setError(r.error);
      setNotice("ส่งแผนงานวันนี้เข้ากลุ่ม LINE แล้ว");
    });

  async function copyWebhook() {
    try {
      await navigator.clipboard.writeText(p.webhookUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the URL is visible to copy by hand */
    }
  }

  return (
    <Card
      title={
        <span className="inline-flex items-center gap-2">
          <MessageCircle className="size-5 text-[#06c755]" aria-hidden /> แจ้งเตือนเข้ากลุ่ม LINE
        </span>
      }
      description="ส่งแผนงานรายวันเข้ากลุ่ม LINE ที่เชื่อมไว้: ใครทำอะไร แปลงไหน เป้าเท่าไร"
    >
      <div className="space-y-5">
        <ul className="grid gap-3 sm:grid-cols-2">
          <Check ok={p.hasToken} label="LINE_CHANNEL_ACCESS_TOKEN" detail={p.hasToken ? "ตั้งค่าแล้ว" : "ยังไม่ได้ตั้งใน Vercel"} />
          <Check ok={p.hasSecret} label="LINE_CHANNEL_SECRET" detail={p.hasSecret ? "ตั้งค่าแล้ว" : "ยังไม่ได้ตั้งใน Vercel"} />
          <Check ok={p.ready} label="ฐานข้อมูล (SQL ขั้นที่ 61)" detail={p.ready ? "พร้อมแล้ว" : "ยังไม่ได้รัน step61-line-day-plan.sql"} />
          <Check
            ok={p.linked}
            label="กลุ่ม LINE"
            detail={
              p.linked
                ? `${p.groupName ? `"${p.groupName}"` : "เชื่อมแล้ว"}${p.linkedAt ? ` · ${dateTime.format(new Date(p.linkedAt))}` : ""}`
                : "ยังไม่ได้เชื่อม"
            }
          />
        </ul>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs font-medium text-slate-600">Webhook URL (ใส่ใน LINE Developers → Messaging API → Webhook settings)</p>
          <div className="mt-1.5 flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all text-sm text-slate-900">{p.webhookUrl}</code>
            <button
              type="button"
              onClick={copyWebhook}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Copy className="size-3.5" aria-hidden /> {copied ? "คัดลอกแล้ว" : "คัดลอก"}
            </button>
          </div>
          {!p.webhookIsHttps && (
            <p className="mt-1.5 text-xs text-amber-700">LINE รับเฉพาะลิงก์ https ให้เปิดหน้านี้จากเว็บจริง (เช่น https://gcbplantation.com)</p>
          )}
        </div>

        {code && (
          <div role="status" className="rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50 p-4 text-center">
            <p className="text-sm text-emerald-800">พิมพ์ข้อความนี้ในกลุ่ม LINE ที่ต้องการให้แจ้งเตือน</p>
            <p className="my-2 select-all text-3xl font-bold tracking-widest text-emerald-900">GCB {code.code}</p>
            <p className="text-xs text-emerald-700">
              ใช้ได้ถึง {dateTime.format(new Date(code.expiresAt))} · บอทจะตอบในกลุ่มว่าเชื่อมแล้ว จากนั้นกด &quot;ตรวจสอบสถานะ&quot;
            </p>
          </div>
        )}

        <FormError message={error} />
        {notice && (
          <p role="status" className="flex items-center gap-1.5 text-sm text-emerald-700">
            <CircleCheck className="size-4" aria-hidden /> {notice}
          </p>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {p.canLink && configured && (
            <Button type="button" variant={p.linked ? "secondary" : "primary"} pending={pending && !notice} onClick={makeCode}>
              {p.linked ? "เปลี่ยนกลุ่ม (สร้างรหัสใหม่)" : "สร้างรหัสเชื่อมกลุ่ม"}
            </Button>
          )}
          {code && (
            <Button type="button" variant="secondary" onClick={() => router.refresh()}>
              <RefreshCw className="size-4" aria-hidden /> ตรวจสอบสถานะ
            </Button>
          )}
          {p.canTest && p.linked && p.hasToken && (
            <Button type="button" variant={p.linked && !code ? "primary" : "secondary"} disabled={pending} onClick={test}>
              <Send className="size-4" aria-hidden /> ส่งข้อความทดสอบเข้ากลุ่ม
            </Button>
          )}
          {p.canLink && p.linked && (
            <Button type="button" variant="ghost" disabled={pending} onClick={unlink}>
              <Link2Off className="size-4" aria-hidden /> ยกเลิกการเชื่อม
            </Button>
          )}
        </div>
        {!p.canLink && !p.linked && <p className="text-xs text-slate-500">ให้ Project manager เป็นผู้เชื่อมกลุ่ม LINE</p>}

        <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <CalendarCheck className="size-4 text-emerald-700" aria-hidden /> แผนงานวันนี้ ทุกเช้า
              </p>
              <p className="mt-0.5 text-xs text-slate-600">
                ประมาณ 7 โมง ส่งงานจากหน้าแผนรายวันและงานในปฏิทินที่มอบหมายแล้ว ถ้าวันนั้นยังไม่ได้วางแผนจะส่งงานที่ถึงกำหนดแทน และถ้าไม่มีงานเลยจะไม่ส่ง
              </p>
            </div>
            {p.taskReminders !== null && (
              <label className={`inline-flex shrink-0 items-center gap-2 text-sm font-medium ${p.canLink ? "cursor-pointer" : "opacity-60"}`}>
                <input
                  type="checkbox"
                  role="switch"
                  className="peer sr-only"
                  checked={p.taskReminders}
                  disabled={!p.canLink || pending}
                  onChange={(e) => toggleReminders(e.target.checked)}
                />
                <span className="relative h-6 w-11 rounded-full bg-slate-300 transition after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:bg-emerald-600 peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-emerald-700" />
                {p.taskReminders ? "เปิดอยู่" : "ปิดอยู่"}
              </label>
            )}
          </div>
          {p.taskReminders === null ? (
            <p className="text-xs text-amber-700">ยังไม่ได้รัน SQL ขั้นที่ 61 (step61-line-day-plan.sql)</p>
          ) : (
            <>
              {!p.hasCronSecret && (
                <p className="flex items-start gap-1.5 text-xs text-amber-700">
                  <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                  ยังไม่ได้ตั้ง CRON_SECRET ใน Vercel จึงยังไม่ส่งอัตโนมัติตอนเช้า (กดส่งเองด้านล่างได้)
                </p>
              )}
              {p.canTest && p.linked && p.hasToken && (
                <Button type="button" variant="secondary" disabled={pending} onClick={sendDigest}>
                  <Send className="size-4" aria-hidden /> ส่งแผนงานวันนี้เข้ากลุ่มตอนนี้
                </Button>
              )}
            </>
          )}
        </div>

        {p.notifySales !== null && (
          <fieldset className="space-y-2 rounded-xl border border-slate-200 p-4" disabled={!p.canLink || pending}>
            <legend className="px-1 text-sm font-semibold text-slate-900">แจ้งเรื่องอื่นเข้ากลุ่มเดียวกันด้วย</legend>
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" className="mt-0.5 size-4 accent-[#166534]" checked={p.notifySales} onChange={(e) => toggleNotify("sales", e.target.checked)} />
              <span>
                การขาย/ส่งมอบใหม่ <span className="text-xs text-amber-700">ทุกคนในกลุ่มจะเห็นชื่อลูกค้า เบอร์โทร และราคา</span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" className="mt-0.5 size-4 accent-[#166534]" checked={p.notifyReports ?? false} onChange={(e) => toggleNotify("reports", e.target.checked)} />
              <span>รายงานผลงานเทียบแผน ทุกครั้งที่ทีมส่งรายงาน</span>
            </label>
          </fieldset>
        )}
        <p className="text-xs text-slate-500">LINE นับโควตาตามจำนวนคนในกลุ่ม: ส่ง 1 ครั้งเข้ากลุ่ม 8 คน = 8 ข้อความ (แพ็กเกจฟรี 300 ข้อความ/เดือน)</p>
      </div>
    </Card>
  );
}
