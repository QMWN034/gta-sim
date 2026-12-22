import type { BakedRoad, RoadCorridor } from './mapLoader';

// Flip to false when expanding the Gardiner east/west beyond the downtown core
export const ENABLE_GARDINER_END_LOOPS = true;

export interface WallSegment { ax: number; az: number; bx: number; bz: number; y: number; }
export interface TurnFillet { x: number; z: number; radius: number; }
export interface BoundaryLock { x: number; y: number; z: number; angle: number; }
export interface PotholeSpot { x: number; z: number; y: number; radius: number; }
export interface ConstructionZone {
  x: number; z: number; y: number; angle: number; length: number;
  hasCrane: boolean; hasExcavator: boolean;
}
export interface RampRibbon { name: string; points: Array<[number, number, number]>; halfW: number; kind: 'exit' | 'entrance'; }
export interface PierSpot { x: number; z: number; topY: number; yaw: number; }
export interface HighwaySign { x: number; y: number; z: number; yaw: number; label: string; color: string; width: number; }
export interface GardinerLight { x: number; y: number; z: number; yaw: number; }

export function distToSegmentSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const vx = bx - ax, vz = bz - az;
  const lenSq = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + vx * t, cz = az + vz * t;
  return (px - cx) ** 2 + (pz - cz) ** 2;
}

