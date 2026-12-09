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

export interface MapWorkspaceProps {
  plots: MapPlot[];
  scopeName: string;
  canEdit: boolean;
  ready: boolean;
  today: string;
}
