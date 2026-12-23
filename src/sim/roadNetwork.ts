import type { BakedRoad, RoadCorridor } from './mapLoader';
import { axisOfVector, isIntersectionStopSign, type RoadAxis } from './trafficSignals';

import { buildGtaHighwayNetwork, type GtaHighwayNetwork } from './gtaHighways';

// Expanded into full 1:1 GTA highway ring (QEW West -> Sherway -> 403 -> Square One & DVP -> 401 -> 427/YYZ)
export const ENABLE_GARDINER_END_LOOPS = false;

export interface WallSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  y: number;
}
export interface TurnFillet {
  x: number;
  z: number;
  radius: number;
}
export interface BoundaryLock {
  x: number;
  y: number;
  z: number;
  angle: number;
}
export interface PotholeSpot {
  x: number;
  z: number;
  y: number;
  radius: number;
}
export interface ConstructionZone {
  x: number;
  z: number;
  y: number;
  angle: number;
  length: number;
  hasCrane: boolean;
  hasExcavator: boolean;
}
export interface RampRibbon {
  name: string;
  points: Array<[number, number, number, number]>; // [x, y, z, halfW]
  halfW: number;
  kind: 'exit' | 'entrance' | 'loop';
  goreStartIdx?: number;
  goreEndIdx?: number;
  /** +1 = ramp is South of Gardiner (+Z), -1 = ramp is North of Gardiner (-Z) */
  zSide?: 1 | -1;
}
export interface PierSpot {
  x: number;
  z: number;
  topY: number;
  yaw: number;
}
export interface HighwaySign {
  x: number;
  y: number;
  z: number;
  yaw: number;
  label: string;
  sublabel?: string;
  color: string;
  width: number;
  height?: number;
  arrow?: 'left' | 'right' | 'up' | 'none';
  isGantry?: boolean;
  roadHalfW?: number;
}
export interface GardinerLight {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface IntersectionApproach {
  /** Unit vector pointing FROM intersection center OUT along the road */
  dx: number;
  dz: number;
  halfW: number;
  axis: RoadAxis;
  name: string;
}

export interface IntersectionNode {
  idx: number;
  x: number;
  z: number;
  y: number;
  boxHalfW: number;
  isStopSign: boolean;
  approaches: IntersectionApproach[];
}

export interface TtcRoute {
  name: string;
  color: string;
  points: Array<[number, number, number]>; // [x, y, z]
  cumLen: number[];
  totalLen: number;
}

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
  streetName: string;
}

export function distToSegmentSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return (px - cx) ** 2 + (pz - cz) ** 2;
}

/**
 * Returns true ONLY if (x, z) sits cleanly on a sidewalk outside every ground roadway
 * and outside every intersection box (prevents pedestrians standing/walking in streets).
 */
export function isSafeSidewalkPoint(
  x: number,
  z: number,
  groundCorridors: RoadCorridor[],
  intersections: Array<{ x: number; z: number; boxHalfW: number }>,
  pad = 0.85
): boolean {
  for (let i = 0; i < intersections.length; i++) {
    const n = intersections[i];
    const clear = n.boxHalfW + 0.8;
    if ((x - n.x) ** 2 + (z - n.z) ** 2 < clear * clear) return false;
  }
  for (let i = 0; i < groundCorridors.length; i++) {
    const g = groundCorridors[i];
    const clear = g.halfW + pad;
    if (distToSegmentSq(x, z, g.ax, g.az, g.bx, g.bz) < clear * clear) return false;
  }
  return true;
}

function segmentIntersection2D(
  ax: number, az: number, bx: number, bz: number,
  cx: number, cz: number, dx: number, dz: number
): [number, number] | null {
  const rX = bx - ax;
  const rZ = bz - az;
  const sX = dx - cx;
  const sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-4) return null;
  const qpx = cx - ax;
  const qpz = cz - az;
  const t = (qpx * sZ - qpz * sX) / denom;
  const u = (qpx * rZ - qpz * rX) / denom;
  if (t >= -0.04 && t <= 1.04 && u >= -0.04 && u <= 1.04) {
    return [ax + t * rX, az + t * rZ];
  }
  return null;
}

/** Sample a smooth closed Catmull-Rom curve in XZ with fixed Y. */
function buildSmoothClosedLoop(waypoints: Array<[number, number]>, y: number, samplesPerSeg = 14): {
  points: Array<[number, number, number]>;
  cumLen: number[];
  totalLen: number;
} {
  const n = waypoints.length;
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const p0 = waypoints[(i - 1 + n) % n];
    const p1 = waypoints[i];
    const p2 = waypoints[(i + 1) % n];
    const p3 = waypoints[(i + 2) % n];
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      pts.push([x, y, z]);
    }
  }
  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
    cumLen.push(total);
  }
  if (pts.length > 2) {
    total += Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][2] - pts[pts.length - 1][2]);
  }
  return { points: pts, cumLen, totalLen: total };
}

/** Sample a point + yaw tangent on a closed TTC route given distance along loop. */
export function sampleTtcRoute(route: TtcRoute, dist: number): { x: number; y: number; z: number; yaw: number } {
  const n = route.points.length;
  if (n < 2 || route.totalLen <= 0) return { x: 0, y: 0.6, z: 0, yaw: 0 };
  const d = ((dist % route.totalLen) + route.totalLen) % route.totalLen;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (route.cumLen[mid] <= d) lo = mid;
    else hi = mid - 1;
  }
  const next = (lo + 1) % n;
  const pA = route.points[lo];
  const pB = route.points[next];
  const segLen = Math.hypot(pB[0] - pA[0], pB[2] - pA[2]) || 1;
  const frac = Math.max(0, Math.min(1, (d - route.cumLen[lo]) / segLen));
  return {
    x: pA[0] + (pB[0] - pA[0]) * frac,
    y: pA[1] + (pB[1] - pA[1]) * frac,
    z: pA[2] + (pB[2] - pA[2]) * frac,
    yaw: Math.atan2(pB[0] - pA[0], pB[2] - pA[2]),
  };
}

