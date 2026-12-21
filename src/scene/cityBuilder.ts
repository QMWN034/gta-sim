import * as THREE from 'three';
import type { BakedBuilding, BakedRoad, RoadCorridor } from '@/sim/mapLoader';
import type { WallSegment, TurnFillet } from '@/sim/roadNetwork';

function makeRoadTexture(isHighway: boolean, lanes: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isHighway ? '#232933' : '#1e242d';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle edge lines (toned down so they don't bloom into neon ribbons)
  ctx.fillStyle = isHighway ? '#ca9a1c' : '#64748b';
  ctx.fillRect(8, 0, 4, 512);
  ctx.fillRect(244, 0, 4, 512);

  if (!isHighway) {
    ctx.fillStyle = '#c88a1e';
    ctx.fillRect(124, 0, 2, 512);
    ctx.fillRect(130, 0, 2, 512);
  }

  ctx.fillStyle = '#cbd5e1';
  const count = Math.max(2, Math.min(4, lanes));
  for (let i = 1; i < count; i++) {
    const x = Math.round((256 / count) * i);
    if (!isHighway && Math.abs(x - 128) < 14) continue;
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
  // ExtrudeGeometry uses world-unit UVs; keep repeat tiny so windows stay crisp
  tex.repeat.set(0.045, 0.045);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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
    roughness: 0.9,
    metalness: 0.05,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const highwayMat = new THREE.MeshStandardMaterial({
    map: makeRoadTexture(true, 3),
    roughness: 0.85,
    metalness: 0.08,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  // Ground grass & park aprons slightly above base plane so they aren't swallowed
  const grassMat = new THREE.MeshStandardMaterial({ color: '#2f5d42', roughness: 0.95 });
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.9 });

  for (const r of params.roads) {
    const pts = r.points;
    if (!pts || pts.length < 2) continue;

    const isRamp = r.type.endsWith('_link');
    const isHighway = r.elevation > 2 || isRamp;
    const halfW = isHighway ? (isRamp ? 5.8 : 10.5) : Math.max(4.8, (r.width || 10) * 0.56);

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

      const y = r.elevation;
      positions.push(x - nx, y, z - nz, x + nx, y, z + nz);
      uvs.push(0, vCoord, 1, vCoord);

      if (i < pts.length - 1) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, isHighway ? highwayMat : streetMat));
  }

  // Intersection pads so crossings don't z-fight
  for (const n of params.intersections) {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2), streetMat);
    pad.position.set(n.x, n.y + 0.06, n.z);
    group.add(pad);
  }

  // Barrier walls (only where actually on elevated segments)
  const wallMat = new THREE.MeshStandardMaterial({ color: '#7c8796', roughness: 0.8 });
  for (const w of params.walls) {
    const len = Math.hypot(w.bx - w.ax, w.bz - w.az);
    if (len < 2) continue;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.25, len), wallMat);
    mesh.position.set((w.ax + w.bx) * 0.5, w.y + 0.62, (w.az + w.bz) * 0.5);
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

  // Distinct Toronto architectural facades with world-scaled window grids
  const facadeDefs = [
    { base: '#273849', win: '#93c5fd', mullion: '#111827' }, // glass tower
    { base: '#4a433d', win: '#fde68a', mullion: '#1f2937' }, // limestone/brick mid-rise
    { base: '#334155', win: '#bae6fd', mullion: '#0f172a' }, // steel & curtain wall
    { base: '#3f3f46', win: '#fcd34d', mullion: '#18181b' }, // concrete commercial
  ];

  const facadeMats = facadeDefs.map((d) => {
    const tex = makeFacadeTexture(d.base, d.win, d.mullion);
    return new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color('#fef3c7'),
      emissiveMap: tex,
      emissiveIntensity: 0.12,
      roughness: 0.62,
      metalness: 0.35,
    });
  });

  const roofMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 });

  // Ground grass skirt under the downtown footprint
  const parkSkirt = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2), grassMat);
  parkSkirt.position.set(0, 0.05, 0);
  group.add(parkSkirt);

  params.buildings.forEach((bldg, idx) => {
    const fp = bldg.footprint || bldg.pts;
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
