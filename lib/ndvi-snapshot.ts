import { decodePng, encodePngRgba } from "@/lib/png";
import type { PolygonGeometry } from "@/lib/geo";

/**
 * Step 41: one PNG per NDVI pull, kept in storage so every pull can be looked
 * at later. Built on the server from the stored NDVI tiles (no browser needed):
 * dark background, NDVI colours inside the plots, white plot outlines.
 */
export interface SnapshotTile {
  bbox: [number, number, number, number];
  width: number;
  height: number;
  png: string;
}

const MAX_SIDE = 2400;
const BG = [30, 41, 59]; // slate-800

export function buildNdviSnapshot(tiles: SnapshotTile[], outlines: PolygonGeometry[]): Buffer | null {
  if (!tiles.length) return null;
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  let dLng = Infinity;
  let dLat = Infinity;
  for (const t of tiles) {
    w = Math.min(w, t.bbox[0]);
    s = Math.min(s, t.bbox[1]);
    e = Math.max(e, t.bbox[2]);
    n = Math.max(n, t.bbox[3]);
    dLng = Math.min(dLng, (t.bbox[2] - t.bbox[0]) / t.width);
    dLat = Math.min(dLat, (t.bbox[3] - t.bbox[1]) / t.height);
  }
  const baseW = Math.ceil((e - w) / dLng);
  const baseH = Math.ceil((n - s) / dLat);
  const scale = Math.max(1, Math.min(4, Math.floor(MAX_SIDE / Math.max(baseW, baseH))));
  const W = baseW * scale;
  const H = baseH * scale;
  const px = (e - w) / W;
  const py = (n - s) / H;
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    out[i * 4] = BG[0];
    out[i * 4 + 1] = BG[1];
    out[i * 4 + 2] = BG[2];
    out[i * 4 + 3] = 255;
  }

  for (const t of tiles) {
    const img = decodePng(Buffer.from(t.png, "base64"));
    const ch = img.channels;
    const [tw, ts, te, tn] = t.bbox;
    const c0 = Math.max(0, Math.floor((tw - w) / px));
    const c1 = Math.min(W - 1, Math.ceil((te - w) / px));
    const r0 = Math.max(0, Math.floor((n - tn) / py));
    const r1 = Math.min(H - 1, Math.ceil((n - ts) / py));
    for (let r = r0; r <= r1; r++) {
      const lat = n - (r + 0.5) * py;
      const sr = Math.floor(((tn - lat) / (tn - ts)) * img.height);
      if (sr < 0 || sr >= img.height) continue;
      for (let c = c0; c <= c1; c++) {
        const lng = w + (c + 0.5) * px;
        const sc = Math.floor(((lng - tw) / (te - tw)) * img.width);
        if (sc < 0 || sc >= img.width) continue;
        const si = (sr * img.width + sc) * ch;
        const a = ch === 4 ? img.data[si + 3] / 255 : ch === 2 ? img.data[si + 1] / 255 : 1;
        if (a <= 0) continue;
        const rgb = ch >= 3 ? [img.data[si], img.data[si + 1], img.data[si + 2]] : [img.data[si], img.data[si], img.data[si]];
        const o = (r * W + c) * 4;
        for (let k = 0; k < 3; k++) out[o + k] = Math.round(out[o + k] * (1 - a) + rgb[k] * a);
      }
    }
  }

  const thick = Math.max(1, Math.round(scale / 2));
  const dot = (x: number, y: number) => {
    for (let yy = y - thick + 1; yy <= y + thick - 1; yy++) {
      if (yy < 0 || yy >= H) continue;
      for (let xx = x - thick + 1; xx <= x + thick - 1; xx++) {
        if (xx < 0 || xx >= W) continue;
        const o = (yy * W + xx) * 4;
        out[o] = 255;
        out[o + 1] = 255;
        out[o + 2] = 255;
      }
    }
  };
  for (const g of outlines) {
    for (const ring of g.coordinates ?? []) {
      for (let i = 0; i + 1 < ring.length; i++) {
        const x0 = (ring[i][0] - w) / px;
        const y0 = (n - ring[i][1]) / py;
        const x1 = (ring[i + 1][0] - w) / px;
        const y1 = (n - ring[i + 1][1]) / py;
        const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
        for (let k = 0; k <= steps; k++) {
          dot(Math.round(x0 + ((x1 - x0) * k) / steps), Math.round(y0 + ((y1 - y0) * k) / steps));
        }
      }
    }
  }
  return encodePngRgba(W, H, out);
}
