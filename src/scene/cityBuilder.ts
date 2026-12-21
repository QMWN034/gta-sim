import * as THREE from 'three';
import type { BakedBuilding, BakedRoad, RoadCorridor } from '@/sim/mapLoader';
import type {
  BoundaryLock,
  ConstructionZone,
  PotholeSpot,
  RampRibbon,
  TurnFillet,
  WallSegment,
} from '@/sim/roadNetwork';

function makeRoadTexture(isHighway: boolean, lanes: number, oneway: boolean) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = isHighway ? '#2a303b' : '#242932';
  ctx.fillRect(0, 0, 256, 512);

  // Gritty asphalt patches, tar crack repairs & oil wear
  for (let i = 0; i < 650; i++) {
    const rx = (i * 73) % 256;
    const ry = (i * 137) % 512;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(5,8,15,0.16)';
    ctx.fillRect(rx, ry, 3 + (i % 4), 2 + (i % 3));
  }
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 2;
  for (let t = 0; t < 10; t++) {
    const y0 = (t * 53) % 490;
    ctx.beginPath();
    ctx.moveTo(16, y0);
    ctx.lineTo(118, y0 + ((t % 2) ? 14 : -12));
    ctx.lineTo(240, y0 + 6);
    ctx.stroke();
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
  ctx.fillStyle = 'rgba(241, 245, 249, 0.75)';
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

function buildContinuousRampMesh(
  ramp: RampRibbon,
  mat: THREE.Material,
  wallMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const pts = ramp.points;
  if (pts.length < 2) return g;

  const topPos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const wallPos: number[] = [];
  const wallIdx: number[] = [];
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

    // Continuous sloped concrete side walls
    for (const side of [-1, 1] as const) {
      const off = side * (ramp.halfW - 0.25);
      const wx = x + (-dz / len) * off;
      const wz = z + (dx / len) * off;
      wallPos.push(wx, y, wz, wx, y + 1.15, wz);
      if (i < pts.length - 1) {
        const wb = i * 4 + (side === -1 ? 0 : 2);
        wallIdx.push(wb, wb + 1, wb + 4, wb + 1, wb + 5, wb + 4);
      }
    }
  }

  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPos, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  deckGeo.setIndex(idx);
  deckGeo.computeVertexNormals();
  g.add(new THREE.Mesh(deckGeo, mat));

  const wGeo = new THREE.BufferGeometry();
  wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  wGeo.setIndex(wallIdx);
  wGeo.computeVertexNormals();
  const wallMesh = new THREE.Mesh(wGeo, wallMat);
  wallMesh.material = wallMat.clone();
  (wallMesh.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  g.add(wallMesh);

  return g;
}

export interface CrowdTrafficRig {
  update: (elapsed: number, dt: number) => void;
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
  rampRibbons?: RampRibbon[];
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
        roughness: 0.88,
        metalness: 0.08,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      roadMatCache.set(key, m);
    }
    return m;
  };

  // Urban Toronto sidewalk base
  const sidewalkBase = new THREE.Mesh(
    new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#3b424d', roughness: 0.92 })
  );
  sidewalkBase.position.set(0, 0.35, 0);
  group.add(sidewalkBase);

  // Harbourfront & Roundhouse Park turf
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
  const curbMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.86 });

  // 1. Ground roads + raised concrete curbs + elevated Gardiner deck
  for (const r of params.roads) {
    const pts = r.points;
    if (!pts || pts.length < 2) continue;
    const rType = r.type ?? '';
    const rElev = r.elevation ?? 0;
    const isRamp = rType.endsWith('_link');
    if (isRamp) continue; // Handled smoothly by rampRibbons below

    const isHighway = rElev > 2;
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
      const y = isHighway ? rElev : 0.6;

      positions.push(x - nx, y, z - nz, x + nx, y, z + nz);
      uvs.push(0, distAccum * 0.05, 1, distAccum * 0.05);

      if (i < pts.length - 1) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);

        const [bx, bz] = pts[i + 1];
        const segLen = Math.hypot(bx - x, bz - z);
        if (segLen > 0.8) {
          const mx = (x + bx) * 0.5;
          const mz = (z + bz) * 0.5;
          const yaw = Math.atan2(bx - x, bz - z);
          const ux = -dz / len;
          const uz = dx / len;

          if (!isHighway) {
            // Raised concrete curbs on both sides of downtown streets
            for (const side of [-1, 1] as const) {
              const curb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, segLen + 0.2), curbMat);
              curb.position.set(mx + ux * side * (halfW + 0.14), 0.68, mz + uz * side * (halfW + 0.14));
              curb.rotation.y = yaw;
              group.add(curb);
            }
          } else if (y > 1.8) {
            const slabH = 1.35;
            const slab = new THREE.Mesh(
              new THREE.BoxGeometry(halfW * 2.02, slabH, segLen + 0.8),
              concreteDeckMat
            );
            slab.position.set(mx, y - slabH * 0.5 - 0.05, mz);
            slab.rotation.y = yaw;
            group.add(slab);

            if (i % 4 === 0 && y > 6.5) {
              const pierH = Math.max(2, y - 1.35);
              const pier = new THREE.Mesh(new THREE.BoxGeometry(2.4, pierH, 2.2), pierMat);
              pier.position.set(mx, pierH * 0.5, mz);
              pier.rotation.y = yaw;
              group.add(pier);
            }

            if (i % 14 === 7) {
              const gantry = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2.1, 0.45, 0.45), signGantryMat);
              gantry.position.set(mx, y + 6.2, mz);
              gantry.rotation.y = yaw;
              const board = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.9, 0.18), greenSignMat);
              board.position.set(mx, y + 6.2, mz);
              board.rotation.y = yaw;
              group.add(gantry, board);
            }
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

  // Smooth continuous Gardiner on/off ramps
  const wallMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.78 });
  for (const ramp of params.rampRibbons ?? []) {
    group.add(buildContinuousRampMesh(ramp, getRoadMat(true, 2, true), wallMat));
  }

  // 2. Gardiner barrier walls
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

  // 3. Intersections, crosswalks, manhole covers, streetlamps & trees
  const poleMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.7, roughness: 0.35 });
  const redBulb = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  const greenBulb = new THREE.MeshBasicMaterial({ color: '#22c55e' });
  const padMat = new THREE.MeshStandardMaterial({
    color: '#242932',
    roughness: 0.92,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const stripeMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#2d6a4f', roughness: 0.85 });
  const manholeMat = new THREE.MeshStandardMaterial({ color: '#374151', metalness: 0.85, roughness: 0.4 });

  params.intersections.forEach((node, idx) => {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), padMat);
    pad.position.set(node.x, 0.585, node.z);
    group.add(pad);

    for (let s = -6; s <= 6; s += 3) {
      const barN = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.8).rotateX(-Math.PI / 2), stripeMat);
      barN.position.set(node.x + s, 0.605, node.z - 8.5);
      const barE = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.4).rotateX(-Math.PI / 2), stripeMat);
      barE.position.set(node.x + 8.5, 0.605, node.z + s);
      group.add(barN, barE);
    }

    const manhole = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.04, 12), manholeMat);
    manhole.position.set(node.x + 3.2, 0.61, node.z + 2.4);
    group.add(manhole);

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

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 2.6, 6), trunkMat);
    trunk.position.set(node.x - 13.5, 1.7, node.z + 13.5);
    const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.85, 0), leafMat);
    canopy.position.set(node.x - 13.5, 3.9, node.z + 13.5);
    group.add(trunk, canopy);
  });

  // 4. Potholes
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

  // 5. Construction zones
  const barrelMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.45 });
  const whiteBandMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  const heavyYellowMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.4, metalness: 0.35 });
  const steelPlateMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.8, roughness: 0.4 });

  for (const cz of params.constructionZones ?? []) {
    const zone = new THREE.Group();
    zone.position.set(cz.x, cz.y, cz.z);
    zone.rotation.y = cz.angle;

    const plate = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 4.8), steelPlateMat);
    plate.position.set(0, 0.04, 0);
    zone.add(plate);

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
      const tracks = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.65, 3.2), poleMat);
      tracks.position.set(0.4, 0.35, -2.2);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.55, 2.4), heavyYellowMat);
      cab.position.set(0.4, 1.4, -2.2);
      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 3.8), heavyYellowMat);
      boom.position.set(0.4, 2.5, 0.2);
      boom.rotation.x = -0.45;
      zone.add(tracks, cab, boom);
    }

    if (cz.hasCrane) {
      const mast = new THREE.Mesh(new THREE.BoxGeometry(1.6, 54, 1.6), heavyYellowMat);
      mast.position.set(3.8, 27, 2.5);
      const jib = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 34), heavyYellowMat);
      jib.position.set(3.8, 54.5, 11);
      zone.add(mast, jib);
    }
    group.add(zone);
  }

  // 6. Facade-textured Toronto buildings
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
      group.add(new THREE.Mesh(geo, [roofMat, facadeMats[idx % facadeMats.length]]));
    } catch {
      // Skip malformed footprint
    }
  });

  // 7. Instanced Traffic & Pedestrians (thousands of rule-following agents, spaced off construction zones)
  const validCorridors = params.corridors.filter((c) => Math.hypot(c.bx - c.ax, c.bz - c.az) > 2);
  const zones = params.constructionZones ?? [];

  const CAR_COUNT = 2200;
  const PED_COUNT = 2800;

  const carGeo = new THREE.BoxGeometry(1.75, 1.05, 3.8);
  const carMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.55 });
  const carInst = new THREE.InstancedMesh(carGeo, carMat, CAR_COUNT);

  const palette = ['#ef4444', '#3b82f6', '#f8fafc', '#111827', '#eab308', '#10b981', '#64748b'];
  const tmpColor = new THREE.Color();

  interface Agent {
    corrIdx: number;
    t: number;
    speed: number;
    laneOff: number;
    dir: number;
    y: number;
  }

  const carAgents: Agent[] = [];
  for (let i = 0; i < CAR_COUNT; i++) {
    const corrIdx = validCorridors.length ? i % validCorridors.length : 0;
    const c = validCorridors[corrIdx];
    const side = c?.oneway ? 0.35 : (i % 2 === 0 ? 0.45 : -0.45);
    carAgents.push({
      corrIdx,
      t: (i * 0.37) % 1,
      speed: 0.04 + (i % 5) * 0.012,
      laneOff: (c?.halfW ?? 4) * side,
      dir: c?.oneway ? 1 : i % 2 === 0 ? 1 : -1,
      y: c?.yStart ?? 0.6,
    });
    tmpColor.set(palette[i % palette.length]);
    carInst.setColorAt(i, tmpColor);
  }
  if (carInst.instanceColor) carInst.instanceColor.needsUpdate = true;
  group.add(carInst);

  const pedGeo = new THREE.CapsuleGeometry(0.28, 1.05, 4, 6);
  const pedMat = new THREE.MeshStandardMaterial({ roughness: 0.78 });
  const pedInst = new THREE.InstancedMesh(pedGeo, pedMat, PED_COUNT);

  const pedAgents: Agent[] = [];
  for (let i = 0; i < PED_COUNT; i++) {
    const corrIdx = validCorridors.length ? (i * 3) % validCorridors.length : 0;
    const c = validCorridors[corrIdx];
    const side = i % 2 === 0 ? 1 : -1;
    pedAgents.push({
      corrIdx,
      t: (i * 0.19) % 1,
      speed: 0.012 + (i % 4) * 0.004,
      laneOff: side * ((c?.halfW ?? 4) + 1.4 + (i % 3) * 0.55),
      dir: i % 3 === 0 ? -1 : 1,
      y: 0.6,
    });
    tmpColor.set(palette[(i + 2) % palette.length]);
    pedInst.setColorAt(i, tmpColor);
  }
  if (pedInst.instanceColor) pedInst.instanceColor.needsUpdate = true;
  group.add(pedInst);

  const dummy = new THREE.Object3D();

  const crowdRig: CrowdTrafficRig = {
    update(_elapsed, dt) {
      if (!validCorridors.length) return;
      const stepDt = Math.min(dt, 0.05);

      for (let i = 0; i < CAR_COUNT; i++) {
        const a = carAgents[i];
        const c = validCorridors[a.corrIdx];
        a.t += a.speed * a.dir * stepDt;
        if (a.t > 1) a.t -= 1;
        if (a.t < 0) a.t += 1;

        const dx = c.bx - c.ax;
        const dz = c.bz - c.az;
        const len = Math.hypot(dx, dz) || 1;
        const ux = -dz / len;
        const uz = dx / len;
        const x = c.ax + dx * a.t + ux * a.laneOff;
        const z = c.az + dz * a.t + uz * a.laneOff;
        const y = c.yStart + (c.yEnd - c.yStart) * a.t;

        const nearZone = zones.some((cz) => Math.hypot(x - cz.x, z - cz.z) < cz.length * 0.6 + 3.5);
        dummy.position.set(x, y + (nearZone ? 0 : 0.55), z);
        dummy.rotation.set(0, Math.atan2(dx * a.dir, dz * a.dir), 0);
        dummy.scale.set(1, nearZone ? 0.001 : 1, 1);
        dummy.updateMatrix();
        carInst.setMatrixAt(i, dummy.matrix);
      }
      carInst.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < PED_COUNT; i++) {
        const a = pedAgents[i];
        const c = validCorridors[a.corrIdx];
        if (c.isElevated) {
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          pedInst.setMatrixAt(i, dummy.matrix);
          continue;
        }
        a.t += a.speed * a.dir * stepDt;
        if (a.t > 1) a.t -= 1;
        if (a.t < 0) a.t += 1;

        const dx = c.bx - c.ax;
        const dz = c.bz - c.az;
        const len = Math.hypot(dx, dz) || 1;
        const ux = -dz / len;
        const uz = dx / len;
        const x = c.ax + dx * a.t + ux * a.laneOff;
        const z = c.az + dz * a.t + uz * a.laneOff;

        dummy.position.set(x, 1.4, z);
        dummy.rotation.set(0, Math.atan2(dx * a.dir, dz * a.dir), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pedInst.setMatrixAt(i, dummy.matrix);
      }
      pedInst.instanceMatrix.needsUpdate = true;
    },
  };

  return { group, facadeMats, crowdRig };
}
