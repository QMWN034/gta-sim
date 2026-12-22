export interface BakedRoad {
  id: number;
  name: string;
  type?: string;
  lanes?: number;
  oneway?: boolean;
  width?: number;
  elevation?: number;
  points: [number, number][];
}

export interface BakedBuilding {
  id?: number | string;
  height?: number;
  footprint?: [number, number][];
  pts?: [number, number][];
}

export interface BakedMapData {
  roads: BakedRoad[];
  buildings?: BakedBuilding[];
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
  type: string;
  lanes: number;
  oneway: boolean;
  isElevated: boolean;
  isRamp: boolean;
}

export async function loadBakedMap(url: string): Promise<BakedMapData> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load map: ${res.status}`);
  return (await res.json()) as BakedMapData;
}

export function clampToCorridors(
  x: number,
  z: number,
  refY: number,
  corridors: RoadCorridor[]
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

    // Smooth layer hysteresis: keep ramps accessible from both ground & elevated deck,
    // while preventing ground roads from snapping you down mid-bridge
    const yDiff = Math.abs(y - refY);
    if (!seg.isRamp && yDiff > 4.2) continue;
    const layerPenalty = seg.isRamp ? yDiff * 0.9 + dist * 0.25 : yDiff * 2.0;
    const score = dist + layerPenalty;

    if (score < bestScore) {
      bestScore = score;
      best = { cx, cz, dist, y, seg };
    }
  }

  if (!best) return null;

  const maxHalfW = Math.max(2.2, best.seg.halfW - 0.65);
  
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

export function resolveBarrierSlide(
  x: number,
  z: number,
  y: number,
  radius: number,
  corridors: RoadCorridor[],
  intersections: Array<{ x: number; z: number; y: number }>
) {
  let outX = x;
  let outZ = z;
  let hit = false;

  for (const c of corridors) {
    const segY = (c.yStart + c.yEnd) * 0.5;
    if (Math.abs(segY - y) > 3.2) continue;

    const vx = c.bx - c.ax;
    const vz = c.bz - c.az;
    const lenSq = vx * vx + vz * vz;
    if (lenSq < 1e-4) continue;

    const t = Math.max(0, Math.min(1, ((outX - c.ax) * vx + (outZ - c.az) * vz) / lenSq));
    const cx = c.ax + vx * t;
    const cz = c.az + vz * t;

    // Skip curb/barrier push inside intersection aprons or ramp merge throats
    const inOpening =
      c.isRamp ||
      intersections.some((n) => Math.hypot(cx - n.x, cz - n.z) < (c.halfW || 5) + 12.5);
    if (inOpening) continue;

    const dx = outX - cx;
    const dz = outZ - cz;
    const dist = Math.hypot(dx, dz) || 1e-4;
    const limit = Math.max(2.0, (c.halfW || 5) - radius * 0.35);

    if (dist > limit) {
      const push = dist - limit;
      outX -= (dx / dist) * push;
      outZ -= (dz / dist) * push;
      hit = true;
    }
  }

  return { x: outX, z: outZ, hit };
}
