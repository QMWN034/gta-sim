import { getIntersectionPhase, type RoadAxis, type SignalColor } from './trafficSignals';

export { axisOfVector, getDirectionSignal, getIntersectionPhase, isIntersectionStopSign, signalHex } from './trafficSignals';
export type { DirectionSignal, IntersectionSignalSnapshot, RoadAxis, SignalColor } from './trafficSignals';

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
  id: number;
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
  isGore?: boolean;
  nextIds?: number[];
  prevIds?: number[];
  /** Optional intersection index located near the end (b) of this corridor */
  endIntersection?: number;
  /** Optional intersection index located near the start (a) of this corridor */
  startIntersection?: number;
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

  let best: { cx: number; cz: number; dist: number; y: number; seg: RoadCorridor; u: number } | null = null;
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

    // Strict layer separation: NEVER suck a ground driver up onto an elevated ramp or highway!
    // Players can only enter a ramp at its ground-level street apron (y < 2.2) OR from the top deck (refY > 7.8).
    const yDiff = Math.abs(y - refY);
    if (!seg.isRamp) {
      if (yDiff > 3.6) continue;
    } else {
      const onStreetApron = refY < 2.5 && y < 2.1 && dist <= seg.halfW + 1.8;
      const onTopMerge = refY > 7.5 && y > 7.6 && dist <= seg.halfW + 3.5;
      const alreadyOnRamp = yDiff <= 1.9 && dist <= seg.halfW + 2.2;
      if (!onStreetApron && !onTopMerge && !alreadyOnRamp) continue;
    }
    const layerPenalty = yDiff * (seg.isRamp ? 1.8 : 3.2);
    const score = dist + layerPenalty;

    if (score < bestScore) {
      bestScore = score;
      best = { cx, cz, dist, y, seg, u };
    }
  }

  if (!best) return null;

  // No lane-assist or lateral snapping on ramps: players steer freely along ramps!
  if (best.seg.isRamp) {
    return { x, z, y: best.y, clamped: false, seg: best.seg, u: best.u };
  }

  const maxHalfW = Math.max(2.6, best.seg.halfW + 0.8);
  if (best.dist > maxHalfW) {
    // Allow free lateral passage across the Gardiner deck edge wherever a ramp merges/diverges
    if (best.seg.isElevated) {
      for (let i = 0; i < corridors.length; i++) {
        const r = corridors[i];
        if (!r.isRamp) continue;
        const rvx = r.bx - r.ax;
        const rvz = r.bz - r.az;
        const rlenSq = rvx * rvx + rvz * rvz || 1e-6;
        const ru = Math.max(0, Math.min(1, ((x - r.ax) * rvx + (z - r.az) * rvz) / rlenSq));
        const rx = r.ax + rvx * ru;
        const rz = r.az + rvz * ru;
        const ry = r.yStart + (r.yEnd - r.yStart) * ru;
        if (Math.abs(ry - refY) < 3.6 && Math.hypot(x - rx, z - rz) < r.halfW + 12) {
          return { x, z, y: best.y, clamped: false, seg: best.seg, u: best.u };
        }
      }
    }

    const ratio = maxHalfW / Math.max(best.dist, 1e-5);
    return {
      x: best.cx + (x - best.cx) * ratio,
      z: best.cz + (z - best.cz) * ratio,
      y: best.y,
      clamped: true,
      seg: best.seg,
      u: best.u,
    };
  }

  return { x, z, y: best.y, clamped: false, seg: best.seg, u: best.u };
}

export function resolveBarrierSlide(
  x: number,
  z: number,
  y: number,
  radius: number,
  corridors: RoadCorridor[],
  intersections: Array<{ x: number; z: number; y: number }>
) {
  let best: { cx: number; cz: number; dist: number; limit: number; inOpening: boolean } | null = null;

  for (const c of corridors) {
    const segY = (c.yStart + c.yEnd) * 0.5;
    if (Math.abs(segY - y) > 4.5) continue;

    const vx = c.bx - c.ax;
    const vz = c.bz - c.az;
    const lenSq = vx * vx + vz * vz;
    if (lenSq < 1e-4) continue;

    const t = Math.max(0, Math.min(1, ((x - c.ax) * vx + (z - c.az) * vz) / lenSq));
    const cx = c.ax + vx * t;
    const cz = c.az + vz * t;
    const dist = Math.hypot(x - cx, z - cz);
    const limit = Math.max(3.2, (c.halfW || 6) + radius * 0.5);

    if (!best || dist < best.dist) {
      const inOpening =
        c.isRamp ||
        intersections.some((n) => Math.hypot(cx - n.x, cz - n.z) < (c.halfW || 6) + 14);
      best = { cx, cz, dist, limit, inOpening };
    }
  }

  if (!best || best.inOpening || best.dist <= best.limit) {
    return { x, z, hit: false };
  }

  const dx = x - best.cx;
  const dz = z - best.cz;
  const d = best.dist || 1e-4;
  return {
    x: best.cx + (dx / d) * best.limit,
    z: best.cz + (dz / d) * best.limit,
    hit: true,
  };
}

/**
 * Legacy helper kept for backwards compatibility; prefer getDirectionSignal for NS/EW correctness.
 */
export function getIntersectionSignalState(
  nodeIdx: number,
  elapsedSec: number,
  axis: RoadAxis = 'NS'
): {
  main: SignalColor;
  leftArrow: SignalColor;
  isStopSign: boolean;
} {
  const phase = getIntersectionPhase(nodeIdx, elapsedSec);
  const d = axis === 'NS' ? phase.ns : phase.ew;
  return { main: d.through, leftArrow: d.left, isStopSign: d.isStopSign };
}
