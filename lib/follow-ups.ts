import type { FollowUp } from "@/components/dashboard/follow-ups";
import type { StageOverview } from "@/lib/dashboard-overview";
import type { MonthPoint } from "@/lib/dashboard-trends";
import type { MonthCompare } from "@/lib/sales-targets";
import { formatNumber, formatPercent, formatTonNumber } from "@/lib/format";

const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** Step 25c — rules that turn the numbers into a short to-do list. */
export function buildFollowUps(opts: {
  today: string;
  stages: StageOverview[];
  month: MonthCompare;
  months: MonthPoint[];
  pendingPo: number;
  canPlan: boolean;
  q: string;
}): FollowUp[] {
  const { today, stages, month, months, pendingPo, canPlan, q } = opts;
  const items: FollowUp[] = [];
  const mLabel = MONTHS[Number(today.slice(5, 7)) - 1];

  // 1) stages behind plan (biggest gap first)
  stages
    .map((s) => ({ s, gapRai: s.planRai - s.doneRai, gapPct: s.planPercent - s.donePercent }))
    .filter((g) => g.gapPct >= 5)
    .sort((a, b) => b.gapRai - a.gapRai)
    .slice(0, 2)
    .forEach(({ s, gapRai, gapPct }) =>
      items.push({
        icon: "sprout",
        text: `เร่ง${s.name} ช้ากว่าแผน ${formatNumber(gapRai)} ไร่`,
        level: gapPct >= 15 ? "urgent" : "important",
        href: `/activities${q}`,
      }),
    );

  // 2) delivery pace this month
  const t = month.total;
  if (t.targetTons > 0) {
    const day = Number(today.slice(8, 10));
    const y = Number(today.slice(0, 4));
    const m = Number(today.slice(5, 7));
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const expected = (t.targetTons * day) / days;
    if (t.actualTons < expected * 0.9) {
      items.push({
        icon: "truck",
        text: `ติดตามการส่งมอบเดือน ${mLabel} ส่งแล้ว ${formatTonNumber(t.actualTons)} จากเป้า ${formatTonNumber(t.targetTons)} ตัน`,
        level: t.actualTons < expected * 0.5 ? "urgent" : "important",
        href: canPlan ? "/targets" : `/deliveries${q}`,
      });
    } else {
      items.push({ icon: "truck", text: `การส่งมอบเดือน ${mLabel} เป็นไปตามแผน (${formatTonNumber(t.actualTons)} ตัน)`, level: "ok", href: `/deliveries${q}` });
    }
  } else if (canPlan) {
    items.push({ icon: "target", text: `ยังไม่ได้ตั้งเป้ายอดขายเดือน ${mLabel}`, level: "important", href: "/targets" });
  }

  // 3) cost jump vs last month
  const now = months[months.length - 1];
  const prev = months[months.length - 2];
  if (now && prev && prev.cost > 0 && now.cost > prev.cost * 1.15) {
    items.push({
      icon: "coins",
      text: `ตรวจสอบต้นทุนเดือนนี้ สูงกว่าเดือนก่อน +${formatPercent(((now.cost - prev.cost) / prev.cost) * 100)}`,
      level: "important",
      href: `/expenses${q}`,
    });
  }

  // 4) PO waiting for proof
  if (pendingPo > 0) {
    items.push({ icon: "po", text: `รอหลักฐาน PO ${pendingPo} รายการ`, level: pendingPo >= 5 ? "urgent" : "important", href: `/deliveries${q}` });
  }

  const order = { urgent: 0, important: 1, ok: 2 } as const;
  return items.sort((a, b) => order[a.level] - order[b.level]).slice(0, 5);
}
