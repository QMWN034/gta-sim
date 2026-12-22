import type { BakedRoad, RoadCorridor } from './mapLoader';

export interface WallSegment { ax: number; az: number; bx: number; bz: number; y: number; }
export interface TurnFillet { x: number; z: number; radius: number; }
export interface BoundaryLock { x: number; y: number; z: number; angle: number; }
export interface PotholeSpot { x: number; z: number; y: number; radius: number; }
export interface ConstructionZone {
  x: number; z: number; y: number; angle: number; length: number;
  hasCrane: boolean; hasExcavator: boolean;
}
export interface RampRibbon { name: string; points: Array<[number, number, number]>; halfW: number; }
export interface PierSpot { x: number; z: number; topY: number; yaw: number; }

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

  // Continuous Gardiner Expressway spanning the full city + end turnarounds so it doesn't just dead-end
  const deckY = 9.5;
  const xMin = -760, xMax = 760, deckSteps = 72;
  const wbPts: [number, number][] = [];
  const ebPts: [number, number][] = [];
  for (let i = 0; i <= deckSteps; i++) {
    const t = i / deckSteps;
    const x = xMin + (xMax - xMin) * t;
    const centerZ = 142 + Math.sin(t * Math.PI * 1.5 - 0.4) * 18;
    wbPts.push([x, centerZ - 6.8]);
    ebPts.push([x, centerZ + 6.8]);
  }

  const gardinerDecks: BakedRoad[] = [
    { id: 900001, name: 'Gardiner Expressway W', type: 'motorway', lanes: 3, oneway: true, width: 12.2, elevation: deckY, points: wbPts },
    { id: 900002, name: 'Gardiner Expressway E', type: 'motorway', lanes: 3, oneway: true, width: 12.2, elevation: deckY, points: ebPts },
  ];

  const rampMergeZones: Array<{ x: number; z: number }> = [];
  const walls: WallSegment[] = [];

  for (const deck of gardinerDecks) {
    roads.push(deck);
    for (let i = 0; i < deck.points.length - 1; i++) {
      const [ax, az] = deck.points[i];
      const [bx, bz] = deck.points[i + 1];
      corridors.push({
        ax, az, bx, bz, yStart: deckY, yEnd: deckY, halfW: 6.1,
        name: deck.name || 'Gardiner Expressway', type: 'motorway', lanes: 3,
        oneway: true, isElevated: true, isRamp: false,
      });

      // Only place a pier if it does NOT sit over any ground road
      if (i % 4 === 0) {
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        const hitsGroundRoad = groundCorridors.some(
          (g) => distToSegmentSq(mx, mz, g.ax, g.az, g.bx, g.bz) < (g.halfW + 4.2) ** 2
        );
        if (!hitsGroundRoad) {
          piers.push({ x: mx, z: mz, topY: deckY - 1.35, yaw: Math.atan2(bx - ax, bz - az) });
        }
      }
    }
  }

  // Helper: snap ramp end to nearest ground corridor so ramps never terminate in empty air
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
    return bestD < 95 ? best : [x, z];
  };

  const rampSpecs = [
    { deck: wbPts, startIdx: 12, dir: 1, zOffset: -36, label: 'Spadina Off-Ramp' },
    { deck: ebPts, startIdx: 18, dir: -1, zOffset: 36, label: 'Spadina On-Ramp' },
    { deck: wbPts, startIdx: 30, dir: 1, zOffset: -36, label: 'York / Bay Off-Ramp' },
    { deck: ebPts, startIdx: 36, dir: -1, zOffset: 36, label: 'Yonge / Bay On-Ramp' },
    { deck: wbPts, startIdx: 48, dir: 1, zOffset: -36, label: 'Jarvis Off-Ramp' },
    { deck: ebPts, startIdx: 54, dir: -1, zOffset: 36, label: 'Jarvis On-Ramp' },
  ];

  let rampId = 910000;
  for (const spec of rampSpecs) {
    const basePt = spec.deck[spec.startIdx];
    if (!basePt) continue;
    rampMergeZones.push({ x: basePt[0], z: basePt[1] });

    const rawEndX = basePt[0] + 150 * spec.dir;
    const rawEndZ = basePt[1] + spec.zOffset;
    const [endX, endZ] = snapToGroundCorridor(rawEndX, rawEndZ);

    // Connect a short ground apron into the snapped corridor so traffic/player transitions seamlessly
    groundCorridors.push({
      ax: endX, az: endZ, bx: rawEndX, bz: rawEndZ,
      yStart: 0.6, yEnd: 0.6, halfW: 5.2, name: spec.label,
      type: 'secondary', lanes: 2, oneway: false, isElevated: false, isRamp: false,
    });

    const steps = 28;
    const rampPts2D: [number, number][] = [];
    const rampPts3D: Array<[number, number, number]> = [];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const smooth = t * t * (3 - 2 * t);
      const rx = basePt[0] + (endX - basePt[0]) * t;
      const rz = basePt[1] + (endZ - basePt[1]) * smooth;
      const ry = deckY + smooth * (0.6 - deckY);
      rampPts2D.push([rx, rz]);
      rampPts3D.push([rx, ry, rz]);
    }

    rampRibbons.push({ name: spec.label, points: rampPts3D, halfW: 5.2 });
    roads.push({ id: ++rampId, name: spec.label, type: 'motorway_link', lanes: 2, oneway: true, width: 10.4, elevation: 5.0, points: rampPts2D });

    for (let s = 0; s < steps; s++) {
      const [, y0] = rampPts3D[s], [, y1] = rampPts3D[s + 1];
      corridors.push({
        ax: rampPts3D[s][0], az: rampPts3D[s][2], bx: rampPts3D[s + 1][0], bz: rampPts3D[s + 1][2],
        yStart: y0, yEnd: y1, halfW: 5.2, name: spec.label,
        type: 'motorway_link', lanes: 2, oneway: true, isElevated: false, isRamp: true,
      });
    }
  }

  for (const c of corridors) {
    if (!c.isElevated) continue;
    const dx = c.bx - c.ax, dz = c.bz - c.az;
    const len = Math.hypot(dx, dz) || 1;
    const midX = (c.ax + c.bx) * 0.5, midZ = (c.az + c.bz) * 0.5;
    if (rampMergeZones.some((m) => Math.hypot(midX - m.x, midZ - m.z) < 42)) continue;
    const px = -dz / len, pz = dx / len;
    for (const side of [-1, 1] as const) {
      const off = side * (c.halfW - 0.25);
      walls.push({ ax: c.ax + px * off, az: c.az + pz * off, bx: c.bx + px * off, bz: c.bz + pz * off, y: deckY });
    }
  }

  const turnFillets: TurnFillet[] = [];
  const intersections: Array<{ x: number; z: number; y: number }> = [];
  for (let i = 0; i < groundCorridors.length; i += 6) {
    const a = groundCorridors[i];
    for (let j = i + 8; j < Math.min(groundCorridors.length, i + 40); j += 6) {
      const b = groundCorridors[j];
      if (Math.hypot(a.bx - b.ax, a.bz - b.az) < 8) {
        const ix = (a.bx + b.ax) * 0.5, iz = (a.bz + b.az) * 0.5;
        if (turnFillets.length < 260) turnFillets.push({ x: ix, z: iz, radius: 10.5 });
        if (intersections.length < 90 && !intersections.some((n) => Math.hypot(n.x - ix, n.z - iz) < 50)) {
          intersections.push({ x: ix, z: iz, y: 0.6 });
        }
        break;
      }
    }
  }

  const potholes: PotholeSpot[] = [];
  const constructionZones: ConstructionZone[] = [];
  const occupied: Array<{ x: number; z: number; r: number }> = [];
  const canPlace = (x: number, z: number, r: number) => {
    if (rampMergeZones.some((m) => Math.hypot(x - m.x, z - m.z) < 36)) return false;
    if (occupied.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + r + 4)) return false;
    occupied.push({ x, z, r });
    return true;
  };

  for (let i = 4; i < groundCorridors.length; i += 6) {
    const c = groundCorridors[i];
    const mx = (c.ax + c.bx) * 0.5, mz = (c.az + c.bz) * 0.5;
    if (Math.hypot(mx, mz) > 480) continue;
    const dx = c.bx - c.ax, dz = c.bz - c.az;
    const len = Math.hypot(dx, dz) || 1;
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

  return {
    roads, corridors, walls, turnFillets, intersections,
    boundaryLocks: [] as BoundaryLock[], potholes, constructionZones, rampRibbons, piers,
  };
}
