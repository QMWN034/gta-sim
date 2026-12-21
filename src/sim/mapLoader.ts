export interface BakedRoad {
  id: number;
  name: string;
  type: string;
  width: number;
  lanes?: number;
  oneway: boolean;
  elevated?: boolean;
  elevation: number;
  points: [number, number][];
}

export interface BakedBuilding {
  height: number;
  footprint: [number, number][];
  pts?: [number, number][];
}

export interface BakedMap {
  name?: string;
  roads: BakedRoad[];
  buildings: BakedBuilding[];
}

export interface RoadCorridor {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  yStart: number;
  yEnd: number;
  halfW: number;
  name: string;
  isElevated: boolean;
  isRamp: boolean;
}

export async function loadBakedMap(url = '/maps/downtown-core.json'): Promise<BakedMap> {
  const res = await fetch(url, { cache: 'force-cache' });
  if (!res.ok) throw new Error(`Failed to load map ${url}: ${res.status}`);
  return (await res.json()) as BakedMap;
}

export function clampToCorridors(
  x: number,
  z: number,
  refY: number,
  corridors: RoadCorridor[],
  extraCornerRadius = 0
) {
  if (!corridors.length) return null;

  let best: { cx: number; cz: number; dist: number; y: number; seg: RoadCorridor } | null = null;
  let bestScore = Infinity;

  for (let i = 0; i < corridors.length; i++) {
    const seg = corridors[i];
    const vx = seg.bx - seg.ax;
    const vz = seg.bz - seg.az;
    const lenSq = vx * vx + vz * vz || 1e-6;
    const u = Math.max(0, Math.min(1, ((x - seg.ax) * vx + (z - seg.az) * vz) / lenSq));
    const cx = seg.ax + vx * u;
    const cz = seg.az + vz * u;
    const dist = Math.hypot(x - cx, z - cz);
    const y = seg.yStart + (seg.yEnd - seg.yStart) * u;
    const layerPenalty = seg.isRamp ? 0 : Math.abs(y - refY) * 3.0;
    const score = dist + layerPenalty;

    if (score < bestScore) {
      bestScore = score;
      best = { cx, cz, dist, y, seg };
    }
  }

  if (!best) return null;

  const cornerBonus = best.seg.isElevated ? 0 : extraCornerRadius;
  const maxHalfW = Math.max(1.8, best.seg.halfW - 0.6 + cornerBonus);
  if (best.dist > maxHalfW) {
    const ratio = maxHalfW / Math.max(best.dist, 1e-5);
    return {
      x: best.cx + (x - best.cx) * ratio,
      z: best.cz + (z - best.cz) * ratio,
      y: best.y,
      clamped: true,
      seg: best.seg,
    };
  }

  return { x, z, y: best.y, clamped: false, seg: best.seg };
}
