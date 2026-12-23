import * as THREE from 'three';
import { axisOfVector, getDirectionSignal, type RoadCorridor } from '@/sim/mapLoader';

export interface TrafficCrowdConfig {
  corridors: RoadCorridor[];
  groundCorridors: RoadCorridor[];
  corridorById: Map<number, RoadCorridor>;
  vehicleCount?: number;
  bikeCount?: number;
}

export interface TrafficCrowdSystem {
  group: THREE.Group;
  update: (elapsedSec: number, dt: number) => void;
  checkPlayerHit: (x: number, y: number, z: number, radius: number) => boolean;
  count: number;
  bikeCount: number;
  dispose: () => void;
}

interface SimCar {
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
  '#f1f5f9', // white
  '#e2e8f0', // silver
  '#64748b', // slate grey
  '#334155', // dark graphite
  '#111827', // jet black
  '#1e3a8a', // navy blue
  '#2563eb', // cobalt
  '#b91c1c', // crimson red
  '#991b1b', // burgundy
  '#065f46', // forest green
  '#fbbf24', // Beck Taxi yellow
  '#f59e0b', // Beck Taxi amber
  '#d97706', // burnt orange
  '#cbd5e1', // ice pearl
];

function rng(seed: number) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * High-performance InstancedMesh crowd running 2,200 bidirectional Canadian LHD vehicles
 * plus 160 street-edge bicycles with corridor-indexed headway spacing (cars never hit each other!).
 */
