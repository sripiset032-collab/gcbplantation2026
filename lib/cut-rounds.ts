/**
 * Step 36: a harvest round is "complete" only when the rai cut since the previous complete round
 * reaches the planted area (tid: count the next cut plan from the latest cut that finished the whole area).
 * Partial cuts (e.g. 2 ไร่ of 30) add up until the round is complete.
 */

/** A round counts as complete at 95% of the planted rai (edge strips / measuring error). */
export const CUT_COMPLETE_RATIO = 0.95;

export interface CutEvent {
  date: string;
  /** null = rai not recorded → treated as a full cut (old deliveries without "ไร่ที่ตัด") */
  rai: number | null;
}

export interface CutRoundState {
  /** date the latest complete round finished */
  lastFull: string | null;
  /** first cut day of the latest complete round (step 40: watering counts from it) */
  lastFullStart: string | null;
  /** rai cut in the round still in progress (0 = none) */
  currentRai: number;
  /** first cut date of the round in progress */
  currentSince: string | null;
  /** rai that makes a full round (planted rai, else plot area) */
  target: number;
  /** complete rounds counted */
  rounds: number;
}

export function cutRounds(events: CutEvent[], target: number): CutRoundState {
  // One value per day: the biggest record of that day (a delivery and a calendar report of the same cut are not added twice)
  const byDay = new Map<string, number | null>();
  for (const e of events) {
    if (!e.date) continue;
    const prev = byDay.get(e.date);
    if (e.rai === null || prev === null) byDay.set(e.date, null);
    else byDay.set(e.date, Math.max(prev ?? 0, e.rai));
  }
  const days = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  let lastFull: string | null = null;
  let lastFullStart: string | null = null;
  let acc = 0;
  let since: string | null = null;
  let rounds = 0;
  for (const [date, rai] of days) {
    if (since === null) since = date;
    acc += rai ?? target;
    if (rai === null || target <= 0 || acc >= target * CUT_COMPLETE_RATIO) {
      lastFull = date;
      lastFullStart = since;
      rounds++;
      acc = 0;
      since = null;
    }
  }
  return { lastFull, lastFullStart, currentRai: Math.round(acc * 100) / 100, currentSince: since, target, rounds };
}
