import type { SupabaseClient } from "@supabase/supabase-js";
import { planTypeOf, workArea, type ScheduledTask } from "@/lib/crop-tasks";
import { dayLabel, extraWho, qtyText, type DayExtra, type DayPlanRow } from "@/lib/day-plan";
import type { LineMessage } from "@/lib/line";

/** Step 61: the plan of one day as one LINE card (pushed when the plan is sent, and every morning). No money figures. */

/** LINE rejects bubbles over 30 KB, so rows and text lengths are capped. */
const MAX_ROWS = 20;
const ICON: Record<string, string> = { water: "💧", stump: "🪵", cut: "✂️", fertilizer: "🌱", replant: "🌿", planting: "🌾", disc3: "🚜", disc7: "🚜", rotary: "🚜" };

const cut = (s: string, n: number) => {
  const chars = [...s];
  return chars.length > n ? `${chars.slice(0, n - 1).join("")}…` : s;
};
const rai = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });

export interface DayLineRow {
  icon: string;
  name: string;
  where: string;
  target: string;
  who: string;
  note: string;
  late: boolean;
}

/** Hand-added tasks first, then assigned calendar tasks grouped by task + source + person. */
export function dayLineRows(
  plan: Pick<DayPlanRow, "extras"> | null,
  tasks: ScheduledTask[],
  names: { plant: Map<string, string>; plot: Map<string, string> },
): { rows: DayLineRow[]; unassigned: number } {
  const rows: DayLineRow[] = (plan?.extras ?? []).map((e: DayExtra) => ({
    icon: ICON[e.plan_type ?? ""] ?? "📋",
    name: e.task_name,
    where: (e.sub_plot_id && names.plot.get(e.sub_plot_id)) || names.plant.get(e.plant_id) || "",
    target: qtyText(e.qty, e.unit),
    who: extraWho(e),
    note: e.note ?? "",
    late: false,
  }));
  const groups = new Map<string, ScheduledTask[]>();
  let unassigned = 0;
  for (const t of tasks) {
    if (!t.assignment?.assigneeId) {
      unassigned++;
      continue;
    }
    const k = `${t.assignment.assigneeId}|${t.template.code}|${t.subPlot.source}|${t.status === "overdue"}`;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  for (const list of groups.values()) {
    const t = list[0];
    rows.push({
      icon: ICON[planTypeOf(t.template.kind)] ?? "📋",
      name: t.template.name,
      where: `${t.subPlot.source} · ${list.map((x) => x.subPlot.name).join(", ")}`,
      target: `${rai(list.reduce((s, x) => s + workArea(x.subPlot), 0))} ไร่`,
      who: t.assignment!.assigneeName,
      note: "",
      late: t.status === "overdue",
    });
  }
  return { rows, unassigned };
}

export async function loadPlaceNames(db: SupabaseClient, subPlots: { id: string; source: string; name: string }[]) {
  const { data } = await db.from("plants").select("id, name, source");
  return {
    plant: new Map(((data ?? []) as { id: string; name: string; source?: string | null }[]).map((p) => [p.id, p.source || p.name])),
    plot: new Map(subPlots.map((s) => [s.id, `${s.source} · ${s.name}`])),
  };
}

export function dayPlanLineMessage(i: {
  date: string;
  today: string;
  rows: DayLineRow[];
  unassigned: number;
  note: string;
  baseUrl: string;
}): LineMessage {
  const title = i.date === i.today ? "แผนงานวันนี้" : "แผนงานรายวัน";
  const shown = i.rows.slice(0, MAX_ROWS);
  const small = (text: string, color = "#64748b") => ({ type: "text", text, size: "xs", wrap: true, color });
  const body: LineMessage[] = [];
  if (i.note.trim())
    body.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#f0fdf4",
      cornerRadius: "8px",
      paddingAll: "10px",
      contents: [{ type: "text", text: cut(i.note.trim(), 500), size: "sm", wrap: true, color: "#14532d" }],
    });
  shown.forEach((r, n) => {
    body.push({
      type: "box",
      layout: "vertical",
      margin: "lg",
      spacing: "xs",
      contents: [
        {
          type: "text",
          text: cut(`${n + 1}. ${r.icon} ${r.name}${r.target ? ` · ${r.target}` : ""}`, 100),
          size: "sm",
          weight: "bold",
          wrap: true,
          color: "#0f172a",
        },
        ...(r.where ? [small(cut(`📍 ${r.where}`, 160))] : []),
        small(cut(`👤 ${r.who || "ยังไม่ได้มอบหมาย"}`, 120), r.who ? "#166534" : "#b45309"),
        ...(r.late ? [small("⚠️ เลยกำหนดแล้ว", "#b91c1c")] : []),
        ...(r.note.trim() ? [small(cut(`📝 ${r.note.trim()}`, 160))] : []),
      ],
    });
  });
  const more = [
    i.rows.length > shown.length ? `และอีก ${i.rows.length - shown.length} งาน ดูในแอป` : "",
    i.unassigned ? `งานจากปฏิทินที่ยังไม่มอบหมาย ${i.unassigned} แปลง` : "",
  ].filter(Boolean);
  if (more.length) body.push({ type: "separator", margin: "lg" }, { ...small(more.join(" · ")), margin: "md" });

  return {
    type: "flex",
    altText: cut(`📋 ${title} ${dayLabel(i.date)} · ${i.rows.length} งาน: ${i.rows.map((r) => r.name).join(", ")}`, 300),
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#1f5a2e",
        paddingAll: "16px",
        contents: [
          { type: "text", text: `GCB Plantation · ${title}`, color: "#d1fae5", size: "sm" },
          { type: "text", text: dayLabel(i.date), color: "#ffffff", size: "lg", weight: "bold", wrap: true },
          { type: "text", text: `${i.rows.length} งาน`, color: "#d1fae5", size: "sm" },
        ],
      },
      body: { type: "box", layout: "vertical", contents: body },
      // LINE buttons need an https link
      ...(i.baseUrl.startsWith("https://")
        ? {
            footer: {
              type: "box",
              layout: "vertical",
              contents: [
                { type: "button", style: "primary", color: "#1f5a2e", height: "sm", action: { type: "uri", label: "เปิดงานวันนี้ / รายงานผล", uri: `${i.baseUrl}/tasks/today` } },
              ],
            },
          }
        : {}),
    },
  };
}
