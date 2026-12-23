import * as THREE from 'three';
import { axisOfVector, getDirectionSignal, type RoadCorridor } from '@/sim/mapLoader';

export interface PlayerObstacle {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface ParkedCarSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  color?: string;
}

export interface TrafficCrowdConfig {
  corridors: RoadCorridor[];
  groundCorridors: RoadCorridor[];
  corridorById: Map<number, RoadCorridor>;
  vehicleCount?: number;
  bikeCount?: number;
}

export interface TrafficCrowdSystem {
  group: THREE.Group;
  update: (elapsedSec: number, dt: number, player?: PlayerObstacle | null) => void;
  checkPlayerHit: (x: number, y: number, z: number, radius: number) => boolean;
  setDensity: (level: number) => void;
  getDensity: () => number;
  count: number;
  bikeCount: number;
  dispose: () => void;
}

interface SimCar {
  id: number;
  corridor: RoadCorridor;
  t: number;
  dir: 1 | -1;
  speed: number;
  maxSpeed: number;
  laneOff: number;
  isHighway: boolean;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  braking: boolean;
  waitTimer: number;
}

interface SimBike {
  corridor: RoadCorridor;
  t: number;
  dir: 1 | -1;
  speed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  phase: number;
}

const _dummy = new THREE.Object3D();
const _col = new THREE.Color();

const TORONTO_CAR_COLORS = [
  '#f1f5f9', // Arctic White
  '#cbd5e1', // Silver Metallic
  '#64748b', // Slate Grey
  '#334155', // Graphite
  '#111827', // Jet Black
  '#1e3a8a', // BMW Phytonic Blue
  '#2563eb', // Cobalt Blue
  '#b91c1c', // Honda Rallye Red
  '#991b1b', // Crimson
  '#0f766e', // Volvo Pine Teal
  '#065f46', // British Racing Green
  '#f59e0b', // Beck Taxi Amber
  '#0284c7', // VW Lapiz Blue
  '#e2e8f0', // Pearl White
];

function rng(seed: number) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Shared sculpted sedan/SUV silhouette geometries so instanced traffic looks like REAL cars! */
function createRealisticCarGeometries() {
  // Sculpted lower body (extruded side profile: sloped hood, contoured beltline, tapered trunk)
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-2.22, 0.28);
  bodyShape.lineTo(-2.16, 0.88);
  bodyShape.lineTo(-1.42, 0.94);
  bodyShape.lineTo(-0.88, 1.38);
  bodyShape.lineTo(0.46, 1.4);
  bodyShape.lineTo(1.12, 0.96);
  bodyShape.lineTo(2.04, 0.84);
  bodyShape.lineTo(2.24, 0.56);
  bodyShape.lineTo(2.18, 0.28);
  bodyShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 1.78,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  bodyGeo.translate(0, 0, -0.89);
  bodyGeo.rotateY(-Math.PI / 2);
  bodyGeo.computeVertexNormals();

  // Dark tinted greenhouse glass wrap (recessed cleanly inside roof contour)
  const glassShape = new THREE.Shape();
  glassShape.moveTo(-1.26, 0.96);
  glassShape.lineTo(-0.84, 1.32);
  glassShape.lineTo(0.4, 1.33);
  glassShape.lineTo(1.02, 0.96);
  glassShape.closePath();

  const cabinGeo = new THREE.ExtrudeGeometry(glassShape, {
    depth: 1.66,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 1,
  });
  cabinGeo.translate(0, 0, -0.83);
  cabinGeo.rotateY(-Math.PI / 2);
  cabinGeo.computeVertexNormals();

  // Combined 4-wheel dark rubber tire geometry baked into a single BufferGeometry (1 draw call for all 4 wheels!)
  const wheelGeo = new THREE.BoxGeometry(1.94, 0.62, 0.64);
  // Actually let's use real paired axle cylinders via simple 2-axle cylinders merged manually
  const makeAxle = (zOff: number) => {
    const g = new THREE.CylinderGeometry(0.35, 0.35, 1.94, 10);
    g.rotateZ(Math.PI / 2);
    g.translate(0, 0.35, zOff);
    return g;
  };
  const frontAxle = makeAxle(1.36);
  const rearAxle = makeAxle(-1.36);
  const fPos = frontAxle.getAttribute('position').array as Float32Array;
  const rPos = rearAxle.getAttribute('position').array as Float32Array;
  const mergedPos = new Float32Array(fPos.length + rPos.length);
  mergedPos.set(fPos, 0);
  mergedPos.set(rPos, fPos.length);
  const fIdx = frontAxle.getIndex()!.array;
  const rIdx = rearAxle.getIndex()!.array;
  const vCountF = frontAxle.getAttribute('position').count;
  const mergedIdx = new Uint16Array(fIdx.length + rIdx.length);
  mergedIdx.set(fIdx, 0);
  for (let i = 0; i < rIdx.length; i++) mergedIdx[fIdx.length + i] = rIdx[i] + vCountF;
  const wheelsGeo = new THREE.BufferGeometry();
  wheelsGeo.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
  wheelsGeo.setIndex(new THREE.BufferAttribute(mergedIdx, 1));
  wheelsGeo.computeVertexNormals();
  wheelGeo.dispose();
  frontAxle.dispose();
  rearAxle.dispose();

  const grilleGeo = new THREE.BoxGeometry(1.16, 0.24, 0.08);
  const headGeo = new THREE.BoxGeometry(1.56, 0.12, 0.09);
  const tailGeo = new THREE.BoxGeometry(1.62, 0.12, 0.09);

  return { bodyGeo, cabinGeo, wheelsGeo, grilleGeo, headGeo, tailGeo };
}

