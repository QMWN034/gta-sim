import * as THREE from 'three';
import { getIntersectionSignalState } from '@/sim/mapLoader';
import type { BakedBuilding, BakedRoad, RoadCorridor } from '@/sim/mapLoader';
import {
  distToSegmentSq,
  type BoundaryLock,
  type ConstructionZone,
  type GardinerLight,
  type HighwaySign,
  type PierSpot,
  type PotholeSpot,
  type RampRibbon,
  type TurnFillet,
  type WallSegment,
} from '@/sim/roadNetwork';

function makeRoadTexture(isHighway: boolean, lanes: number, oneway: boolean) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = isHighway ? '#2a313d' : '#232933';
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 720; i++) {
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(5,8,15,0.18)';
    ctx.fillRect((i * 73) % 256, (i * 137) % 512, 3 + (i % 4), 2 + (i % 3));
  }
  ctx.fillStyle = isHighway ? '#f59e0b' : '#cbd5e1';
  ctx.fillRect(8, 0, 4, 512);
  ctx.fillRect(244, 0, 4, 512);
  if (!oneway) {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(124, 0, 3, 512);
    ctx.fillRect(130, 0, 3, 512);
  }
  const divCount = Math.max(1, lanes - 1);
  ctx.fillStyle = 'rgba(241, 245, 249, 0.78)';
  for (let d = 1; d <= divCount; d++) {
    const x = Math.round((256 * d) / (divCount + 1));
    if (!oneway && Math.abs(x - 128) < 12) continue;
    for (let y = 0; y < 512; y += 64) ctx.fillRect(x - 2, y + 12, 4, 30);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSignTexture(label: string, bg: string) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDiverseFacadeTexture(style: number) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d')!;

  if (style === 0) {
    // Sleek blue-steel glass curtain wall (Bay St / Harbourfront condo)
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#38bdf8';
    for (let y = 0; y < 256; y += 16) ctx.fillRect(0, y, 256, 11);
    ctx.fillStyle = '#0f172a';
    for (let x = 0; x < 256; x += 32) ctx.fillRect(x, 0, 3, 256);
  } else if (style === 1) {
    // Warm Toronto red-brick / terracotta loft (King West / Distillery)
    ctx.fillStyle = '#7c2d12';
    ctx.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 6; col++) {
        ctx.fillStyle = (r + col) % 3 === 0 ? '#fef3c7' : '#1e293b';
        ctx.fillRect(col * 42 + 8, r * 32 + 6, 24, 20);
      }
    }
  } else if (style === 2) {
    // Limestone & dark anodized aluminum (First Canadian / Commerce Court)
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 0, 256, 256);
    for (let col = 0; col < 8; col++) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(col * 32 + 6, 0, 18, 256);
    }
    for (let r = 0; r < 16; r++) {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(0, r * 16, 256, 3);
    }
  } else {
    // Charcoal glass tower with sparse warm office lights
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 12; r++) {
      for (let col = 0; col < 10; col++) {
        const h = (r * 19 + col * 37) % 17;
        ctx.fillStyle = h === 0 ? '#fde68a' : h < 5 ? '#334155' : '#09090b';
        ctx.fillRect(col * 25 + 3, r * 21 + 3, 19, 15);
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.05, 0.05);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStreetSpriteTexture(seed: number) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d')!;
  const colors = ['#f97316', '#38bdf8', '#facc15', '#ec4899', '#34d399', '#f8fafc', '#a855f7'];
  ctx.fillStyle = '#fde68a';
  ctx.beginPath(); ctx.arc(32, 14, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = colors[seed % colors.length];
  ctx.fillRect(23, 22, 18, 20);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(24, 42, 7, 18);
  ctx.fillRect(33, 42, 7, 18);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildContinuousRampMesh(ramp: RampRibbon, mat: THREE.Material, wallMat: THREE.Material) {
  const g = new THREE.Group();
  const pts = ramp.points;
  if (pts.length < 2) return g;

  const topPos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  let dist = 0;

  for (let i = 0; i < pts.length; i++) {
    const [x, y, z] = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[2] - prev[2];
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * ramp.halfW;
    const nz = (dx / len) * ramp.halfW;

    if (i > 0) dist += Math.hypot(x - prev[0], z - prev[2]);
    topPos.push(x - nx, y, z - nz, x + nx, y, z + nz);
    uvs.push(0, dist * 0.05, 1, dist * 0.05);

    if (i < pts.length - 1) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }

  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPos, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  deckGeo.setIndex(idx);
  deckGeo.computeVertexNormals();

  const rMat = (mat as THREE.MeshStandardMaterial).clone();
  rMat.side = THREE.DoubleSide;
  g.add(new THREE.Mesh(deckGeo, rMat));

  for (const side of [-1, 1] as const) {
    const wPos: number[] = [];
    const wIdx: number[] = [];
    let wCount = 0;

    for (let i = 0; i < pts.length - 1; i++) {
      const tMid = (i + 0.5) / Math.max(1, pts.length - 1);
      if (tMid < 0.2 || tMid > 0.8) continue;

      const [ax, ay, az] = pts[i];
      const [bx, by, bz] = pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const off = side * (ramp.halfW - 0.25);
      const ux = (-dz / len) * off;
      const uz = (dx / len) * off;

      const base = wCount * 4;
      wPos.push(
        ax + ux, ay, az + uz,
        ax + ux, ay + 1.1, az + uz,
        bx + ux, by, bz + uz,
        bx + ux, by + 1.1, bz + uz
      );
      wIdx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      wCount++;
    }

    if (wPos.length > 0) {
      const wGeo = new THREE.BufferGeometry();
      wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
      wGeo.setIndex(wIdx);
      wGeo.computeVertexNormals();
      const wMat = wallMat.clone();
      wMat.side = THREE.DoubleSide;
      g.add(new THREE.Mesh(wGeo, wMat));
    }
  }

  return g;
}

export interface CrowdTrafficRig { update: (elapsed: number, dt: number) => void; }

export function buildCityMeshes(params: {
  roads: BakedRoad[];
  corridors: RoadCorridor[];
  walls: WallSegment[];
  turnFillets: TurnFillet[];
  intersections: Array<{ x: number; z: number; y: number }>;
  boundaryLocks?: BoundaryLock[];
  potholes?: PotholeSpot[];
  constructionZones?: ConstructionZone[];
  rampRibbons?: RampRibbon[];
  piers?: PierSpot[];
  highwaySigns?: HighwaySign[];
  gardinerLights?: GardinerLight[];
  buildings: BakedBuilding[];
}) {
  const group = new THREE.Group();
  const roadMatCache = new Map<string, THREE.MeshStandardMaterial>();
  const getRoadMat = (isHighway: boolean, lanes: number, oneway: boolean) => {
    const key = `${isHighway ? 1 : 0}:${lanes}:${oneway ? 1 : 0}`;
    let m = roadMatCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        map: makeRoadTexture(isHighway, lanes, oneway),
        roughness: 0.88, metalness: 0.08, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -2,
      });
      roadMatCache.set(key, m);
    }
    return m;
  };

  // Grass base + downtown sidewalk apron
  const grassGround = new THREE.Mesh(
    new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#2d6a3e', roughness: 0.95 })
  );
  grassGround.position.set(0, 0.32, 0);
  group.add(grassGround);

  const sidewalkBase = new THREE.Mesh(
    new THREE.PlaneGeometry(920, 420).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#4b525d', roughness: 0.92 })
  );
  sidewalkBase.position.set(0, 0.44, -15);
  group.add(sidewalkBase);

  const groundCorridors = params.corridors.filter((c) => !c.isElevated && !c.isRamp);


  
  const isNearIntersection = (x: number, z: number, pad = 12.5) =>
    params.intersections.some((n) => Math.hypot(x - n.x, z - n.z) < pad);

  const distToSegmentSq = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => {
    const vx = bx - ax, vz = bz - az;
    const lenSq = vx * vx + vz * vz || 1;
    const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
    const cx = ax + t * vx, cz = az + t * vz;
    return (px - cx) ** 2 + (pz - cz) ** 2;
  };

  const overlapsRoadOrRamp = (bx: number, bz: number, radius: number) => {
    for (const c of params.corridors) {
      if (c.isElevated) continue;
      const clear = (c.halfW || 6) + radius + 3.5;
      if (distToSegmentSq(bx, bz, c.ax, c.az, c.bx, c.bz) < clear * clear) return true;
    }
    for (const rb of params.rampRibbons ?? []) {
      const clear = (rb.halfW || 5) + radius + 6.5;
      for (let i = 0; i < rb.points.length - 1; i++) {
        const a = rb.points[i], b = rb.points[i + 1];
        if (distToSegmentSq(bx, bz, a[0], a[2], b[0], b[2]) < clear * clear) return true;
      }
    }
    return false;
  };

  const concreteDeckMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.82 , side: THREE.FrontSide});
  const pierMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.88 });
  const poleMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.7, roughness: 0.35 });
  const lampGlow = new THREE.MeshBasicMaterial({ color: '#fef08a' });
  const curbMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.78 });

  // 1. Roads + non-overlapping curbs
  for (const r of params.roads) {
    const pts = r.points;
    if (!pts || pts.length < 2) continue;
    if ((r.type ?? '').endsWith('_link')) continue;
    const isHighway = (r.elevation ?? 0) > 2;
    const lanes = Math.max(2, r.lanes || 2);
    const halfW = (r.width || lanes * 3.8) * 0.5;

    const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
    let distAccum = 0;

    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
      const dx = next[0] - prev[0], dz = next[1] - prev[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * halfW, nz = (dx / len) * halfW;
      if (i > 0) distAccum += Math.hypot(x - prev[0], z - prev[1]);
      const y = isHighway ? (r.elevation ?? 9.5) : 0.6;
      positions.push(x - nx, y, z - nz, x + nx, y, z + nz);
      uvs.push(0, distAccum * 0.05, 1, distAccum * 0.05);

      if (i < pts.length - 1) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        const [bx, bz] = pts[i + 1];
        const segLen = Math.hypot(bx - x, bz - z);
        if (segLen > 0.8) {
          const mx = (x + bx) * 0.5, mz = (z + bz) * 0.5;
          const yaw = Math.atan2(bx - x, bz - z);
          const ux = -dz / len, uz = dx / len;
          const inIntersection = params.intersections.some((n) => {
            const q1x = x + (bx - x) * 0.25;
            const q1z = z + (bz - z) * 0.25;
            const q3x = x + (bx - x) * 0.75;
            const q3z = z + (bz - z) * 0.75;
            const r = halfW + 28;
            return (
              Math.hypot(mx - n.x, mz - n.z) < r ||
              Math.hypot(x - n.x, z - n.z) < r ||
              Math.hypot(bx - n.x, bz - n.z) < r ||
              Math.hypot(q1x - n.x, q1z - n.z) < r ||
              Math.hypot(q3x - n.x, q3z - n.z) < r
            );
          });

          if (!isHighway && !inIntersection) {
            for (const side of [-1, 1] as const) {
              const cx = mx + ux * side * (halfW + 0.2);
              const cz = mz + uz * side * (halfW + 0.2);
              const insideOtherRoad = params.roads.some((other) => {
                if (other.id === r.id || (other.type ?? '').endsWith('_link')) return false;
                if ((other.elevation ?? 0) > 2) return false;
                const oPts = other.points;
                if (!oPts || oPts.length < 2) return false;
                const oHalf = ((other.width || (other.lanes || 2) * 3.8) * 0.5) + 1.8;
                for (let k = 0; k < oPts.length - 1; k++) {
                  const [ox1, oz1] = oPts[k], [ox2, oz2] = oPts[k + 1];
                  const vx = ox2 - ox1, vz = oz2 - oz1, l2 = vx * vx + vz * vz || 1;
                  const t = Math.max(0, Math.min(1, ((cx - ox1) * vx + (cz - oz1) * vz) / l2));
                  if (Math.hypot(cx - (ox1 + vx * t), cz - (oz1 + vz * t)) < oHalf) return true;
                }
                return false;
              });
              if (insideOtherRoad) continue;
              const nearAnyNode = params.intersections.some((n) => Math.hypot(cx - n.x, cz - n.z) < 34);
              if (nearAnyNode) continue;
              const curb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, segLen + 0.05), curbMat);
              curb.position.set(cx, 0.72, cz);
              curb.rotation.y = yaw;
              group.add(curb);
            }
          } else if (isHighway && y > 1.8) {
            const slab = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2.04, 1.15, segLen + 0.35), concreteDeckMat);
            slab.position.set(mx, y - 0.56, mz);
            slab.rotation.y = yaw;
            group.add(slab);
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, getRoadMat(isHighway, lanes, Boolean(r.oneway))));
  }

  // Road-clear piers
  for (const p of params.piers ?? []) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.4, p.topY, 2.2), pierMat);
    pier.position.set(p.x, p.topY * 0.5, p.z);
    pier.rotation.y = p.yaw;
    group.add(pier);
  }

  // Gardiner streetlights + overhead EXIT / ENTRANCE / LANE ENDS signs
  for (const gl of params.gardinerLights ?? []) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 7.2, 6), poleMat);
    pole.position.set(gl.x, gl.y + 3.6, gl.z);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.18, 0.18), poleMat);
    arm.position.set(gl.x, gl.y + 7.1, gl.z);
    arm.rotation.y = gl.yaw;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 6, 6), lampGlow);
    bulb.position.set(gl.x, gl.y + 7.0, gl.z);
    group.add(pole, arm, bulb);
  }

  for (const hs of params.highwaySigns ?? []) {
    const side = -1;
    const edgeOffset = hs.width * 0.5 + 0.35;
    const ux = Math.cos(hs.yaw);
    const uz = -Math.sin(hs.yaw);

    const postHeight = 4.6;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.36, postHeight, 0.36), poleMat);
    post.position.set(
      hs.x + ux * side * edgeOffset,
      hs.y - postHeight * 0.5 + 0.92,
      hs.z + uz * side * edgeOffset
    );
    post.rotation.y = hs.yaw;

    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.24, 0.28), poleMat);
    bracket.position.set(
      hs.x + ux * side * (hs.width * 0.5 - 0.1),
      hs.y + 0.92,
      hs.z + uz * side * (hs.width * 0.5 - 0.1)
    );
    bracket.rotation.y = hs.yaw;

    const boardMat = new THREE.MeshBasicMaterial({ map: makeSignTexture(hs.label, hs.color), side: THREE.DoubleSide });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(hs.width, 1.85), boardMat);
    board.position.set(hs.x, hs.y, hs.z);
    board.rotation.y = hs.yaw;
    group.add(post, bracket, board);
  }

  // Smooth ramps & turnaround loops
  const wallMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.78 });
  for (const ramp of params.rampRibbons ?? []) {
    const pts = ramp.points ?? [];
    if (pts.length < 2) continue;
    const maxSpan = pts.reduce((m, pt, i) => i === 0 ? 0 : Math.max(m, Math.hypot(pt[0]-pts[i-1][0], pt[2]-pts[i-1][2])), 0);
    if (maxSpan > 260 || (ramp.halfW ?? 0) > 28) continue;
    group.add(buildContinuousRampMesh(ramp, getRoadMat(true, 2, true), wallMat));
  }

  // Gardiner walls
  for (const w of params.walls) {
    const dx = w.bx - w.ax, dz = w.bz - w.az, len = Math.hypot(dx, dz);
    if (len < 0.8) continue;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.25, len + 0.25), wallMat);
    mesh.position.set((w.ax + w.bx) * 0.5, w.y + 0.62, (w.az + w.bz) * 0.5);
    mesh.rotation.y = Math.atan2(dx, dz);
    group.add(mesh);
  }

  // 2. Clean, non-overlapping intersections + streetlights
  const redBulb = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  const greenBulb = new THREE.MeshBasicMaterial({ color: '#22c55e' });
  const padMat = new THREE.MeshStandardMaterial({ color: '#202630', roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -3 });
  const stripeMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });

  const signalMeshes: Array<{
    idx: number;
    x: number;
    z: number;
    mainMat: THREE.MeshBasicMaterial;
    arrowMat: THREE.MeshBasicMaterial;
    isStopSign: boolean;
  }> = [];

  const stopTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(0, 0, 128, 128);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, 112, 112);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('STOP', 64, 66);
    }
    return new THREE.CanvasTexture(c);
  })();

  params.intersections.forEach((node, idx) => {
    const state = getIntersectionSignalState(idx, 0);

    // Solid black square cap directly on top of the intersection
    const capSize = state.isStopSign ? 26 : 34;
    const capGeo = new THREE.PlaneGeometry(capSize, capSize).rotateX(-Math.PI / 2);
    const capMat = new THREE.MeshStandardMaterial({
      color: '#0b0f14',
      roughness: 0.92,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -8,
    });
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(node.x, (node.y || 0.6) + 0.06, node.z);
    group.add(cap);

    if (state.isStopSign) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.4, 6), poleMat);
      post.position.set(node.x + 9.5, 2.3, node.z + 9.5);
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 1.1, 0.12),
        new THREE.MeshBasicMaterial({ map: stopTex })
      );
      sign.position.set(node.x + 9.5, 4.1, node.z + 9.5);
      group.add(post, sign);
      signalMeshes.push({
        idx,
        x: node.x,
        z: node.z,
        mainMat: new THREE.MeshBasicMaterial({ color: '#ef4444' }),
        arrowMat: new THREE.MeshBasicMaterial({ color: '#ef4444' }),
        isStopSign: true,
      });
      return;
    }

    // Signal mast + main R/Y/G housing + left-turn arrow housing
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 6.6, 6), poleMat);
    mast.position.set(node.x + 11.5, 3.9, node.z + 11.5);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.5, 0.6), poleMat);
    housing.position.set(node.x + 11.5, 6.4, node.z + 11.5);

    const mainMat = new THREE.MeshBasicMaterial({ color: '#22c55e' });
    const arrowMat = new THREE.MeshBasicMaterial({ color: '#22c55e' });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), mainMat);
    lamp.position.set(node.x + 11.5, 6.4, node.z + 11.15);

    const arrowHousing = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.55), poleMat);
    arrowHousing.position.set(node.x + 10.4, 6.4, node.z + 11.5);
    const arrowLamp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.2), arrowMat);
    arrowLamp.position.set(node.x + 10.4, 6.4, node.z + 11.2);

    group.add(mast, housing, lamp, arrowHousing, arrowLamp);
    signalMeshes.push({ idx, x: node.x, z: node.z, mainMat, arrowMat, isStopSign: false });
  });
  // Streetlights along avenues (outside intersections)
  for (let i = 0; i < groundCorridors.length; i += 3) {
    const c = groundCorridors[i];
    if (params.intersections.some((n) => Math.hypot(c.ax - n.x, c.az - n.z) < 16)) continue;
    const dx = c.bx - c.ax, dz = c.bz - c.az, len = Math.hypot(dx, dz) || 1;
    const ux = -dz / len, uz = dx / len;
    const side = i % 2 === 0 ? 1 : -1;
    const sx = c.ax + ux * side * (c.halfW + 1.3), sz = c.az + uz * side * (c.halfW + 1.3);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 6.4, 5), poleMat);
    pole.position.set(sx, 3.7, sz);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), lampGlow);
    bulb.position.set(sx - ux * 0.5, 6.9, sz - uz * 0.5);
    group.add(pole, bulb);
  }

  // 3. Potholes & Construction Zones
  const potholeRimMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.95 });
  const potholePitMat = new THREE.MeshStandardMaterial({ color: '#090d16', roughness: 1.0 });
  for (const ph of params.potholes ?? []) {
    const rim = new THREE.Mesh(new THREE.RingGeometry(ph.radius * 0.65, ph.radius, 12).rotateX(-Math.PI / 2), potholeRimMat);
    rim.position.set(ph.x, ph.y + 0.008, ph.z);
    const pit = new THREE.Mesh(new THREE.CircleGeometry(ph.radius * 0.68, 12).rotateX(-Math.PI / 2), potholePitMat);
    pit.position.set(ph.x, ph.y + 0.012, ph.z);
    group.add(rim, pit);
  }

  const barrelMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.45 });
  const whiteBandMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  const heavyYellowMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.4, metalness: 0.35 });
  const steelPlateMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.8, roughness: 0.4 });
  for (const cz of params.constructionZones ?? []) {
    const zone = new THREE.Group();
    zone.position.set(cz.x, cz.y, cz.z); zone.rotation.y = cz.angle;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 4.8), steelPlateMat);
    plate.position.set(0, 0.04, 0); zone.add(plate);
    const count = Math.max(4, Math.floor(cz.length / 3.2));
    for (let k = 0; k < count; k++) {
      const zOff = -cz.length * 0.5 + k * 3.2;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.05, 10), barrelMat);
      barrel.position.set(-1.6, 0.52, zOff);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.315, 0.26, 10), whiteBandMat);
      stripe.position.set(-1.6, 0.62, zOff);
      zone.add(barrel, stripe);
    }
    if (cz.hasExcavator) {
      const tracks = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.65, 3.2), poleMat); tracks.position.set(0.4, 0.35, -2.2);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.55, 2.4), heavyYellowMat); cab.position.set(0.4, 1.4, -2.2);
      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 3.8), heavyYellowMat); boom.position.set(0.4, 2.5, 0.2); boom.rotation.x = -0.45;
      zone.add(tracks, cab, boom);
    }
    if (cz.hasCrane) {
      const mast = new THREE.Mesh(new THREE.BoxGeometry(1.6, 54, 1.6), heavyYellowMat); mast.position.set(3.8, 27, 2.5);
      const jib = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 34), heavyYellowMat); jib.position.set(3.8, 54.5, 11);
      zone.add(mast, jib);
    }
    group.add(zone);
  }

  // 4. Diverse Toronto building styles (blue glass, red brick loft, limestone tower, dark glass)
  const facadeMats = [0, 1, 2, 3].map((style) => {
    const tex = makeDiverseFacadeTexture(style);
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: style === 0 || style === 3 ? 0.25 : 0.72,
      metalness: style === 0 || style === 3 ? 0.65 : 0.15,
    });
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 });

  params.buildings.forEach((bldg, idx) => {
    const poly = bldg.footprint ?? bldg.pts ?? [];
    if (!poly.length) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of poly) {
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
    }
    const bx = (minX + maxX) * 0.5;
    const bz = (minZ + maxZ) * 0.5;
    const bRadius = Math.max(maxX - minX, maxZ - minZ) * 0.5;
    if (overlapsRoadOrRamp(bx, bz, bRadius)) return;
    const fp = bldg.footprint || (bldg as { pts?: [number, number][] }).pts;
    if (!fp || fp.length < 3) return;
    let cx = 0, cz = 0;
    for (const [x, z] of fp) { cx += x; cz += z; }
    cx /= fp.length; cz /= fp.length;
    const onRoad = groundCorridors.some((g) => distToSegmentSq(cx, cz, g.ax, g.az, g.bx, g.bz) < (g.halfW + 6.5) ** 2);
    if (onRoad) return;
    try {
      const shape = new THREE.Shape();
      fp.forEach(([x, z], i) => (i === 0 ? shape.moveTo(x, -z) : shape.lineTo(x, -z)));
      const h = Math.min(210, Math.max(14, bldg.height || 28));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      group.add(new THREE.Mesh(geo, [roofMat, facadeMats[idx % facadeMats.length]]));
    } catch { /* skip */ }
  });

  // 5. Static billboard sprites removed in favor of interactable 3D NPCs


  // 5b. Ground-floor Toronto parody storefronts along major avenues
  const brands = [
    { name: "TIM'S", bg: '#b91c1c', fg: '#fef2f2' },
    { name: "McD'S", bg: '#eab308', fg: '#111827' },
    { name: 'BURGER QUEEN', bg: '#ea580c', fg: '#fff7ed' },
    { name: 'KFCY', bg: '#991b1b', fg: '#ffffff' },
    { name: 'WAL-MART', bg: '#1d4ed8', fg: '#fde047' },
    { name: "SOBEY'S", bg: '#15803d', fg: '#ffffff' },
    { name: "SHOPPER'S", bg: '#dc2626', fg: '#ffffff' },
    { name: 'IKAE', bg: '#1e40af', fg: '#facc15' },
    { name: 'TD BANK', bg: '#047857', fg: '#ffffff' },
    { name: 'RBC ROYAL', bg: '#0369a1', fg: '#facc15' },
    { name: 'SCOTIA', bg: '#be123c', fg: '#ffffff' },
    { name: 'CIBC', bg: '#881337', fg: '#ffffff' },
  ];
  const storeGlassMat = new THREE.MeshStandardMaterial({ color: '#0f172a', emissive: '#38bdf8', emissiveIntensity: 0.25, roughness: 0.15 });
  for (let i = 0; i < Math.min(84, groundCorridors.length); i += 4) {
    const c = groundCorridors[i];
    if (params.intersections.some((n) => Math.hypot(c.ax - n.x, c.az - n.z) < 22)) continue;
    const dx = c.bx - c.ax, dz = c.bz - c.az, len = Math.hypot(dx, dz) || 1;
    if (len < 12) continue;
    const ux = -dz / len, uz = dx / len;
    const side = i % 8 === 0 ? 1 : -1;
    const b = brands[(i / 4) % brands.length];
    const sx = (c.ax + c.bx) * 0.5 + ux * side * (c.halfW + 5.6);
    const sz = (c.az + c.bz) * 0.5 + uz * side * (c.halfW + 5.6);
    const yaw = Math.atan2(dx, dz);

    const sc = document.createElement('canvas');
    sc.width = 256; sc.height = 64;
    const sctx = sc.getContext('2d')!;
    sctx.fillStyle = b.bg; sctx.fillRect(0, 0, 256, 64);
    sctx.fillStyle = b.fg; sctx.font = 'bold 28px system-ui, sans-serif';
    sctx.textAlign = 'center'; sctx.textBaseline = 'middle';
    sctx.fillText(b.name, 128, 34);
    const stex = new THREE.CanvasTexture(sc); stex.colorSpace = THREE.SRGBColorSpace;

    const shop = new THREE.Group();
    shop.position.set(sx, 0.6, sz); shop.rotation.y = yaw;
    const win = new THREE.Mesh(new THREE.BoxGeometry(8.8, 3.2, 0.4), storeGlassMat);
    win.position.set(0, 1.6, 0);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 1.35), new THREE.MeshBasicMaterial({ map: stex, side: THREE.DoubleSide }));
    sign.position.set(0, 3.85, 0.25);
    shop.add(win, sign);
    group.add(shop);
  }

  // 6. Instanced Traffic (both Gardiner highway + city streets) & Pedestrians
  const highwayCorridors = params.corridors.filter((c) => c.isElevated && Math.hypot(c.bx - c.ax, c.bz - c.az) > 2);
  const streetCorridors = groundCorridors.filter((c) => Math.hypot(c.bx - c.ax, c.bz - c.az) > 2);
  const allTrafficCorridors = [...highwayCorridors, ...highwayCorridors, ...streetCorridors]; // Heavy Gardiner + downtown mix
  const zones = params.constructionZones ?? [];

  const CAR_COUNT = 24000;
  const PED_COUNT = 48000;

  const carInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.85, 1.15, 4.1), new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.6 }), CAR_COUNT);
  carInst.frustumCulled = false;
  const pedInst = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.3, 1.1, 4, 6), new THREE.MeshStandardMaterial({ roughness: 0.78 }), PED_COUNT);
  pedInst.frustumCulled = false;

  const palette = ['#ef4444', '#3b82f6', '#f8fafc', '#111827', '#eab308', '#10b981', '#94a3b8'];
  const tmpColor = new THREE.Color();

  interface Agent { corrIdx: number; t: number; speed: number; laneOff: number; dir: number; }
  const carAgents: Agent[] = [];
  for (let i = 0; i < CAR_COUNT; i++) {
    const corrIdx = allTrafficCorridors.length ? i % allTrafficCorridors.length : 0;
    const c = allTrafficCorridors[corrIdx];
    const laneSlot = ((i % 3) - 1) * (c?.halfW ? c.halfW * 0.55 : 2.2);
    carAgents.push({
      corrIdx,
      t: (i * 0.37) % 1,
      speed: c?.isElevated ? 0.18 + (i % 5) * 0.03 : 0.05 + (i % 5) * 0.015,
      laneOff: c?.oneway ? laneSlot : (i % 2 === 0 ? 1 : -1) * (c?.halfW ? c.halfW * 0.45 : 2.0),
      dir: c?.oneway ? 1 : (i % 2 === 0 ? 1 : -1),
    });
    tmpColor.set(palette[i % palette.length]);
    carInst.setColorAt(i, tmpColor);
  }
  if (carInst.instanceColor) carInst.instanceColor.needsUpdate = true;
  group.add(carInst);

  const pedAgents: Agent[] = [];
  for (let i = 0; i < PED_COUNT; i++) {
    const corrIdx = streetCorridors.length ? (i * 3) % streetCorridors.length : 0;
    const c = streetCorridors[corrIdx];
    const side = i % 2 === 0 ? 1 : -1;
    pedAgents.push({ corrIdx, t: (i * 0.19) % 1, speed: 0.015 + (i % 4) * 0.005, laneOff: side * ((c?.halfW ?? 4) + 1.4 + (i % 3) * 0.55), dir: i % 3 === 0 ? -1 : 1 });
    tmpColor.set(palette[(i + 2) % palette.length]);
    pedInst.setColorAt(i, tmpColor);
  }
  if (pedInst.instanceColor) pedInst.instanceColor.needsUpdate = true;
  group.add(pedInst);

  const dummy = new THREE.Object3D();
  const crowdRig: CrowdTrafficRig = {
    update(_elapsed, dt) {
      if (!allTrafficCorridors.length) return;
      const stepDt = Math.min(dt, 0.05);
      for (let i = 0; i < CAR_COUNT; i++) {
        const a = carAgents[i], c = allTrafficCorridors[a.corrIdx];
        a.t += a.speed * a.dir * stepDt;
        if (a.t > 1) a.t -= 1; if (a.t < 0) a.t += 1;
        const dx = c.bx - c.ax, dz = c.bz - c.az, len = Math.hypot(dx, dz) || 1;
        const x = c.ax + dx * a.t + (-dz / len) * a.laneOff;
        const z = c.az + dz * a.t + (dx / len) * a.laneOff;
        const y = c.yStart + (c.yEnd - c.yStart) * a.t;
        const nearZone = !c.isElevated && zones.some((cz) => Math.hypot(x - cz.x, z - cz.z) < cz.length * 0.6 + 3.5);
        dummy.position.set(x, y + (nearZone ? 0 : 0.6), z);
        dummy.rotation.set(0, Math.atan2(dx * a.dir, dz * a.dir), 0);
        dummy.scale.set(1, nearZone ? 0.001 : 1, 1);
        dummy.updateMatrix();
        carInst.setMatrixAt(i, dummy.matrix);
      }
      carInst.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < PED_COUNT; i++) {
        const a = pedAgents[i], c = streetCorridors[a.corrIdx];
        if (!c) continue;
        a.t += a.speed * a.dir * stepDt;
        if (a.t > 1) a.t -= 1; if (a.t < 0) a.t += 1;
        const dx = c.bx - c.ax, dz = c.bz - c.az, len = Math.hypot(dx, dz) || 1;
        const x = c.ax + dx * a.t + (-dz / len) * a.laneOff;
        const z = c.az + dz * a.t + (dx / len) * a.laneOff;
        dummy.position.set(x, 1.75, z);
        dummy.rotation.set(0, Math.atan2(dx * a.dir, dz * a.dir), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pedInst.setMatrixAt(i, dummy.matrix);
      }
      pedInst.instanceMatrix.needsUpdate = true;
    },
  };