export function sanitizeRoadNetwork(rawRoads: BakedRoad[]) {
  const roads: BakedRoad[] = [];
  const corridors: RoadCorridor[] = [];
  const groundCorridors: RoadCorridor[] = [];
  const rampRibbons: RampRibbon[] = [];
  const piers: PierSpot[] = [];
  const highwaySigns: HighwaySign[] = [];
  const gardinerLights: GardinerLight[] = [];

  for (const r of rawRoads) {
    const rType = r.type ?? '';
    const rElev = r.elevation ?? 0;
    if (!r.points || r.points.length < 2) continue;
    if (['footway', 'cycleway', 'path', 'steps', 'service', 'track'].includes(rType)) continue;
    if (rElev > 2 || rType.endsWith('_link')) continue;

    const lanes = Math.max(2, Math.min(6, r.lanes || (rType === 'primary' ? 4 : 2)));
    const halfW = Math.max(4.4, lanes * 1.95);
    const cleanRoad: BakedRoad = { ...r, type: rType || 'secondary', lanes, elevation: 0.6, width: halfW * 2 };
    roads.push(cleanRoad);

    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i];
      const [bx, bz] = r.points[i + 1];
      if (Math.hypot(bx - ax, bz - az) < 0.5) continue;
      const seg: RoadCorridor = {
        ax, az, bx, bz, yStart: 0.6, yEnd: 0.6, halfW,
        name: r.name || 'Downtown Toronto', type: cleanRoad.type!, lanes,
        oneway: Boolean(r.oneway), isElevated: false, isRamp: false,
      };
      corridors.push(seg);
      groundCorridors.push(seg);
    }
  }

  // Continuous elevated Gardiner Expressway
  const deckY = 9.5;
  const xMin = -780, xMax = 780, deckSteps = 78;
  const wbPts: [number, number][] = [];
  const ebPts: [number, number][] = [];
  for (let i = 0; i <= deckSteps; i++) {
    const t = i / deckSteps;
    const x = xMin + (xMax - xMin) * t;
    const centerZ = 142 + Math.sin(t * Math.PI * 1.4 - 0.35) * 16;
    wbPts.push([x, centerZ - 7.0]);
    ebPts.push([x, centerZ + 7.0]);
  }

  const gardinerDecks: BakedRoad[] = [
    { id: 900001, name: 'Gardiner Expressway W', type: 'motorway', lanes: 3, oneway: true, width: 12.4, elevation: deckY, points: wbPts },
    { id: 900002, name: 'Gardiner Expressway E', type: 'motorway', lanes: 3, oneway: true, width: 12.4, elevation: deckY, points: ebPts },
  ];

  const walls: WallSegment[] = [];
  const auxOpenings: Array<{ x: number; z: number; r: number }> = [];

  for (const deck of gardinerDecks) {
    roads.push(deck);
    for (let i = 0; i < deck.points.length - 1; i++) {
      const [ax, az] = deck.points[i];
      const [bx, bz] = deck.points[i + 1];
      const yaw = Math.atan2(bx - ax, bz - az);
      corridors.push({
        ax, az, bx, bz, yStart: deckY, yEnd: deckY, halfW: 6.2,
        name: deck.name || 'Gardiner Expressway', type: 'motorway', lanes: 3,
        oneway: true, isElevated: true, isRamp: false,
      });

      // Gardiner streetlights every ~40m along the outer shoulder
      if (i % 2 === 0) {
        const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
        const side = deck.id === 900001 ? -1 : 1;
        gardinerLights.push({
          x: ax + (-dz / len) * side * 6.0,
          y: deckY,
          z: az + (dx / len) * side * 6.0,
          yaw,
        });
      }

      // Road-clear piers
      if (i % 4 === 0) {
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        const hitsGroundRoad = groundCorridors.some(
          (g) => distToSegmentSq(mx, mz, g.ax, g.az, g.bx, g.bz) < (g.halfW + 4.5) ** 2
        );
        if (!hitsGroundRoad) {
          piers.push({ x: mx, z: mz, topY: deckY - 1.35, yaw });
        }
      }
    }
  }

  const snapToGroundCorridor = (x: number, z: number): [number, number] => {
    let best: [number, number] = [x, z];
    let bestD = Infinity;
    for (const g of groundCorridors) {
      const vx = g.bx - g.ax, vz = g.bz - g.az;
      const lenSq = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((x - g.ax) * vx + (z - g.az) * vz) / lenSq));
      const cx = g.ax + vx * t, cz = g.az + vz * t;
      const d = Math.hypot(cx - x, cz - z);
      if (d < bestD) { bestD = d; best = [cx, cz]; }
    }
    return bestD < 42 ? best : [x, z];
  };

  // Parallel auxiliary exit & entrance lanes beside live Gardiner decks + sloped ramps
    const rampSpecs = [
    { deck: wbPts, auxStart: 10, auxEnd: 16, dir: 1, zSide: -1, zDrop: -34, kind: 'exit' as const, label: 'EXIT - SPADINA AVE' },
    { deck: ebPts, auxStart: 14, auxEnd: 20, dir: 1, zSide: 1, zDrop: 34, kind: 'entrance' as const, label: 'ENTRANCE - SPADINA' },
    { deck: wbPts, auxStart: 32, auxEnd: 38, dir: 1, zSide: -1, zDrop: -34, kind: 'exit' as const, label: 'EXIT - YORK / BAY ST' },
    { deck: ebPts, auxStart: 36, auxEnd: 42, dir: 1, zSide: 1, zDrop: 34, kind: 'entrance' as const, label: 'ENTRANCE - YONGE / BAY' },
    { deck: wbPts, auxStart: 54, auxEnd: 60, dir: 1, zSide: -1, zDrop: -34, kind: 'exit' as const, label: 'EXIT - JARVIS ST' },
    { deck: ebPts, auxStart: 58, auxEnd: 64, dir: 1, zSide: 1, zDrop: 34, kind: 'entrance' as const, label: 'ENTRANCE - JARVIS ST' },
  ];

  let rampId = 910000;
  for (const spec of rampSpecs) {
    const auxPts2D: [number, number][] = [];
    for (let idx = spec.auxStart; idx <= spec.auxEnd; idx++) {
      const pt = spec.deck[idx];
      if (!pt) continue;
      auxPts2D.push([pt[0], pt[1] + spec.zSide * 8.6]);
      auxOpenings.push({ x: pt[0], z: pt[1], r: 58 });
    }
    if (auxPts2D.length < 2) continue;

    // Auxiliary parallel lane at deckY = 9.5m right beside the live lanes
    roads.push({
      id: ++rampId, name: spec.label, type: 'motorway', lanes: 1, oneway: true,
      width: 5.4, elevation: deckY, points: auxPts2D,
    });
    for (let k = 0; k < auxPts2D.length - 1; k++) {
      corridors.push({
        ax: auxPts2D[k][0], az: auxPts2D[k][1], bx: auxPts2D[k + 1][0], bz: auxPts2D[k + 1][1],
        yStart: deckY, yEnd: deckY, halfW: 2.8, name: spec.label,
        type: 'motorway', lanes: 1, oneway: true, isElevated: true, isRamp: false,
      });
    }

    const splitPt = spec.kind === 'exit' ? auxPts2D[auxPts2D.length - 1] : auxPts2D[0];
    const yawSplit = spec.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    highwaySigns.push({
      x: splitPt[0], y: deckY + 5.8, z: splitPt[1], yaw: yawSplit,
      label: spec.label, color: spec.kind === 'exit' ? '#065f46' : '#1d4ed8', width: 7.4,
    });

    const rawEndX = splitPt[0] + 115 * spec.dir;
    const rawEndZ = splitPt[1] + spec.zDrop;
    const [endX, endZ] = snapToGroundCorridor(rawEndX, rawEndZ);

    groundCorridors.push({ ax: endX, az: endZ, bx: rawEndX, bz: rawEndZ,
      yStart: 0.6, yEnd: 0.6, halfW: 5.2, name: spec.label,
      type: 'secondary', lanes: 2, oneway: false, isElevated: false, isRamp: false,
     });
    corridors.push({ ax: endX, az: endZ, bx: rawEndX, bz: rawEndZ,
      yStart: 0.6, yEnd: 0.6, halfW: 5.2, name: spec.label,
      type: 'secondary', lanes: 2, oneway: false, isElevated: false, isRamp: false,
     });

    const steps = 28;
    const rampPts3D: Array<[number, number, number]> = [];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const smooth = t * t * (3 - 2 * t);
      const rx = splitPt[0] + (endX - splitPt[0]) * t;
      const rz = splitPt[1] + (endZ - splitPt[1]) * smooth;
      const ry = deckY + smooth * (0.6 - deckY);
      rampPts3D.push([rx, ry, rz]);
    }
    rampRibbons.push({ name: spec.label, points: rampPts3D, halfW: 4.8, kind: spec.kind });

    for (let s = 0; s < steps; s++) {
      corridors.push({
        ax: rampPts3D[s][0], az: rampPts3D[s][2], bx: rampPts3D[s + 1][0], bz: rampPts3D[s + 1][2],
        yStart: rampPts3D[s][1], yEnd: rampPts3D[s + 1][1], halfW: 4.8, name: spec.label,
        type: 'motorway_link', lanes: 2, oneway: true, isElevated: false, isRamp: true,
      });
    }
  }

  // Removable turnaround loops at East & West ends of Gardiner
  if (ENABLE_GARDINER_END_LOOPS) {
    for (const [endIdx, dir] of [[0, -1], [deckSteps, 1]] as const) {
      const wb = wbPts[endIdx], eb = ebPts[endIdx];
      highwaySigns.push({
        x: wb[0] - dir * 35, y: deckY + 5.8, z: (wb[1] + eb[1]) * 0.5, yaw: dir > 0 ? Math.PI / 2 : -Math.PI / 2,
        label: 'FREEWAY ENDS - TURNAROUND AHEAD', color: '#b45309', width: 9.2,
      });
      const loopPts: Array<[number, number, number]> = [];
      const loopSteps = 20;
      for (let k = 0; k <= loopSteps; k++) {
        const a = (k / loopSteps) * Math.PI;
        const lx = wb[0] + dir * Math.sin(a) * 34;
        const lz = (wb[1] + eb[1]) * 0.5 - Math.cos(a) * 7.0;
        loopPts.push([lx, deckY, lz]);
      }
      rampRibbons.push({ name: 'Gardiner Turnaround Loop', points: loopPts, halfW: 6.0, kind: 'exit' });
      for (let k = 0; k < loopSteps; k++) {
        corridors.push({
          ax: loopPts[k][0], az: loopPts[k][2], bx: loopPts[k + 1][0], bz: loopPts[k + 1][2],
          yStart: deckY, yEnd: deckY, halfW: 6.0, name: 'Gardiner Turnaround Loop',
          type: 'motorway', lanes: 2, oneway: true, isElevated: true, isRamp: false,
        });
      }
    }
  }

  // Gardiner outer barrier walls (open along auxiliary merge lanes)
  for (const c of corridors) {
    if (!c.isElevated) continue;
    const dx = c.bx - c.ax, dz = c.bz - c.az, len = Math.hypot(dx, dz) || 1;
    const midX = (c.ax + c.bx) * 0.5, midZ = (c.az + c.bz) * 0.5;
    const nearRampEnd = rampRibbons.some((rb) => {
      const ep = rb.points[rb.points.length - 1];
      const sp = rb.points[0];
      return (
        (ep && Math.hypot(midX - ep[0], midZ - ep[2]) < 56) ||
        (sp && Math.hypot(midX - sp[0], midZ - sp[2]) < 56)
      );
    });
    if (nearRampEnd || auxOpenings.some((m) => Math.hypot(midX - m.x, midZ - m.z) < m.r)) continue;
    const px = -dz / len, pz = dx / len;
    for (const side of [-1, 1] as const) {
      const off = side * (c.halfW - 0.25);
      walls.push({ ax: c.ax + px * off, az: c.az + pz * off, bx: c.bx + px * off, bz: c.bz + pz * off, y: deckY });
    }
  }

  // Deduplicated non-overlapping intersections
  const turnFillets: TurnFillet[] = [];
  const intersections: Array<{ x: number; z: number; y: number }> = [];
  for (let i = 0; i < groundCorridors.length; i += 5) {
    const a = groundCorridors[i];
    for (let j = i + 6; j < Math.min(groundCorridors.length, i + 45); j += 5) {
      const b = groundCorridors[j];
      if (Math.hypot(a.bx - b.ax, a.bz - b.az) < 8) {
        const ix = (a.bx + b.ax) * 0.5, iz = (a.bz + b.az) * 0.5;
        if (!intersections.some((n) => Math.hypot(n.x - ix, n.z - iz) < 58)) {
          intersections.push({ x: ix, z: iz, y: 0.6 });
          turnFillets.push({ x: ix, z: iz, radius: 11 });
        }
        break;
      }
    }
  }

  const potholes: PotholeSpot[] = [];
  const constructionZones: ConstructionZone[] = [];
  const occupied: Array<{ x: number; z: number; r: number }> = [];
  const canPlace = (x: number, z: number, r: number) => {
    if (intersections.some((n) => Math.hypot(x - n.x, z - n.z) < 22)) return false;
    if (occupied.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + r + 4)) return false;
    occupied.push({ x, z, r });
    return true;
  };

  for (let i = 4; i < groundCorridors.length; i += 6) {
    const c = groundCorridors[i];
    const mx = (c.ax + c.bx) * 0.5, mz = (c.az + c.bz) * 0.5;
    if (Math.hypot(mx, mz) > 520) continue;
    const dx = c.bx - c.ax, dz = c.bz - c.az, len = Math.hypot(dx, dz) || 1;
    const px = -dz / len, pz = dx / len;
    const laneShift = ((i % 3) - 1) * (c.halfW * 0.42);
    const radius = 1.15 + (i % 3) * 0.35;
    if (potholes.length < 85 && canPlace(mx + px * laneShift, mz + pz * laneShift, radius)) {
      potholes.push({ x: mx + px * laneShift, z: mz + pz * laneShift, y: 0.61, radius });
    }
    if (i % 16 === 0 && constructionZones.length < 26 && len > 10) {
      const length = Math.min(26, Math.max(14, len * 0.75));
      if (canPlace(mx + px * (c.halfW * 0.58), mz + pz * (c.halfW * 0.58), length * 0.55)) {
        constructionZones.push({
          x: mx + px * (c.halfW * 0.58), z: mz + pz * (c.halfW * 0.58), y: 0.6,
          angle: Math.atan2(dx, dz), length,
          hasCrane: constructionZones.length % 3 === 0, hasExcavator: constructionZones.length % 2 === 0,
        });
      }
    }
  }

  
  // Bridge nearby dead-end road endpoints (e.g. Queens Quay West gaps) before building corridors
  const bridgeRadius = 26;
  const endpoints: Array<{ rIdx: number; end: 'start' | 'end'; x: number; z: number }> = [];
  for (let i = 0; i < roads.length; i++) {
    const pts = roads[i].points;
    if (!pts || pts.length < 2) continue;
    endpoints.push({ rIdx: i, end: 'start', x: pts[0][0], z: pts[0][1] });
    endpoints.push({ rIdx: i, end: 'end', x: pts[pts.length - 1][0], z: pts[pts.length - 1][1] });
  }
  for (const a of endpoints) {
    let best: { x: number; z: number; d: number } | null = null;
    for (const b of endpoints) {
      if (a.rIdx === b.rIdx) continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d > 2 && d < bridgeRadius && (!best || d < best.d)) {
        best = { x: b.x, z: b.z, d };
      }
    }
    if (best) {
      const pts = roads[a.rIdx].points;
      if (a.end === 'start') pts.unshift([best.x, best.z]);
      else pts.push([best.x, best.z]);
    }
  }

  return {
    roads, corridors, walls, turnFillets, intersections,
    boundaryLocks: [] as BoundaryLock[], potholes, constructionZones, rampRibbons, piers, highwaySigns, gardinerLights,
  };
}
