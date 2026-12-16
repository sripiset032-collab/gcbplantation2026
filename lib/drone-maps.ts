/**
 * Drone orthophoto maps shown on /map as one large image over the satellite view.
 *
 * huai-rae-drone.webp was georeferenced against SCG's ห้วยแร่ lease map
 * (UTM 47N / WGS84 grid, 1:4000) and checked against Sentinel-2: about 2 m
 * average error, at most about 10 m. It is warped north-up, so plain
 * lat/lng bounds place it correctly. White margins are transparent.
 */
export interface DroneMap {
  id: string;
  /** Shown in the layer switcher. */
  name: string;
  /** Plant source the map covers (plants.source). */
  source: string;
  url: string;
  /** The original picture, for "open full image". */
  originalUrl: string;
  /** [[south, west], [north, east]] */
  bounds: [[number, number], [number, number]];
}

export const DRONE_MAPS: DroneMap[] = [
  {
    id: "huai-rae",
    name: "ภาพโดรนห้วยแร่",
    source: "ห้วยแร่",
    url: "/maps/huai-rae-drone.webp",
    originalUrl: "/maps/huai-rae-drone-original.jpg",
    bounds: [
      [14.5880352, 100.7782228],
      [14.6057693, 100.8169223],
    ],
  },
];
