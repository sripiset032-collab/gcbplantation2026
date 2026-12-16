import type { WorkCircle } from "@/lib/work-areas";
import type { PolygonGeometry } from "@/lib/geo";

export interface MapPlot {
  id: string;
  plantId: string;
  plantName: string;
  name: string;
  cropType: string;
  /** area recorded in the system (sub_plots.area_rai) */
  areaRai: number;
  plantingDate: string | null;
  lastCutDate: string | null;
  boundary: PolygonGeometry | null;
  /** area measured from the drawn boundary */
  boundaryAreaRai: number | null;
  boundaryUpdatedAt: string | null;
}

export interface WorkItem {
  id: string;
  subPlotId: string;
  date: string | null;
  taskName: string;
  stageIndex: number;
  circles: WorkCircle[];
  /** step 34: drawn in a crop-task report (link to the daily report) */
  report?: { date: string; reporter: string } | null;
}

export interface NdviSceneMeta {
  id: string;
  plantId: string;
  date: string;
  validRatio: number | null;
}

/** step 41: one row per "ดึงภาพล่าสุด" press */
export interface NdviPull {
  id: string;
  plantId: string;
  sceneId: string | null;
  sceneDate: string;
  pulledAt: string;
  plots: number;
  meanNdvi: number | null;
  validRatio: number | null;
  snapshotUrl: string | null;
}

export interface MapWorkspaceProps {
  plots: MapPlot[];
  scopeName: string;
  canEdit: boolean;
  /** step 43: ติ๊ก "ปรับพื้นที่ในระบบ" ได้เฉพาะ PM */
  canEditArea?: boolean;
  ready: boolean;
  today: string;
  /** step 22 */
  growthReady: boolean;
  ndviConfigured: boolean;
  ndviScenes: NdviSceneMeta[];
  /** plants in scope that have drawn plots (for "fetch NDVI") */
  ndviPlants: { id: string; name: string }[];
  /** sub-plot id → latest survey date + number of rounds */
  surveySummary: Record<string, { lastDate: string; rounds: number }>;
  writablePlantIds: string[];
  /** step 23: sub-plot to select and zoom to when the page opens (?focus=<id>) */
  focusId?: string | null;
  /** ?layer=… to open a layer directly (e.g. "work" from the activities page) */
  initialLayer?: string | null;
  /** step 27: activity rows that have circles drawn (last 120 days) */
  workItems?: WorkItem[];
  /** step 41 */
  ndviPulls?: NdviPull[];
  ndviPullsReady?: boolean;
}
