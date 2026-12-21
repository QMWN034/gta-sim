import * as THREE from 'three';
import type { BakedBuilding, BakedRoad, RoadCorridor } from '@/sim/mapLoader';
import type { WallSegment, TurnFillet } from '@/sim/roadNetwork';

function makeRoadTexture(isHighway: boolean, lanes: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isHighway ? '#242b35' : '#1f252e';
  ctx.fillRect(0, 0, 256, 512);

  ctx.fillStyle = isHighway ? '#eab308' : '#94a3b8';
  ctx.fillRect(6, 0, 5, 512);
  ctx.fillRect(245, 0, 5, 512);

  if (!isHighway) {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(123, 0, 3, 512);
    ctx.fillRect(130, 0, 3, 512);
  }

  ctx.fillStyle = '#f1f5f9';
  const count = Math.max(2, Math.min(4, lanes));
  for (let i = 1; i < count; i++) {
    const x = Math.round((256 / count) * i);
    if (!isHighway && Math.abs(x - 128) < 12) continue;
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(x - 2, y + 12, 4, 32);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 12);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeFacadeTexture(baseHex: string, windowHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 256);

  for (let y = 8; y < 248; y += 16) {
    for (let x = 8; x < 120; x += 16) {
      const lit = ((x * 17 + y * 31) % 17) > 13;
      ctx.fillStyle = lit ? windowHex : '#18202c';
      ctx.fillRect(x, y, 8, 10);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildCityMeshes(params: {
  roads: BakedRoad[];
  corridors: RoadCorridor[];
  walls: WallSegment[];
  turnFillets: TurnFillet[];
  intersections: Array<{ x: number; z: number; y: number }>;
  buildings: BakedBuilding[];
}) {
  const group = new THREE.Group();

  const streetMat = new THREE.MeshStandardMaterial({
    map: makeRoadTexture(false, 4),
    roughness: 0.86,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const highwayMat = new THREE.MeshStandardMaterial({
    map: makeRoadTexture(true, 3),
    roughness: 0.8,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  // Ground grass aprons around street corridors
  const grassMat = new THREE.MeshStandardMaterial({ color: '#2b4c3b', roughness: 0.94 });
  const grassPatches: Array<{ x: number; z: number }> = [];

  for (const r of params.roads) {
    const pts = r.points;
    if (!pts || pts.length < 2) continue;

    const isRamp = r.type.endsWith('_link');
    const isHighway = r.elevation > 2 || isRamp;
    const halfW = isHighway ? (isRamp ? 5.8 : 10.5) : Math.max(4.8, (r.width || 10) * 0.56);

    const segCorridors = params.corridors.filter(
      (c) => c.isRamp === isRamp && Math.hypot(c.ax - pts[0][0], c.az - pts[0][1]) < 140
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

      if (i > 0) vCoord += Math.hypot(x - prev[0], z - prev[1]) * 0.05;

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

      positions.push(x - nx, y, z - nz, x + nx, y, z + nz);
      uvs.push(0, vCoord, 1, vCoord);

      if (i < pts.length - 1) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }

      if (!isHighway && i % 6 === 0 && grassPatches.length < 180) {
        const gx = x + (-dz / len) * (halfW + 14);
        const gz = z + (dx / len) * (halfW + 14);
        if (!grassPatches.some((g) => Math.hypot(g.x - gx, g.z - gz) < 24)) {
          grassPatches.push({ x: gx, z: gz });
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, isHighway ? highwayMat : streetMat));
  }

  for (const g of grassPatches) {
    const patch = new THREE.Mesh(new THREE.BoxGeometry(20, 0.25, 20), grassMat);
    patch.position.set(g.x, 0.12, g.z);
    group.add(patch);
  }

  // Barrier walls
  const wallMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.72 });
  for (const w of params.walls) {
    const len = Math.hypot(w.bx - w.ax, w.bz - w.az);
    if (len < 2) continue;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.35, len), wallMat);
    mesh.position.set((w.ax + w.bx) * 0.5, w.y + 0.68, (w.az + w.bz) * 0.5);
    mesh.rotation.y = Math.atan2(w.bx - w.ax, w.bz - w.az);
    group.add(mesh);
  }

  // Curved turn fillet curbs
  const curbMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85 });
  for (const f of params.turnFillets) {
    const curb = new THREE.Mesh(new THREE.CylinderGeometry(f.radius * 0.52, f.radius * 0.58, 0.22, 16), curbMat);
    curb.position.set(f.x, 0.52, f.z);
    group.add(curb);
  }

  // Corner-clustered streetlamps & stop lights (never mid-road)
  const poleMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.6, roughness: 0.4 });
  const redLightMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  const greenLightMat = new THREE.MeshBasicMaterial({ color: '#22c55e' });
  for (let i = 0; i < params.intersections.length; i++) {
    const n = params.intersections[i];
    for (const [ox, oz] of [
      [11, 11],
      [-11, -11],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 6), poleMat);
      pole.position.set(n.x + ox, n.y + 3.1, n.z + oz);
      const signal = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, 0.75, 0.35),
        i % 2 === 0 ? greenLightMat : redLightMat
      );
      signal.position.set(n.x + ox, n.y + 5.7, n.z + oz);
      group.add(pole, signal);
    }
  }

  // Natural architectural facades (no neon/pastel emissive bloom)
  const facadeSpecs = [
    ['#3c4a59', '#d8c7a3'],
    ['#4f463e', '#e5d4b3'],
    ['#34424e', '#cbd5e1'],
    ['#464b52', '#d6cfc2'],
  ] as const;
  const facadeMats = facadeSpecs.map(([base, win]) => {
    const tex = makeFacadeTexture(base, win);
    return new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color('#fde68a'),
      emissiveIntensity: 0.08,
      roughness: 0.74,
      metalness: 0.18,
    });
  });

  params.buildings.forEach((bldg, idx) => {
    const fp = bldg.footprint || bldg.pts;
    if (!fp || fp.length < 3) return;
    try {
      const shape = new THREE.Shape();
      fp.forEach(([x, z], i) => {
        if (i === 0) shape.moveTo(x, -z);
        else shape.lineTo(x, -z);
      });
      const h = Math.min(210, Math.max(12, bldg.height || 26));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      group.add(new THREE.Mesh(geo, facadeMats[idx % facadeMats.length]));
    } catch {
      // Skip malformed footprint
    }
  });

  return { group, facadeMats };
}
