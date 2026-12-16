"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { BellRing, LoaderCircle, Mail, RefreshCw, Settings2 } from "lucide-react";
import { emailPlotCheckNow, runPlotCheckNow, savePlotCheckSettings } from "@/app/(app)/map/monthly/actions";
import { inputClass } from "@/components/ui/form";
import {
  emptyCounts,
  periodLabel,
  scheduleText,
  shortThai,
  STATUS_LABEL,
  STATUS_ORDER,
  type CheckStatus,
  type PlotCheckSettings,
  type StoredCheck,
} from "@/lib/plot-check";

const TONE: Record<CheckStatus, string> = {
  urgent: "bg-red-50 text-red-800 ring-red-200",
  watch: "bg-amber-50 text-amber-800 ring-amber-200",
  ok: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  cut: "bg-slate-100 text-slate-600 ring-slate-200",
  nodata: "bg-slate-50 text-slate-500 ring-slate-200",
};
const nd = (v: number | null) => (v === null ? "—" : v.toFixed(2));
const signed = (v: number | null) => (v === null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)}`);
const n0 = (v: number) => v.toLocaleString("th-TH", { maximumFractionDigits: 0 });
const n1 = (v: number) => v.toLocaleString("th-TH", { maximumFractionDigits: 1 });

export function PlotCheckView({
  ready,
  preview,
  month,
  months,
  today,
  current,
  checks,
  plants,
  initialPlant,
  settings,
  canManage,
}: {
  ready: boolean;
  preview: boolean;
  month: string;
  months: string[];
  today: string;
  current: string;
  checks: StoredCheck[];
  plants: { id: string; name: string }[];
  initialPlant: string | null;
  settings: PlotCheckSettings;
  canManage: boolean;
}) {
  const router = useRouter();
  const [plant, setPlant] = useState<string>(initialPlant && plants.some((p) => p.id === initialPlant) ? initialPlant : "all");
  const [filter, setFilter] = useState<CheckStatus | "all">("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [, startTransition] = useTransition();
  const plantName = useMemo(() => new Map(plants.map((p) => [p.id, p.name])), [plants]);

  const shown = checks.filter((c) => plant === "all" || c.plantId === plant);
  const counts = emptyCounts();
  for (const c of shown) for (const k of STATUS_ORDER) counts[k] += c.counts[k] ?? 0;
  const forecastTons = shown.reduce((s, c) => s + (c.forecast?.tons ?? 0), 0);
  const isCurrentMonth = month === current;
  const emailed = checks.find((c) => c.emailedAt);

  async function runNow(pull: boolean) {
    const targets = plant === "all" ? plants : plants.filter((p) => p.id === plant);
    const notes: string[] = [];
    let ok = true;
    for (const p of targets) {
      setBusy(`${pull ? "กำลังดึงภาพดาวเทียมและเช็ก" : "กำลังเช็ก"} ${p.name}… (อาจใช้เวลาถึง 1 นาที)`);
      const r = await runPlotCheckNow(p.id, pull);
      if (!r.ok) ok = false;
      notes.push(`${p.name}: ${r.ok ? r.message : r.error}`);
    }
    setBusy(null);
    setMsg({ ok, text: notes.join("\n") });
    startTransition(() => router.push(`/map/monthly?month=${current}`));
    router.refresh();
  }

  async function emailNow() {
    setBusy("กำลังส่งอีเมล…");
    const r = await emailPlotCheckNow(month);
    setBusy(null);
    setMsg({ ok: r.ok, text: r.ok ? r.message : r.error });
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <BellRing className="size-5 text-emerald-700" aria-hidden /> เช็กแปลงทุก 2 สัปดาห์
          </h1>
          <p className="text-sm text-slate-500">
            เทียบความเขียว (NDVI) ของทุกแปลงกับรอบก่อน และกับแปลงที่ตัดมานานใกล้กัน · เช็กอัตโนมัติ{scheduleText(settings)} เวลา 07:15
            {settings.enabled ? "" : " (ปิดอยู่)"}
          </p>
        </div>
        <Link href="/map?layer=ndvi" className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
          ← แผนที่ NDVI
        </Link>
      </header>

      {!ready && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          ยังไม่ได้รัน SQL ของ step 44 (step44-plot-checks.sql) ใน Supabase · ด้านล่างเป็นผลจากภาพล่าสุดเพื่อดูตัวอย่างเท่านั้น
        </div>
      )}
      {ready && preview && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
          ยังไม่มีผลเช็กที่บันทึกไว้ · นี่คือผลจากภาพดาวเทียมล่าสุดที่มีอยู่ (ยังไม่บันทึก ไม่ส่งอีเมล)
          {canManage ? " กด \"ดึงภาพใหม่ + เช็กตอนนี้\" เพื่อบันทึกผลของรอบนี้" : ""}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(months.length ? months : [month]).slice(0, 12).map((m) => (
          <Link
            key={m}
            href={`/map/monthly?month=${m}`}
            className={clsx("rounded-full border px-3 py-1 text-sm", m === month ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50")}
          >
            {periodLabel(m)}
          </Link>
        ))}
        <span className="flex-1" />
        {plants.length > 1 && (
          <select className={clsx(inputClass, "w-auto py-1.5")} value={plant} onChange={(e) => setPlant(e.target.value)} aria-label="เลือก Plant">
            <option value="all">ทุก Plant</option>
            {plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        {canManage && ready && (
          <>
            <button
              type="button"
              disabled={!!busy || !plants.length}
              onClick={() => runNow(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <RefreshCw className="size-4" aria-hidden /> ดึงภาพใหม่ + เช็กตอนนี้
            </button>
            {!preview && checks.length > 0 && (
              <button
                type="button"
                disabled={!!busy}
                onClick={emailNow}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 px-3 py-1.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
              >
                <Mail className="size-4" aria-hidden /> ส่งอีเมลสรุป
              </button>
            )}
          </>
        )}
      </div>

      {busy && (
        <p className="flex items-center gap-2 text-sm text-slate-600">
          <LoaderCircle className="size-4 animate-spin" aria-hidden /> {busy}
        </p>
      )}
      {msg && <p className={clsx("whitespace-pre-line rounded-lg p-2 text-sm", msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>{msg.text}</p>}
      {!preview && emailed && (
        <p className="text-xs text-slate-500">
          ส่งสรุปรอบนี้แล้วเมื่อ {new Date(emailed.emailedAt!).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" })}
          {emailed.emailNote ? ` · ${emailed.emailNote}` : ""}
        </p>
      )}
      {!preview && isCurrentMonth && !checks.length && <p className="text-sm text-slate-500">รอบนี้ยังไม่ได้เช็ก</p>}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
        {STATUS_ORDER.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(filter === k ? "all" : k)}
            className={clsx("rounded-xl p-3 text-left ring-1", TONE[k], filter === k && "ring-2 ring-emerald-700")}
          >
            <div className="text-2xl font-bold">{counts[k]}</div>
            <div className="text-xs">{STATUS_LABEL[k]}</div>
          </button>
        ))}
        <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
          <div className="text-2xl font-bold text-slate-800">{forecastTons > 0 ? `${n0(forecastTons)} ต.` : "—"}</div>
          <div className="text-xs text-slate-500">คาดการณ์ตัด 30 วันหน้า</div>
        </div>
      </div>

      {!shown.length && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          {plants.length ? "ยังไม่มีผลเช็ก" : "ยังไม่มีแปลงที่วาดขอบเขตบนแผนที่ จึงยังเช็กด้วยภาพดาวเทียมไม่ได้"}
        </div>
      )}

      {shown.map((c) => {
        const rows = c.rows.filter((r) => filter === "all" || r.status === filter);
        const f = c.forecast;
        return (
          <section key={c.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-slate-900">{plantName.get(c.plantId) ?? "Plant"}</h2>
              <p className="text-xs text-slate-500">
                ภาพดาวเทียม {shortThai(c.sceneDate)}
                {c.prevSceneDate ? ` เทียบ ${shortThai(c.prevSceneDate)}` : ""}
                {c.pullNote ? ` · ${c.pullNote}` : ""}
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="py-2 pr-2">แปลง</th>
                    <th className="pr-2">สถานะ</th>
                    <th className="pr-2">NDVI ก่อน → นี้</th>
                    <th className="pr-2">เปลี่ยน</th>
                    <th className="pr-2">วันหลังตัด</th>
                    <th className="pr-2">เทียบกลุ่มอายุใกล้กัน</th>
                    <th className="pr-2">ต่ำ/โล่ง</th>
                    <th className="pr-2">ตัน/ไร่ที่ผ่านมา</th>
                    <th>เหตุผล</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-slate-100 align-top">
                      <td className="py-2 pr-2 font-semibold">
                        <Link href={`/map?plant=${c.plantId}&focus=${r.id}&layer=ndvi`} className="text-emerald-800 hover:underline">
                          {r.name}
                        </Link>
                      </td>
                      <td className="pr-2">
                        <span className={clsx("rounded-full px-2 py-0.5 text-xs font-semibold ring-1", TONE[r.status])}>{STATUS_LABEL[r.status]}</span>
                      </td>
                      <td className="pr-2 whitespace-nowrap">
                        {nd(r.prevNdvi)} → {nd(r.ndvi)}
                      </td>
                      <td className={clsx("pr-2", r.delta !== null && r.delta <= -settings.watchDrop && r.status !== "cut" ? "font-bold text-red-700" : r.delta !== null && r.delta > 0 ? "text-emerald-700" : "")}>
                        {signed(r.delta)}
                      </td>
                      <td className="pr-2">{r.dsc ?? "—"}</td>
                      <td className={clsx("pr-2", r.peerDiff !== null && r.peerDiff <= -settings.watchPeer ? "font-bold text-red-700" : r.peerDiff !== null && r.peerDiff > 0 ? "text-emerald-700" : "")}>
                        {r.peerDiff === null ? "—" : `${signed(r.peerDiff)} (${r.peerN})`}
                      </td>
                      <td className="pr-2">{r.lowPct === null ? "—" : `${Math.round(r.lowPct)}%`}</td>
                      <td className="pr-2">{r.tpr === null ? "—" : `${n1(r.tpr)} (${r.cuts})`}</td>
                      <td className="text-xs text-slate-600">{r.reasons.join(" · ")}</td>
                    </tr>
                  ))}
                  {!rows.length && (
                    <tr>
                      <td colSpan={9} className="py-4 text-center text-slate-400">
                        ไม่มีแปลงในสถานะนี้
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-400">
              กดชื่อแปลงเพื่อเปิดภาพ NDVI บนแผนที่ (เลือกวันที่ภาพเพื่อเทียบ) · &quot;วันหลังตัด&quot; มาจากใบส่งมอบ/งานตัดที่บันทึกไว้ แปลงที่ไม่รู้วันตัดจะเทียบกับกลุ่มอายุไม่ได้ ·
              ตัน/ไร่ใช้ใบส่งมอบที่ระบุไร่ที่ตัด (ตัวเลขในวงเล็บ = จำนวนครั้ง)
            </p>
            {f && (
              <div className="rounded-xl bg-slate-50 p-3 text-sm">
                <div className="font-semibold text-slate-800">📦 คาดการณ์รอบตัด 30 วันข้างหน้า (ถึง {shortThai(f.to)})</div>
                {f.plots.length ? (
                  <>
                    <p className="mt-1 text-slate-700">
                      ครบรอบ {f.plots.length} แปลง · {n1(f.rai)} ไร่
                      {f.tons > 0 ? (
                        <>
                          {" "}
                          → คาดได้ประมาณ <b>{n0(f.tons)} ตัน</b>
                        </>
                      ) : null}
                      {f.avgTpr !== null ? ` (เฉลี่ย ${n1(f.avgTpr)} ตัน/ไร่ จากการตัด ${f.cuts} ครั้ง)` : " · ยังไม่มีข้อมูลตัน/ไร่ (ใส่ \"ไร่ที่ตัด\" ในใบส่งมอบ)"}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {f.plots
                        .map((p) => `${p.name} ${p.due < today ? "เลยรอบแล้ว" : shortThai(p.due)}${p.tons !== null ? ` ≈${n0(p.tons)}ต.${p.basis === "plant" ? "*" : ""}` : ""}`)
                        .join(" · ")}
                    </p>
                    {f.plots.some((p) => p.basis === "plant") && <p className="text-xs text-slate-400">* ใช้ค่าเฉลี่ยทั้ง Plant เพราะแปลงนี้ยังไม่มีข้อมูลตัน/ไร่ของตัวเอง</p>}
                  </>
                ) : (
                  <p className="mt-1 text-slate-500">ไม่มีแปลงที่ครบรอบตัด ({settings.cutCycleDays} วัน) ในช่วงนี้ หรือยังไม่รู้วันตัดล่าสุด</p>
                )}
              </div>
            )}
          </section>
        );
      })}

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <button type="button" onClick={() => setShowSettings((v) => !v)} className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <Settings2 className="size-4" aria-hidden /> เกณฑ์เตือนและรอบเช็ก {canManage ? "(แก้ได้)" : ""}
        </button>
        {!showSettings ? (
          <ul className="mt-2 space-y-1 text-sm text-slate-600">
            <li>
              🔴 ด่วน: NDVI ลดลง ≥ {settings.urgentDrop.toFixed(2)} โดยไม่ได้ตัด · หรือต่ำกว่ากลุ่มอายุใกล้กัน ≥ {settings.urgentPeer.toFixed(2)} · หรือพื้นที่ต่ำ/โล่ง ≥{" "}
              {settings.urgentLowPct}%
            </li>
            <li>
              🟡 เฝ้าดู: ลดลง ≥ {settings.watchDrop.toFixed(2)} · หรือต่ำกว่ากลุ่ม ≥ {settings.watchPeer.toFixed(2)} · หรือต่ำ/โล่ง ≥ {settings.watchLowPct}%
            </li>
            <li>
              📅 {scheduleText(settings)} 07:15 ดึงภาพใหม่อัตโนมัติ → อีเมลถึง Project manager{settings.extraEmails ? ` + ${settings.extraEmails}` : ""} (+ LINE ถ้าตั้งค่าแล้ว)
            </li>
          </ul>
        ) : (
          <SettingsForm initial={settings} canManage={canManage && ready} onSaved={() => router.refresh()} />
        )}
      </section>
    </div>
  );
}

function SettingsForm({ initial, canManage, onSaved }: { initial: PlotCheckSettings; canManage: boolean; onSaved: () => void }) {
  const [s, setS] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const numField = (key: keyof PlotCheckSettings, label: string, step = "0.01") => (
    <label className="text-sm">
      <span className="block text-xs text-slate-500">{label}</span>
      <input
        type="number"
        step={step}
        disabled={!canManage}
        className={inputClass}
        value={String(s[key])}
        onChange={(e) => setS({ ...s, [key]: Number(e.target.value) })}
      />
    </label>
  );
  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await savePlotCheckSettings(s);
          setMsg({ ok: r.ok, text: r.ok ? r.message : r.error });
          if (r.ok) onSaved();
        });
      }}
    >
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" disabled={!canManage} checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> เปิดเช็กอัตโนมัติ
      </label>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="text-sm">
          <span className="block text-xs text-slate-500">ความถี่</span>
          <select disabled={!canManage} className={inputClass} value={s.checksPerMonth} onChange={(e) => setS({ ...s, checksPerMonth: Number(e.target.value) })}>
            <option value={2}>ทุก 2 สัปดาห์ (เดือนละ 2 รอบ)</option>
            <option value={1}>เดือนละครั้ง</option>
          </select>
        </label>
        {numField("dayOfMonth", s.checksPerMonth === 2 ? "วันที่รอบแรก (1–13, รอบสอง +15 วัน)" : "วันที่ของเดือน (1–28)", "1")}
        {numField("recentCutDays", "ตัดมาไม่ถึง (วัน) = เพิ่งตัด", "1")}
        {numField("peerWindowDays", "กลุ่มอายุใกล้กัน ± (วัน)", "1")}
        {numField("cutCycleDays", "รอบตัดปกติ (วัน)", "1")}
        {numField("watchDrop", "🟡 NDVI ลดลง ≥")}
        {numField("urgentDrop", "🔴 NDVI ลดลง ≥")}
        {numField("watchPeer", "🟡 ต่ำกว่ากลุ่ม ≥")}
        {numField("urgentPeer", "🔴 ต่ำกว่ากลุ่ม ≥")}
        {numField("watchLowPct", "🟡 พื้นที่ต่ำ/โล่ง ≥ (%)", "1")}
        {numField("urgentLowPct", "🔴 พื้นที่ต่ำ/โล่ง ≥ (%)", "1")}
      </div>
      <label className="block text-sm">
        <span className="block text-xs text-slate-500">อีเมลผู้รับเพิ่มเติม (นอกจาก Project manager ทุกคน) คั่นด้วย ,</span>
        <input type="text" disabled={!canManage} className={inputClass} value={s.extraEmails} onChange={(e) => setS({ ...s, extraEmails: e.target.value })} />
      </label>
      {canManage && (
        <button type="submit" disabled={pending} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
          {pending ? "กำลังบันทึก…" : "บันทึกเกณฑ์"}
        </button>
      )}
      {msg && <p className={clsx("text-sm", msg.ok ? "text-emerald-700" : "text-red-700")}>{msg.text}</p>}
    </form>
  );
}
