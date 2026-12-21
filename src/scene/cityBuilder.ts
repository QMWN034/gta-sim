import * as THREE from 'three';
import type { BakedBuilding, BakedRoad, RoadCorridor } from '@/sim/mapLoader';
import type {
  BoundaryLock,
  ConstructionZone,
  PotholeSpot,
  TurnFillet,
  WallSegment,
} from '@/sim/roadNetwork';

function makeRoadTexture(isHighway: boolean, lanes: number, oneway: boolean) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = isHighway ? '#232933' : '#1b2028';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle asphalt grain + tire wear tracks
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let i = 0; i < 420; i++) {
    ctx.fillRect((i * 73) % 256, (i * 137) % 512, 2, 2);
  }

  // Edge shoulder lines
  ctx.fillStyle = isHighway ? '#f59e0b' : '#cbd5e1';
  ctx.fillRect(8, 0, 4, 512);
  ctx.fillRect(244, 0, 4, 512);

  if (!oneway) {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(124, 0, 3, 512);
    ctx.fillRect(130, 0, 3, 512);
  }

  const divCount = Math.max(1, lanes - 1);
  ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  for (let d = 1; d <= divCount; d++) {
    const x = Math.round((256 * d) / (divCount + 1));
    if (!oneway && Math.abs(x - 128) < 12) continue;
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(x - 2, y + 12, 4, 30);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFacadeTexture(baseHex: string, winHex: string, mullionHex: string) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  const cols = 8;
  const rows = 8;
  const cw = 256 / cols;
  const ch = 256 / rows;

  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = mullionHex;
    ctx.fillRect(0, r * ch, 256, 4);
    for (let col = 0; col < cols; col++) {
      const hash = (r * 31 + col * 17) % 11;
      ctx.fillStyle = hash < 3 ? winHex : hash < 7 ? '#1e293b' : '#0f172a';
      ctx.fillRect(col * cw + 4, r * ch + 6, cw - 8, ch - 10);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.06, 0.06);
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
  potholes?: PotholeSpot[];
  constructionZones?: ConstructionZone[];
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
        roughness: 0.86,
        metalness: 0.06,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      roadMatCache.set(key, m);
    }
    return m;
  };

  // Urban concrete/sidewalk base plane instead of empty grass
  const sidewalkBase = new THREE.Mesh(
    new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#333a44', roughness: 0.92 })
  );
  sidewalkBase.position.set(0, 0.35, 0);
  group.add(sidewalkBase);

  // Harbourfront & Roundhouse Park green turf patches
  const parkMat = new THREE.MeshStandardMaterial({ color: '#1e4632', roughness: 0.92 });
  for (const [px, pz, pw, pd] of [
    [-160, 132, 95, 48],
    [140, 175, 120, 32],
    [-310, 45, 85, 70],
  ]) {
    const park = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd).rotateX(-Math.PI / 2), parkMat);
    park.position.set(px, 0.42, pz);
    group.add(park);
  }

  const concreteDeckMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.82 });
  const pierMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.88 });
  const signGantryMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.65, roughness: 0.35 });
  const greenSignMat = new THREE.MeshBasicMaterial({ color: '#065f46' });

  // 1. Road & Gardiner ribbons + concrete under-decks & piers
  for (const r of params.roads) {
    const pts = r.points;
    if (!pts || pts.length < 2) continue;
    const rType = r.type ?? '';
    const rElev = r.elevation ?? 0;
    const isRamp = rType.endsWith('_link');
    const isHighway = rElev > 2 || isRamp;
    const lanes = Math.max(2, r.lanes || 2);
    const halfW = (r.width || lanes * 3.8) * 0.5;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let distAccum = 0;

    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const dx = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * halfW;
      const nz = (dx / len) * halfW;

      if (i > 0) distAccum += Math.hypot(x - prev[0], z - prev[1]);
      const tRamp = i / Math.max(1, pts.length - 1);
      const smoothRamp = tRamp * tRamp * (3 - 2 * tRamp);
      const y = isRamp ? 9.5 + smoothRamp * (0.6 - 9.5) : isHighway ? rElev : 0.6;

      positions.push(x - nx, y, z - nz, x + nx, y, z + nz);
      uvs.push(0, distAccum * 0.05, 1, distAccum * 0.05);

      if (i < pts.length - 1) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);

        const [bx, bz] = pts[i + 1];
        const segLen = Math.hypot(bx - x, bz - z);
        if (isHighway && y > 1.8 && segLen > 1) {
          const mx = (x + bx) * 0.5;
          const mz = (z + bz) * 0.5;
          const slabH = isRamp ? 0.8 : 1.35;
          const slab = new THREE.Mesh(
            new THREE.BoxGeometry(halfW * (isRamp ? 1.85 : 2.02), slabH, segLen + 0.8),
            concreteDeckMat
          );
          slab.position.set(mx, y - slabH * 0.5 - 0.05, mz);
          slab.rotation.y = Math.atan2(bx - x, bz - z);
          group.add(slab);

          if (!isRamp && i % 4 === 0 && y > 6.5) {
            const pierH = Math.max(2, y - 1.35);
            const pier = new THREE.Mesh(new THREE.BoxGeometry(2.4, pierH, 2.2), pierMat);
            pier.position.set(mx, pierH * 0.5, mz);
            pier.rotation.y = slab.rotation.y;
            group.add(pier);
          }

          if (!isRamp && i % 14 === 7) {
            const gantry = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2.1, 0.45, 0.45), signGantryMat);
            gantry.position.set(mx, y + 6.2, mz);
            gantry.rotation.y = slab.rotation.y;
            const board = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.9, 0.18), greenSignMat);
            board.position.set(mx, y + 6.2, mz);
            board.rotation.y = slab.rotation.y;
            group.add(gantry, board);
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

  // 2. Concrete barrier walls along Gardiner & ramps
  const wallMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.78 });
  for (const w of params.walls) {
    const dx = w.bx - w.ax;
    const dz = w.bz - w.az;
    const len = Math.hypot(dx, dz);
    if (len < 0.8) continue;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.25, len + 0.25), wallMat);
    mesh.position.set((w.ax + w.bx) * 0.5, w.y + 0.62, (w.az + w.bz) * 0.5);
    mesh.rotation.y = Math.atan2(dx, dz);
    group.add(mesh);
  }

  // 3. Intersections with crosswalks, corner traffic signals, streetlamps & street trees
  const poleMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.7, roughness: 0.35 });
  const redBulb = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  const greenBulb = new THREE.MeshBasicMaterial({ color: '#22c55e' });
  const padMat = new THREE.MeshStandardMaterial({
    color: '#1b2028',
    roughness: 0.92,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const stripeMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#2d6a4f', roughness: 0.85 });

  params.intersections.forEach((node, idx) => {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), padMat);
    pad.position.set(node.x, 0.585, node.z);
    group.add(pad);

    // Crosswalk bars
    for (let s = -6; s <= 6; s += 3) {
      const barN = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.8).rotateX(-Math.PI / 2), stripeMat);
      barN.position.set(node.x + s, 0.605, node.z - 8.5);
      const barE = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.4).rotateX(-Math.PI / 2), stripeMat);
      barE.position.set(node.x + 8.5, 0.605, node.z + s);
      group.add(barN, barE);
    }

    const nsGreen = idx % 2 === 0;
    for (const [ox, oz, isNs] of [
      [-9.5, -9.5, true],
      [9.5, 9.5, true],
      [9.5, -9.5, false],
      [-9.5, 9.5, false],
    ] as const) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.4, 6), poleMat);
      pole.position.set(node.x + ox, 3.2, node.z + oz);
      const lit = (isNs ? nsGreen : !nsGreen) ? greenBulb : redBulb;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.95, 0.42), lit);
      head.position.set(node.x + ox, 5.4, node.z + oz);
      group.add(pole, head);
    }

    // Street tree on corner sidewalk
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 2.6, 6), trunkMat);
    trunk.position.set(node.x - 13.5, 1.7, node.z + 13.5);
    const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.85, 0), leafMat);
    canopy.position.set(node.x - 13.5, 3.9, node.z + 13.5);
    group.add(trunk, canopy);
  });

  // 4. Potholes across downtown streets
  const potholeRimMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.95 });
  const potholePitMat = new THREE.MeshStandardMaterial({ color: '#090d16', roughness: 1.0 });
  for (const ph of params.potholes ?? []) {
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(ph.radius * 0.65, ph.radius, 12).rotateX(-Math.PI / 2),
      potholeRimMat
    );
    rim.position.set(ph.x, ph.y + 0.008, ph.z);
    const pit = new THREE.Mesh(new THREE.CircleGeometry(ph.radius * 0.68, 12).rotateX(-Math.PI / 2), potholePitMat);
    pit.position.set(ph.x, ph.y + 0.012, ph.z);
    group.add(rim, pit);
  }

  // 5. Toronto construction equipment: orange barrels, Jersey barriers, excavators & tower cranes
  const barrelMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.45 });
  const whiteBandMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  const heavyYellowMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.4, metalness: 0.35 });
  const steelPlateMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.8, roughness: 0.4 });

  for (const cz of params.constructionZones ?? []) {
    const zone = new THREE.Group();
    zone.position.set(cz.x, cz.y, cz.z);
    zone.rotation.y = cz.angle;

    // Steel trench plate on road
    const plate = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 4.8), steelPlateMat);
    plate.position.set(0, 0.04, 0);
    zone.add(plate);

    // Line of orange/white construction pylons/barrels
    const count = Math.max(4, Math.floor(cz.length / 3.2));
    for (let k = 0; k < count; k++) {
      const zOff = -cz.length * 0.5 + k * 3.2;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.05, 10), barrelMat);
      barrel.position.set(-1.6, 0.52, zOff);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.315, 0.26, 10), whiteBandMat);
      stripe.position.set(-1.6, 0.62, zOff);
      zone.add(barrel, stripe);
    }

    // Yellow excavator
    if (cz.hasExcavator) {
      const tracks = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.65, 3.2), poleMat);
      tracks.position.set(0.4, 0.35, -2.2);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.55, 2.4), heavyYellowMat);
      cab.position.set(0.4, 1.4, -2.2);
      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 3.8), heavyYellowMat);
      boom.position.set(0.4, 2.5, 0.2);
      boom.rotation.x = -0.45;
      zone.add(tracks, cab, boom);
    }

    // Tall yellow Toronto condo tower crane
    if (cz.hasCrane) {
      const mast = new THREE.Mesh(new THREE.BoxGeometry(1.6, 54, 1.6), heavyYellowMat);
      mast.position.set(3.8, 27, 2.5);
      const jib = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 34), heavyYellowMat);
      jib.position.set(3.8, 54.5, 11);
      zone.add(mast, jib);
    }

    group.add(zone);
  }

  // 6. Facade-textured Toronto buildings with rooftop mechanical penthouses
  const facadeDefs = [
    { base: '#273849', win: '#93c5fd', mullion: '#111827' },
    { base: '#57493f', win: '#fde68a', mullion: '#1f2937' },
    { base: '#2b3d4f', win: '#bae6fd', mullion: '#0f172a' },
    { base: '#44403c', win: '#fcd34d', mullion: '#18181b' },
  ];

  const facadeMats = facadeDefs.map((d) => {
    const tex = makeFacadeTexture(d.base, d.win, d.mullion);
    return new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color('#fef3c7'),
      emissiveMap: tex,
      emissiveIntensity: 0.06,
      roughness: 0.58,
      metalness: 0.38,
    });
  });

  const roofMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 });

  params.buildings.forEach((bldg, idx) => {
    const fp = bldg.footprint || (bldg as { pts?: [number, number][] }).pts;
    if (!fp || fp.length < 3) return;
    try {
      const shape = new THREE.Shape();
      fp.forEach(([x, z], i) => {
        if (i === 0) shape.moveTo(x, -z);
        else shape.lineTo(x, -z);
      });
      const h = Math.min(210, Math.max(14, bldg.height || 28));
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