const prevCrowdUpdate = crowdRig.update;
  crowdRig.update = (elapsed: number, dt: number) => {
    prevCrowdUpdate(elapsed, dt);
    for (const s of signalMeshes) {
      if (s.isStopSign) continue;
      const st = getIntersectionSignalState(s.idx, elapsed);
      s.mainMat.color.set(
        st.main === 'green' ? '#22c55e' : st.main === 'yellow' ? '#eab308' : '#ef4444'
      );
      s.arrowMat.color.set(
        st.leftArrow === 'green' ? '#4ade80' : st.leftArrow === 'yellow' ? '#facc15' : '#ef4444'
      );
    }
  };

  
  // __TORONTO_INFILL_PASS__
  const infillRng = (seed: number) => {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  };

  const nearestCorridorInfo = (px: number, pz: number) => {
    let bestDist = Infinity;
    let bestHalfW = 7;
    let bestNx = 1;
    let bestNz = 0;
    let bestTx = 0;
    let bestTz = 1;
    let bestX = px;
    let bestZ = pz;
    let bestElev = 0.6;

    for (const c of params.corridors) {
      const dx = c.bx - c.ax;
      const dz = c.bz - c.az;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 1e-4) continue;
      const t = Math.max(0, Math.min(1, ((px - c.ax) * dx + (pz - c.az) * dz) / lenSq));
      const cx = c.ax + dx * t;
      const cz = c.az + dz * t;
      const d = Math.hypot(px - cx, pz - cz);
      if (d < bestDist) {
        const len = Math.sqrt(lenSq);
        bestDist = d;
        bestHalfW = c.halfW || 7;
        bestTx = dx / len;
        bestTz = dz / len;
        bestNx = -bestTz;
        bestNz = bestTx;
        bestX = cx;
        bestZ = cz;
        bestElev = c.isElevated ? Math.max(c.yStart, c.yEnd) : 0.6;
      }
    }
    return { bestDist, bestHalfW, bestNx, bestNz, bestTx, bestTz, bestX, bestZ, bestElev };
  };

  const isClearOfAllCorridors = (bx: number, bz: number, pad: number) => {
    const info = nearestCorridorInfo(bx, bz);
    if (info.bestDist < info.bestHalfW + pad) return false;
    for (const rb of params.rampRibbons ?? []) {
      const clear = (rb.halfW || 6) + pad + 5;
      for (let i = 0; i < rb.points.length - 1; i++) {
        const a = rb.points[i], b = rb.points[i + 1];
        if (distToSegmentSq(bx, bz, a[0], a[2], b[0], b[2]) < clear * clear) return false;
      }
    }
    return true;
  };

  // Architectural materials
  const glassMatA = new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.22, metalness: 0.78 });
  const glassMatB = new THREE.MeshStandardMaterial({ color: '#273649', roughness: 0.3, metalness: 0.65 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.78, metalness: 0.15 });
  const mullionMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.4, metalness: 0.7 });
  const crownGlowMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });

  const makeArticulatedBuilding = (seed: number, mat: THREE.Material) => {
    const g = new THREE.Group();
    const arch = seed % 5;
    const baseW = 14 + infillRng(seed * 3 + 1) * 18;
    const baseD = 14 + infillRng(seed * 3 + 2) * 18;
    const totalH = 22 + infillRng(seed * 3 + 3) * 102;

    if (arch === 0) {
      const pH = Math.min(15, totalH * 0.22);
      const pod = new THREE.Mesh(new THREE.BoxGeometry(baseW * 1.28, pH, baseD * 1.28), stoneMat);
      pod.position.y = pH * 0.5;
      g.add(pod);
      let curY = pH;
      for (let t = 0; t < 3; t++) {
        const frac = 1 - t * 0.22;
        const h = (totalH - pH) / 3;
        const tier = new THREE.Mesh(new THREE.BoxGeometry(baseW * frac, h, baseD * frac), t === 0 ? mat : glassMatA);
        tier.position.y = curY + h * 0.5;
        g.add(tier);
        curY += h;
      }
      const crown = new THREE.Mesh(new THREE.BoxGeometry(baseW * 0.42, 3.0, baseD * 0.42), crownGlowMat);
      crown.position.y = curY + 1.5;
      g.add(crown);
    } else if (arch === 1) {
      const sW = baseW * 0.44;
      const h1 = totalH * 0.85;
      const t1 = new THREE.Mesh(new THREE.BoxGeometry(sW, h1, baseD), mat);
      t1.position.set(-sW * 0.65, h1 * 0.5, 0);
      const t2 = new THREE.Mesh(new THREE.BoxGeometry(sW, totalH, baseD * 0.92), glassMatB);
      t2.position.set(sW * 0.65, totalH * 0.5, 0);
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(sW * 0.9, 5.2, baseD * 0.45), mullionMat);
      bridge.position.set(0, h1 * 0.65, 0);
      g.add(t1, t2, bridge);
    } else if (arch === 2) {
      const core = new THREE.Mesh(new THREE.BoxGeometry(baseW * 0.72, totalH * 0.95, baseD * 0.72), glassMatA);
      core.position.y = totalH * 0.475;
      g.add(core);
      const bands = Math.max(3, Math.floor(totalH / 16));
      for (let b = 1; b <= bands; b++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(baseW * 1.06, 1.25, baseD * 1.06), mullionMat);
        rib.position.y = (totalH / (bands + 1)) * b;
        g.add(rib);
      }
    } else if (arch === 3) {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(baseW * 0.42, baseW * 0.58, totalH * 0.86, 6), mat);
      body.position.y = totalH * 0.43;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.35, totalH * 0.2, 6), mullionMat);
      spire.position.y = totalH * 0.96;
      g.add(body, spire);
    } else {
      const legA = new THREE.Mesh(new THREE.BoxGeometry(baseW * 1.15, totalH * 0.52, baseD * 0.52), stoneMat);
      legA.position.set(0, totalH * 0.26, -baseD * 0.25);
      const legB = new THREE.Mesh(new THREE.BoxGeometry(baseW * 0.52, totalH * 0.78, baseD * 1.1), mat);
      legB.position.set(-baseW * 0.3, totalH * 0.39, 0);
      const pent = new THREE.Mesh(new THREE.BoxGeometry(baseW * 0.35, 4.2, baseD * 0.35), crownGlowMat);
      pent.position.set(-baseW * 0.3, totalH * 0.78 + 2.1, 0);
      g.add(legA, legB, pent);
    }
    return g;
  };

  // Spread-out stratified city blocks across the entire map (no single-corner clump)
  const gridCols = 14;
  const gridRows = 10;
  let addedBldgs = 0;
  for (let gx = 0; gx < gridCols; gx++) {
    for (let gz = 0; gz < gridRows; gz++) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const seed = gx * 97 + gz * 31 + attempt * 7 + 13;
        const cellX = ((gx + 0.15 + infillRng(seed) * 0.7) / gridCols - 0.5) * 1950;
        const cellZ = ((gz + 0.15 + infillRng(seed + 3) * 0.7) / gridRows - 0.5) * 1120 - 80;
        if (isNearIntersection(cellX, cellZ, 24)) continue;
        if (!isClearOfAllCorridors(cellX, cellZ, 13)) continue;

        const mat = facadeMats[addedBldgs % Math.max(1, facadeMats.length)];
        const bGroup = makeArticulatedBuilding(seed, mat);
        bGroup.position.set(cellX, 0.44, cellZ);
        bGroup.rotation.y = Math.floor(infillRng(seed + 5) * 4) * (Math.PI * 0.5);
        group.add(bGroup);
        addedBldgs++;
        break;
      }
    }
  }

  // Sidewalk pop-up stalls & pavers strictly outside road edges
  const canopyColors = ['#dc2626', '#2563eb', '#d97706', '#059669', '#7c3aed'];
  const plazaMat = new THREE.MeshStandardMaterial({ color: '#3f4752', roughness: 0.9 });
  for (let i = 0; i < Math.min(groundCorridors.length, 320); i += 2) {
    const c = groundCorridors[i];
    const side = i % 4 === 0 ? 1 : -1;
    const dx = c.bx - c.ax, dz = c.bz - c.az;
    const len = Math.hypot(dx, dz) || 1;
    const px = (c.ax + c.bx) * 0.5 + (-dz / len) * ((c.halfW || 6) + 5.6) * side;
    const pz = (c.az + c.bz) * 0.5 + (dx / len) * ((c.halfW || 6) + 5.6) * side;
    if (isNearIntersection(px, pz, 14) || !isClearOfAllCorridors(px, pz, 2.2)) continue;

    if (i % 3 === 0) {
      const stall = new THREE.Mesh(
        new THREE.BoxGeometry(4.4, 2.5, 3.2),
        new THREE.MeshStandardMaterial({ color: canopyColors[i % canopyColors.length], roughness: 0.78 })
      );
      stall.position.set(px, 1.85, pz);
      stall.rotation.y = Math.atan2(dx, dz);
      group.add(stall);
    } else {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.16, Math.min(22, len * 0.68)), plazaMat);
      pad.position.set(px, 0.56, pz);
      pad.rotation.y = Math.atan2(dx, dz);
      group.add(pad);
    }
  }

  // Construction zones (corridor-cleared)
  const coneMat = new THREE.MeshBasicMaterial({ color: '#f97316' });
  const craneMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.55, metalness: 0.35 });
  const zonesList = params.constructionZones ?? [];
  for (let i = 0; i < Math.max(8, zonesList.length); i++) {
    const c = groundCorridors[(i * 19) % Math.max(1, groundCorridors.length)];
    const zSrc = zonesList[i] ?? (c ? { x: (c.ax + c.bx) * 0.5 + 16, z: (c.az + c.bz) * 0.5 + 16 } : null);
    if (!zSrc || !isClearOfAllCorridors(zSrc.x, zSrc.z, 9)) continue;
    const workGroup = new THREE.Group();
    for (let k = -2; k <= 2; k++) {
      const barrier = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.0, 0.7), coneMat);
      barrier.position.set(k * 3.1, 1.1, 0);
      workGroup.add(barrier);
    }
    const mast = new THREE.Mesh(new THREE.BoxGeometry(2.0, 34, 2.0), craneMat);
    mast.position.set(0, 17.5, -5);
    const jib = new THREE.Mesh(new THREE.BoxGeometry(28, 1.6, 1.6), craneMat);
    jib.position.set(8, 34.5, -5);
    workGroup.add(mast, jib);
    workGroup.position.set(zSrc.x, 0.55, zSrc.z);
    group.add(workGroup);
  }

  // Cooler multi-part instanced pedestrians, strictly snapped to ROAD EDGES (never middle/lanes)
  const pedCount = 2600;
  const torsoGeo = new THREE.BoxGeometry(0.56, 0.92, 0.34);
  const headGeo = new THREE.SphereGeometry(0.22, 6, 6);
  const pedMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.75 });
  const headMat = new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.8 });
  const pedTorso = new THREE.InstancedMesh(torsoGeo, pedMat, pedCount);
  const pedHead = new THREE.InstancedMesh(headGeo, headMat, pedCount);
  pedTorso.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pedHead.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const snapToRoadEdge = (c: RoadCorridor, t: number, side: 1 | -1, edgeMargin: number) => {
    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    const nx = -tz;
    const nz = tx;
    const distFromCenter = (c.halfW || 7) + edgeMargin;
    return {
      x: c.ax + dx * t + nx * distFromCenter * side,
      z: c.az + dz * t + nz * distFromCenter * side,
      dirX: tx * side,
      dirZ: tz * side,
      y: c.isElevated ? Math.max(c.yStart, c.yEnd) + 0.5 : 1.05,
    };
  };

  const pedSeeds = Array.from({ length: pedCount }, (_, i) => {
    const c = groundCorridors[i % Math.max(1, groundCorridors.length)];
    const side: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const edgeMargin = 3.2 + infillRng(i * 13 + 2) * 2.4;
    const t = infillRng(i * 13 + 1);
    const pos = c
      ? snapToRoadEdge(c, t, side, edgeMargin)
      : { x: -240, z: 0, dirX: 1, dirZ: 0, y: 1.05 };
    return {
      cIdx: i % Math.max(1, groundCorridors.length),
      t,
      side,
      edgeMargin,
      x: pos.x,
      z: pos.z,
      y: pos.y,
      dirX: pos.dirX,
      dirZ: pos.dirZ,
      speed: 0.012 + infillRng(i * 13 + 3) * 0.014,
      phase: infillRng(i * 13 + 4) * Math.PI * 2,
    };
  });

  const infillDummy = new THREE.Object3D();
  const headDummy = new THREE.Object3D();
  const infillColor = new THREE.Color();
  const infillPalette = ['#38bdf8', '#f97316', '#a855f7', '#22c55e', '#f43f5e', '#eab308', '#e2e8f0'];

  for (let i = 0; i < pedCount; i++) {
    const s = pedSeeds[i];
    const yaw = Math.atan2(s.dirX, s.dirZ);
    infillDummy.position.set(s.x, s.y, s.z);
    infillDummy.rotation.set(0, yaw, 0);
    infillDummy.updateMatrix();
    pedTorso.setMatrixAt(i, infillDummy.matrix);
    infillColor.set(infillPalette[i % infillPalette.length]);
    pedTorso.setColorAt(i, infillColor);

    headDummy.position.set(s.x, s.y + 0.72, s.z);
    headDummy.rotation.set(0, yaw, 0);
    headDummy.updateMatrix();
    pedHead.setMatrixAt(i, headDummy.matrix);
  }
  pedTorso.instanceMatrix.needsUpdate = true;
  pedHead.instanceMatrix.needsUpdate = true;
  if (pedTorso.instanceColor) pedTorso.instanceColor.needsUpdate = true;
  group.add(pedTorso, pedHead);

  const prevPedUpdate = crowdRig.update;
  crowdRig.update = (elapsed: number, dt: number) => {
    prevPedUpdate(elapsed, dt);
    const stepDt = Math.min(dt, 0.08);
    for (let i = 0; i < pedCount; i++) {
      const s = pedSeeds[i];
      const c = groundCorridors[s.cIdx];
      if (!c) continue;
      s.t += s.speed * stepDt * s.side;
      if (s.t > 0.96) { s.t = 0.96; s.side = -1; }
      if (s.t < 0.04) { s.t = 0.04; s.side = 1; }
      const pos = snapToRoadEdge(c, s.t, s.side, s.edgeMargin);
      s.x = pos.x;
      s.z = pos.z;
      const bob = Math.abs(Math.sin(elapsed * 5.2 + s.phase)) * 0.1;
      const yaw = Math.atan2(pos.dirX, pos.dirZ);

      infillDummy.position.set(s.x, pos.y + bob, s.z);
      infillDummy.rotation.set(0, yaw, 0);
      infillDummy.updateMatrix();
      pedTorso.setMatrixAt(i, infillDummy.matrix);

      headDummy.position.set(s.x, pos.y + 0.72 + bob, s.z);
      headDummy.rotation.set(0, yaw, 0);
      headDummy.updateMatrix();
      pedHead.setMatrixAt(i, headDummy.matrix);
    }
    pedTorso.instanceMatrix.needsUpdate = true;
    pedHead.instanceMatrix.needsUpdate = true;
  };

  // __METRO_200K_STRIP_LAYER__
  // Far-horizon instanced traffic/TTC flow strips (gives 200k metro density without 200k draw calls)
  const stripCount = 1200;
  const stripGeo = new THREE.BoxGeometry(1.6, 0.28, 4.4);
  const stripMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  const stripInst = new THREE.InstancedMesh(stripGeo, stripMat, stripCount);
  stripInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const stripDummy = new THREE.Object3D();
  const stripColor = new THREE.Color();
  const stripAgents = Array.from({ length: stripCount }, (_, i) => {
    const c = params.corridors[i % Math.max(1, params.corridors.length)];
    const isTTC = i % 16 === 0;
    const t = ((i * 0.61803398875) % 1);
    const laneOffset = ((i % 3) - 1) * 2.6;
    const baseY = c ? ((c.yStart + c.yEnd) * 0.5 + (c.isElevated ? 0.8 : 0.95)) : 1.0;
    return {
      ax: c ? c.ax : -300,
      az: c ? c.az : 0,
      bx: c ? c.bx : 300,
      bz: c ? c.bz : 0,
      t,
      speed: (isTTC ? 0.045 : 0.085) + (i % 5) * 0.012,
      laneOffset,
      y: isTTC ? baseY + 0.5 : baseY,
      isTTC,
    };
  });
  for (let i = 0; i < stripCount; i++) {
    const a = stripAgents[i];
    stripDummy.position.set(a.ax + (a.bx - a.ax) * a.t, a.y, a.az + (a.bz - a.az) * a.t);
    stripDummy.rotation.set(0, Math.atan2(a.bx - a.ax, a.bz - a.az), 0);
    stripDummy.scale.set(a.isTTC ? 1.55 : 1, a.isTTC ? 2.4 : 1, a.isTTC ? 2.6 : 1);
    stripDummy.updateMatrix();
    stripInst.setMatrixAt(i, stripDummy.matrix);
    stripColor.set(a.isTTC ? '#ef4444' : (i % 2 === 0 ? '#fef08a' : '#e2e8f0'));
    stripInst.setColorAt(i, stripColor);
  }
  stripInst.instanceMatrix.needsUpdate = true;
  if (stripInst.instanceColor) stripInst.instanceColor.needsUpdate = true;
  group.add(stripInst);

  // Live red / yellow / green signal beacons above intersection caps (visible from camera)
  const beaconMeshes: Array<{ idx: number; mat: THREE.MeshBasicMaterial }> = [];
  params.intersections.forEach((node, idx) => {
    if (idx % 3 === 2) return; // stop-sign minor nodes stay red/stop
    const mat = new THREE.MeshBasicMaterial({ color: '#22c55e' });
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 0.7), mat);
    head.position.set(node.x, (node.y || 0.6) + 7.2, node.z);
    group.add(head);
    beaconMeshes.push({ idx, mat });
  });

  const prevMetroUpdate = crowdRig.update;
  crowdRig.update = (elapsed: number, dt: number) => {
    prevMetroUpdate(elapsed, dt);
    const step = Math.min(dt, 0.08);
    for (let i = 0; i < stripCount; i++) {
      const a = stripAgents[i];
      a.t = (a.t + a.speed * step) % 1;
      const dx = a.bx - a.ax, dz = a.bz - a.az;
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * a.laneOffset;
      const nz = (dx / len) * a.laneOffset;
      stripDummy.position.set(a.ax + dx * a.t + nx, a.y, a.az + dz * a.t + nz);
      stripDummy.rotation.set(0, Math.atan2(dx, dz), 0);
      stripDummy.scale.set(a.isTTC ? 1.55 : 1, a.isTTC ? 2.4 : 1, a.isTTC ? 2.6 : 1);
      stripDummy.updateMatrix();
      stripInst.setMatrixAt(i, stripDummy.matrix);
    }
    stripInst.instanceMatrix.needsUpdate = true;

    for (const b of beaconMeshes) {
      const cycle = ((elapsed + b.idx * 3.7) % 24 + 24) % 24;
      const color = cycle < 9 ? '#22c55e' : cycle < 11.5 ? '#eab308' : '#ef4444';
      b.mat.color.set(color);
    }
  };
  
  return { group, facadeMats, crowdRig };
}