export function buildTrafficCrowd(cfg: TrafficCrowdConfig): TrafficCrowdSystem {
  const { corridors, groundCorridors, corridorById } = cfg;
  const targetCars = cfg.vehicleCount ?? 2200;
  const targetBikes = cfg.bikeCount ?? 160;
  const group = new THREE.Group();

  const highwaySegs = corridors.filter(
    (c) => c.isElevated && Math.hypot(c.bx - c.ax, c.bz - c.az) > 6
  );
  const citySegs = groundCorridors.filter(
    (c) => Math.hypot(c.bx - c.ax, c.bz - c.az) > 10
  );

  // Build lookup of highway continuation segments for seamless Gardiner E/W + U-turn looping
  const highwayNext = new Map<number, RoadCorridor[]>();
  for (const c of highwaySegs) {
    const cdx = c.bx - c.ax;
    const cdz = c.bz - c.az;
    const clen = Math.hypot(cdx, cdz) || 1;
    const nexts: RoadCorridor[] = [];
    for (const cand of highwaySegs) {
      if (cand.id === c.id) continue;
      const d = Math.hypot(cand.ax - c.bx, cand.az - c.bz);
      if (d > 8.5) continue;
      const ndx = cand.bx - cand.ax;
      const ndz = cand.bz - cand.az;
      const nlen = Math.hypot(ndx, ndz) || 1;
      if ((cdx * ndx + cdz * ndz) / (clen * nlen) < -0.15) continue;
      nexts.push(cand);
    }
    highwayNext.set(c.id, nexts);
  }

  const cars: SimCar[] = [];
  const hwCount = Math.min(480, Math.floor(targetCars * 0.22));
  const cityCount = Math.max(0, targetCars - hwCount);

  const spawnPool = (pool: RoadCorridor[], count: number, isHighway: boolean) => {
    if (pool.length === 0) return;
    for (let i = 0; i < count; i++) {
      const c = pool[(i * 13 + Math.floor(rng(i + (isHighway ? 1 : 999)) * 7)) % pool.length];
      const lanes = isHighway ? 3 : Math.max(1, c.oneway ? 2 : 1);
      const laneIdx = i % lanes;
      const dir: 1 | -1 = isHighway || c.oneway ? 1 : i % 2 === 0 ? 1 : -1;
      const laneOff = isHighway
        ? (laneIdx - 1) * 3.4
        : c.oneway
          ? (laneIdx - 0.5) * 2.8
          : c.halfW * 0.44;
      const typeRoll = i % 10;
      const isSuv = typeRoll === 1 || typeRoll === 5;
      const isPickup = typeRoll === 3;
      const isVan = typeRoll === 7;
      const isCompact = typeRoll === 0 || typeRoll === 8;

      const scaleX = isPickup || isSuv ? 1.08 : isVan ? 1.05 : 0.96;
      const scaleY = isPickup ? 1.24 : isVan ? 1.28 : isSuv ? 1.16 : isCompact ? 0.9 : 0.98;
      const scaleZ = isPickup ? 1.22 : isVan ? 1.14 : isSuv ? 1.05 : 0.94;

      const t = ((i * 0.293 + rng(i * 3) * 0.4) % 0.9) + 0.05;
      cars.push({
        corridor: c,
        t,
        dir,
        speed: isHighway ? 22 : 10,
        maxSpeed: isHighway ? 24 + rng(i + 5) * 7 : 9.5 + rng(i + 11) * 4.2,
        laneOff,
        isHighway,
        scaleX,
        scaleY,
        scaleZ,
        x: 0,
        y: c.yStart,
        z: 0,
        yaw: 0,
      });
    }
  };

  spawnPool(highwaySegs, hwCount, true);
  spawnPool(citySegs, cityCount, false);

  // 4-part crisp instanced vehicle geometry (total: 4 draw calls for 2,200 cars!)
  const bodyGeo = new THREE.BoxGeometry(1.88, 0.72, 4.4);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    metalness: 0.55,
    roughness: 0.26,
  });
  const cabinGeo = new THREE.BoxGeometry(1.62, 0.62, 2.35);
  const cabinMat = new THREE.MeshStandardMaterial({
    color: '#111827',
    metalness: 0.85,
    roughness: 0.14,
  });
  const headGeo = new THREE.BoxGeometry(1.48, 0.16, 0.12);
  const headMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
  const tailGeo = new THREE.BoxGeometry(1.52, 0.16, 0.12);
  const tailMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });

  const bodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, cars.length);
  const cabinMesh = new THREE.InstancedMesh(cabinGeo, cabinMat, cars.length);
  const headMesh = new THREE.InstancedMesh(headGeo, headMat, cars.length);
  const tailMesh = new THREE.InstancedMesh(tailGeo, tailMat, cars.length);

  bodyMesh.frustumCulled = false;
  cabinMesh.frustumCulled = false;
  headMesh.frustumCulled = false;
  tailMesh.frustumCulled = false;

  for (let i = 0; i < cars.length; i++) {
    const colorHex = TORONTO_CAR_COLORS[i % TORONTO_CAR_COLORS.length];
    _col.set(colorHex);
    bodyMesh.setColorAt(i, _col);
  }
  if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
  group.add(bodyMesh, cabinMesh, headMesh, tailMesh);

  // ── 160 Bicycles along ground road right-hand edges ──
  const bikes: SimBike[] = [];
  for (let i = 0; i < targetBikes && citySegs.length > 0; i++) {
    const c = citySegs[(i * 11) % citySegs.length];
    bikes.push({
      corridor: c,
      t: ((i * 0.41) % 0.84) + 0.08,
      dir: c.oneway ? 1 : i % 2 === 0 ? 1 : -1,
      speed: 4.5 + rng(i + 200) * 2.2,
      x: 0,
      y: 0.6,
      z: 0,
      yaw: 0,
      phase: i * 0.9,
    });
  }

  const bikeFrameGeo = new THREE.BoxGeometry(0.18, 0.68, 1.55);
  const bikeFrameMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.48, metalness: 0.6 });
  const riderGeo = new THREE.BoxGeometry(0.42, 0.92, 0.42);
  const riderMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72 });
  const helmetGeo = new THREE.SphereGeometry(0.18, 7, 7);
  const helmetMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.4 });

  const bikeFrameMesh = new THREE.InstancedMesh(bikeFrameGeo, bikeFrameMat, bikes.length);
  const bikeRiderMesh = new THREE.InstancedMesh(riderGeo, riderMat, bikes.length);
  const bikeHelmetMesh = new THREE.InstancedMesh(helmetGeo, helmetMat, bikes.length);
  bikeFrameMesh.frustumCulled = false;
  bikeRiderMesh.frustumCulled = false;
  bikeHelmetMesh.frustumCulled = false;

  const jerseyColors = ['#dc2626', '#2563eb', '#16a34a', '#f97316', '#9333ea', '#0284c7', '#e5e7eb'];
  for (let i = 0; i < bikes.length; i++) {
    _col.set(jerseyColors[i % jerseyColors.length]);
    bikeRiderMesh.setColorAt(i, _col);
  }
  if (bikeRiderMesh.instanceColor) bikeRiderMesh.instanceColor.needsUpdate = true;
  if (bikes.length > 0) group.add(bikeFrameMesh, bikeRiderMesh, bikeHelmetMesh);

  // Reusable per-corridor occupancy map so headway check is O(1) per car even with 2,200 vehicles!
  const segOccupancy = new Map<number, SimCar[]>();

  const update = (elapsedSec: number, dt: number) => {
    const stepDt = Math.min(0.05, Math.max(0.001, dt));
    segOccupancy.clear();

    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      let bucket = segOccupancy.get(car.corridor.id);
      if (!bucket) {
        bucket = [];
        segOccupancy.set(car.corridor.id, bucket);
      }
      bucket.push(car);
    }

    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const c = car.corridor;
      const dx = c.bx - c.ax;
      const dz = c.bz - c.az;
      const segLen = Math.hypot(dx, dz) || 1;
      const axis = axisOfVector(dx, dz);

      let targetSpeed = car.maxSpeed;

      // Red-light & stop-sign obedience at ground intersections
      if (!car.isHighway) {
        if (car.dir === 1 && c.endIntersection !== undefined && car.t > 0.55 && car.t < 0.94) {
          const st = getDirectionSignal(c.endIntersection, elapsedSec, axis);
          if (st.isStopSign) {
            if (car.t > 0.72 && car.t < 0.85) targetSpeed = 1.6;
          } else if (st.through !== 'green') {
            targetSpeed = 0;
          }
        } else if (car.dir === -1 && c.startIntersection !== undefined && car.t < 0.45 && car.t > 0.06) {
          const st = getDirectionSignal(c.startIntersection, elapsedSec, axis);
          if (st.isStopSign) {
            if (car.t < 0.28 && car.t > 0.15) targetSpeed = 1.6;
          } else if (st.through !== 'green') {
            targetSpeed = 0;
          }
        }
      }

      // Fast same-corridor, same-lane headway spacing so cars NEVER collide with each other!
      const bucket = segOccupancy.get(c.id);
      if (bucket) {
        for (let j = 0; j < bucket.length; j++) {
          const other = bucket[j];
          if (other === car || other.dir !== car.dir) continue;
          if (Math.abs(other.laneOff - car.laneOff) > 1.8) continue;
          const gapM = (other.t - car.t) * car.dir * segLen;
          if (gapM > 0 && gapM < 8.5) {
            targetSpeed = gapM < 5.6 ? 0 : Math.min(targetSpeed, other.speed * 0.72);
            break;
          }
        }
      }

      car.speed = THREE.MathUtils.damp(car.speed, targetSpeed, targetSpeed === 0 ? 5.6 : 2.6, stepDt);
      car.t += ((car.speed * stepDt) / segLen) * car.dir;

      if (car.dir === 1 && car.t >= 1) {
        if (!car.isHighway && c.nextIds && c.nextIds.length > 0) {
          const nextSeg = corridorById.get(c.nextIds[(i + Math.floor(elapsedSec * 0.3)) % c.nextIds.length]);
          if (nextSeg) {
            car.corridor = nextSeg;
            car.t = 0.02;
            car.laneOff = nextSeg.oneway ? car.laneOff : nextSeg.halfW * 0.44;
          } else {
            car.t = 0.02;
          }
        } else if (car.isHighway) {
          const nexts = highwayNext.get(c.id);
          if (nexts && nexts.length > 0) {
            const nextSeg = nexts[i % nexts.length];
            car.corridor = nextSeg;
            car.t = 0.01;
          } else {
            car.t = 0.01;
          }
        } else {
          car.t = 0.02;
        }
      } else if (car.dir === -1 && car.t <= 0) {
        if (c.prevIds && c.prevIds.length > 0) {
          const prevSeg = corridorById.get(c.prevIds[(i + Math.floor(elapsedSec * 0.3)) % c.prevIds.length]);
          if (prevSeg && !prevSeg.oneway) {
            car.corridor = prevSeg;
            car.t = 0.98;
            car.laneOff = prevSeg.halfW * 0.44;
          } else {
            car.t = 0.98;
          }
        } else {
          car.t = 0.98;
        }
      }

      const nc = car.corridor;
      const ndx = nc.bx - nc.ax;
      const ndz = nc.bz - nc.az;
      const nlen = Math.hypot(ndx, ndz) || 1;
      // Canadian RIGHT-hand lane placement flips cleanly for reverse travel
      const signedOff = car.laneOff * car.dir;
      const px = nc.ax + ndx * car.t + (-ndz / nlen) * signedOff;
      const pz = nc.az + ndz * car.t + (ndx / nlen) * signedOff;
      const py = nc.yStart + (nc.yEnd - nc.yStart) * car.t + 0.04;
      const yaw = Math.atan2(ndx * car.dir, ndz * car.dir);
      const fwdX = Math.sin(yaw);
      const fwdZ = Math.cos(yaw);

      car.x = px;
      car.y = py;
      car.z = pz;
      car.yaw = yaw;

      _dummy.rotation.set(0, yaw, 0);

      // Lower body
      _dummy.position.set(px, py + 0.62 * car.scaleY, pz);
      _dummy.scale.set(car.scaleX, car.scaleY, car.scaleZ);
      _dummy.updateMatrix();
      bodyMesh.setMatrixAt(i, _dummy.matrix);

      // Glass cabin
      _dummy.position.set(px - fwdX * 0.25 * car.scaleZ, py + 1.18 * car.scaleY, pz - fwdZ * 0.25 * car.scaleZ);
      _dummy.scale.set(car.scaleX, car.scaleY, car.scaleZ);
      _dummy.updateMatrix();
      cabinMesh.setMatrixAt(i, _dummy.matrix);

      // Headlights (+Z forward)
      _dummy.position.set(px + fwdX * 2.2 * car.scaleZ, py + 0.66 * car.scaleY, pz + fwdZ * 2.2 * car.scaleZ);
      _dummy.scale.set(car.scaleX, 1, 1);
      _dummy.updateMatrix();
      headMesh.setMatrixAt(i, _dummy.matrix);

      // Taillights (-Z rear)
      _dummy.position.set(px - fwdX * 2.2 * car.scaleZ, py + 0.68 * car.scaleY, pz - fwdZ * 2.2 * car.scaleZ);
      _dummy.scale.set(car.scaleX, 1, 1);
      _dummy.updateMatrix();
      tailMesh.setMatrixAt(i, _dummy.matrix);
    }

    bodyMesh.instanceMatrix.needsUpdate = true;
    cabinMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    tailMesh.instanceMatrix.needsUpdate = true;

    // Update 160 street-edge bicycles (always stay on right-hand curb lane!)
    for (let i = 0; i < bikes.length; i++) {
      const b = bikes[i];
      const c = b.corridor;
      const dx = c.bx - c.ax;
      const dz = c.bz - c.az;
      const segLen = Math.hypot(dx, dz) || 1;
      b.t += ((b.speed * stepDt) / segLen) * b.dir;
      if (b.t >= 0.96 || b.t <= 0.04) b.dir = b.dir === 1 ? -1 : 1;

      const edgeOff = (c.halfW - 0.85) * b.dir;
      const px = c.ax + dx * b.t + (-dz / segLen) * edgeOff;
      const pz = c.az + dz * b.t + (dx / segLen) * edgeOff;
      const yaw = Math.atan2(dx * b.dir, dz * b.dir);
      const bob = Math.abs(Math.sin(elapsedSec * 7 + b.phase)) * 0.05;

      b.x = px;
      b.y = 0.6;
      b.z = pz;
      b.yaw = yaw;

      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(1, 1, 1);

      _dummy.position.set(px, 0.98, pz);
      _dummy.updateMatrix();
      bikeFrameMesh.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(px, 1.56 + bob, pz);
      _dummy.updateMatrix();
      bikeRiderMesh.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(px, 2.15 + bob, pz);
      _dummy.updateMatrix();
      bikeHelmetMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (bikes.length > 0) {
      bikeFrameMesh.instanceMatrix.needsUpdate = true;
      bikeRiderMesh.instanceMatrix.needsUpdate = true;
      bikeHelmetMesh.instanceMatrix.needsUpdate = true;
    }
  };

  const checkPlayerHit = (x: number, y: number, z: number, radius: number) => {
    const rSq = radius * radius;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (Math.abs(c.y - y) > 3.0) continue;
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
    count: cars.length,
    bikeCount: bikes.length,
    dispose() {
      bodyGeo.dispose();
      bodyMat.dispose();
      cabinGeo.dispose();
      cabinMat.dispose();
      headGeo.dispose();
      headMat.dispose();
      tailGeo.dispose();
      tailMat.dispose();
      bikeFrameGeo.dispose();
      bikeFrameMat.dispose();
      riderGeo.dispose();
      riderMat.dispose();
      helmetGeo.dispose();
      helmetMat.dispose();
    },
  };
}
