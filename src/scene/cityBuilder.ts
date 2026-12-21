import * as THREE from 'three';
import type { BakedBuilding, BakedRoad, RoadCorridor } from '@/sim/mapLoader';
import type { BoundaryLock, TurnFillet, WallSegment } from '@/sim/roadNetwork';

const roadTexCache = new Map<string, THREE.CanvasTexture>();

function makeRoadTexture(isHighway: boolean, lanes: number, oneway?: boolean): THREE.CanvasTexture {
  const safeLanes = Math.max(1, Math.min(6, Math.round(lanes || (isHighway ? 3 : 4))));
  const key = `${isHighway ? 'H' : 'S'}:${safeLanes}:${oneway ? 1 : 0}`;
  const cached = roadTexCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isHighway ? '#232933' : '#1e242d';
  ctx.fillRect(0, 0, 256, 512);

  // Edge markings
  ctx.fillStyle = isHighway ? '#d4a017' : '#64748b';
  ctx.fillRect(7, 0, 4, 512);
  ctx.fillRect(245, 0, 4, 512);

  if (!isHighway && !oneway && safeLanes >= 2) {
    ctx.fillStyle = '#d99b26';
    ctx.fillRect(124, 0, 2, 512);
    ctx.fillRect(130, 0, 2, 512);
  }

  ctx.fillStyle = '#cbd5e1';
  for (let i = 1; i < safeLanes; i++) {
    const x = Math.round((256 / safeLanes) * i);
    if (!isHighway && !oneway && Math.abs(x - 128) < 12) continue;
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(x - 2, y + 14, 3, 28);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  roadTexCache.set(key, tex);
  return tex;
}

function makeFacadeTexture(baseHex: string, windowHex: string, mullionHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = mullionHex;
  ctx.fillRect(0, 0, 256, 256);

  const cols = 8;
  const rows = 16;
  const cellW = 256 / cols;
  const cellH = 256 / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hash = (r * 31 + c * 17) % 19;
      const isLit = hash >= 15;
      ctx.fillStyle = isLit ? windowHex : baseHex;
      ctx.fillRect(c * cellW + 4, r * cellH + 3, cellW - 8, cellH - 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.045, 0.045);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeHighwaySignTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f5132';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildCityMeshes(params: {
  roads: BakedRoad[];
  corridors: RoadCorridor[];
  walls: WallSegment[];
  turnFillets: TurnFillet[];
  intersections: Array<{ x: number; z: number; y: number }>;
  boundaryLocks?: BoundaryLock[];
  buildings: BakedBuilding[];
}) {
  const group = new THREE.Group();

  const concreteDeckMat = new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.92, metalness: 0.05 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: '#525866', roughness: 0.92, metalness: 0.08 });
  const grassMat = new THREE.MeshStandardMaterial({ color: '#2f5d42', roughness: 0.95 });
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.9 });

  const roadMatCache = new Map<string, THREE.MeshStandardMaterial>();
  const getRoadMat = (isHighway: boolean, lanes: number, oneway?: boolean) => {
    const safeLanes = Math.max(1, Math.min(6, Math.round(lanes || (isHighway ? 3 : 4))));
    const key = `${isHighway ? 'H' : 'S'}:${safeLanes}:${oneway ? 1 : 0}`;
    const existing = roadMatCache.get(key);
    if (existing) return existing;
    const mat = new THREE.MeshStandardMaterial({
      map: makeRoadTexture(isHighway, safeLanes, oneway),
      roughness: isHighway ? 0.85 : 0.9,
      metalness: isHighway ? 0.08 : 0.05,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: isHighway ? -2 : -1,
    });
    roadMatCache.set(key, mat);
    return mat;
  };

  const signLabels = ['GARDINER EXPWY E', 'LAKE SHORE BLVD', 'SPADINA / YORK', 'GARDINER EXPWY W'];
  const signMats = signLabels.map(
    (lbl) => new THREE.MeshBasicMaterial({ map: makeHighwaySignTexture(lbl), side: THREE.DoubleSide })
  );

  let signCount = 0;

  for (const r of params.roads) {
    const pts = r.points;
    if (!pts || pts.length < 2) continue;

    const rType = r.type ?? '';
    const rElev = r.elevation ?? 0;
    const isRamp = rType.endsWith('_link');
    const isHighway = rElev > 2 || isRamp;
    const lanes = r.lanes || (isHighway ? 3 : 4);
    const halfW = isHighway ? (isRamp ? 5.8 : 10.5) : Math.max(4.5, (r.width || lanes * 3.4) * 0.54);

    const segCorridors = params.corridors.filter(
      (c) => c.isRamp === isRamp && Math.hypot(c.ax - pts[0][0], c.az - pts[0][1]) < 160
    );

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vCoord = 0;

    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const dx = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * halfW;
      const nz = (dx / len) * halfW;

      if (i > 0) vCoord += Math.hypot(x - prev[0], z - prev[1]) / 28;

      let y = r.elevation;
      if (isRamp && segCorridors.length > 0) {
        let best = segCorridors[0];
        let bestD = Infinity;
        for (const c of segCorridors) {
          const d = Math.hypot(x - c.ax, z - c.az);
          if (d < bestD) {
            bestD = d;
            best = c;
          }
        }
        y = best.yStart;
      }

      const ry = y ?? 0.12;
      positions.push(x - nx, ry, z - nz, x + nx, ry, z + nz);
      uvs.push(0, vCoord, 1, vCoord);

      if (i < pts.length - 1) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);

        // 3D concrete under-slab + piers under elevated Gardiner segments
        if (isHighway && (y ?? 0) > 2.5 && i % 2 === 0) {
          const mx = (x + next[0]) * 0.5;
          const mz = (z + next[1]) * 0.5;
          const segLen = Math.max(4, Math.hypot(next[0] - x, next[1] - z));
          const slabH = isRamp ? 0.75 : 1.35;
          const slab = new THREE.Mesh(new THREE.BoxGeometry(halfW * (isRamp ? 1.18 : 2.02), slabH, segLen + 0.6), concreteDeckMat);
          slab.position.set(mx, (y ?? 0) - slabH * 0.5 - 0.06, mz);
          slab.rotation.y = Math.atan2(next[0] - x, next[1] - z);
          group.add(slab);

          if (!isRamp && i % 6 === 0 && (y ?? 0) > 6.5 && segLen > 6) {
            const pierH = Math.max(2, (y ?? 0) - 1.35);
            const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, pierH, 8), pillarMat);
            pier.position.set(mx, pierH * 0.5, mz);
            group.add(pier);
          }

          if (!isRamp && signCount < 16 && i % 10 === 0) {
            const gantry = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2.1, 0.35, 0.35), pillarMat);
            gantry.position.set(mx, (y ?? 0) + 6.2, mz);
            gantry.rotation.y = Math.atan2(next[0] - x, next[1] - z);
            const board = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 2.1), signMats[signCount % signMats.length]);
            board.position.set(mx, (y ?? 0) + 6.2, mz);
            board.rotation.y = Math.atan2(next[0] - x, next[1] - z);
            group.add(gantry, board);
            signCount++;
          }
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, getRoadMat(isHighway, lanes, r.oneway)));
  }

  // Intersection pads
  for (const n of params.intersections) {
    const padMat = new THREE.MeshStandardMaterial({ color: "#1c2129", roughness: 0.92, metalness: 0.04, polygonOffset: true, polygonOffsetFactor: -2 });
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2), padMat);
    pad.position.set(n.x, n.y + 0.06, n.z);
    group.add(pad);
  }

  // Floating lock indicators at dead-end boundaries
  const lockRingMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: new THREE.Color('#dc2626'),
    emissiveIntensity: 0.7,
    roughness: 0.35,
  });
  const lockBodyMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: new THREE.Color('#d97706'),
    emissiveIntensity: 0.5,
    metalness: 0.6,
    roughness: 0.3,
  });
  for (const lock of params.boundaryLocks ?? []) {
    const lockGroup = new THREE.Group();
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.22, 10, 20, Math.PI), lockRingMat);
    shackle.position.y = 0.7;
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.9, 0.8), lockBodyMat);
    body.position.y = -0.15;
    lockGroup.add(shackle, body);
    lockGroup.position.set(lock.x, lock.y + 3.4, lock.z);
    lockGroup.rotation.y = lock.angle;
    group.add(lockGroup);
  }

  // Barrier walls
  const wallMat = new THREE.MeshStandardMaterial({ color: '#7c8796', roughness: 0.8 });
  for (const w of params.walls) {
    const len = Math.hypot(w.bx - w.ax, w.bz - w.az);
    if (len < 2) continue;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.25, len), wallMat);
    mesh.position.set((w.ax + w.bx) * 0.5, w.y + 0.585, (w.az + w.bz) * 0.5);
    mesh.rotation.y = Math.atan2(w.bx - w.ax, w.bz - w.az);
    group.add(mesh);
  }

  // Curved turn fillet curbs
  for (const f of params.turnFillets) {
    const curb = new THREE.Mesh(new THREE.CylinderGeometry(f.radius * 0.45, f.radius * 0.5, 0.25, 16), sidewalkMat);
    curb.position.set(f.x, 0.35, f.z);
    group.add(curb);
  }

  // Corner-only traffic signals
  const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.5, roughness: 0.5 });
  const redMat = new THREE.MeshBasicMaterial({ color: '#dc2626' });
  const greenMat = new THREE.MeshBasicMaterial({ color: '#16a34a' });
  for (let i = 0; i < params.intersections.length; i++) {
    const n = params.intersections[i];
    for (const [ox, oz] of [
      [11.5, 11.5],
      [-11.5, -11.5],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 5.8, 6), poleMat);
      pole.position.set(n.x + ox, n.y + 2.9, n.z + oz);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.72, 0.32), i % 2 === 0 ? greenMat : redMat);
      lamp.position.set(n.x + ox, n.y + 5.4, n.z + oz);
      group.add(pole, lamp);
    }
  }

  // Facade-textured buildings
  const facadeDefs = [
    { base: '#273849', win: '#93c5fd', mullion: '#111827' },
    { base: '#4a433d', win: '#fde68a', mullion: '#1f2937' },
    { base: '#334155', win: '#bae6fd', mullion: '#0f172a' },
    { base: '#3f3f46', win: '#fcd34d', mullion: '#18181b' },
  ];

  const facadeMats = facadeDefs.map((d) => {
    const tex = makeFacadeTexture(d.base, d.win, d.mullion);
    return new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color('#fef3c7'),
      emissiveMap: tex,
      emissiveIntensity: 0.06,
      roughness: 0.585,
      metalness: 0.35,
    });
  });

  const roofMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 });

  // Ground grass skirt under the downtown footprint
  const parkSkirt = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2), grassMat);
  parkSkirt.position.set(0, 0.05, 0);
  group.add(parkSkirt);

  // Subtle Toronto CN Tower silhouette landmark
  const spireMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7, roughness: 0.3 });
  const cnBase = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 9.5, 190, 12), spireMat);
  cnBase.position.set(-140, 95, 160);
  const cnPod = new THREE.Mesh(new THREE.CylinderGeometry(13, 8, 22, 16), spireMat);
  cnPod.position.set(-140, 192, 160);
  const cnNeedle = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 2.2, 75, 8), spireMat);
  cnNeedle.position.set(-140, 238, 160);
  group.add(cnBase, cnPod, cnNeedle);

  params.buildings.forEach((bldg, idx) => {
    const fp = bldg.footprint || (bldg as { pts?: [number, number][] }).pts;
    if (!fp || fp.length < 3) return;
    try {
      const shape = new THREE.Shape();
      fp.forEach(([x, z], i) => {
        if (i === 0) shape.moveTo(x, -z);
        else shape.lineTo(x, -z);
      });
      const h = Math.min(220, Math.max(14, bldg.height || 28));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const mat = facadeMats[idx % facadeMats.length];
      group.add(new THREE.Mesh(geo, [roofMat, mat]));
    } catch {
      // Skip malformed footprint
    }
  });

  return { group, facadeMats };
}
