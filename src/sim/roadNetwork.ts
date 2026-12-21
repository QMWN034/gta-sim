import type { BakedRoad, RoadCorridor } from './mapLoader';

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

export function sanitizeRoadNetwork(rawRoads: BakedRoad[]) {
  const roads: BakedRoad[] = [];
  const corridors: RoadCorridor[] = [];
  const walls: WallSegment[] = [];

  for (const r of rawRoads) {
    if (!r.points || r.points.length < 2) continue;
    const rType = r.type ?? '';
    const rElev = r.elevation ?? 0;
    if (['footway', 'cycleway', 'path', 'steps', 'runway', 'taxiway'].includes(rType)) continue;
    // Skip raw OSM link spaghetti; we build clean, driveable Gardiner ramps below
    if (rType.endsWith('_link')) continue;

    const isElevated = rElev > 2;
    const lanes = isElevated ? 3 : rType === 'primary' || rType === 'secondary' ? 4 : 2;
    const halfW = isElevated ? 7.2 : lanes >= 4 ? 7.0 : 5.2;

    roads.push({
      ...r,
      type: rType || 'secondary',
      lanes,
      elevation: isElevated ? 9.5 : 0.6,
    });

    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i];
      const [bx, bz] = r.points[i + 1];
      const yVal = isElevated ? 9.5 : 0.6;
      corridors.push({
        ax,
        az,
        bx,
        bz,
        yStart: yVal,
        yEnd: yVal,
        halfW,
        name: isElevated ? 'Gardiner Expressway' : r.name || 'Downtown Toronto',
        type: rType || 'secondary',
        lanes,
        oneway: Boolean(r.oneway),
        isElevated,
        isRamp: false,
      });

      if (isElevated) {
        const dx = bx - ax;
        const dz = bz - az;
        const len = Math.hypot(dx, dz) || 1;
        const px = -dz / len;
        const pz = dx / len;
        for (const side of [-1, 1] as const) {
          const off = side * (halfW - 0.35);
          walls.push({
            ax: ax + px * off,
            az: az + pz * off,
            bx: bx + px * off,
            bz: bz + pz * off,
            y: yVal,
          });
        }
      }
    }
  }

  // Build 2 driveable Gardiner on/off ramps connecting surface streets (y=0.6) to the elevated deck (y=9.5)
  const elevCorridors = corridors.filter((c) => c.isElevated);
  const groundCorridors = corridors.filter((c) => !c.isElevated);
  let rampId = 950000;

  for (const targetX of [-160, 175]) {
    let bestElev: RoadCorridor | null = null;
    let bestGround: RoadCorridor | null = null;
    let bestEDist = Infinity;
    let bestGDist = Infinity;

    for (const ec of elevCorridors) {
      const mx = (ec.ax + ec.bx) * 0.5;
      const d = Math.abs(mx - targetX);
      if (d < bestEDist) {
        bestEDist = d;
        bestElev = ec;
      }
    }

    if (bestElev) {
      const ex = (bestElev.ax + bestElev.bx) * 0.5;
      const ez = (bestElev.az + bestElev.bz) * 0.5;
      for (const gc of groundCorridors) {
        const gx = (gc.ax + gc.bx) * 0.5;
        const gz = (gc.az + gc.bz) * 0.5;
        const d = Math.hypot(gx - ex, gz - ez);
        if (d > 48 && d < 120 && d < bestGDist) {
          bestGDist = d;
          bestGround = gc;
        }
      }
    }

    if (bestElev && bestGround) {
      const startX = (bestGround.ax + bestGround.bx) * 0.5;
      const startZ = (bestGround.az + bestGround.bz) * 0.5;
      const endX = (bestElev.ax + bestElev.bx) * 0.5;
      const endZ = (bestElev.az + bestElev.bz) * 0.5;

      const steps = 10;
      const rampPts: [number, number][] = [];
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        rampPts.push([startX + (endX - startX) * t, startZ + (endZ - startZ) * t]);
      }

      roads.push({
        id: ++rampId,
        name: 'Gardiner Ramp',
        type: 'motorway_link',
        lanes: 2,
        oneway: true,
        width: 9.5,
        elevation: 5.0,
        points: rampPts,
      });

      for (let s = 0; s < steps; s++) {
        const t0 = s / steps;
        const t1 = (s + 1) / steps;
        // Smooth S-curve elevation so crest & base transitions are gentle
        const smooth0 = t0 * t0 * (3 - 2 * t0);
        const smooth1 = t1 * t1 * (3 - 2 * t1);
        corridors.push({
          ax: rampPts[s][0],
          az: rampPts[s][1],
          bx: rampPts[s + 1][0],
          bz: rampPts[s + 1][1],
          yStart: 0.6 + smooth0 * (9.5 - 0.6),
          yEnd: 0.6 + smooth1 * (9.5 - 0.6),
          halfW: 5.4,
          name: 'Gardiner Ramp',
          type: 'motorway_link',
          lanes: 2,
          oneway: true,
          isElevated: false,
          isRamp: true,
        });
      }
    }
  }

  const turnFillets: TurnFillet[] = [];
  const intersections: Array<{ x: number; z: number; y: number }> = [];
  for (let i = 0; i < groundCorridors.length; i += 6) {
    const a = groundCorridors[i];
    for (let j = i + 8; j < Math.min(groundCorridors.length, i + 40); j += 6) {
      const b = groundCorridors[j];
      if (Math.hypot(a.bx - b.ax, a.bz - b.az) < 8) {
        const ix = (a.bx + b.ax) * 0.5;
        const iz = (a.bz + b.az) * 0.5;
        if (turnFillets.length < 220) turnFillets.push({ x: ix, z: iz, radius: 10.5 });
        if (intersections.length < 70 && !intersections.some((n) => Math.hypot(n.x - ix, n.z - iz) < 52)) {
          intersections.push({ x: ix, z: iz, y: 0.6 });
        }
        break;
      }
    }
  }

  const boundaryLocks: BoundaryLock[] = [];
  return { roads, corridors, walls, turnFillets, intersections, boundaryLocks };
}
