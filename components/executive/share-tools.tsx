"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, Copy, ListChecks, Loader2, Mail, Send, Users } from "lucide-react";
import { REPORT_SECTIONS, type SectionKey } from "@/components/executive/sections";

type Panel = "" | "sections" | "email";

/**
 * Step 47c — under the report toolbar: choose sections (ticks) before exporting,
 * send by email (PDF/PNG attached), share to Microsoft Teams, copy link.
 */
export function ShareTools({ hidden, reportPath, reportUrl, date, senderEmail }: { hidden: string[]; reportPath: string; reportUrl: string; date: string; senderEmail: string }) {
  const router = useRouter();
  const [panel, setPanel] = useState<Panel>("");
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<Set<string>>(new Set(REPORT_SECTIONS.map((s) => s.key).filter((k) => !hidden.includes(k))));
  const [to, setTo] = useState("");
  const [kind, setKind] = useState<"pdf" | "png" | "both">("pdf");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  function applySections() {
    const url = new URL(reportPath, window.location.origin);
    const hide = REPORT_SECTIONS.map((s) => s.key).filter((k) => !picked.has(k));
    if (hide.length) url.searchParams.set("hide", hide.join("-"));
    else url.searchParams.delete("hide");
    start(() => router.replace(url.pathname + url.search, { scroll: false }));
    setPanel("");
  }

  async function sendMail() {
    setSending(true);
    setMsg(null);
    try {
      const res = await fetch("/api/reports/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ to, kind, note, path: reportPath, date }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; sent?: number };
      if (!res.ok || !body.ok) throw new Error(body.error || `HTTP ${res.status}`);
      setMsg({ ok: true, text: `ส่งรายงานถึง ${body.sent} อีเมลแล้ว` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setSending(false);
    }
  }

  async function copyLink() {
    await navigator.clipboard?.writeText(reportUrl).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const teamsHref = `https://teams.microsoft.com/share?href=${encodeURIComponent(reportUrl)}&msgText=${encodeURIComponent(`รายงานผลการดำเนินงาน GCB Plantation ${date}`)}`;
  const chip = (on: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold ring-1 transition ${on ? "bg-[#0C7A55] text-white ring-[#0C7A55]" : "bg-white text-[#0C7A55] ring-[#CBE7D8] hover:bg-emerald-50"}`;
  const hiddenCount = REPORT_SECTIONS.length - picked.size;

  return (
    <div className="no-print border-b border-[#DCE5E1] bg-[#F7FBF9]">
      <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-2 px-4 py-2">
        <button type="button" onClick={() => setPanel(panel === "sections" ? "" : "sections")} className={chip(panel === "sections")}>
          <ListChecks className="size-4" aria-hidden /> เลือกส่วนในรายงาน
          {hidden.length > 0 && <span className="rounded-full bg-[#D4AF37] px-1.5 text-[11px] text-[#123D32]">ซ่อน {hidden.length}</span>}
        </button>
        <button type="button" onClick={() => setPanel(panel === "email" ? "" : "email")} className={chip(panel === "email")}>
          <Mail className="size-4" aria-hidden /> ส่งทางอีเมล
        </button>
        <a href={teamsHref} target="_blank" rel="noopener noreferrer" className={chip(false)}>
          <Users className="size-4" aria-hidden /> Microsoft Teams
        </a>
        <button type="button" onClick={copyLink} className={chip(false)}>
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />} {copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}
        </button>
        {pending && <Loader2 className="size-4 animate-spin text-[#0C7A55]" aria-label="กำลังโหลด" />}
        <span className="text-xs text-slate-500">บนมือถือ ปุ่ม PNG/PDF จะเปิดหน้าแชร์ ส่งเข้า LINE, Teams, อีเมล ได้ทุกแอป</span>
      </div>

      {panel === "sections" && (
        <div className="mx-auto max-w-[1180px] px-4 pb-3">
          <div className="rounded-xl border border-[#DCE5E1] bg-white p-3 shadow-sm">
            <p className="mb-2 text-sm font-semibold text-[#172B36]">ติ๊กส่วนที่ต้องการให้อยู่ในรายงาน PDF / PNG</p>
            <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
              {REPORT_SECTIONS.map((s) => (
                <label key={s.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-emerald-50">
                  <input
                    type="checkbox"
                    className="size-4 accent-[#0C7A55]"
                    checked={picked.has(s.key)}
                    onChange={(e) => {
                      const next = new Set(picked);
                      if (e.target.checked) next.add(s.key);
                      else next.delete(s.key);
                      setPicked(next);
                    }}
                  />
                  {s.label}
                </label>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" onClick={applySections} disabled={picked.size === 0} className="rounded-lg bg-[#0C7A55] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A6A4A] disabled:opacity-50">
                ใช้กับรายงาน
              </button>
              <button type="button" onClick={() => setPicked(new Set(REPORT_SECTIONS.map((s) => s.key as SectionKey)))} className="rounded-lg px-3 py-2 text-sm font-semibold text-[#0C7A55] hover:bg-emerald-50">
                เลือกทั้งหมด
              </button>
              <span className="text-xs text-slate-500">{hiddenCount > 0 ? `จะซ่อน ${hiddenCount} ส่วน` : "แสดงครบทุกส่วน"} · ส่วนที่เหลือจัดลงหน้า A4 หน้าเดียว</span>
            </div>
          </div>
        </div>
      )}

      {panel === "email" && (
        <div className="mx-auto max-w-[1180px] px-4 pb-3">
          <div className="space-y-2 rounded-xl border border-[#DCE5E1] bg-white p-3 shadow-sm">
            <label className="block text-sm">
              <span className="font-semibold text-[#172B36]">ถึง (อีเมล คั่นหลายคนด้วย , )</span>
              <input
                type="text"
                inputMode="email"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                placeholder={senderEmail || "name@company.com"}
                className="mt-1 w-full rounded-lg border border-[#DCE5E1] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#0C7A55]/30"
              />
            </label>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-semibold text-[#172B36]">แนบไฟล์:</span>
              {(["pdf", "png", "both"] as const).map((k) => (
                <label key={k} className="inline-flex items-center gap-1.5">
                  <input type="radio" name="kind" className="accent-[#0C7A55]" checked={kind === k} onChange={() => setKind(k)} />
                  {k === "pdf" ? "PDF" : k === "png" ? "PNG" : "PDF + PNG"}
                </label>
              ))}
            </div>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="ข้อความถึงผู้รับ (ไม่บังคับ)"
              className="w-full rounded-lg border border-[#DCE5E1] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#0C7A55]/30"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={sendMail} disabled={sending || !to.trim()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0C7A55] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A6A4A] disabled:opacity-50">
                {sending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />} {sending ? "กำลังสร้างไฟล์และส่ง…" : "ส่งรายงาน"}
              </button>
              <span className="text-xs text-slate-500">ส่งตามส่วนที่เลือกไว้ในรายงานตอนนี้ · ผู้รับไม่ต้องเข้าระบบก็เปิดไฟล์แนบได้</span>
            </div>
            {msg && <p className={`text-sm font-medium ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
