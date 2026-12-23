/**
 * Step 46: HTML of the daily operations email. Two versions from the same data:
 * withMoney = revenue / expenses / baht (PM, ผู้บริหาร, staff) or without (Admin, extra emails unless allowed).
 */
import { emailButton, emailLayout, escapeHtml } from "@/lib/email";
import { PLAN_STYLE, type DailyOps, type OpsActivity } from "@/lib/daily-ops";
import type { OpsGanttRow, OpsTarget } from "@/lib/daily-targets";

const DOW = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const DOW_SHORT = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const MONTH_LONG = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

const parts = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return { y, m, d, dow: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
};
export const longThai = (iso: string) => {
  const p = parts(iso);
  return `วัน${DOW[p.dow]}ที่ ${p.d} ${MONTH_LONG[p.m - 1]} ${p.y + 543}`;
};
export const shortThai = (iso: string) => {
  const p = parts(iso);
  return `${DOW_SHORT[p.dow]} ${p.d} ${MONTH[p.m - 1]} ${String(p.y + 543).slice(2)}`;
};
const dm = (iso: string) => {
  const p = parts(iso);
  return `${p.d} ${MONTH[p.m - 1]}`;
};

const baht = (v: number) => `${Math.round(v).toLocaleString("th-TH")} ฿`;
const num0 = (v: number) => Math.round(v).toLocaleString("th-TH");
const tons = (v: number) => v.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rai = (v: number) => v.toLocaleString("th-TH", { maximumFractionDigits: 1 });
const e = escapeHtml;

const GREEN = "#1f5a2e";
const sec = (title: string, body: string) =>
  `<tr><td style="padding:16px 0 4px;border-top:1px solid #eef2f7"><div style="font-size:16px;font-weight:700;color:${GREEN};margin:0 0 10px">${title}</div>${body}</td></tr>`;

const STATUS: Record<OpsActivity["status"], { label: string; color: string }> = {
  done: { label: "✅ เสร็จ", color: "#047857" },
  partial: { label: "🟡 บางส่วน", color: "#b45309" },
  moved: { label: "⏩ เลื่อน", color: "#b45309" },
  skipped: { label: "✖ ไม่ได้ทำ", color: "#64748b" },
};

export function dailyOpsSubject(d: DailyOps): string {
  const bits = [`รายงานประจำวัน GCB · ${shortThai(d.date)}`];
  if (d.total.tasksTotal) bits.push(`งาน ${d.total.tasksDone}/${d.total.tasksTotal}`);
  if (d.total.tons) bits.push(`ส่ง ${tons(d.total.tons)} ตัน`);
  return bits.join(" · ");
}

export interface OpsRenderOptions {
  withMoney: boolean;
  baseUrl: string;
  mapUrls: Record<string, string>;
  name?: string;
  /** printable page / PDF: no buttons */
  print?: boolean;
}

export function dailyOpsHtml(d: DailyOps, o: OpsRenderOptions): string {
  return emailLayout(dailyOpsSubject(d), dailyOpsBody(d, o));
}

/**
 * Step 46b: the same content for the printable page (/report/tasks) and the PDF attached to the email,
 * so the email and the PDF always show the same numbers.
 */
