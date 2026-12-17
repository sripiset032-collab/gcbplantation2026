"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { CircleAlert, CircleCheck, Info, Mail, Send } from "lucide-react";
import { saveEmailSettings, sendTestEmail } from "@/app/(app)/settings/actions";
import { Card } from "@/components/ui/card";
import { Button, Field, FormError, inputClass } from "@/components/ui/form";

interface Props {
  canEdit: boolean;
  settings: { adminEmail: string; ccEmail: string; updatedAt: string | null; updatedByName: string | null };
  status: {
    resendKey: boolean;
    from: string;
    fromIsDefault: boolean;
    usesTestSender: boolean;
    appUrl: string;
    appUrlSet: boolean;
    serviceKey: boolean;
  };
}

const dateTime = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });

export function SettingsView({ canEdit, settings, status }: Props) {
  const router = useRouter();
  const [adminEmail, setAdminEmail] = useState(settings.adminEmail);
  const [ccEmail, setCcEmail] = useState(settings.ccEmail);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, startSave] = useTransition();
  const [testing, startTest] = useTransition();
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);

  // Last saved values: compared locally so the form does not wait for the page refresh.
  const [baseline, setBaseline] = useState({ admin: settings.adminEmail, cc: settings.ccEmail });
  const dirty = adminEmail.trim() !== baseline.admin || ccEmail.trim() !== baseline.cc;
  const savedAdmin = baseline.admin;
  const ready = status.resendKey && status.serviceKey && Boolean(savedAdmin);

  function onSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaved(false);
    startSave(async () => {
      const r = await saveEmailSettings({ admin_email: adminEmail, cc_email: ccEmail });
      if (!r.ok) return setSaveError(r.error);
      setAdminEmail(r.admin_email);
      setCcEmail(r.cc_email);
      setBaseline({ admin: r.admin_email, cc: r.cc_email });
      setSaved(true);
      setTest(null);
      router.refresh();
    });
  }

  function onTest() {
    setTest(null);
    startTest(async () => {
      const r = await sendTestEmail();
      setTest(
        r.ok
          ? { ok: true, text: `ส่งอีเมลทดสอบแล้วถึง ${[...r.to, ...r.cc].join(", ")} กรุณาเช็กกล่องจดหมาย (และโฟลเดอร์ Spam / จดหมายขยะ)` }
          : { ok: false, text: r.error },
      );
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">ตั้งค่า & ทดสอบอีเมล</h1>
        <p className="mt-1 text-sm text-slate-500">ระบบจะส่งอีเมลแจ้งฝ่ายบัญชีทุกครั้งที่บันทึกการส่งมอบใหม่ พร้อมยอดเงิน สถานะ PO และลิงก์ไปอัปเดต PO</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="ผู้รับอีเมลแจ้งยอดขาย (ใบส่งมอบ / PO)" description={canEdit ? "ใส่ได้หลายอีเมล คั่นด้วยเครื่องหมาย ," : "เฉพาะผู้บริหารเท่านั้นที่แก้ไขได้"}>
          <form onSubmit={onSave} className="space-y-4">
            <Field label="อีเมลฝ่ายบัญชี (ผู้รับหลัก)" htmlFor="set-admin" required>
              <input
                id="set-admin"
                type="text"
                inputMode="email"
                autoComplete="off"
                value={adminEmail}
                onChange={(e) => {
                  setAdminEmail(e.target.value);
                  setSaved(false);
                }}
                disabled={!canEdit}
                placeholder="account@company.com"
                className={inputClass}
              />
            </Field>
            <Field label="สำเนาถึง (CC)" htmlFor="set-cc" hint="ไม่บังคับ เช่น อีเมลผู้บริหาร">
              <input
                id="set-cc"
                type="text"
                inputMode="email"
                autoComplete="off"
                value={ccEmail}
                onChange={(e) => {
                  setCcEmail(e.target.value);
                  setSaved(false);
                }}
                disabled={!canEdit}
                placeholder="owner@company.com"
                className={inputClass}
              />
            </Field>
            <FormError message={saveError} />
            {saved && !dirty && (
              <p role="status" className="flex items-center gap-1.5 text-sm text-emerald-700">
                <CircleCheck className="size-4" aria-hidden /> บันทึกการตั้งค่าแล้ว
              </p>
            )}
            {settings.updatedAt && (
              <p className="text-xs text-slate-400">
                แก้ไขล่าสุด {dateTime.format(new Date(settings.updatedAt))}
                {settings.updatedByName ? ` โดย ${settings.updatedByName}` : ""}
              </p>
            )}
            {canEdit && (
              <Button type="submit" pending={saving} disabled={!dirty} className="w-full sm:w-auto">
                บันทึกการตั้งค่า
              </Button>
            )}
          </form>
        </Card>

        <Card title="ทดสอบส่งอีเมล" description="ส่งอีเมลตัวอย่างไปยังผู้รับที่บันทึกไว้ เพื่อเช็กว่าตั้งค่าครบแล้ว">
          <div className="space-y-4">
            <ul className="space-y-2 text-sm">
              <StatusRow ok={status.resendKey} label="RESEND_API_KEY" detail={status.resendKey ? "ตั้งค่าแล้ว" : "ยังไม่ได้ตั้งใน Vercel"} />
              <StatusRow
                ok={!status.usesTestSender}
                warn={status.usesTestSender}
                label="ผู้ส่ง (RESEND_FROM_EMAIL)"
                detail={`${status.from}${status.fromIsDefault ? " (ค่าเริ่มต้น)" : ""}`}
              />
              <StatusRow ok={status.appUrlSet} warn={!status.appUrlSet} label="ลิงก์ในอีเมล (NEXT_PUBLIC_APP_URL)" detail={status.appUrl || "-"} />
              <StatusRow ok={status.serviceKey} label="SUPABASE_SERVICE_ROLE_KEY" detail={status.serviceKey ? "ตั้งค่าแล้ว" : "จำเป็นสำหรับส่งอีเมลอัตโนมัติ"} />
              <StatusRow ok={Boolean(savedAdmin)} label="อีเมลฝ่ายบัญชี" detail={savedAdmin || "ยังไม่ได้บันทึก"} />
            </ul>

            {status.usesTestSender && (
              <p className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  ตอนนี้ใช้ผู้ส่งทดสอบของ Resend (onboarding@resend.dev) ซึ่ง<strong>ส่งได้เฉพาะอีเมลที่ใช้สมัคร Resend</strong> ถ้าจะส่งถึงอีเมลอื่น
                  ต้องยืนยันโดเมนบริษัทใน Resend ก่อน แล้วตั้ง RESEND_FROM_EMAIL เป็นอีเมลในโดเมนนั้น
                </span>
              </p>
            )}

            <Button type="button" onClick={onTest} pending={testing} disabled={!savedAdmin || dirty} className="w-full">
              <Send className="size-4" aria-hidden /> ทดสอบส่งอีเมลทันที
            </Button>
            {dirty && <p className="text-xs text-slate-500">บันทึกการตั้งค่าก่อน แล้วค่อยกดทดสอบ</p>}

            {test && (
              <p
                role={test.ok ? "status" : "alert"}
                className={clsx(
                  "flex gap-2 rounded-lg border px-3 py-2 text-sm",
                  test.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-700",
                )}
              >
                {test.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
                <span className="min-w-0 break-words">{test.text}</span>
              </p>
            )}
          </div>
        </Card>
      </div>

      <Card title="อีเมลที่ระบบส่ง">
        <ul className="space-y-2 text-sm text-slate-600">
          <li className="flex gap-2">
            <Mail className="mt-0.5 size-4 shrink-0 text-emerald-700" aria-hidden />
            <span>
              <strong className="text-slate-800">แจ้งการส่งมอบใหม่</strong> ส่งทันทีหลังบันทึกการส่งมอบ มีเลขที่ DN ลูกค้า น้ำหนัก ยอดเงิน สถานะ PO
              ลิงก์รูปใบชั่ง/ไฟล์ PO และปุ่มไปหน้าอัปเดต PO
            </span>
          </li>
          <li className="flex gap-2">
            <Info className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
            <span>ถ้าส่งอีเมลไม่สำเร็จ รายการส่งมอบยังบันทึกตามปกติ ผู้บันทึกจะเห็นคำเตือนสีเหลือง {ready ? "" : "(ตอนนี้ยังตั้งค่าไม่ครบ ระบบจะยังไม่ส่งอีเมล)"}</span>
          </li>
        </ul>
      </Card>
    </div>
  );
}

function StatusRow({ ok, warn, label, detail }: { ok: boolean; warn?: boolean; label: string; detail: string }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? (
        <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label="พร้อม" />
      ) : (
        <CircleAlert className={clsx("mt-0.5 size-4 shrink-0", warn ? "text-amber-500" : "text-rose-500")} aria-label={warn ? "ควรตั้งค่า" : "ยังไม่พร้อม"} />
      )}
      <span className="min-w-0">
        <span className="font-medium text-slate-800">{label}</span>
        <span className="block break-all text-slate-500">{detail}</span>
      </span>
    </li>
  );
}
