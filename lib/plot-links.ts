/**
 * Links to the plot detail pages (step 23). Safe to import from client components.
 *
 * Sub-plot names like "A1-1", "A1-2" belong to the main plot "A1"; the group page
 * shows every sub-plot of A1 together. Names without that pattern (e.g. "S12 · สมชาย")
 * simply have no group.
 */

/** "A1-1" → "A1", "B3-3 (ฝั่งตะวันตก)" → "B3", "S12 · สมชาย" → null */
export function plotGroupOf(name: string | null | undefined): string | null {
  if (!name) return null;
  const m = /^\s*([A-Za-z฀-๿]{1,6}\s*\d+)\s*-\s*\d+/.exec(name);
  return m ? m[1].replace(/\s+/g, "").toUpperCase() : null;
}

export function plotHref(subPlotId: string): string {
  return `/plots/${subPlotId}`;
}

export function plotGroupHref(plantId: string, group: string): string {
  return `/plots/group/${plantId}/${encodeURIComponent(group)}`;
}
