/** Step 24c: การให้น้ำต้องครบทุกไร่ของแปลง — นับเป็นรอบ (สะสมไร่ที่ให้น้ำจนครบพื้นที่ = 1 รอบ) */

export const WATERING_WORDS = ["ให้น้ำ", "รดน้ำ", "สูบน้ำ"];

export function isWateringTask(taskName: string): boolean {
  return WATERING_WORDS.some((w) => taskName.includes(w));
}

export interface WateringRecord {
  key: string;
  subPlotId: string;
  date: string;
  rai: number;
}

export interface WateringStatus {
  subPlotId: string;
  areaRai: number;
  /** ไร่ที่ให้น้ำแล้วในรอบปัจจุบัน (ยังไม่ครบ) */
  currentRai: number;
  /** วันที่เริ่มรอบปัจจุบัน */
  roundStart: string | null;
  lastDate: string | null;
  completedRounds: number;
  lastCompleteDate: string | null;
}

/** Rounds per plot; records of `excludeKey` (the activity being edited) are left out. */
export function wateringStatus(records: WateringRecord[], areaOf: Map<string, number>, excludeKey?: string | null): Map<string, WateringStatus> {
  const byPlot = new Map<string, WateringRecord[]>();
  for (const r of records) {
    if (excludeKey && r.key === excludeKey) continue;
    const list = byPlot.get(r.subPlotId) ?? [];
    list.push(r);
    byPlot.set(r.subPlotId, list);
  }
  const out = new Map<string, WateringStatus>();
  for (const [id, list] of byPlot) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    const area = areaOf.get(id) ?? 0;
    const s: WateringStatus = { subPlotId: id, areaRai: area, currentRai: 0, roundStart: null, lastDate: null, completedRounds: 0, lastCompleteDate: null };
    for (const r of list) {
      if (!s.roundStart) s.roundStart = r.date;
      s.currentRai += r.rai;
      s.lastDate = r.date;
      if (area > 0 && s.currentRai >= area * 0.98) {
        s.completedRounds += 1;
        s.lastCompleteDate = r.date;
        s.currentRai = 0;
        s.roundStart = null;
      }
    }
    s.currentRai = Math.round(s.currentRai * 100) / 100;
    out.set(id, s);
  }
  return out;
}
