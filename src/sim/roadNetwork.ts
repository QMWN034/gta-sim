import type { BakedRoad, RoadCorridor } from '@/sim/mapLoader';

export interface CleanRoadResult {
  roads: BakedRoad[];
  corridors: RoadCorridor[];
  walls: Array<{ ax: number; az: number; bx: number; bz: number; y: number }>;
  turnFillets: Array<{ x: number; z: number; radius: number }>;
}

function polylineLength(pts: [number, number][]): number {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) {
    sum += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return sum;
}

export function sanitizeRoadNetwork(rawRoads: BakedRoad[]): CleanRoadResult {
  const elevatedAnchors: [number, number][] = [];
  for (const r of rawRoads) {
    if (r.elevation > 2 && r.points.length >= 2) {
      elevatedAnchors.push(r.points[0], r.points[r.points.length - 1]);
    }
  }

  const isNearElevated = (pts: [number, number][]) => {
    const ends = [pts[0], pts[pts.length - 1]];
    return ends.some(([x, z]) =>
      elevatedAnchors.some(([ex, ez]) => Math.hypot(x - ex, z - ez) < 55)
    );
  };

  // 1. Filter out ghost ramps & duplicate parallel Gardiner stubs
  const seenCorridorKeys = new Set<string>();
  const roads: BakedRoad[] = [];

  for (const r of rawRoads) {
    if (!r.points || r.points.length < 2) continue;
    const isLink = r.type.endsWith('_link');
    const len = polylineLength(r.points);

    if (isLink && (len < 45 || !isNearElevated(r.points))) {
      continue; // ghost ramp
    }

    const mid = r.points[Math.floor(r.points.length / 2)];
    const bucket = r.elevation > 2 ? 28 : 14;
    const key = `${r.elevation > 2 ? 'E' : 'G'}:${isLink ? 'L' : 'M'}:${Math.round(mid[0] / bucket)}:${Math.round(mid[1] / bucket)}:${r.oneway ? 1 : 0}`;
    if (!isLink && seenCorridorKeys.has(key)) continue;
    seenCorridorKeys.add(key);

    roads.push(r);
  }

  // 2. Build corridors + deduplicated, non-overlapping Gardiner walls
  const corridors: RoadCorridor[] = [];
  const walls: Array<{ ax: number; az: number; bx: number; bz: number; y: number }> = [];

  for (const r of roads) {
    const isRamp = r.type.endsWith('_link');
    const isElevated = r.elevation > 2 && !isRamp;
    const halfW = isElevated ? 10.5 : isRamp ? 5.6 : Math.max(4.5, (r.width || 10) * 0.55);
    const pts = r.points;

    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 1) continue;

      const yStart = isRamp ? Math.max(0.6, (i / (pts.length - 1)) * 11.5) : r.elevation;
      const yEnd = isRamp ? Math.max(0.6, ((i + 1) / (pts.length - 1)) * 11.5) : r.elevation;

      corridors.push({
        ax,
        az,
        bx,
        bz,
        yStart,
        yEnd,
        halfW,
        name: isElevated ? 'Gardiner Expressway' : isRamp ? 'Gardiner Ramp' : r.name,
        isElevated,
        isRamp,
      });

      // Sparse barrier walls only on main elevated deck, skipping merges/intersections
      if (isElevated && i % 5 === 0 && segLen >= 6) {
        const dx = (bx - ax) / segLen;
        const dz = (bz - az) / segLen;
        const px = -dz;
        const pz = dx;
        const wallHalf = Math.min(14, segLen * 1.6);

        for (const side of [-1, 1]) {
          const wx = (ax + bx) * 0.5 + px * side * (halfW - 0.35);
          const wz = (az + bz) * 0.5 + pz * side * (halfW - 0.35);
          const wy = (yStart + yEnd) * 0.5;

          const crossesAnother = corridors.some((other) => {
            if (other.isRamp || Math.abs(other.yStart - wy) > 3.5) return false;
            const vx = other.bx - other.ax;
            const vz = other.bz - other.az;
            const l2 = vx * vx + vz * vz || 1;
            const u = Math.max(0, Math.min(1, ((wx - other.ax) * vx + (wz - other.az) * vz) / l2));
            const d = Math.hypot(wx - (other.ax + vx * u), wz - (other.az + vz * u));
            return d < other.halfW * 0.72 && Math.abs(dx * (vx / Math.sqrt(l2)) + dz * (vz / Math.sqrt(l2))) < 0.82;
          });

          if (!crossesAnother) {
            walls.push({
              ax: wx - dx * wallHalf,
              az: wz - dz * wallHalf,
              bx: wx + dx * wallHalf,
              bz: wz + dz * wallHalf,
              y: wy,
            });
          }
        }
      }
    }
  }

  // 3. Curved right-turn fillet zones at ground-level road crossings
  const turnFillets: Array<{ x: number; z: number; radius: number }> = [];
  const groundSegs = corridors.filter((c) => !c.isElevated && !c.isRamp);
  for (let i = 0; i < groundSegs.length; i += 3) {
    const a = groundSegs[i];
    for (let j = i + 6; j < Math.min(groundSegs.length, i + 45); j += 3) {
      const b = groundSegs[j];
      const d = Math.hypot(a.bx - b.ax, a.bz - b.az);
      if (d < 8) {
        turnFillets.push({ x: (a.bx + b.ax) * 0.5, z: (a.bz + b.az) * 0.5, radius: 9.5 });
        break;
      }
    }
  }

  return { roads, corridors, walls, turnFillets };
}
