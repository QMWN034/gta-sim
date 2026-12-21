import type { BakedRoad, RoadCorridor } from '@/sim/mapLoader';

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

export interface CleanRoadResult {
  roads: BakedRoad[];
  corridors: RoadCorridor[];
  walls: WallSegment[];
  turnFillets: TurnFillet[];
  intersections: Array<{ x: number; z: number; y: number }>;
  boundaryLocks: BoundaryLock[];
}

export function sanitizeRoadNetwork(rawRoads: BakedRoad[]): CleanRoadResult {
  const roads: BakedRoad[] = [];

  // 1. Keep ALL drivable ground roads intact so streets never disconnect into islands
  let minX = -650;
  let maxX = 650;
  const gardinerZs: number[] = [];

  for (const r of rawRoads) {
    if (!r.points || r.points.length < 2) continue;
    const rType = r.type ?? '';
    const rElev = r.elevation ?? 0;
    if (['footway', 'cycleway', 'path', 'steps'].includes(rType)) continue;

    if (rElev > 2 || rType.endsWith('_link')) {
      for (const [x, z] of r.points) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        gardinerZs.push(z);
      }
      continue;
    }

    roads.push({
      ...r,
      elevation: 0.6,
    });
  }

  // Average Gardiner Z alignment from the real Toronto map data (falls back to z = 210)
  gardinerZs.sort((a, b) => a - b);
  const centerZ = gardinerZs.length > 0 ? gardinerZs[Math.floor(gardinerZs.length / 2)] : 210;
  const spanMinX = Math.max(-780, Math.min(-480, minX));
  const spanMaxX = Math.min(780, Math.max(480, maxX));
  const deckY = 7.4;

  // 2. Build 2 clean, continuous Gardiner Expressway viaduct bridges (WB & EB)
  const buildBridgePts = (zOffset: number): [number, number][] => {
    const pts: [number, number][] = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = spanMinX + (spanMaxX - spanMinX) * t;
      // Gentle Toronto waterfront curve matching Lake Shore / Gardiner alignment
      const curve = Math.sin(t * Math.PI) * 26;
      pts.push([x, centerZ + zOffset + curve]);
    }
    return pts;
  };

  const wbPts = buildBridgePts(-13);
  const ebPts = buildBridgePts(13);

  roads.push(
    {
      id: 900001,
      name: 'Gardiner Expressway W',
      type: 'motorway',
      lanes: 3,
      oneway: true,
      width: 14,
      elevation: deckY,
      points: wbPts,
    },
    {
      id: 900002,
      name: 'Gardiner Expressway E',
      type: 'motorway',
      lanes: 3,
      oneway: true,
      width: 14,
      elevation: deckY,
      points: ebPts,
    }
  );

  // 3. Build corridors for all ground roads + the 2 continuous Gardiner bridges
  const corridors: RoadCorridor[] = [];
  for (const r of roads) {
    const rType = r.type ?? '';
    const rElev = r.elevation ?? 0;
    const isElevated = rElev > 2;
    const halfW = isElevated ? 7.2 : Math.max(4.6, (r.width || 10) * 0.54);
    const pts = r.points;

    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      if (Math.hypot(bx - ax, bz - az) < 0.5) continue;

      corridors.push({
        ax,
        az,
        bx,
        bz,
        yStart: rElev,
        yEnd: rElev,
        halfW,
        name: isElevated ? r.name || 'Gardiner Expressway' : r.name || 'Downtown Toronto',
        type: rType || 'secondary',
        lanes: Math.max(2, Math.round((halfW * 2) / 3.5)),
        oneway: Boolean(r.oneway),
        isElevated,
        isRamp: false,
      });
    }
  }

  // 4. Periodic smooth ramps every ~340m connecting the 2 Gardiner bridges cleanly to ground
  const rampIndices = [5, 14, 22];
  for (const idx of rampIndices) {
    // Westbound off/on ramp (north side)
    if (idx + 4 < wbPts.length) {
      const start = wbPts[idx];
      const end = wbPts[idx + 4];
      const rampPts: [number, number][] = [];
      const segs = 8;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const rx = start[0] + (end[0] - start[0]) * t;
        const rz = start[1] + (end[1] - start[1]) * t - 11.5 * Math.sin(t * Math.PI * 0.5);
        rampPts.push([rx, rz]);
      }
      roads.push({
        id: 910001,
        name: 'Gardiner Ramp',
        type: 'motorway_link',
        lanes: 2,
        oneway: true,
        width: 8,
        elevation: deckY,
        points: rampPts,
      });
      for (let s = 0; s < rampPts.length - 1; s++) {
        const t0 = s / (rampPts.length - 1);
        const t1 = (s + 1) / (rampPts.length - 1);
        corridors.push({
          ax: rampPts[s][0],
          az: rampPts[s][1],
          bx: rampPts[s + 1][0],
          bz: rampPts[s + 1][1],
          yStart: deckY + (0.6 - deckY) * t0,
          yEnd: deckY + (0.6 - deckY) * t1,
          halfW: 4.4,
          name: 'Gardiner Ramp',
          type: 'motorway_link',
          lanes: 2,
          oneway: true,
          isElevated: false,
          isRamp: true,
        });
      }
    }

    // Eastbound on/off ramp (south side)
    if (idx + 4 < ebPts.length) {
      const start = ebPts[idx];
      const end = ebPts[idx + 4];
      const rampPts: [number, number][] = [];
      const segs = 8;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const rx = start[0] + (end[0] - start[0]) * t;
        const rz = start[1] + (end[1] - start[1]) * t + 11.5 * Math.sin(t * Math.PI * 0.5);
        rampPts.push([rx, rz]);
      }
      roads.push({
        id: 910002,
        name: 'Gardiner Ramp',
        type: 'motorway_link',
        lanes: 2,
        oneway: true,
        width: 8,
        elevation: deckY,
        points: rampPts,
      });
      for (let s = 0; s < rampPts.length - 1; s++) {
        const t0 = s / (rampPts.length - 1);
        const t1 = (s + 1) / (rampPts.length - 1);
        corridors.push({
          ax: rampPts[s][0],
          az: rampPts[s][1],
          bx: rampPts[s + 1][0],
          bz: rampPts[s + 1][1],
          yStart: 0.6 + (deckY - 0.6) * t0,
          yEnd: 0.6 + (deckY - 0.6) * t1,
          halfW: 4.4,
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

  // 5. Continuous jersey barriers along the 2 Gardiner bridges
  const walls: WallSegment[] = [];
  for (const c of corridors) {
    if (!c.isElevated) continue;
    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz);
    if (len < 2) continue;
    const px = -dz / len;
    const pz = dx / len;
    for (const side of [-1, 1]) {
      const off = side * (c.halfW - 0.3);
      walls.push({
        ax: c.ax + px * off,
        az: c.az + pz * off,
        bx: c.bx + px * off,
        bz: c.bz + pz * off,
        y: deckY,
      });
    }
  }

  // 6. Clean intersections & outer dead-end locks
  const turnFillets: TurnFillet[] = [];
  const intersections: Array<{ x: number; z: number; y: number }> = [];
  const ground = corridors.filter((c) => !c.isElevated && !c.isRamp);
  for (let i = 0; i < ground.length; i += 6) {
    const a = ground[i];
    for (let j = i + 8; j < Math.min(ground.length, i + 40); j += 6) {
      const b = ground[j];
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
  for (const r of roads) {
    const rType = r.type ?? '';
    const rElev = r.elevation ?? 0;
    if (rElev > 2 || rType.endsWith('_link')) continue;
    const pts = r.points;
    const endpoints: Array<{ pt: [number, number]; dirFrom: [number, number] }> = [
      { pt: pts[0], dirFrom: pts[1] },
      { pt: pts[pts.length - 1], dirFrom: pts[pts.length - 2] },
    ];
    for (const ep of endpoints) {
      if (Math.hypot(ep.pt[0], ep.pt[1]) < 320) continue;
      const connected = roads.some((other) => {
        if (other === r) return false;
        return other.points.some(([ox, oz]) => Math.hypot(ox - ep.pt[0], oz - ep.pt[1]) < 24);
      });
      if (!connected && boundaryLocks.length < 18 && !boundaryLocks.some((l) => Math.hypot(l.x - ep.pt[0], l.z - ep.pt[1]) < 95)) {
        const angle = Math.atan2(ep.dirFrom[0] - ep.pt[0], ep.dirFrom[1] - ep.pt[1]);
        boundaryLocks.push({ x: ep.pt[0], y: 0.6, z: ep.pt[1], angle });
      }
    }
  }

  return { roads, corridors, walls, turnFillets, intersections, boundaryLocks };
}
