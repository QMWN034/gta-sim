import * as THREE from 'three';
import type { BakedBuilding, BakedRoad, RoadCorridor } from '@/sim/mapLoader';
import type { WallSegment, TurnFillet } from '@/sim/roadNetwork';

function makeRoadTexture(isHighway: boolean, lanes: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isHighway ? '#262e3a' : '#202630';
  ctx.fillRect(0, 0, 256, 512);

  // Outer edges / shoulders
  ctx.fillStyle = isHighway ? '#facc15' : '#94a3b8';
  ctx.fillRect(6, 0, 6, 512);
  ctx.fillRect(244, 0, 6, 512);

  // Center double-yellow on surface streets
  if (!isHighway) {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(123, 0, 3, 512);
    ctx.fillRect(130, 0, 3, 512);
  }

  // Lane dashes
  ctx.fillStyle = '#f8fafc';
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

function makeFacadeTexture(baseHex: string, litHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 256);

  for (let y = 8; y < 248; y += 16) {
    for (let x = 8; x < 120; x += 16) {
      const lit = ((x * 19 + y * 37) % 13) > 8;
      ctx.fillStyle = lit ? litHex : '#1e293b';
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
  buildings: BakedBuilding[];
}) {
  const group = new THREE.Group();

  const streetTex = makeRoadTexture(false, 4);
  const highwayTex = makeRoadTexture(true, 3);
  const streetMat = new THREE.MeshStandardMaterial({
    map: streetTex,
    roughness: 0.85,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const highwayMat = new THREE.MeshStandardMaterial({
    map: highwayTex,
    roughness: 0.78,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  // Find nearest elevated Gardiner deck Y so ramps meet the deck instead of floating past it
  const deckPts = params.corridors
    .filter((c) => c.isElevated)
    .map((c) => ({ x: (c.ax + c.bx) * 0.5, z: (c.az + c.bz) * 0.5, y: (c.yStart + c.yEnd) * 0.5 }));

  const nearestDeckY = (x: number, z: number) => {
    let bestY = 11.5;
    let bestD = Infinity;
    for (const p of deckPts) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < bestD) {
        bestD = d;
        bestY = p.y;
      }
    }
    return bestD < 140 ? bestY : 11.5;
  };

  for (const r of params.roads) {
    const pts = r.points;
    if (!pts || pts.length < 2) continue;

    const isRamp = r.type.endsWith('_link');
    const isHighway = r.elevation > 2 || isRamp;
    const halfW = isHighway ? (isRamp ? 5.6 : 10.5) : Math.max(4.8, (r.width || 10) * 0.56);
    const targetDeckY = isRamp ? nearestDeckY(pts[pts.length - 1][0], pts[pts.length - 1][1]) : r.elevation;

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

      const y = isRamp ? 0.6 + (targetDeckY - 0.6) * (i / (pts.length - 1)) : r.elevation;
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
    const curb = new THREE.Mesh(new THREE.CylinderGeometry(f.radius * 0.55, f.radius * 0.62, 0.25, 16), curbMat);
    curb.position.set(f.x, 0.55, f.z);
    group.add(curb);
  }

  // Facade-textured buildings with warm/cool lit windows
  const facadeSpecs = [
    ['#334e68', '#fde68a'],
    ['#5c4d3c', '#fed7aa'],
    ['#2b4c5e', '#bae6fd'],
    ['#475569', '#fef08a'],
  ] as const;
  const facadeMats = facadeSpecs.map(([base, lit]) => {
    const tex = makeFacadeTexture(base, lit);
    return new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(lit),
      emissiveIntensity: 0.35,
      roughness: 0.65,
      metalness: 0.2,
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