export function dailyOpsPrintHtml(d: DailyOps, o: OpsRenderOptions): string {
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${e(`สรุปงาน Operation ประจำวัน ${d.date}`)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=block" rel="stylesheet">
<style>@page{size:A4;margin:10mm 12mm}body{margin:0;font-family:'Sarabun','Leelawadee UI',Tahoma,sans-serif;color:#1e293b;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{max-width:186mm;margin:0 auto}table{page-break-inside:auto}tr,img,.avoid{break-inside:avoid}</style></head>
<body><div class="sheet">${opsPrintHeader()}${dailyOpsBody(d, { ...o, print: true })}</div></body></html>`;
}

export function opsPrintHeader(): string {
  return `<div style="background:${GREEN};color:#fff;padding:14px 18px;border-radius:12px;margin:0 0 14px"><div style="font-size:18px;font-weight:700">GCB Plantation</div><div style="font-size:11px;opacity:.85">หญ้าเนเปียร์ · ข้าวฟ่างยักษ์ · พืชพลังงานชีวมวล</div></div>`;
}

export function dailyOpsBody(d: DailyOps, o: OpsRenderOptions): string {
  const money = o.withMoney;
  const t = d.total;
  const tile = (label: string, value: string, sub: string) =>
    `<td width="25%" valign="top" style="padding:3px"><div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:10px">
<div style="font-size:11px;color:#64748b">${label}</div><div style="font-size:19px;font-weight:700;margin:2px 0">${value}</div><div style="font-size:11px;color:#64748b">${sub}</div></div></td>`;
  const tiles = [
    money ? tile("รายได้ (ขาย)", baht(t.revenue), `${tons(t.tons)} ตัน · ${t.trips} เที่ยว`) : tile("ส่งหญ้า", `${tons(t.tons)} ตัน`, `${t.trips} เที่ยว`),
    money ? tile("ค่าใช้จ่าย", baht(t.expense), e(t.byCategory.slice(0, 2).map((c) => c.category).join(" + ") || "—")) : "",
    tile(d.targets.today.length ? "เป้าวันนี้ที่บรรลุ" : "งานตามแผน", `${t.tasksDone} / ${t.tasksTotal} งาน`, t.tasksTotal ? `เสร็จ ${Math.round((t.tasksDone / t.tasksTotal) * 100)}%` : "ไม่มีงานในแผน"),
    tile("พื้นที่ทำงาน", `${rai(d.workRai)} ไร่`, `${d.activities.reduce((s, a) => s + a.plots.length, 0)} แปลง${d.workers ? ` · ${d.workers} คน` : ""}`),
  ].filter(Boolean);
  const monthLine = money
    ? `สะสมเดือนนี้ (${dm(d.monthStart)}–${dm(d.date)}): รายได้ <b>${baht(t.monthRevenue)}</b> · ค่าใช้จ่าย <b>${baht(t.monthExpense)}</b> · ส่ง <b>${tons(t.monthTons)} ตัน</b>${t.monthTons > 0 ? ` · ต้นทุน <b>${num0(t.monthExpense / t.monthTons)} ฿/ตัน</b>` : ""}`
    : `สะสมเดือนนี้ (${dm(d.monthStart)}–${dm(d.date)}): ส่ง <b>${tons(t.monthTons)} ตัน</b>`;

  let body = `<p style="margin:0 0 2px;font-size:17px;font-weight:700">รายงานการดำเนินงานประจำวัน</p>
<p style="margin:0 0 12px;font-size:13px;color:#475569">${longThai(d.date)} · ${e(d.plants.map((p) => p.name).join(" และ "))}${o.name ? ` · ถึงคุณ${e(o.name)}` : ""}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">`;

  // ① summary
  body += sec(
    "① สรุปวันนี้",
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${tiles.join("")}</tr></table>
<div style="font-size:12px;color:#475569;margin-top:6px">${monthLine}</div>`,
  );

  // step 49c: year to date, total and per Plant
  {
    const year = Number(d.date.slice(0, 4)) + 543;
    const cpt = (exp: number, t2: number) => (t2 > 0 ? num0(exp / t2) : "—");
    const thy = (v: string, right = true) => `<th style="background:#ecfdf5;padding:6px 8px;font-size:12px;color:#065f46;text-align:${right ? "right" : "left"}">${v}</th>`;
    const tdy = (v: string, right = true, extra = "") => `<td style="padding:6px 8px;border-bottom:1px solid #eef2f7;font-size:13px;text-align:${right ? "right" : "left"};${extra}">${v}</td>`;
    const row = (name: string, rev: number, exp: number, t2: number, bold = false) =>
      `<tr${bold ? ' style="font-weight:700;background:#f0fdf4"' : ""}>${tdy(name, false)}${money ? tdy(num0(rev)) + tdy(num0(exp)) : ""}${tdy(tons(t2))}${money ? tdy(cpt(exp, t2)) : ""}</tr>`;
    const head = `<tr>${thy("", false)}${money ? thy("รายได้") + thy("ค่าใช้จ่าย") : ""}${thy("ส่ง (ตัน)")}${money ? thy("ต้นทุน ฿/ตัน") : ""}</tr>`;
    body += sec(
      `📈 สะสมทั้งปี YTD (1 ม.ค.–${dm(d.date)} ${year})`,
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${head}${
        // tid (2026-12-21): 2569 started in December, so that year shows the all-Plant total only; from 2570 split by Plant
        year >= 2570 ? d.plants.map((p) => row(`<b>${e(p.name)}</b>`, p.yearRevenue, p.yearExpense, p.yearTons)).join("") : ""
      }${row("รวมทุก Plant", t.yearRevenue, t.yearExpense, t.yearTons, true)}</table>`,
    );
  }

  // ② per plant
  const th = (s: string, right = true) => `<th style="background:#f1f5f9;padding:7px 8px;font-size:12px;color:#475569;text-align:${right ? "right" : "left"}">${s}</th>`;
  const td = (s: string, right = true, extra = "") => `<td style="padding:7px 8px;border-bottom:1px solid #eef2f7;font-size:13px;text-align:${right ? "right" : "left"};${extra}">${s}</td>`;
  const rows = d.plants
    .map(
      (p) =>
        `<tr>${td(`<b>${e(p.name)}</b>${p.label ? ` <span style="color:#94a3b8;font-size:11px">${e(p.label)}</span>` : ""}`, false)}${money ? td(num0(p.revenue)) + td(num0(p.expense)) : ""}${td(tons(p.tons))}${td(p.tasksTotal ? `${p.tasksDone}/${p.tasksTotal}` : "—")}</tr>`,
    )
    .join("");
  const totalRow = `<tr style="background:#f0fdf4;font-weight:700">${td("รวม", false)}${money ? td(num0(t.revenue)) + td(num0(t.expense)) : ""}${td(tons(t.tons))}${td(t.tasksTotal ? `${t.tasksDone}/${t.tasksTotal}` : "—")}</tr>`;
  let plantExtra = "";
  if (money && t.byCategory.length)
    plantExtra += `<div style="font-size:12px;margin-top:8px;color:#475569">ค่าใช้จ่ายวันนี้: ${t.byCategory.map((c) => `${e(c.category)} ${num0(c.amount)}`).join(" · ")} ฿</div>`;
  if (money) {
    const cust = d.plants.filter((p) => p.customers.length).map((p) => `${e(p.name)}: ${e(p.customers.join(", "))}`);
    if (cust.length) plantExtra += `<div style="font-size:12px;margin-top:4px;color:#475569">ลูกค้าวันนี้ · ${cust.join(" · ")}</div>`;
  }
  body += sec(
    "② แยกตาม Plant",
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>${th("", false)}${money ? th("รายได้") + th("ค่าใช้จ่าย") : ""}${th("ส่ง (ตัน)")}${th("งานเสร็จ")}</tr>${rows}${totalRow}</table>${plantExtra}`,
  );

  // ③ progress vs plan (no day plan for this date: old view + note)
  const noPlanNote = `<div style="font-size:12px;color:#b45309;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:6px 10px;margin:0 0 8px">ยังไม่ได้ตั้ง <b>แผนรายวัน</b> ของวันนี้ จึงยังไม่มีเป้าให้เทียบ · ตั้งได้ที่เมนู แผนรายวัน (ตั้งของพรุ่งนี้วันละครั้ง)</div>`;
  if (d.targets.today.length) {
    body += sec("③ เป้าวันนี้ เทียบที่ทำได้", targetsBlock(d));
  } else if (d.progress.length) {
    const bar = (pct: number, color: string) =>
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:#e2e8f0;border-radius:5px;height:10px;font-size:0;line-height:0"><div style="width:${Math.max(0, Math.min(100, pct))}%;background:${color};height:10px;border-radius:5px;font-size:0;line-height:0">&nbsp;</div></td></tr></table>`;
    const lines = d.progress
      .map((p) => {
        const st = PLAN_STYLE[p.planType] ?? PLAN_STYLE.other;
        const pct = p.planRai > 0 ? (p.actualRai / p.planRai) * 100 : p.total ? (p.done / p.total) * 100 : 0;
        const right =
          p.planRai > 0
            ? `${rai(p.actualRai)} / ${rai(p.planRai)} ไร่ · ${Math.round(pct)}%`
            : `${p.done}/${p.total} งาน`;
        const late = pct < 1 && p.movedTo ? ` · เลื่อน ${dm(p.movedTo)}` : "";
        return `<tr><td style="padding:5px 0;font-size:13px;width:110px">${st.icon} ${st.label}</td><td style="padding:5px 8px">${bar(pct, st.bar)}</td><td style="padding:5px 0;font-size:12px;text-align:right;width:170px;${late ? "color:#dc2626" : ""}">${right}${late}</td></tr>`;
      })
      .join("");
    body += sec("③ ความคืบหน้าเทียบแผน", `${noPlanNote}<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${lines}</table>${planTable(d)}`);
  } else if (d.unreported.length) {
    body += sec("③ ความคืบหน้าเทียบแผน", noPlanNote + planTable(d));
  }

  // ④ step 57: 7-day mini Gantt of the day plans
  if (d.targets.gantt.length) body += sec("④ แผน 7 วัน เทียบที่ทำได้ (Gantt ย่อ)", ganttBlock(d));

  // ⑤ maps, coloured by result
  const maps = d.maps.filter((m) => o.mapUrls[m.plantId]);
  if (maps.length) {
    const html = maps
      .map((m) => {
        const acts = d.activities.filter((a) => a.plantId === m.plantId && a.status !== "moved" && a.status !== "skipped");
        const doneP = [...new Set(acts.filter((a) => a.status === "done").flatMap((a) => a.plots))];
        const partP = [...new Set(acts.filter((a) => a.status === "partial").flatMap((a) => a.plots))];
        const missP = [...new Set(d.targets.today.filter((t) => t.plantId === m.plantId && (t.status === "none" || t.status === "moved" || t.status === "skipped") && t.plot).map((t) => t.plot))].filter((x) => !doneP.includes(x) && !partP.includes(x));
        const chip = (color: string, soft: string, label: string, plots: string[]) =>
          plots.length ? `<span style="display:inline-block;margin:2px 4px 2px 0;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:${soft};color:${color}">● ${label} ${e(plots.slice(0, 6).join(", "))}${plots.length > 6 ? "…" : ""}</span>` : "";
        const legend = chip("#15803d", "#dcfce7", "เสร็จ", doneP) + chip("#b45309", "#fef3c7", "บางส่วน", partP) + chip("#b91c1c", "#fee2e2", "ตามแผนแต่ไม่ได้ทำ", missP);
        return `<div style="font-size:13px;font-weight:700;margin:0 0 4px">${e(m.name)}</div>
<a href="${e(`${o.baseUrl}/map`)}"><img src="${e(o.mapUrls[m.plantId])}" width="552" alt="แผนที่งาน ${e(m.name)}" style="display:block;width:100%;max-width:552px;height:auto;border-radius:10px;border:0"></a>
<div style="margin:6px 0 10px">${legend}</div>`;
      })
      .join("");
    body += sec(
      "⑤ แผนที่ขอบเขตงาน ระบายสีตามผล",
      `${html}<div style="font-size:11px;color:#94a3b8">เขียว = เสร็จ · เหลือง = บางส่วน · แดง = อยู่ในแผนรายวันแต่ไม่ได้ทำ · รูปขอบขาว = พื้นที่ที่ทีมวาดไว้</div>`,
    );
  }

  // ⑥ activities
  const worked = d.activities.filter((a) => a.status === "done" || a.status === "partial");
  const notDone = d.activities.filter((a) => a.status === "moved" || a.status === "skipped");
  if (worked.length || notDone.length || d.unreported.length) {
    const card = (a: OpsActivity) => {
      const st = PLAN_STYLE[a.planType] ?? PLAN_STYLE.other;
      const s = STATUS[a.status];
      const facts = [
        a.planRai !== null && a.actualRai !== null && a.planRai !== a.actualRai ? `แผน ${rai(a.planRai)} / ทำได้ ${rai(a.actualRai)} ไร่` : a.actualRai !== null ? `${rai(a.actualRai)} ไร่` : "",
        a.qty,
        a.time,
        a.workers ? `${a.workers} คน` : "",
        a.who,
        money && a.cost !== null ? `ค่าใช้จ่าย ${baht(a.cost)}` : "",
      ].filter(Boolean);
      // step 52: email shows 3 photos per activity; the full report / PDF (print) shows every photo
      const shown = o.print ? a.photos : a.photos.slice(0, 3);
      const photos = shown.length
        ? o.print
          ? `<div style="margin-top:8px;font-size:0">${shown
              .map((p) => `<a href="${e(p.url)}" style="display:inline-block;margin:0 6px 6px 0"><img src="${e(p.url)}" width="160" height="110" alt="ภาพหน้างาน" style="display:block;width:160px;height:110px;object-fit:cover;border-radius:8px;border:0"></a>`)
              .join("")}</div>`
          : `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:8px"><tr>${shown
              .map(
                (p) =>
                  `<td style="padding-right:6px"><a href="${e(p.url)}"><img src="${e(p.url)}" width="172" height="112" alt="ภาพหน้างาน" style="display:block;width:172px;height:112px;object-fit:cover;border-radius:8px;border:0"></a></td>`,
              )
              .join("")}</tr></table>${a.photoCount > shown.length ? `<div style="font-size:11px;color:#64748b;margin-top:2px">+ อีก ${a.photoCount - shown.length} ภาพในรายงานเต็ม</div>` : ""}`
        : "";
      return `<div style="border:1px solid #e2e8f0;border-radius:12px;padding:10px 12px;margin-bottom:10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:14px"><span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:${st.soft};color:${st.text}">${st.icon} ${e(a.task)}</span> <b>${e(a.plantName)}${a.plots.length ? ` · ${e(a.plots.join(", "))}` : ""}</b>${a.extra ? ` <span style="font-size:11px;color:#7c3aed">(นอกแผน)</span>` : ""}${a.fromActivity ? ` <span style="font-size:11px;color:#0369a1">(จากบันทึกกิจกรรม)</span>` : ""}</td>
<td align="right" style="font-size:13px;font-weight:700;color:${s.color};white-space:nowrap">${s.label}</td></tr></table>
${facts.length ? `<div style="font-size:12px;color:#475569;margin-top:4px">${e(facts.join(" · "))}</div>` : ""}
${photos}
${a.causes.length ? `<div style="font-size:12px;margin-top:6px;color:#b91c1c">⚠️ ติดปัญหา: <b>${e(a.causes.join(", "))}</b></div>` : ""}${a.notes.length ? `<div style="font-size:12px;margin-top:6px">📝 ${e(a.notes.join(" · "))}</div>` : ""}</div>`;
    };
    let html = worked.map(card).join("");
    const miss: string[] = [
      ...notDone.map((a) => `${e(a.task)} ${e(a.plots.join(", "))} (${a.status === "moved" ? `เลื่อน${a.movedTo ? ` ${dm(a.movedTo)}` : ""}` : "ไม่ได้ทำ"}${a.causes.length ? `: ${e(a.causes.join(", "))}` : ""}${a.notes.length ? ` · ${e(a.notes[0])}` : ""})`),
      ...d.unreported.map((u) => `${e(u.taskName)} ${e(u.plots.join(", "))} (ยังไม่มีรายงาน${u.assignee ? ` · ${e(u.assignee)}` : ""})`),
    ];
    if (miss.length) html += `<div style="font-size:12px;color:#64748b">ไม่ได้ทำ/ยังไม่รายงาน ${miss.length} งาน: ${miss.join(" · ")}</div>`;
    if (!worked.length && !miss.length) html = `<div style="font-size:13px;color:#64748b">วันนี้ยังไม่มีรายงานผลงาน</div>`;
    body += sec("⑥ กิจกรรมวันนี้ พร้อมภาพหน้างาน", html);
  } else {
    body += sec("⑥ กิจกรรมวันนี้", `<div style="font-size:13px;color:#64748b">วันนี้ยังไม่มีรายงานผลงานจากทีม</div>`);
  }

  // step 49: what held the work up
  if (d.delays.length)
    body += sec(
      "⚠️ ปัญหา / สาเหตุที่ล่าช้า ไม่ได้ตามแผน",
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${d.delays
        .map(
          (x) =>
            `<tr><td style="padding:6px 8px;border-bottom:1px solid #fde2e2;font-size:13px;font-weight:700;color:#991b1b;white-space:nowrap;vertical-align:top;width:170px">${e(x.cause)} (${x.items.length})</td><td style="padding:6px 8px;border-bottom:1px solid #fde2e2;font-size:12px;color:#475569">${e(x.items.join(" · "))}</td></tr>`,
        )
        .join("")}</table>`,
    );

  // ⑦ tomorrow + follow-ups
  const next = d.nextPlan.slice(0, 10);
  let six = next.length
    ? `<div style="font-size:13px;line-height:1.7">${next
        .map((p) => `• ${e(p.taskName)}${p.plots.length ? ` ${e(p.plots.slice(0, 8).join(", "))}${p.plots.length > 8 ? "…" : ""}` : ""}${p.areaRai ? ` · ${rai(p.areaRai)} ไร่` : ""}${p.assignee ? ` · ${e(p.assignee)}` : ""}`)
        .join("<br>")}${d.nextPlan.length > next.length ? `<br><span style="color:#64748b">และอีก ${d.nextPlan.length - next.length} งาน</span>` : ""}</div>`
    : `<div style="font-size:13px;color:#64748b">ยังไม่มีแผนของพรุ่งนี้</div>`;
  const warn: string[] = [];
  for (const a of d.alerts) warn.push(`เช็กแปลง ${e(a.plantName)} รอบ ${dm(a.checkMonth)}: ด่วน ${a.urgent} · เฝ้าดู ${a.watch} แปลง`);
  if (d.unreported.length) warn.push(`ยังไม่มีรายงาน ${d.unreported.length} งาน`);
  if (warn.length) six += `<div style="font-size:12px;margin-top:8px;padding:8px 10px;border-radius:10px;background:#fef2f2;color:#991b1b">⚠️ ${warn.join("<br>⚠️ ")}</div>`;
  const nextIso = new Date(Date.parse(`${d.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  body += sec(`⑦ แผนพรุ่งนี้ (${shortThai(nextIso)}) และสิ่งที่ต้องติดตาม`, six);

  body += `</table>
${o.print ? "" : `<p style="margin:18px 0 4px;text-align:center">${emailButton(`${o.baseUrl}/report/tasks?date=${d.date}`, "เปิดรายงานเต็ม / PDF")}${emailButton(`${o.baseUrl}/map`, "ดูแผนที่ในระบบ", false)}</p>
<p style="margin:4px 0 0;font-size:11px;color:#64748b;text-align:center">📎 ไฟล์แนบ (พิมพ์ได้): รายงานกิจกรรมประจำวัน${money ? " + ภาพรวมผู้บริหาร YTD ทุก Plant" : ""}</p>`}
${money ? "" : `<p style="margin:8px 0 0;font-size:11px;color:#94a3b8;text-align:center">ฉบับนี้ไม่แสดงตัวเลขเงินตามสิทธิ์ของผู้รับ</p>`}`;
  return body;
}

export function dailyOpsText(d: DailyOps, baseUrl: string): string {
  return `${dailyOpsSubject(d)}\n${baseUrl}/report/tasks?date=${d.date}`;
}

/** Plan vs actual, one row per task (same rows as the old daily PDF section 1.1). */
function planTable(d: DailyOps): string {
  const rows: string[] = [];
  const cell = (v: string, extra = "") => `<td style="padding:6px 6px;border-bottom:1px solid #eef2f7;font-size:12px;vertical-align:top;${extra}">${v}</td>`;
  for (const a of d.activities) {
    if (a.fromDelivery) continue;
    const s = STATUS[a.status];
    const plan = a.planRai !== null ? `${rai(a.planRai)} ไร่` : a.qty.startsWith("เป้า") ? e(a.qty.split(" ได้ ")[0]) : "—";
    const actual = a.status === "moved" || a.status === "skipped" ? "ยังไม่ได้ทำ" : [a.actualRai !== null ? `${rai(a.actualRai)} ไร่` : "", a.qty.includes("ได้ ") ? e(`ได้ ${a.qty.split(" ได้ ")[1]}`) : ""].filter(Boolean).join(" · ") || "ทำแล้ว";
    const next = a.status === "done" ? "ปิดงาน" : a.movedTo ? `${dm(a.movedTo)} ${a.status === "partial" ? "เก็บตก" : "ทำต่อ"}` : e(a.notes[0] ?? "ติดตาม");
    const why = a.status !== "done" && (a.causes.length || a.notes.length) ? `<div style="font-size:11px;color:#b91c1c">⚠️ ${e([a.causes.join(", "), a.notes[0] ?? ""].filter(Boolean).join(" · "))}</div>` : "";
    rows.push(`<tr>${cell(`${e(a.task)} <b>${e(a.plantName)}${a.plots.length ? ` · ${e(a.plots.join(", "))}` : ""}</b>${a.extra ? ' <span style="color:#7c3aed">(นอกแผน)</span>' : ""}${a.fromActivity ? ' <span style="color:#0369a1">(จากบันทึกกิจกรรม)</span>' : ""}${a.who ? `<div style="font-size:11px;color:#64748b">${e(a.who)}</div>` : ""}`)}${cell(plan)}${cell(actual)}${cell(s.label, `font-weight:700;color:${s.color};white-space:nowrap`)}${cell(next + why)}</tr>`);
  }
  for (const u of d.unreported)
    rows.push(`<tr>${cell(`${e(u.taskName)}${u.plots.length ? ` <b>${e(u.plots.join(", "))}</b>` : ""}${u.assignee ? `<div style="font-size:11px;color:#64748b">ผู้รับผิดชอบ ${e(u.assignee)}</div>` : ""}`)}${cell("—")}${cell('<span style="color:#94a3b8">ไม่ได้รายงาน</span>')}${cell("ไม่มีรายงาน", "font-weight:700;color:#be123c;white-space:nowrap")}${cell("ติดตาม")}</tr>`);
  if (!rows.length) return "";
  const th = (v: string) => `<th style="background:#f1f5f9;padding:6px;font-size:11px;color:#475569;text-align:left">${v}</th>`;
  return `<div style="font-size:13px;font-weight:700;margin:12px 0 6px">รายการเทียบแผน</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>${th("งาน / แปลง")}${th("แผน")}${th("ทำจริง")}${th("ผล")}${th("ต่อไป")}</tr>${rows.join("")}</table>`;
}

// ---- step 57: daily targets + mini Gantt

const T_STATUS: Record<OpsTarget["status"], { label: string; color: string; bar: string }> = {
  done: { label: "✅ บรรลุ", color: "#047857", bar: "#16a34a" },
  partial: { label: "🟡 บางส่วน", color: "#b45309", bar: "#d97706" },
  moved: { label: "⏩ เลื่อน", color: "#b91c1c", bar: "#dc2626" },
  skipped: { label: "✖ ไม่ได้ทำ", color: "#b91c1c", bar: "#dc2626" },
  none: { label: "❗ ไม่มีรายงาน", color: "#be123c", bar: "#dc2626" },
  plan: { label: "รอทำ", color: "#64748b", bar: "#94a3b8" },
};

const qtyStr = (v: number | null, unit: string) => (v === null ? "—" : `${v.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ${e(unit)}`.trim());

function targetsBlock(d: DailyOps): string {
  const sc = d.targets.score;
  const tile = (label: string, value: string, sub: string, color: string) =>
    `<td width="25%" valign="top" style="padding:3px"><div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:10px">
<div style="font-size:11px;color:#64748b">${label}</div><div style="font-size:19px;font-weight:700;margin:2px 0;color:${color}">${value}</div><div style="font-size:11px;color:#64748b">${sub}</div></div></td>`;
  const pct = sc.total ? Math.round((sc.done / sc.total) * 100) : 0;
  const tiles = [
    tile("เป้าที่บรรลุ", `${sc.done} / ${sc.total}`, `${pct}% ของเป้าวันนี้`, pct >= 80 ? "#047857" : pct >= 50 ? "#b45309" : "#b91c1c"),
    tile("ทำได้บางส่วน", `${sc.partial} งาน`, "ต้องเก็บตก", "#b45309"),
    tile("ไม่ได้ทำ / ไม่มีรายงาน", `${sc.missed} งาน`, "ดูสาเหตุในตาราง", sc.missed ? "#b91c1c" : "#047857"),
    sc.tonsTarget > 0
      ? tile("ตัด (ตัน) เทียบเป้า", `${tons(sc.tonsActual)}`, `เป้า ${tons(sc.tonsTarget)} ตัน · ${Math.round((sc.tonsActual / sc.tonsTarget) * 100)}%`, sc.tonsActual >= sc.tonsTarget * 0.95 ? "#047857" : "#b45309")
      : "",
  ].filter(Boolean);
  const bar = (p: number, color: string) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:#e2e8f0;border-radius:4px;height:8px;font-size:0;line-height:0"><div style="width:${Math.max(0, Math.min(100, p))}%;background:${color};height:8px;border-radius:4px;font-size:0;line-height:0">&nbsp;</div></td></tr></table>`;
  const cell = (v: string, extra = "") => `<td style="padding:6px 5px;border-bottom:1px solid #eef2f7;font-size:12px;vertical-align:top;${extra}">${v}</td>`;
  const rows = d.targets.today
    .map((t, i) => {
      const st = PLAN_STYLE[t.planType] ?? PLAN_STYLE.other;
      const ts = T_STATUS[t.status];
      const p = t.target && t.target > 0 && t.actual !== null ? (t.actual / t.target) * 100 : t.status === "done" ? 100 : 0;
      const where = [t.plantName, t.plot].filter(Boolean).join(" · ");
      const why = [t.cause, t.note].filter(Boolean).join(" · ");
      const moved = t.movedTo ? ` → ${dm(t.movedTo)}` : "";
      return `<tr>${cell(String(i + 1), "color:#94a3b8;width:16px")}${cell(`${st.icon} ${e(t.task)} <b>${e(where)}</b>${t.who ? `<div style="font-size:11px;color:#64748b">${e(t.who)}</div>` : ""}`)}${cell(qtyStr(t.target, t.unit), "white-space:nowrap;text-align:right")}${cell(`${qtyStr(t.actual, t.unit)}${t.fromDelivery ? '<div style="font-size:10px;color:#94a3b8">จากใบส่งมอบ</div>' : ""}`, "white-space:nowrap;text-align:right")}${cell(`${bar(p, ts.bar)}<div style="font-size:10px;color:#64748b;text-align:right">${t.target ? `${Math.round(p)}%` : ""}</div>`, "width:70px")}${cell(`<b style="color:${ts.color};white-space:nowrap">${ts.label}${moved}</b>${why ? `<div style="font-size:11px;color:#b91c1c">⚠️ ${e(why)}</div>` : ""}`)}</tr>`;
    })
    .join("");
  const th = (v: string, right = false) => `<th style="background:#f1f5f9;padding:6px 5px;font-size:11px;color:#475569;text-align:${right ? "right" : "left"}">${v}</th>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${tiles.join("")}</tr></table>
<div style="font-size:11px;color:#94a3b8;margin:4px 0 8px">เป้า = งานใน "แผนรายวัน" ของวันนี้ · บรรลุ = ทำได้ 95% ของเป้าขึ้นไป</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>${th("#")}${th("เป้าวันนี้ / ผู้รับผิดชอบ")}${th("เป้า", true)}${th("ได้", true)}${th("")}${th("ผล / ติดอะไร")}</tr>${rows}</table>`;
}

const G_CELL: Record<Exclude<OpsGanttRow["cells"][number], "">, string> = {
  done: "background:#16a34a",
  partial: "background:#f59e0b",
  missed: "background:#dc2626",
  moved: "background:#fca5a5;border:1px solid #dc2626",
  plan: "background:#ffffff;border:1px dashed #64748b",
};

function ganttBlock(d: DailyOps): string {
  const days = d.targets.days;
  const head = days
    .map((x) => {
      const p = parts(x);
      const today = x === d.date;
      return `<th style="padding:4px 1px;font-size:10px;font-weight:${today ? 700 : 400};color:${today ? "#1f5a2e" : "#64748b"};text-align:center;${today ? "background:#ecfdf5;" : ""}">${DOW_SHORT[p.dow]}<br>${p.d}${today ? "<br>วันนี้" : ""}</th>`;
    })
    .join("");
  const rows = d.targets.gantt
    .map((r) => {
      const st = PLAN_STYLE[r.planType] ?? PLAN_STYLE.other;
      const cells = r.cells
        .map((c, i) => {
          const bg = days[i] === d.date ? "background:#f0fdf4;" : "";
          return `<td style="padding:5px 2px;border-bottom:1px solid #eef2f7;${bg}">${c ? `<div style="height:14px;border-radius:3px;${G_CELL[c]};font-size:0;line-height:0">&nbsp;</div>` : '<div style="height:14px;font-size:0;line-height:0">&nbsp;</div>'}</td>`;
        })
        .join("");
      const tone = r.tagTone === "ok" ? "background:#dcfce7;color:#15803d" : r.tagTone === "late" ? "background:#fee2e2;color:#b91c1c" : "background:#f1f5f9;color:#475569";
      return `<tr><td style="padding:5px 6px 5px 0;border-bottom:1px solid #eef2f7;font-size:12px;white-space:nowrap">${st.icon} ${st.label} <b>${e(r.label)}</b></td>${cells}<td style="padding:5px 0 5px 6px;border-bottom:1px solid #eef2f7;text-align:right"><span style="display:inline-block;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;${tone}">${e(r.tag)}</span></td></tr>`;
    })
    .join("");
  const key = (style: string, label: string) =>
    `<span style="display:inline-block;margin-right:10px;font-size:11px;color:#475569"><span style="display:inline-block;width:14px;height:10px;border-radius:2px;vertical-align:middle;${style}"></span> ${label}</span>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;table-layout:fixed"><tr><th style="width:150px"></th>${head}<th style="width:72px"></th></tr>${rows}</table>
<div style="margin-top:6px">${key(G_CELL.done, "เสร็จ")}${key(G_CELL.partial, "บางส่วน")}${key(G_CELL.missed, "ไม่ได้ทำ")}${key(G_CELL.moved, "เลื่อน")}${key(G_CELL.plan, "แผนล่วงหน้า")}</div>
<div style="font-size:11px;color:#94a3b8;margin-top:2px">1 แถว = ประเภทงาน + แปลงหลัก · ดึงจากแผนรายวัน 3 วันก่อน ถึง 3 วันข้างหน้า · ช่องว่าง = ไม่ได้วางแผนวันนั้น</div>`;
}