/**
 * Renders hundreds of idle parked cars in surface parking lots with sculpted silhouettes (~6 draw calls total).
 */
export function buildParkedCarsInstanced(spots: ParkedCarSpot[]): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  if (spots.length === 0) {
    return { group, dispose() {} };
  }

  const geos = createRealisticCarGeometries();
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.62, roughness: 0.26 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.85, roughness: 0.12 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#14171d', roughness: 0.9 });
  const grilleMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.75, roughness: 0.3 });
  const headMat = new THREE.MeshBasicMaterial({ color: '#cbd5e1' });
  const tailMat = new THREE.MeshBasicMaterial({ color: '#991b1b' });

  const bodyMesh = new THREE.InstancedMesh(geos.bodyGeo, bodyMat, spots.length);
  const cabinMesh = new THREE.InstancedMesh(geos.cabinGeo, cabinMat, spots.length);
  const wheelMesh = new THREE.InstancedMesh(geos.wheelsGeo, wheelMat, spots.length);
  const grilleMesh = new THREE.InstancedMesh(geos.grilleGeo, grilleMat, spots.length);
  const headMesh = new THREE.InstancedMesh(geos.headGeo, headMat, spots.length);
  const tailMesh = new THREE.InstancedMesh(geos.tailGeo, tailMat, spots.length);

  for (let i = 0; i < spots.length; i++) {
    const sp = spots[i];
    const sx = sp.scaleX ?? 0.94 + (i % 3) * 0.06;
    const sy = sp.scaleY ?? (i % 4 === 0 ? 1.18 : i % 3 === 0 ? 1.08 : 0.96);
    const sz = sp.scaleZ ?? 0.94 + (i % 3) * 0.06;
    const fwdX = Math.sin(sp.yaw);
    const fwdZ = Math.cos(sp.yaw);

    _dummy.rotation.set(0, sp.yaw, 0);
    _dummy.scale.set(sx, sy, sz);
    _dummy.position.set(sp.x, sp.y, sp.z);
    _dummy.updateMatrix();
    bodyMesh.setMatrixAt(i, _dummy.matrix);
    cabinMesh.setMatrixAt(i, _dummy.matrix);
    wheelMesh.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(sp.x + fwdX * 2.22 * sz, sp.y + 0.56 * sy, sp.z + fwdZ * 2.22 * sz);
    _dummy.scale.set(sx, sy, 1);
    _dummy.updateMatrix();
    grilleMesh.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(sp.x + fwdX * 2.21 * sz, sp.y + 0.68 * sy, sp.z + fwdZ * 2.21 * sz);
    _dummy.updateMatrix();
    headMesh.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(sp.x - fwdX * 2.2 * sz, sp.y + 0.72 * sy, sp.z - fwdZ * 2.2 * sz);
    _dummy.updateMatrix();
    tailMesh.setMatrixAt(i, _dummy.matrix);

    _col.set(sp.color ?? TORONTO_CAR_COLORS[(i * 3) % TORONTO_CAR_COLORS.length]);
    bodyMesh.setColorAt(i, _col);
  }
  if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
  bodyMesh.instanceMatrix.needsUpdate = true;
  cabinMesh.instanceMatrix.needsUpdate = true;
  wheelMesh.instanceMatrix.needsUpdate = true;
  grilleMesh.instanceMatrix.needsUpdate = true;
  headMesh.instanceMatrix.needsUpdate = true;
  tailMesh.instanceMatrix.needsUpdate = true;

  group.add(bodyMesh, cabinMesh, wheelMesh, grilleMesh, headMesh, tailMesh);

  return {
    group,
    dispose() {
      geos.bodyGeo.dispose();
      geos.cabinGeo.dispose();
      geos.wheelsGeo.dispose();
      geos.grilleGeo.dispose();
      geos.headGeo.dispose();
      geos.tailGeo.dispose();
      bodyMat.dispose();
      cabinMat.dispose();
      wheelMat.dispose();
      grilleMat.dispose();
      headMat.dispose();
      tailMat.dispose();
    },
  };
}

/**
 * Dynamic, non-overlapping smart traffic crowd (2,400+ realistic cars + 240 bike-lane cyclists).
 * Uses a 2D spatial hash grid so cars NEVER overlap each other, NEVER teleport onto a stopped spot,
 * obey traffic lights & stop signs, and brake cleanly for the player!
 */