/** Find the closest point along a street name in the raw ground road list. */
function findRoadPointsMatching(raw: BakedRoad[], substr: string): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const lower = substr.toLowerCase();
  for (const r of raw) {
    if ((r.name || '').toLowerCase().includes(lower)) {
      for (const p of r.points) pts.push(p);
    }
  }
  return pts;
}

const EXCLUDED_TYPES = new Set([
  'footway',
  'cycleway',
  'path',
  'steps',
  'service',
  'track',
  'taxiway',
  'runway',
  'aeroway',
  'pedestrian',
  'bridleway',
]);

export function sanitizeRoadNetwork(rawRoads: BakedRoad[]) {
  const roads: BakedRoad[] = [];
  const corridors: RoadCorridor[] = [];
  const groundCorridors: RoadCorridor[] = [];
  const rampRibbons: RampRibbon[] = [];
  const piers: PierSpot[] = [];
  const highwaySigns: HighwaySign[] = [];
  const gardinerLights: GardinerLight[] = [];

  let nextCorridorId = 1;
  const rawGroundRoads: BakedRoad[] = [];

  for (const r of rawRoads) {
    const rType = (r.type ?? '').toLowerCase();
    const rElev = r.elevation ?? 0;
    const rName = (r.name || '').trim();
    if (!r.points || r.points.length < 2) continue;
    if (EXCLUDED_TYPES.has(rType)) continue;
    if (rName.toLowerCase() === 'taxiway' || rName.toLowerCase() === 'runway') continue;
    if (rElev > 2 || rType === 'motorway' || rType.endsWith('_link')) continue;
    if (rName.toLowerCase().includes('gardiner expressway')) continue;

    // Focus playable road network on the dense downtown core (clean horizon, no island/airport clutter)
    const inCore = r.points.some(([x, z]) => Math.abs(x) < 1050 && z > -1050 && z < 460);
    if (!inCore) continue;

    const lanes = rType === 'primary' ? 4 : rType === 'secondary' ? 4 : Math.max(2, Math.min(4, r.lanes || 2));
    const halfW = rType === 'primary' ? 7.6 : rType === 'secondary' ? 6.8 : 5.4;
    const cleanRoad: BakedRoad = {
      ...r,
      name: rName || 'Downtown Street',
      type: rType || 'secondary',
      lanes,
      elevation: 0.6,
      width: halfW * 2,
    };
    roads.push(cleanRoad);
    rawGroundRoads.push(cleanRoad);

    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i];
      const [bx, bz] = r.points[i + 1];
      if (Math.hypot(bx - ax, bz - az) < 1.0) continue;
      if (Math.abs((ax + bx) * 0.5) > 1080 || (az + bz) * 0.5 > 480 || (az + bz) * 0.5 < -1080) continue;

      const seg: RoadCorridor = {
        id: nextCorridorId++,
        ax,
        az,
        bx,
        bz,
        yStart: 0.6,
        yEnd: 0.6,
        halfW,
        name: cleanRoad.name,
        type: cleanRoad.type!,
        lanes,
        oneway: Boolean(r.oneway),
        isElevated: false,
        isRamp: false,
        nextIds: [],
        prevIds: [],
      };
      corridors.push(seg);
      groundCorridors.push(seg);
    }
  }

  // ── Continuous Elevated Gardiner Expressway (WB heading -X, EB heading +X) ──
  const deckY = 10.2;
  const xMin = -820;
  const xMax = 820;
  const deckSteps = 82;
  const wbPts: [number, number][] = [];
  const ebPts: [number, number][] = [];

  for (let i = 0; i <= deckSteps; i++) {
    const t = i / deckSteps;
    const x = xMin + (xMax - xMin) * t;
    const centerZ = 152 + Math.sin(t * Math.PI * 1.35 - 0.3) * 14;
    // Right-hand traffic: EB (+X) is on the south side (+Z), WB (-X) is on the north side (-Z)
    wbPts.push([x, centerZ - 8.2]);
    ebPts.push([x, centerZ + 8.2]);
  }

  const gardinerDecks: BakedRoad[] = [
    {
      id: 900001,
      name: 'Gardiner Expressway W',
      type: 'motorway',
      lanes: 3,
      oneway: true,
      width: 12.6,
      elevation: deckY,
      points: [...wbPts].reverse(), // Travel direction = -X (West)
    },
    {
      id: 900002,
      name: 'Gardiner Expressway E',
      type: 'motorway',
      lanes: 3,
      oneway: true,
      width: 12.6,
      elevation: deckY,
      points: ebPts, // Travel direction = +X (East)
    },
  ];

  const walls: WallSegment[] = [];
  const auxOpenings: Array<{ x: number; z: number; r: number }> = [];

  for (const deck of gardinerDecks) {
    roads.push(deck);
    const isEast = deck.id === 900002;
    for (let i = 0; i < deck.points.length - 1; i++) {
      const [ax, az] = deck.points[i];
      const [bx, bz] = deck.points[i + 1];
      const yaw = Math.atan2(bx - ax, bz - az);
      corridors.push({
        id: nextCorridorId++,
        ax,
        az,
        bx,
        bz,
        yStart: deckY,
        yEnd: deckY,
        halfW: 6.3,
        name: deck.name,
        type: 'motorway',
        lanes: 3,
        oneway: true,
        isElevated: true,
        isRamp: false,
      });

      // Cobra-head streetlights every ~40m along the outer shoulder
      if (i % 2 === 0) {
        const dx = bx - ax;
        const dz = bz - az;
        const len = Math.hypot(dx, dz) || 1;
        const side = isEast ? 1 : -1;
        gardinerLights.push({
          x: ax + (-dz / len) * side * 6.0,
          y: deckY,
          z: az + (dx / len) * side * 6.0,
          yaw,
        });
      }

      // Road-clear support piers every ~80m
      if (i % 4 === 0) {
        const mx = (ax + bx) * 0.5;
        const mz = (az + bz) * 0.5;
        const hitsGroundRoad = groundCorridors.some(
          (g) => distToSegmentSq(mx, mz, g.ax, g.az, g.bx, g.bz) < (g.halfW + 4.8) ** 2
        );
        if (!hitsGroundRoad) {
          piers.push({ x: mx, z: mz, topY: deckY - 1.25, yaw });
        }
      }
    }
  }

  // Overhead Gardiner direction trailblazers along both decks
  for (const frac of [0.22, 0.5, 0.78]) {
    const ebIdx = Math.floor(frac * deckSteps);
    const ebA = ebPts[ebIdx];
    const ebB = ebPts[Math.min(deckSteps, ebIdx + 1)];
    if (ebA && ebB) {
      highwaySigns.push({
        x: ebA[0],
        y: deckY + 6.4,
        z: ebA[1],
        yaw: Math.atan2(ebB[0] - ebA[0], ebB[1] - ebA[1]) + Math.PI,
        label: 'GARDINER EXPY E',
        sublabel: 'TO DVP · SCARBOROUGH',
        color: '#006B54',
        width: 11.4,
        height: 2.5,
        arrow: 'up',
        isGantry: true,
        roadHalfW: 6.4,
      });
    }
    const wbA = wbPts[ebIdx];
    const wbB = wbPts[Math.max(0, ebIdx - 1)];
    if (wbA && wbB) {
      highwaySigns.push({
        x: wbA[0],
        y: deckY + 6.4,
        z: wbA[1],
        yaw: Math.atan2(wbB[0] - wbA[0], wbB[1] - wbA[1]) + Math.PI,
        label: 'GARDINER EXPY W',
        sublabel: 'TO QEW · MISSISSAUGA',
        color: '#006B54',
        width: 11.4,
        height: 2.5,
        arrow: 'up',
        isGantry: true,
        roadHalfW: 6.4,
      });
    }
  }

  // Helper: find nearest point on a ground corridor to anchor ramp street end cleanly
  const snapToGroundCorridor = (x: number, z: number): { x: number; z: number; tx: number; tz: number } => {
    let best = { x, z, tx: 1, tz: 0, d: Infinity };
    for (const g of groundCorridors) {
      const vx = g.bx - g.ax;
      const vz = g.bz - g.az;
      const lenSq = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((x - g.ax) * vx + (z - g.az) * vz) / lenSq));
      const cx = g.ax + vx * t;
      const cz = g.az + vz * t;
      const d = Math.hypot(cx - x, cz - z);
      if (d < best.d) {
        const len = Math.sqrt(lenSq);
        best = { x: cx, z: cz, tx: vx / len, tz: vz / len, d };
      }
    }
    return best.d < 70 ? { x: best.x, z: best.z, tx: best.tx, tz: best.tz } : { x, z, tx: 1, tz: 0 };
  };

  // Sample the live Gardiner deck Z at any X so merge/diverge gores stay 100% flush with the curved deck
  const sampleDeckZ = (deck: [number, number][], x: number): number => {
    const f = ((x - xMin) / (xMax - xMin)) * deckSteps;
    const i0 = Math.max(0, Math.min(deckSteps - 1, Math.floor(f)));
    const u = Math.max(0, Math.min(1, f - i0));
    return deck[i0][1] + (deck[i0 + 1][1] - deck[i0][1]) * u;
  };

  // ── Real-Street-Connected Gardiner Merge/Diverge Ramps ──
  // Every ground anchor sits <0.6m from a real downtown avenue/street centerline,
  // and every elevated gore follows the exact live Gardiner deck curve with zero gap.
  const rampSpecs: Array<{
    deck: [number, number][];
    dir: 1 | -1; // +1 = Eastbound (+X), -1 = Westbound (-X)
    zSide: 1 | -1; // +1 = South of EB deck, -1 = North of WB deck
    kind: 'exit' | 'entrance';
    streetTarget: [number, number];
    shoulderX: number; // X where slope reaches deckY and parallel gore begins/ends
    goreLen: number;
    streetLabel: string;
  }> = [
    // Eastbound (South side, heading +X)
    {
      deck: ebPts,
      dir: 1,
      zSide: 1,
      kind: 'entrance',
      streetTarget: [-463, 233], // Spadina Ave
      shoulderX: -275,
      goreLen: 100,
      streetLabel: 'SPADINA AVE',
    },
    {
      deck: ebPts,
      dir: 1,
      zSide: 1,
      kind: 'exit',
      streetTarget: [305, 220], // Lower Simcoe St / Lake Shore Blvd W
      shoulderX: 145,
      goreLen: 100,
      streetLabel: 'SIMCOE / LAKE SHORE',
    },
    {
      deck: ebPts,
      dir: 1,
      zSide: 1,
      kind: 'entrance',
      streetTarget: [444, 198], // Harbour St
      shoulderX: 605,
      goreLen: 100,
      streetLabel: 'HARBOUR ST',
    },
    // Westbound (North side, heading -X)
    {
      deck: wbPts,
      dir: -1,
      zSide: -1,
      kind: 'entrance',
      streetTarget: [674, 103], // Harbour St
      shoulderX: 505,
      goreLen: 100,
      streetLabel: 'HARBOUR ST',
    },
    {
      deck: wbPts,
      dir: -1,
      zSide: -1,
      kind: 'exit',
      streetTarget: [47, 92], // Bremner Blvd
      shoulderX: 215,
      goreLen: 100,
      streetLabel: 'BREMNER BLVD',
    },
    {
      deck: wbPts,
      dir: -1,
      zSide: -1,
      kind: 'entrance',
      streetTarget: [-320, 81], // Blue Jays Way / Spadina Ave
      shoulderX: -485,
      goreLen: 100,
      streetLabel: 'BLUE JAYS WAY',
    },
  ];

  for (const spec of rampSpecs) {
    const snappedStreet = snapToGroundCorridor(spec.streetTarget[0], spec.streetTarget[1]);
    const expLabel = spec.dir > 0 ? 'GARDINER EXPY E' : 'GARDINER EXPY W';
    const rampHalfW = 4.2;
    const deckHalfW = 6.3;
    const goreSteps = 16;
    const slopeSteps = 22;
    const rampName = spec.kind === 'entrance' ? `${expLabel} ON-RAMP` : `EXIT · ${spec.streetLabel}`;

    const shoulderDeckZ = sampleDeckZ(spec.deck, spec.shoulderX);
    // At shoulder: ramp sits right beside the outer deck lane, slightly overlapping deck edge for zero seam
    const shoulderZ = shoulderDeckZ + spec.zSide * (deckHalfW + rampHalfW * 0.45);

    const pts4D: Array<[number, number, number, number]> = [];
    let goreStartIdx = 0;
    let goreEndIdx = 0;

    // Helper: smooth Hermite ramp slope between ground street and elevated deck shoulder
    const buildSlope = (fromX: number, fromY: number, fromZ: number, toX: number, toY: number, toZ: number) => {
      for (let s = 0; s <= slopeSteps; s++) {
        const u = s / slopeSteps;
        const sm = u * u * (3 - 2 * u);
        const cx = fromX + (toX - fromX) * u;
        const cz = fromZ + (toZ - fromZ) * sm;
        const cy = fromY + (toY - fromY) * sm;
        // Flare slightly at street apron so turning onto/off the ramp feels spacious
        const isStreetEnd = spec.kind === 'entrance' ? u < 0.2 : u > 0.8;
        const streetProximity = spec.kind === 'entrance' ? 1 - u / 0.2 : (u - 0.8) / 0.2;
        const hw = rampHalfW + (isStreetEnd ? Math.max(0, streetProximity) * 1.4 : 0);
        pts4D.push([cx, cy, cz, hw]);
      }
    };

    if (spec.kind === 'entrance') {
      buildSlope(snappedStreet.x, 0.6, snappedStreet.z, spec.shoulderX, deckY, shoulderZ);
      goreStartIdx = pts4D.length - 1;
      for (let s = 1; s <= goreSteps; s++) {
        const u = s / goreSteps; // 0 = shoulder beside deck -> 1 = centered seamlessly on outer lane
        const sm = u * u * (3 - 2 * u);
        const gx = spec.shoulderX + spec.dir * (spec.goreLen * u);
        const liveDeckZ = sampleDeckZ(spec.deck, gx);
        const hw = rampHalfW * (1 - u * 0.25); // stay generous (4.2m -> 3.15m) flush with outer lane
        const targetOffset = deckHalfW - hw; // outer edge of gore sits 0.00m flush with deck outer edge
        const startOffset = deckHalfW + rampHalfW * 0.45;
        const gz = liveDeckZ + spec.zSide * (startOffset + (targetOffset - startOffset) * sm);
        pts4D.push([gx, deckY, gz, hw]);
        auxOpenings.push({ x: gx, z: liveDeckZ, r: 44 });
      }
      goreEndIdx = pts4D.length - 1;
      // Extra wall opening covering the shoulder entry point
      auxOpenings.push({ x: spec.shoulderX, z: shoulderDeckZ, r: 48 });
    } else {
      const startX = spec.shoulderX - spec.dir * spec.goreLen;
      goreStartIdx = 0;
      for (let s = 0; s <= goreSteps; s++) {
        const u = s / goreSteps; // 0 = centered flush inside outer lane -> 1 = clear at deck shoulder
        const sm = u * u * (3 - 2 * u);
        const gx = startX + spec.dir * (spec.goreLen * u);
        const liveDeckZ = sampleDeckZ(spec.deck, gx);
        const hw = rampHalfW * (0.75 + u * 0.25); // 3.15m -> 4.2m
        const startOffset = deckHalfW - hw; // outer edge sits 0.00m flush with deck outer edge
        const endOffset = deckHalfW + rampHalfW * 0.45;
        const gz = liveDeckZ + spec.zSide * (startOffset + (endOffset - startOffset) * sm);
        pts4D.push([gx, deckY, gz, hw]);
        auxOpenings.push({ x: gx, z: liveDeckZ, r: 44 });
      }
      goreEndIdx = pts4D.length - 1;
      auxOpenings.push({ x: spec.shoulderX, z: shoulderDeckZ, r: 48 });
      // Skip duplicate shoulder point by slicing first pushed slope point
      const preLen = pts4D.length;
      buildSlope(spec.shoulderX, deckY, shoulderZ, snappedStreet.x, 0.6, snappedStreet.z);
      pts4D.splice(preLen, 1);
    }

    // Add tapered ramp visual ribbon with exact gore side/range metadata
    rampRibbons.push({
      name: rampName,
      points: pts4D,
      halfW: rampHalfW,
      kind: spec.kind,
      goreStartIdx,
      goreEndIdx,
      zSide: spec.zSide,
    });

    // Add driveable ramp corridors (no lane assist — purely smooth elevation & street metadata!)
    for (let s = 0; s < pts4D.length - 1; s++) {
      corridors.push({
        id: nextCorridorId++,
        ax: pts4D[s][0],
        az: pts4D[s][2],
        bx: pts4D[s + 1][0],
        bz: pts4D[s + 1][2],
        yStart: pts4D[s][1],
        yEnd: pts4D[s + 1][1],
        halfW: (pts4D[s][3] + pts4D[s + 1][3]) * 0.5,
        name: rampName,
        type: 'motorway_link',
        lanes: 1,
        oneway: true,
        isElevated: false,
        isRamp: true,
        isGore: s >= goreStartIdx && s < goreEndIdx,
      });
    }

    // Overhead Ontario highway gantry signs placed DIRECTLY ON the ramps & diverges
    if (spec.kind === 'entrance') {
      const signIdx = Math.min(pts4D.length - 2, Math.max(2, Math.round(slopeSteps * 0.24)));
      const pA = pts4D[signIdx];
      const pB = pts4D[signIdx + 1];
      const sdx = pB[0] - pA[0];
      const sdz = pB[2] - pA[2];
      const sYaw = Math.atan2(sdx, sdz);
      highwaySigns.push({
        x: pA[0],
        y: pA[1] + 5.6,
        z: pA[2],
        yaw: sYaw + Math.PI,
        label: expLabel,
        sublabel: `ON-RAMP · ${spec.streetLabel}`,
        color: '#006B54',
        width: 9.2,
        height: 2.5,
        arrow: 'up',
        isGantry: true,
        roadHalfW: pA[3] + 0.9,
      });
    } else {
      // Main Gardiner deck overhead exit sign directly before the diverge
      const divergeX = spec.shoulderX - spec.dir * spec.goreLen;
      const gantryX = divergeX - spec.dir * 26;
      const gZ = sampleDeckZ(spec.deck, gantryX);
      const nextZ = sampleDeckZ(spec.deck, gantryX + spec.dir * 10);
      const deckYaw = Math.atan2(spec.dir * 10, nextZ - gZ);
      highwaySigns.push({
        x: gantryX,
        y: deckY + 6.4,
        z: gZ,
        yaw: deckYaw + Math.PI,
        label: `EXIT · ${spec.streetLabel}`,
        sublabel: expLabel,
        color: '#006B54',
        width: 11.2,
        height: 2.6,
        arrow: spec.zSide > 0 ? 'right' : 'left',
        isGantry: true,
        roadHalfW: 6.4,
      });

      // Secondary confirmation gantry placed directly ON the exit ramp itself
      const rampSignIdx = Math.min(pts4D.length - 2, goreEndIdx + Math.round(slopeSteps * 0.25));
      const pA = pts4D[rampSignIdx];
      const pB = pts4D[rampSignIdx + 1];
      const sdx = pB[0] - pA[0];
      const sdz = pB[2] - pA[2];
      highwaySigns.push({
        x: pA[0],
        y: pA[1] + 5.4,
        z: pA[2],
        yaw: Math.atan2(sdx, sdz) + Math.PI,
        label: spec.streetLabel,
        sublabel: 'EXIT ONLY',
        color: '#006B54',
        width: 8.6,
        height: 2.2,
        arrow: 'up',
        isGantry: true,
        roadHalfW: pA[3] + 0.9,
      });
    }
  }

  // Smooth turnaround loops & Ontario construction lead-up warnings at E & W ends of Gardiner
  if (ENABLE_GARDINER_END_LOOPS) {
    for (const [endIdx, dir] of [
      [0, -1],
      [deckSteps, 1],
    ] as const) {
      const wb = wbPts[endIdx];
      const eb = ebPts[endIdx];
      const midZ = (wb[1] + eb[1]) * 0.5;
      const halfSpan = Math.abs(eb[1] - wb[1]) * 0.5;
      const signYaw = dir > 0 ? -Math.PI / 2 : Math.PI / 2;

      // Progressive orange construction warning gantries leading up to the turnaround loop
      for (const [distBack, title, sub] of [
        [240, 'CONSTRUCTION AHEAD · 500m', 'U-TURN LOOP AHEAD · SLOW'],
        [120, 'CONSTRUCTION AHEAD · 250m', 'PREPARE TO U-TURN'],
        [30, dir > 0 ? 'GARDINER E ENDS · U-TURN' : 'GARDINER W ENDS · U-TURN', 'CONSTRUCTION ZONE'],
      ] as const) {
        const sx = wb[0] - dir * distBack;
        highwaySigns.push({
          x: sx,
          y: deckY + 6.2,
          z: midZ,
          yaw: signYaw,
          label: title,
          sublabel: sub,
          color: '#c2410c',
          width: 11.4,
          height: 2.5,
          arrow: 'up',
          isGantry: true,
          roadHalfW: 15.0,
        });
      }
      const loopPts: Array<[number, number, number, number]> = [];
      const loopSteps = 26;
      for (let k = 0; k <= loopSteps; k++) {
        const a = (k / loopSteps) * Math.PI;
        const lx = wb[0] + dir * Math.sin(a) * 42;
        const lz = midZ + (dir > 0 ? Math.cos(a) : -Math.cos(a)) * halfSpan;
        loopPts.push([lx, deckY, lz, 6.35]);
      }
      rampRibbons.push({ name: 'Gardiner Turnaround Loop', points: loopPts, halfW: 6.35, kind: 'loop' });
      for (let k = 0; k < loopSteps; k++) {
        const ax = loopPts[k][0];
        const az = loopPts[k][2];
        const bx = loopPts[k + 1][0];
        const bz = loopPts[k + 1][2];
        corridors.push({
          id: nextCorridorId++,
          ax,
          az,
          bx,
          bz,
          yStart: deckY,
          yEnd: deckY,
          halfW: 6.35,
          name: 'Gardiner Turnaround Loop',
          type: 'motorway',
          lanes: 2,
          oneway: true,
          isElevated: true,
          isRamp: false,
        });
        // Add structural concrete piers underneath the U-turn loop curve
        if (k === 5 || k === 13 || k === 21) {
          piers.push({ x: (ax + bx) * 0.5, z: (az + bz) * 0.5, topY: deckY - 0.9, yaw: Math.atan2(bx - ax, bz - az) });
        }
      }
    }
  }

  // Gardiner outer barrier walls (open smoothly along gore merge lanes)
  for (const c of corridors) {
    if (!c.isElevated || c.name === 'Gardiner Turnaround Loop') continue;
    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz) || 1;
    const midX = (c.ax + c.bx) * 0.5;
    const midZ = (c.az + c.bz) * 0.5;
    const px = -dz / len;
    const pz = dx / len;
    const isEast = c.name.includes('Gardiner Expressway E');
    for (const side of [-1, 1] as const) {
      // Only leave the outer side open where gore merge lanes join
      const isOuter = (isEast && side === -1) || (!isEast && side === 1);
      // Wait: check which side of the road faces outward in world Z
      const normalZ = pz * side;
      const facesOutward = isEast ? normalZ > 0 : normalZ < 0;
      void isOuter;
      if (facesOutward && auxOpenings.some((m) => Math.hypot(midX - m.x, midZ - m.z) < m.r)) continue;
      const off = side * (c.halfW - 0.2);
      walls.push({
        ax: c.ax + px * off,
        az: c.az + pz * off,
        bx: c.bx + px * off,
        bz: c.bz + pz * off,
        y: deckY,
      });
    }
  }

  // ── Real Intersection Detection (actual crossings + shared junctions between distinct streets) ──
  const candidateNodes: Array<{ x: number; z: number; segA: RoadCorridor; segB: RoadCorridor }> = [];
  const stride = Math.max(1, Math.floor(groundCorridors.length / 420));
  for (let i = 0; i < groundCorridors.length; i += stride) {
    const a = groundCorridors[i];
    const amidX = (a.ax + a.bx) * 0.5;
    const amidZ = (a.az + a.bz) * 0.5;
    if (Math.abs(amidX) > 960 || amidZ > 400 || amidZ < -940) continue;

    for (let j = i + 1; j < groundCorridors.length; j += stride) {
      const b = groundCorridors[j];
      if (a.name === b.name) continue;
      const bmidX = (b.ax + b.bx) * 0.5;
      const bmidZ = (b.az + b.bz) * 0.5;
      if (Math.abs(amidX - bmidX) > 55 || Math.abs(amidZ - bmidZ) > 55) continue;

      // Require roughly non-parallel angle so parallel dividers aren't flagged as intersections
      const adx = a.bx - a.ax;
      const adz = a.bz - a.az;
      const bdx = b.bx - b.ax;
      const bdz = b.bz - b.az;
      const alen = Math.hypot(adx, adz) || 1;
      const blen = Math.hypot(bdx, bdz) || 1;
      const cosAngle = Math.abs((adx * bdx + adz * bdz) / (alen * blen));
      if (cosAngle > 0.82) continue;

      const hit = segmentIntersection2D(a.ax, a.az, a.bx, a.bz, b.ax, b.az, b.bx, b.bz);
      if (hit) {
        candidateNodes.push({ x: hit[0], z: hit[1], segA: a, segB: b });
      }
    }
  }

  const intersections: IntersectionNode[] = [];
  const turnFillets: TurnFillet[] = [];

  for (const cand of candidateNodes) {
    if (intersections.some((n) => Math.hypot(n.x - cand.x, n.z - cand.z) < 52)) continue;
    // Skip nodes sitting directly beneath a Gardiner ramp slope conflict
    const idx = intersections.length;
    const isStopSign = isIntersectionStopSign(idx);

    // Gather up to 4 distinct approach directions around this node
    const approaches: IntersectionApproach[] = [];
    let maxHalfW = Math.max(cand.segA.halfW, cand.segB.halfW);

    for (const seg of groundCorridors) {
      const startD = Math.hypot(seg.ax - cand.x, seg.az - cand.z);
      const endD = Math.hypot(seg.bx - cand.x, seg.bz - cand.z);
      if (startD > 30 && endD > 30) continue;

      const vx = startD < endD ? seg.bx - seg.ax : seg.ax - seg.bx;
      const vz = startD < endD ? seg.bz - seg.az : seg.az - seg.bz;
      const len = Math.hypot(vx, vz) || 1;
      const dx = vx / len;
      const dz = vz / len;

      // Deduplicate similar direction vectors
      if (approaches.some((ap) => ap.dx * dx + ap.dz * dz > 0.82)) continue;
      approaches.push({
        dx,
        dz,
        halfW: seg.halfW,
        axis: axisOfVector(dx, dz),
        name: seg.name,
      });
      if (seg.halfW > maxHalfW) maxHalfW = seg.halfW;
      if (approaches.length >= 4) break;
    }

    if (approaches.length < 2) continue;

    // Also link corridor start/end intersection indices for traffic signal stopping
    const boxHalfW = Math.max(9.5, Math.min(13.5, maxHalfW + 3.2));
    intersections.push({
      idx,
      x: cand.x,
      z: cand.z,
      y: 0.6,
      boxHalfW,
      isStopSign,
      approaches,
    });
    turnFillets.push({ x: cand.x, z: cand.z, radius: boxHalfW + 2 });
    if (intersections.length >= 70) break;
  }

  // Link each ground corridor's endpoints to nearby intersections & build bidirectional road adjacency
  const cellKey = (x: number, z: number) => `${Math.round(x / 18)},${Math.round(z / 18)}`;
  const startsAt = new Map<string, RoadCorridor[]>();
  const endsAt = new Map<string, RoadCorridor[]>();
  const pushCell = (map: Map<string, RoadCorridor[]>, key: string, seg: RoadCorridor) => {
    const list = map.get(key) ?? [];
    list.push(seg);
    map.set(key, list);
  };

  for (const seg of groundCorridors) {
    seg.nextIds = [];
    seg.prevIds = [];
    pushCell(startsAt, cellKey(seg.ax, seg.az), seg);
    pushCell(endsAt, cellKey(seg.bx, seg.bz), seg);

    for (const node of intersections) {
      if (Math.hypot(seg.bx - node.x, seg.bz - node.z) < node.boxHalfW + 10) {
        seg.endIntersection = node.idx;
      }
      if (Math.hypot(seg.ax - node.x, seg.az - node.z) < node.boxHalfW + 10) {
        seg.startIntersection = node.idx;
      }
    }
  }

  const getNearbyCells = (map: Map<string, RoadCorridor[]>, x: number, z: number) => {
    const cx = Math.round(x / 18);
    const cz = Math.round(z / 18);
    const out: RoadCorridor[] = [];
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = map.get(`${cx + ox},${cz + oz}`);
        if (list) out.push(...list);
      }
    }
    return out;
  };

  const pushUnique = (arr: number[], id: number) => {
    if (!arr.includes(id)) arr.push(id);
  };

  for (const seg of groundCorridors) {
    const sdx = seg.bx - seg.ax;
    const sdz = seg.bz - seg.az;
    const slen = Math.hypot(sdx, sdz) || 1;

    // Forward links (seg.b -> cand.a) for dir === +1
    const nearEnd = getNearbyCells(startsAt, seg.bx, seg.bz);
    for (const cand of nearEnd) {
      if (cand.id === seg.id) continue;
      if (Math.hypot(cand.ax - seg.bx, cand.az - seg.bz) > 26) continue;
      const cdx = cand.bx - cand.ax;
      const cdz = cand.bz - cand.az;
      const clen = Math.hypot(cdx, cdz) || 1;
      const dot = (sdx * cdx + sdz * cdz) / (slen * clen);
      if (dot > -0.45) {
        pushUnique(seg.nextIds!, cand.id);
        if (!seg.oneway && !cand.oneway) {
          pushUnique(cand.prevIds!, seg.id);
        }
      }
    }

    // Reverse links (seg.a -> cand.b) for dir === -1 on two-way streets
    if (!seg.oneway) {
      const nearStart = getNearbyCells(endsAt, seg.ax, seg.az);
      for (const cand of nearStart) {
        if (cand.id === seg.id || cand.oneway) continue;
        if (Math.hypot(cand.bx - seg.ax, cand.bz - seg.az) > 26) continue;
        const cdx = cand.bx - cand.ax;
        const cdz = cand.bz - cand.az;
        const clen = Math.hypot(cdx, cdz) || 1;
        const dot = (sdx * cdx + sdz * cdz) / (slen * clen);
        if (dot > -0.45) {
          pushUnique(seg.prevIds!, cand.id);
          pushUnique(cand.nextIds!, seg.id);
        }
      }
    }
  }

  // ── Real Continuous Closed-Loop TTC Streetcar Routes ──
  // Sample downtown corridors into smooth closed loops that glide around corners without ever teleporting!
  const pickNearestPointOnRoad = (hintX: number, hintZ: number, nameHint?: string): [number, number] => {
    const namedPts = nameHint ? findRoadPointsMatching(rawGroundRoads, nameHint) : [];
    const pool = namedPts.length > 0 ? namedPts : groundCorridors.map((c) => [c.ax, c.az] as [number, number]);
    let best: [number, number] = [hintX, hintZ];
    let bestD = Infinity;
    for (const [px, pz] of pool) {
      const d = Math.hypot(px - hintX, pz - hintZ);
      if (d < bestD) {
        bestD = d;
        best = [px, pz];
      }
    }
    return bestD < 180 ? best : [hintX, hintZ];
  };

  // Build 3 authentic downtown Toronto streetcar loops anchored to real road alignments
  const routeDefs: Array<{ name: string; color: string; anchors: Array<[number, number, string?]> }> = [
    {
      name: '504 King Streetcar',
      color: '#DA291C',
      anchors: [
        [-490, -240, 'King Street'],
        [-140, -340, 'King Street'],
        [240, -455, 'King Street'],
        [490, -535, 'King Street'],
        [520, -355, 'Yonge Street'],
        [330, -180, 'Front Street'],
        [-10, -70, 'Front Street'],
        [-380, 35, 'Front Street'],
        [-520, -90, 'Spadina Avenue'],
      ],
    },
    {
      name: '509 Harbourfront',
      color: '#E5A00D',
      anchors: [
        [-440, 290, 'Queens Quay'],
        [-160, 210, 'Bremner Boulevard'],
        [150, 50, 'Bremner Boulevard'],
        [370, -15, 'Bay Street'],
        [460, 125, 'Queens Quay'],
        [140, 255, 'Queens Quay'],
        [-210, 360, 'Queens Quay'],
      ],
    },
    {
      name: '510 Spadina Streetcar',
      color: '#2563eb',
      anchors: [
        [-585, -480, 'Spadina Avenue'],
        [-495, -160, 'Spadina Avenue'],
        [-430, 110, 'Spadina Avenue'],
        [-380, 280, 'Queens Quay'],
        [-190, 210, 'Bremner Boulevard'],
        [-180, -110, 'Front Street'],
        [-330, -420, 'King Street'],
      ],
    },
  ];

  const ttcRoutes: TtcRoute[] = routeDefs.map((def) => {
    const waypoints = def.anchors.map(([hx, hz, roadHint]) => pickNearestPointOnRoad(hx, hz, roadHint));
    const sampled = buildSmoothClosedLoop(waypoints, 0.65, 16);
    return {
      name: def.name,
      color: def.color,
      points: sampled.points,
      cumLen: sampled.cumLen,
      totalLen: sampled.totalLen,
    };
  });

  // 3 continuous downtown TTC Nova Bus routes (rubber-tire buses, distinct from streetcar rails!)
  const busRouteDefs: Array<{ name: string; color: string; anchors: Array<[number, number, string?]> }> = [
    {
      name: '6 BAY',
      color: '#da291c',
      anchors: [
        [140, 210, 'Queens Quay'],
        [240, 60, 'Bay Street'],
        [280, -240, 'Bay Street'],
        [160, -490, 'Bay Street'],
        [0, -460, 'King Street'],
        [45, -140, 'Front Street'],
        [95, 130, 'Bremner Boulevard'],
      ],
    },
    {
      name: '121 FORT YORK',
      color: '#b91c1c',
      anchors: [
        [-580, 240, 'Fort York Boulevard'],
        [-340, 200, 'Bremner Boulevard'],
        [-90, 120, 'Bremner Boulevard'],
        [190, 40, 'Front Street'],
        [430, -30, 'Harbour Street'],
        [330, 190, 'Harbour Street'],
        [-100, 240, 'Bremner Boulevard'],
      ],
    },
    {
      name: '72 PAPE',
      color: '#dc2626',
      anchors: [
        [520, -280, 'Yonge Street'],
        [480, 40, 'York Street'],
        [580, 200, 'Queens Quay'],
        [250, 160, 'Harbour Street'],
        [190, -140, 'Front Street'],
        [360, -340, 'King Street'],
      ],
    },
  ];

  const busRoutes: TtcRoute[] = busRouteDefs.map((def) => {
    const waypoints = def.anchors.map(([hx, hz, roadHint]) => pickNearestPointOnRoad(hx, hz, roadHint));
    const sampled = buildSmoothClosedLoop(waypoints, 0.62, 16);
    return {
      name: def.name,
      color: def.color,
      points: sampled.points,
      cumLen: sampled.cumLen,
      totalLen: sampled.totalLen,
    };
  });

  // ── Potholes & Construction Zones (cleared away from intersections) ──
  const potholes: PotholeSpot[] = [];
  const constructionZones: ConstructionZone[] = [];
  const occupied: Array<{ x: number; z: number; r: number }> = [];
  const canPlace = (x: number, z: number, r: number) => {
    if (intersections.some((n) => Math.hypot(x - n.x, z - n.z) < n.boxHalfW + 18)) return false;
    if (occupied.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + r + 8)) return false;
    occupied.push({ x, z, r });
    return true;
  };

  for (let i = 4; i < groundCorridors.length; i += 14) {
    const c = groundCorridors[i];
    const mx = (c.ax + c.bx) * 0.5;
    const mz = (c.az + c.bz) * 0.5;
    if (Math.hypot(mx, mz) > 580) continue;
    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz) || 1;
    const px = -dz / len;
    const pz = dx / len;
    const laneShift = ((i % 3) - 1) * (c.halfW * 0.4);
    const radius = 0.95 + (i % 3) * 0.25;
    if (potholes.length < 48 && canPlace(mx + px * laneShift, mz + pz * laneShift, radius)) {
      potholes.push({ x: mx + px * laneShift, z: mz + pz * laneShift, y: 0.61, radius });
    }
    if (i % 28 === 0 && constructionZones.length < 10 && len > 18) {
      const length = Math.min(22, Math.max(12, len * 0.6));
      if (canPlace(mx + px * (c.halfW + 4.8), mz + pz * (c.halfW + 4.8), length * 0.6)) {
        constructionZones.push({
          x: mx + px * (c.halfW + 4.8),
          z: mz + pz * (c.halfW + 4.8),
          y: 0.6,
          angle: Math.atan2(dx, dz),
          length,
          hasCrane: constructionZones.length % 2 === 0,
          hasExcavator: constructionZones.length % 2 === 1,
        });
      }
    }
  }

  // ── Choose a Clean, Scenic On-Road Spawn Point Looking Toward Downtown / CN Tower ──
  let spawn: SpawnPoint = { x: -17, y: 0.66, z: 158, yaw: Math.PI * 0.35, streetName: 'Bremner Boulevard' };
  let bestSpawnScore = Infinity;
  for (const seg of groundCorridors) {
    const nm = seg.name.toLowerCase();
    if (!nm.includes('bremner') && !nm.includes('front street') && !nm.includes('king street')) continue;
    const len = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az);
    if (len < 16) continue;
    const mx = (seg.ax + seg.bx) * 0.5;
    const mz = (seg.az + seg.bz) * 0.5;
    if (intersections.some((n) => Math.hypot(mx - n.x, mz - n.z) < 28)) continue;
    const score = Math.hypot(mx - (-20), mz - 120) + (nm.includes('bremner') ? -60 : 0);
    if (score < bestSpawnScore) {
      bestSpawnScore = score;
      const dx = seg.bx - seg.ax;
      const dz = seg.bz - seg.az;
      const dLen = Math.hypot(dx, dz) || 1;
      const rightOffset = seg.oneway ? 0 : seg.halfW * 0.42;
      spawn = {
        x: mx + (-dz / dLen) * rightOffset,
        y: 0.66,
        z: mz + (dx / dLen) * rightOffset,
        yaw: Math.atan2(dx, dz),
        streetName: seg.name,
      };
    }
  }

  // ── Seamless 1:1 GTA Regional Highway Ring & 3 Outer Life-Sized Hub Corridors ──
  const westJoinCenter: [number, number] = [xMin, (wbPts[0][1] + ebPts[0][1]) * 0.5];
  const eastJoinCenter: [number, number] = [xMax, (wbPts[deckSteps][1] + ebPts[deckSteps][1]) * 0.5];
  const gtaNetwork: GtaHighwayNetwork = buildGtaHighwayNetwork({
    westJoinCenter,
    eastJoinCenter,
    deckY,
    startCorridorId: nextCorridorId,
  });
  corridors.push(...gtaNetwork.corridors);
  highwaySigns.push(...gtaNetwork.signs);

  return {
    roads,
    corridors,
    groundCorridors,
    walls,
    turnFillets,
    intersections,
    boundaryLocks: [] as BoundaryLock[],
    potholes,
    constructionZones,
    rampRibbons,
    piers,
    highwaySigns,
    gardinerLights,
    ttcRoutes,
    busRoutes,
    spawn,
    gtaNetwork,
  };
}
