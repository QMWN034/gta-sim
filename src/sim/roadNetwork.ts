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
  points: Array<[number, number, number]>; // [x, y, z] continuous smooth slope
  halfW: number;
}

export function sanitizeRoadNetwork(rawRoads: BakedRoad[]) {
  const roads: BakedRoad[] = [];
  const corridors: RoadCorridor[] = [];
  const groundCorridors: RoadCorridor[] = [];
  const rampRibbons: RampRibbon[] = [];

  for (const r of rawRoads) {
    const rType = r.type ?? '';
    const rElev = r.elevation ?? 0;
    if (!r.points || r.points.length < 2) continue;
    if (['footway', 'cycleway', 'path', 'steps', 'service', 'track'].includes(rType)) continue;
    if (rElev > 2 || rType.endsWith('_link')) continue;

    const lanes = Math.max(2, Math.min(6, r.lanes || (rType === 'primary' ? 4 : 2)));
    const halfW = Math.max(4.4, lanes * 1.95);
    const cleanRoad: BakedRoad = {
      ...r,
      type: rType || 'secondary',
      lanes,
      elevation: 0.6,
      width: halfW * 2,
    };
    roads.push(cleanRoad);

    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i];
      const [bx, bz] = r.points[i + 1];
      if (Math.hypot(bx - ax, bz - az) < 0.5) continue;
      const seg: RoadCorridor = {
        ax,
        az,
        bx,
        bz,
        yStart: 0.6,
        yEnd: 0.6,
        halfW,
        name: r.name || 'Downtown Toronto',
        type: cleanRoad.type!,
        lanes,
        oneway: Boolean(r.oneway),
        isElevated: false,
        isRamp: false,
      };
      corridors.push(seg);
      groundCorridors.push(seg);
    }
  }

  // Continuous elevated Gardiner Expressway (Westbound & Eastbound decks at y = 9.5m)
  const deckY = 9.5;
  const xMin = -540;
  const xMax = 540;
  const deckSteps = 44;
  const wbPts: [number, number][] = [];
  const ebPts: [number, number][] = [];

  for (let i = 0; i <= deckSteps; i++) {
    const t = i / deckSteps;
    const x = xMin + (xMax - xMin) * t;
    const centerZ = 142 + Math.sin(t * Math.PI * 1.35 - 0.4) * 18;
    wbPts.push([x, centerZ - 6.8]);
    ebPts.push([x, centerZ + 6.8]);
  }

  const gardinerDecks: BakedRoad[] = [
    {
      id: 900001,
      name: 'Gardiner Expressway W',
      type: 'motorway',
      lanes: 3,
      oneway: true,
      width: 12.2,
      elevation: deckY,
      points: wbPts,
    },
    {
      id: 900002,
      name: 'Gardiner Expressway E',
      type: 'motorway',
      lanes: 3,
      oneway: true,
      width: 12.2,
      elevation: deckY,
      points: ebPts,
    },
  ];

  const rampMergeZones: Array<{ x: number; z: number }> = [];
  const walls: WallSegment[] = [];

  for (const deck of gardinerDecks) {
    roads.push(deck);
    for (let i = 0; i < deck.points.length - 1; i++) {
      const [ax, az] = deck.points[i];
      const [bx, bz] = deck.points[i + 1];
      corridors.push({
        ax,
        az,
        bx,
        bz,
        yStart: deckY,
        yEnd: deckY,
        halfW: 6.1,
        name: deck.name || 'Gardiner Expressway',
        type: 'motorway',
        lanes: 3,
        oneway: true,
        isElevated: true,
        isRamp: false,
      });
    }
  }

  // 6 smooth, continuous on/off ramps (no stair-stepped slab boxes)
  const rampSpecs = [
    { deck: wbPts, startIdx: 8, dir: 1, zOffset: -24, label: 'Spadina Off-Ramp' },
    { deck: ebPts, startIdx: 12, dir: -1, zOffset: 24, label: 'Spadina On-Ramp' },
    { deck: wbPts, startIdx: 21, dir: 1, zOffset: -24, label: 'York / Bay Off-Ramp' },
    { deck: ebPts, startIdx: 25, dir: -1, zOffset: 24, label: 'Yonge / Bay On-Ramp' },
    { deck: wbPts, startIdx: 33, dir: 1, zOffset: -24, label: 'Jarvis Off-Ramp' },
    { deck: ebPts, startIdx: 37, dir: -1, zOffset: 24, label: 'Jarvis On-Ramp' },
  ];

  let rampId = 910000;
  for (const spec of rampSpecs) {
    const basePt = spec.deck[spec.startIdx];
    if (!basePt) continue;
    rampMergeZones.push({ x: basePt[0], z: basePt[1] });

    const steps = 28;
    const rampSpanX = 132 * spec.dir;
    const rampPts2D: [number, number][] = [];
    const rampPts3D: Array<[number, number, number]> = [];

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const smooth = t * t * (3 - 2 * t);
      const rx = basePt[0] + rampSpanX * t;
      const rz = basePt[1] + spec.zOffset * smooth;
      const ry = deckY + smooth * (0.6 - deckY);
      rampPts2D.push([rx, rz]);
      rampPts3D.push([rx, ry, rz]);
    }

    rampRibbons.push({ name: spec.label, points: rampPts3D, halfW: 5.2 });
    roads.push({
      id: ++rampId,
      name: spec.label,
      type: 'motorway_link',
      lanes: 2,
      oneway: true,
      width: 10.4,
      elevation: 5.0,
      points: rampPts2D,
    });

    for (let s = 0; s < steps; s++) {
      const [, y0] = rampPts3D[s];
      const [, y1] = rampPts3D[s + 1];
      corridors.push({
        ax: rampPts3D[s][0],
        az: rampPts3D[s][2],
        bx: rampPts3D[s + 1][0],
        bz: rampPts3D[s + 1][2],
        yStart: y0,
        yEnd: y1,
        halfW: 5.2,
        name: spec.label,
        type: 'motorway_link',
        lanes: 2,
        oneway: true,
        isElevated: false,
        isRamp: true,
      });
    }
  }

  // Gardiner outer barrier walls (leaving openings where ramps merge)
  for (const c of corridors) {
    if (!c.isElevated) continue;
    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz) || 1;
    const midX = (c.ax + c.bx) * 0.5;
    const midZ = (c.az + c.bz) * 0.5;
    const nearMerge = rampMergeZones.some((m) => Math.hypot(midX - m.x, midZ - m.z) < 28);
    const px = -dz / len;
    const pz = dx / len;
    for (const side of [-1, 1] as const) {
      if (nearMerge) continue;
      const off = side * (c.halfW - 0.25);
      walls.push({
        ax: c.ax + px * off,
        az: c.az + pz * off,
        bx: c.bx + px * off,
        bz: c.bz + pz * off,
        y: deckY,
      });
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

  // Collision-aware placement for potholes & construction zones (no overlaps)
  const potholes: PotholeSpot[] = [];
  const constructionZones: ConstructionZone[] = [];
  const occupied: Array<{ x: number; z: number; r: number }> = [];
  const canPlace = (x: number, z: number, r: number) => {
    if (rampMergeZones.some((m) => Math.hypot(x - m.x, z - m.z) < 34)) return false;
    if (occupied.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + r + 3.5)) return false;
    occupied.push({ x, z, r });
    return true;
  };

  for (let i = 4; i < groundCorridors.length; i += 6) {
    const c = groundCorridors[i];
    const mx = (c.ax + c.bx) * 0.5;
    const mz = (c.az + c.bz) * 0.5;
    if (Math.hypot(mx, mz) > 460) continue;

    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz) || 1;
    const px = -dz / len;
    const pz = dx / len;
    const laneShift = ((i % 3) - 1) * (c.halfW * 0.42);
    const pxPos = mx + px * laneShift;
    const pzPos = mz + pz * laneShift;
    const radius = 1.15 + (i % 3) * 0.35;

    if (potholes.length < 75 && canPlace(pxPos, pzPos, radius)) {
      potholes.push({ x: pxPos, z: pzPos, y: 0.61, radius });
    }

    if (i % 18 === 0 && constructionZones.length < 22 && len > 10) {
      const czX = mx + px * (c.halfW * 0.58);
      const czZ = mz + pz * (c.halfW * 0.58);
      const length = Math.min(26, Math.max(14, len * 0.75));
      if (canPlace(czX, czZ, length * 0.55)) {
        constructionZones.push({
          x: czX,
          z: czZ,
          y: 0.6,
          angle: Math.atan2(dx, dz),
          length,
          hasCrane: constructionZones.length % 3 === 0,
          hasExcavator: constructionZones.length % 2 === 0,
        });
      }
    }
  }

  const boundaryLocks: BoundaryLock[] = [];
  return {
    roads,
    corridors,
    walls,
    turnFillets,
    intersections,
    boundaryLocks,
    potholes,
    constructionZones,
    rampRibbons,
  };
}