export function buildTrafficCrowd(cfg: TrafficCrowdConfig): TrafficCrowdSystem {
  const { corridors, groundCorridors, corridorById } = cfg;
  const targetCars = cfg.vehicleCount ?? 2400;
  const targetBikes = cfg.bikeCount ?? 240;
  const group = new THREE.Group();

  const highwaySegs = corridors.filter(
    (c) => c.isElevated && Math.hypot(c.bx - c.ax, c.bz - c.az) > 10
  );
  const citySegs = groundCorridors.filter(
    (c) => Math.hypot(c.bx - c.ax, c.bz - c.az) > 14
  );

  // Seamless highway graph lookup for Gardiner E/W + turnaround loops
  const highwayNext = new Map<number, RoadCorridor[]>();
  for (const c of highwaySegs) {
    const cdx = c.bx - c.ax;
    const cdz = c.bz - c.az;
    const clen = Math.hypot(cdx, cdz) || 1;
    const nexts: RoadCorridor[] = [];
    for (const cand of highwaySegs) {
      if (cand.id === c.id) continue;
      if (Math.hypot(cand.ax - c.bx, cand.az - c.bz) > 8.5) continue;
      const ndx = cand.bx - cand.ax;
      const ndz = cand.bz - cand.az;
      const nlen = Math.hypot(ndx, ndz) || 1;
      if ((cdx * ndx + cdz * ndz) / (clen * nlen) < -0.15) continue;
      nexts.push(cand);
    }
    highwayNext.set(c.id, nexts);
  }

  // Strictly spaced initial spawn so NO two cars start overlapping on frame 1!
  const cars: SimCar[] = [];
  const laneSlots = new Map<string, number[]>(); // key: corridorId:dir:laneIdx -> occupied t values in metres
  const tryClaimSlot = (c: RoadCorridor, dir: 1 | -1, laneIdx: number, t: number, segLen: number): boolean => {
    const key = `${c.id}:${dir}:${laneIdx}`;
    let list = laneSlots.get(key);
    if (!list) {
      list = [];
      laneSlots.set(key, list);
    }
    const posM = t * segLen;
    for (let i = 0; i < list.length; i++) {
      if (Math.abs(list[i] - posM) < 9.5) return false;
    }
    list.push(posM);
    return true;
  };

  const spawnPool = (pool: RoadCorridor[], desired: number, isHighway: boolean) => {
    if (pool.length === 0) return;
    let placed = 0;
    const maxAttempts = desired * 6;
    for (let attempt = 0; attempt < maxAttempts && placed < desired; attempt++) {
      const c = pool[(attempt * 17 + Math.floor(rng(attempt + (isHighway ? 3 : 711)) * 11)) % pool.length];
      const segLen = Math.hypot(c.bx - c.ax, c.bz - c.az);
      if (segLen < 12) continue;
      const lanes = isHighway ? 3 : c.oneway ? 2 : 1;
      const laneIdx = attempt % lanes;
      const dir: 1 | -1 = isHighway || c.oneway ? 1 : attempt % 2 === 0 ? 1 : -1;
      const t = 0.08 + rng(attempt * 5.3 + (isHighway ? 19 : 97)) * 0.84;
      if (!tryClaimSlot(c, dir, laneIdx, t, segLen)) continue;

      const laneOff = isHighway
        ? (laneIdx - 1) * 3.4
        : c.oneway
          ? (laneIdx - 0.5) * 2.9
          : c.halfW * 0.42;

      const roll = placed % 8;
      const isSuv = roll === 2 || roll === 3;
      const isPickup = roll === 5;
      const isVan = roll === 7;
      const isHatch = roll === 4;

      const scaleX = isPickup || isSuv ? 1.05 : isVan ? 1.03 : 0.96;
      const scaleY = isPickup ? 1.24 : isVan ? 1.22 : isSuv ? 1.15 : isHatch ? 0.98 : 0.96;
      const scaleZ = isPickup ? 1.16 : isVan ? 1.1 : isSuv ? 1.02 : isHatch ? 0.88 : 0.98;

      const dx = c.bx - c.ax;
      const dz = c.bz - c.az;
      const signedOff = laneOff * dir;
      const px = c.ax + dx * t + (-dz / segLen) * signedOff;
      const pz = c.az + dz * t + (dx / segLen) * signedOff;
      const py = c.yStart + (c.yEnd - c.yStart) * t + 0.04;
      const yaw = Math.atan2(dx * dir, dz * dir);

      cars.push({
        id: cars.length,
        corridor: c,
        t,
        dir,
        speed: isHighway ? 21 : 9.5,
        maxSpeed: isHighway ? 23 + rng(placed + 5) * 7 : 9.5 + rng(placed + 11) * 4.0,
        laneOff,
        isHighway,
        scaleX,
        scaleY,
        scaleZ,
        x: px,
        y: py,
        z: pz,
        yaw,
        braking: false,
        waitTimer: 0,
      });
      placed++;
    }
  };

  const hwTarget = Math.min(480, Math.floor(targetCars * 0.22));
  spawnPool(highwaySegs, hwTarget, true);
  spawnPool(citySegs, Math.max(0, targetCars - hwTarget), false);

  const geos = createRealisticCarGeometries();
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.64, roughness: 0.24 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: '#0c1728', metalness: 0.86, roughness: 0.12 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#14171d', roughness: 0.9 });
  const grilleMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.72, roughness: 0.34 });
  const headMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
  const tailMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });

  const bodyMesh = new THREE.InstancedMesh(geos.bodyGeo, bodyMat, cars.length);
  const cabinMesh = new THREE.InstancedMesh(geos.cabinGeo, cabinMat, cars.length);
  const wheelMesh = new THREE.InstancedMesh(geos.wheelsGeo, wheelMat, cars.length);
  const grilleMesh = new THREE.InstancedMesh(geos.grilleGeo, grilleMat, cars.length);
  const headMesh = new THREE.InstancedMesh(geos.headGeo, headMat, cars.length);
  const tailMesh = new THREE.InstancedMesh(geos.tailGeo, tailMat, cars.length);

  bodyMesh.frustumCulled = false;
  cabinMesh.frustumCulled = false;
  wheelMesh.frustumCulled = false;
  grilleMesh.frustumCulled = false;
  headMesh.frustumCulled = false;
  tailMesh.frustumCulled = false;

  const _tailOn = new THREE.Color('#ff2020');
  const _tailOff = new THREE.Color('#991b1b');

  for (let i = 0; i < cars.length; i++) {
    _col.set(TORONTO_CAR_COLORS[i % TORONTO_CAR_COLORS.length]);
    bodyMesh.setColorAt(i, _col);
    tailMesh.setColorAt(i, _tailOff);
  }
  if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
  if (tailMesh.instanceColor) tailMesh.instanceColor.needsUpdate = true;
  group.add(bodyMesh, cabinMesh, wheelMesh, grilleMesh, headMesh, tailMesh);

  // ── 240 Cyclists riding strictly inside green painted right-edge bike lanes ──
  const bikes: SimBike[] = [];
  for (let i = 0; i < targetBikes && citySegs.length > 0; i++) {
    const c = citySegs[(i * 11) % citySegs.length];
    bikes.push({
      corridor: c,
      t: ((i * 0.41) % 0.8) + 0.1,
      dir: c.oneway ? 1 : i % 2 === 0 ? 1 : -1,
      speed: 4.4 + rng(i + 200) * 2.1,
      x: 0,
      y: 0.62,
      z: 0,
      yaw: 0,
      phase: i * 0.9,
    });
  }

  const bikeFrameGeo = new THREE.BoxGeometry(0.16, 0.68, 1.55);
  const bikeFrameMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.45, metalness: 0.65 });
  const bikeWheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.1, 10).rotateZ(Math.PI / 2);
  const riderGeo = new THREE.BoxGeometry(0.42, 0.88, 0.4);
  const riderMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72 });
  const helmetGeo = new THREE.SphereGeometry(0.19, 8, 8);
  const helmetMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.38 });

  const bikeFrameMesh = new THREE.InstancedMesh(bikeFrameGeo, bikeFrameMat, bikes.length);
  const bikeWheelsMesh = new THREE.InstancedMesh(bikeWheelGeo, bikeFrameMat, bikes.length * 2);
  const bikeRiderMesh = new THREE.InstancedMesh(riderGeo, riderMat, bikes.length);
  const bikeHelmetMesh = new THREE.InstancedMesh(helmetGeo, helmetMat, bikes.length);
  bikeFrameMesh.frustumCulled = false;
  bikeWheelsMesh.frustumCulled = false;
  bikeRiderMesh.frustumCulled = false;
  bikeHelmetMesh.frustumCulled = false;

  const jerseyColors = ['#dc2626', '#2563eb', '#16a34a', '#f97316', '#9333ea', '#0284c7', '#e5e7eb'];
  for (let i = 0; i < bikes.length; i++) {
    _col.set(jerseyColors[i % jerseyColors.length]);
    bikeRiderMesh.setColorAt(i, _col);
  }
  if (bikeRiderMesh.instanceColor) bikeRiderMesh.instanceColor.needsUpdate = true;
  if (bikes.length > 0) group.add(bikeFrameMesh, bikeWheelsMesh, bikeRiderMesh, bikeHelmetMesh);

  let density = 0.6;
  let activeCount = Math.max(1, Math.round(cars.length * density));
  const applyDensityCounts = () => {
    activeCount = Math.max(0, Math.min(cars.length, Math.round(cars.length * density)));
    bodyMesh.count = activeCount;
    cabinMesh.count = activeCount;
    wheelMesh.count = activeCount;
    grilleMesh.count = activeCount;
    headMesh.count = activeCount;
    tailMesh.count = activeCount;
  };
  applyDensityCounts();

  const setDensity = (level: number) => {
    density = Math.max(0.08, Math.min(1, level));
    applyDensityCounts();
  };
  const getDensity = () => density;

  // Spatial 2D grid (cell size 14m) — guarantees O(1) collision & headway checks with ZERO overlaps!
  const CELL = 14;
  const grid = new Map<number, SimCar[]>();
  const hashCell = (cx: number, cz: number) => ((cx + 512) << 11) | (cz + 512);

  const isSpotClear = (wx: number, wy: number, wz: number, self: SimCar, minGap = 4.5) => {
    const minSq = minGap * minGap;
    const gx = Math.floor(wx / CELL);
    const gz = Math.floor(wz / CELL);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const bucket = grid.get(hashCell(gx + ox, gz + oz));
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const o = bucket[k];
          if (o === self) continue;
          if (Math.abs(o.y - wy) > 2.8) continue;
          const ddx = o.x - wx;
          const ddz = o.z - wz;
          if (ddx * ddx + ddz * ddz < minSq) return false;
        }
      }
    }
    return true;
  };

  // Relocate permanently stuck dead-end cars cleanly to a distant clear corridor (>140m from player)
  const relocateOutOfSight = (car: SimCar, player?: PlayerObstacle | null) => {
    const pool = car.isHighway ? highwaySegs : citySegs;
    if (pool.length === 0) return false;
    for (let tries = 0; tries < 10; tries++) {
      const idx = Math.floor(Math.random() * pool.length);
      const cand = pool[idx];
      const cdx = cand.bx - cand.ax;
      const cdz = cand.bz - cand.az;
      const clen = Math.hypot(cdx, cdz) || 1;
      if (clen < 14) continue;
      const dir: 1 | -1 = car.isHighway || cand.oneway ? 1 : Math.random() < 0.5 ? 1 : -1;
      const t = 0.15 + Math.random() * 0.55;
      const lOff = car.isHighway ? car.laneOff : cand.oneway ? 0 : cand.halfW * 0.42;
      const signedOff = lOff * dir;
      const wx = cand.ax + cdx * t + (-cdz / clen) * signedOff;
      const wz = cand.az + cdz * t + (cdx / clen) * signedOff;
      const wy = cand.yStart + (cand.yEnd - cand.yStart) * t;
      if (player && Math.hypot(player.x - wx, player.z - wz) < 140) continue;
      if (!isSpotClear(wx, wy, wz, car, 7.0)) continue;
      car.corridor = cand;
      car.dir = dir;
      car.t = t;
      car.laneOff = lOff;
      car.speed = car.isHighway ? 10 : 5;
      car.waitTimer = 0;
      return true;
    }
    return false;
  };

  const update = (elapsedSec: number, dt: number, player?: PlayerObstacle | null) => {
    const stepDt = Math.min(0.05, Math.max(0.001, dt));
    grid.clear();

    // Dynamic congestion speed factor: Light = breezy, Rush Hour (density >= 0.85) = packed slow crawl!
    const rushFactor = density >= 0.85 ? 0.34 : density >= 0.5 ? 0.88 : 1.18;
    const hwRushFactor = density >= 0.85 ? 0.28 : density >= 0.5 ? 0.92 : 1.15;
    const gapScale = density >= 0.85 ? 0.82 : 1.0;

    // Populate spatial hash grid with every ACTIVE car's current world position
    for (let i = 0; i < activeCount; i++) {
      const car = cars[i];
      const key = hashCell(Math.floor(car.x / CELL), Math.floor(car.z / CELL));
      let bucket = grid.get(key);
      if (!bucket) {
        bucket = [];
        grid.set(key, bucket);
      }
      bucket.push(car);
    }

    for (let i = 0; i < activeCount; i++) {
      const car = cars[i];
      const c = car.corridor;
      const dx = c.bx - c.ax;
      const dz = c.bz - c.az;
      const segLen = Math.hypot(dx, dz) || 1;
      const axis = axisOfVector(dx, dz);
      const fwdX = Math.sin(car.yaw);
      const fwdZ = Math.cos(car.yaw);

      let targetSpeed = car.maxSpeed * (car.isHighway ? hwRushFactor : rushFactor);
      let mustBrake = false;

      // 1) Traffic lights & stop signs near the stop line (not mid-block!)
      if (!car.isHighway) {
        if (car.dir === 1 && c.endIntersection !== undefined && car.t > 0.72 && car.t < 0.94) {
          const st = getDirectionSignal(c.endIntersection, elapsedSec, axis);
          if (st.isStopSign) {
            if (car.t > 0.78 && car.t < 0.89) targetSpeed = Math.min(targetSpeed, 1.8);
          } else if (st.through !== 'green') {
            targetSpeed = 0;
            mustBrake = true;
          }
        } else if (car.dir === -1 && c.startIntersection !== undefined && car.t < 0.28 && car.t > 0.06) {
          const st = getDirectionSignal(c.startIntersection, elapsedSec, axis);
          if (st.isStopSign) {
            if (car.t < 0.22 && car.t > 0.11) targetSpeed = Math.min(targetSpeed, 1.8);
          } else if (st.through !== 'green') {
            targetSpeed = 0;
            mustBrake = true;
          }
        }
      }

      // 2) Dynamic awareness of PLAYER car or player walking ahead in the lane!
      if (player && Math.abs(player.y - car.y) < 3.0) {
        const toPx = player.x - car.x;
        const toPz = player.z - car.z;
        const fwdDot = toPx * fwdX + toPz * fwdZ;
        if (fwdDot > -0.6 && fwdDot < 13.0) {
          const latDist = Math.abs(toPx * fwdZ - toPz * fwdX);
          if (latDist < player.radius + 1.35) {
            if (fwdDot < 6.4 + player.radius) {
              targetSpeed = 0;
              mustBrake = true;
            } else {
              targetSpeed = Math.min(targetSpeed, Math.max(0, (fwdDot - 5.8) * 1.15));
              mustBrake = true;
            }
          }
        }
      }

      // 3) Full 2D Spatial-Grid Forward Headway (tighter lateral lane width prevents phantom locks)
      const gx = Math.floor(car.x / CELL);
      const gz = Math.floor(car.z / CELL);
      let closestAhead = Infinity;
      let leadSpeed = targetSpeed;
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const bucket = grid.get(hashCell(gx + ox, gz + oz));
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k++) {
            const other = bucket[k];
            if (other === car) continue;
            if (Math.abs(other.y - car.y) > 2.8) continue;
            const oxD = other.x - car.x;
            const ozD = other.z - car.z;
            const fwd = oxD * fwdX + ozD * fwdZ;
            if (fwd <= 0.3 || fwd > 11.5) continue;
            const align = fwdX * Math.sin(other.yaw) + fwdZ * Math.cos(other.yaw);
            if (align < -0.35) continue;
            const lat = Math.abs(oxD * fwdZ - ozD * fwdX);
            if (lat < 1.85 && fwd < closestAhead) {
              closestAhead = fwd;
              leadSpeed = other.speed;
            }
          }
        }
      }
      const stopGap = 5.6 * gapScale;
      const slowGap = 10.2 * gapScale;
      if (closestAhead < stopGap) {
        targetSpeed = 0;
        mustBrake = true;
      } else if (closestAhead < slowGap) {
        targetSpeed = Math.min(targetSpeed, Math.max(0.6, leadSpeed * 0.85));
        mustBrake = true;
      }

      car.braking = mustBrake;
      car.speed = THREE.MathUtils.damp(car.speed, targetSpeed, mustBrake ? 6.5 : 3.2, stepDt);
      if (car.speed < 0.08 && targetSpeed === 0) car.speed = 0;

      const nextT = car.t + ((car.speed * stepDt) / segLen) * car.dir;

      // Transition safely across segments whenever spot is clear
      if (car.dir === 1 && nextT >= 0.985) {
        let transitioned = false;
        if (!car.isHighway && c.nextIds && c.nextIds.length > 0) {
          const startIdx = (i + Math.floor(elapsedSec * 0.25)) % c.nextIds.length;
          for (let attempt = 0; attempt < c.nextIds.length; attempt++) {
            const cand = corridorById.get(c.nextIds[(startIdx + attempt) % c.nextIds.length]);
            if (!cand) continue;
            const cdx = cand.bx - cand.ax;
            const cdz = cand.bz - cand.az;
            const clen = Math.hypot(cdx, cdz) || 1;
            const lOff = cand.oneway ? 0 : cand.halfW * 0.42;
            const wx = cand.ax + cdx * 0.04 + (-cdz / clen) * lOff;
            const wz = cand.az + cdz * 0.04 + (cdx / clen) * lOff;
            if (!isSpotClear(wx, cand.yStart, wz, car, 4.4)) continue;
            if (player && Math.hypot(player.x - wx, player.z - wz) < 6.0) continue;
            car.corridor = cand;
            car.t = 0.04;
            car.laneOff = lOff;
            transitioned = true;
            break;
          }
        } else if (car.isHighway) {
          const nexts = highwayNext.get(c.id);
          if (nexts && nexts.length > 0) {
            for (let attempt = 0; attempt < nexts.length; attempt++) {
              const cand = nexts[(i + attempt) % nexts.length];
              const cdx = cand.bx - cand.ax;
              const cdz = cand.bz - cand.az;
              const clen = Math.hypot(cdx, cdz) || 1;
              const nextLane = cand.name === 'Gardiner Turnaround Loop'
                ? Math.max(-2.8, Math.min(2.8, car.laneOff * 0.7))
                : car.laneOff;
              const wx = cand.ax + cdx * 0.04 + (-cdz / clen) * nextLane;
              const wz = cand.az + cdz * 0.04 + (cdx / clen) * nextLane;
              if (!isSpotClear(wx, cand.yStart, wz, car, 4.8)) continue;
              if (player && Math.hypot(player.x - wx, player.z - wz) < 6.5 && Math.abs(player.y - cand.yStart) < 3.0) continue;
              car.corridor = cand;
              car.t = 0.04;
              car.laneOff = nextLane;
              transitioned = true;
              break;
            }
          }
        }

        if (!transitioned && !c.oneway && !car.isHighway) {
          // Graceful dead-end U-turn to opposite Canadian LHD lane
          const lOff = c.halfW * 0.42;
          const wx = c.ax + dx * 0.96 - (-dz / segLen) * lOff;
          const wz = c.az + dz * 0.96 - (dx / segLen) * lOff;
          if (isSpotClear(wx, c.yEnd, wz, car, 4.5) && !(player && Math.hypot(player.x - wx, player.z - wz) < 6.0)) {
            car.dir = -1;
            car.t = 0.96;
            car.laneOff = lOff;
            transitioned = true;
          }
        }

        if (!transitioned) {
          car.t = Math.min(car.t, 0.97);
          car.speed = 0;
          car.braking = true;
          car.waitTimer += stepDt;
          if (car.waitTimer > 4.5) {
            relocateOutOfSight(car, player);
            car.waitTimer = 0;
          }
        } else {
          car.waitTimer = 0;
        }
      } else if (car.dir === -1 && nextT <= 0.015) {
        let transitioned = false;
        if (c.prevIds && c.prevIds.length > 0) {
          const startIdx = (i + Math.floor(elapsedSec * 0.25)) % c.prevIds.length;
          for (let attempt = 0; attempt < c.prevIds.length; attempt++) {
            const cand = corridorById.get(c.prevIds[(startIdx + attempt) % c.prevIds.length]);
            if (!cand || cand.oneway) continue;
            const cdx = cand.bx - cand.ax;
            const cdz = cand.bz - cand.az;
            const clen = Math.hypot(cdx, cdz) || 1;
            const lOff = cand.halfW * 0.42;
            const wx = cand.ax + cdx * 0.96 - (-cdz / clen) * lOff;
            const wz = cand.az + cdz * 0.96 - (cdx / clen) * lOff;
            if (!isSpotClear(wx, cand.yEnd, wz, car, 4.4)) continue;
            if (player && Math.hypot(player.x - wx, player.z - wz) < 6.0) continue;
            car.corridor = cand;
            car.t = 0.96;
            car.laneOff = lOff;
            transitioned = true;
            break;
          }
        }
        if (!transitioned && !c.oneway) {
          const lOff = c.halfW * 0.42;
          const wx = c.ax + dx * 0.04 + (-dz / segLen) * lOff;
          const wz = c.az + dz * 0.04 + (dx / segLen) * lOff;
          if (isSpotClear(wx, c.yStart, wz, car, 4.5) && !(player && Math.hypot(player.x - wx, player.z - wz) < 6.0)) {
            car.dir = 1;
            car.t = 0.04;
            car.laneOff = lOff;
            transitioned = true;
          }
        }

        if (!transitioned) {
          car.t = Math.max(car.t, 0.03);
          car.speed = 0;
          car.braking = true;
          car.waitTimer += stepDt;
          if (car.waitTimer > 4.5) {
            relocateOutOfSight(car, player);
            car.waitTimer = 0;
          }
        } else {
          car.waitTimer = 0;
        }
      } else {
        car.t = nextT;
        car.waitTimer = 0;
      }

      const nc = car.corridor;
      const ndx = nc.bx - nc.ax;
      const ndz = nc.bz - nc.az;
      const nlen = Math.hypot(ndx, ndz) || 1;
      const signedOff = car.laneOff * car.dir;
      const px = nc.ax + ndx * car.t + (-ndz / nlen) * signedOff;
      const pz = nc.az + ndz * car.t + (ndx / nlen) * signedOff;
      const py = nc.yStart + (nc.yEnd - nc.yStart) * car.t + 0.04;
      const yaw = Math.atan2(ndx * car.dir, ndz * car.dir);
      const nfX = Math.sin(yaw);
      const nfZ = Math.cos(yaw);

      car.x = px;
      car.y = py;
      car.z = pz;
      car.yaw = yaw;

      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(car.scaleX, car.scaleY, car.scaleZ);
      _dummy.position.set(px, py, pz);
      _dummy.updateMatrix();
      bodyMesh.setMatrixAt(i, _dummy.matrix);
      cabinMesh.setMatrixAt(i, _dummy.matrix);
      wheelMesh.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(px + nfX * 2.22 * car.scaleZ, py + 0.56 * car.scaleY, pz + nfZ * 2.22 * car.scaleZ);
      _dummy.scale.set(car.scaleX, car.scaleY, 1);
      _dummy.updateMatrix();
      grilleMesh.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(px + nfX * 2.21 * car.scaleZ, py + 0.68 * car.scaleY, pz + nfZ * 2.21 * car.scaleZ);
      _dummy.updateMatrix();
      headMesh.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(px - nfX * 2.2 * car.scaleZ, py + 0.72 * car.scaleY, pz - nfZ * 2.2 * car.scaleZ);
      _dummy.updateMatrix();
      tailMesh.setMatrixAt(i, _dummy.matrix);

      tailMesh.setColorAt(i, car.braking ? _tailOn : _tailOff);
    }

    bodyMesh.instanceMatrix.needsUpdate = true;
    cabinMesh.instanceMatrix.needsUpdate = true;
    wheelMesh.instanceMatrix.needsUpdate = true;
    grilleMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    tailMesh.instanceMatrix.needsUpdate = true;
    if (tailMesh.instanceColor) tailMesh.instanceColor.needsUpdate = true;

    // Update 240 cyclists strictly inside green right-edge bike lanes (obey red lights!)
    for (let i = 0; i < bikes.length; i++) {
      const b = bikes[i];
      const c = b.corridor;
      const dx = c.bx - c.ax;
      const dz = c.bz - c.az;
      const segLen = Math.hypot(dx, dz) || 1;
      const axis = axisOfVector(dx, dz);

      let riding = true;
      if (b.dir === 1 && c.endIntersection !== undefined && b.t > 0.78 && b.t < 0.94) {
        const st = getDirectionSignal(c.endIntersection, elapsedSec, axis);
        if (!st.isStopSign && st.through !== 'green') riding = false;
      } else if (b.dir === -1 && c.startIntersection !== undefined && b.t < 0.22 && b.t > 0.06) {
        const st = getDirectionSignal(c.startIntersection, elapsedSec, axis);
        if (!st.isStopSign && st.through !== 'green') riding = false;
      }

      if (riding) {
        b.t += ((b.speed * stepDt) / segLen) * b.dir;
        if (b.t >= 0.95 || b.t <= 0.05) b.dir = b.dir === 1 ? -1 : 1;
      }

      // Positioned right in the center of the emerald-green painted bike lane near the curb!
      const edgeOff = (c.halfW - 0.72) * b.dir;
      const px = c.ax + dx * b.t + (-dz / segLen) * edgeOff;
      const pz = c.az + dz * b.t + (dx / segLen) * edgeOff;
      const yaw = Math.atan2(dx * b.dir, dz * b.dir);
      const bob = riding ? Math.abs(Math.sin(elapsedSec * 7.5 + b.phase)) * 0.05 : 0;

      b.x = px;
      b.y = 0.62;
      b.z = pz;
      b.yaw = yaw;

      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);

      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(1, 1, 1);

      _dummy.position.set(px, 1.02, pz);
      _dummy.updateMatrix();
      bikeFrameMesh.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(px + fx * 0.56, 0.92, pz + fz * 0.56);
      _dummy.updateMatrix();
      bikeWheelsMesh.setMatrixAt(i * 2, _dummy.matrix);

      _dummy.position.set(px - fx * 0.56, 0.92, pz - fz * 0.56);
      _dummy.updateMatrix();
      bikeWheelsMesh.setMatrixAt(i * 2 + 1, _dummy.matrix);

      _dummy.position.set(px, 1.6 + bob, pz);
      _dummy.updateMatrix();
      bikeRiderMesh.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(px, 2.2 + bob, pz);
      _dummy.updateMatrix();
      bikeHelmetMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (bikes.length > 0) {
      bikeFrameMesh.instanceMatrix.needsUpdate = true;
      bikeWheelsMesh.instanceMatrix.needsUpdate = true;
      bikeRiderMesh.instanceMatrix.needsUpdate = true;
      bikeHelmetMesh.instanceMatrix.needsUpdate = true;
    }
  };

  const checkPlayerHit = (x: number, y: number, z: number, radius: number) => {
    const rSq = radius * radius;
    for (let i = 0; i < activeCount; i++) {
      const c = cars[i];
      if (Math.abs(c.y - y) > 2.8) continue;
      const dx = c.x - x;
      const dz = c.z - z;
      if (dx * dx + dz * dz < rSq) return true;
    }
    return false;
  };

  return {
    group,
    update,
    checkPlayerHit,
    setDensity,
    getDensity,
    count: cars.length,
    bikeCount: bikes.length,
    dispose() {
      geos.bodyGeo.dispose();
      geos.cabinGeo.dispose();
      geos.wheelsGeo.dispose();
      geos.grilleGeo.dispose();
      geos.headGeo.dispose();
      geos.tailGeo.dispose();
      bodyMat.dispose();
      cabinMat.dispose();
      wheelMat.dispose();
      grilleMat.dispose();
      headMat.dispose();
      tailMat.dispose();
      bikeFrameGeo.dispose();
      bikeFrameMat.dispose();
      bikeWheelGeo.dispose();
      riderGeo.dispose();
      riderMat.dispose();
      helmetGeo.dispose();
      helmetMat.dispose();
    },
  };
}
