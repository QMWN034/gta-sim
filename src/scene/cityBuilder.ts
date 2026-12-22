import * as THREE from 'three';
import type { BakedBuilding, BakedRoad, RoadCorridor } from '@/sim/mapLoader';
import {
  distToSegmentSq,
  type BoundaryLock,
  type ConstructionZone,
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
  ctx.fillStyle = isHighway ? '#2c333f' : '#252b34';
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 700; i++) {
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

function makeFacadeTexture(baseHex: string, winHex: string, mullionHex: string) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  const cols = 8, rows = 8, cw = 256 / cols, ch = 256 / rows;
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

function makeStreetSpriteTexture(seed: number) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);
  const colors = ['#f97316', '#38bdf8', '#facc15', '#ec4899', '#34d399', '#f8fafc'];
  const shirt = colors[seed % colors.length];
  ctx.fillStyle = '#fde68a';
  ctx.beginPath(); ctx.arc(32, 14, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = shirt;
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
  const topPos: number[] = [], uvs: number[] = [], idx: number[] = [];
  const wallPos: number[] = [], wallIdx: number[] = [];
  let dist = 0;

  for (let i = 0; i < pts.length; i++) {
    const [x, y, z] = pts[i];
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0], dz = next[2] - prev[2];
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * ramp.halfW, nz = (dx / len) * ramp.halfW;
    if (i > 0) dist += Math.hypot(x - prev[0], z - prev[2]);
    topPos.push(x - nx, y, z - nz, x + nx, y, z + nz);
    uvs.push(0, dist * 0.05, 1, dist * 0.05);
    if (i < pts.length - 1) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
    for (const side of [-1, 1] as const) {
      const off = side * (ramp.halfW - 0.25);
      const wx = x + (-dz / len) * off, wz = z + (dx / len) * off;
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
  const rMat = (mat as THREE.MeshStandardMaterial).clone();
  rMat.side = THREE.DoubleSide;
  g.add(new THREE.Mesh(deckGeo, rMat));
  // Exit gore chevron & ground merge apron so off-ramps read clearly
  const endPt = pts[pts.length - 1];
  const apron = new THREE.Mesh(
    new THREE.CircleGeometry(ramp.halfW * 1.35, 18).rotateX(-Math.PI / 2),
    rMat
  );
  apron.position.set(endPt[0], endPt[1] + 0.03, endPt[2]);
  g.add(apron);

  const wGeo = new THREE.BufferGeometry();
  wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  wGeo.setIndex(wallIdx);
  wGeo.computeVertexNormals();
  const wMat = (wallMat as THREE.MeshStandardMaterial).clone();
  wMat.side = THREE.DoubleSide;
  g.add(new THREE.Mesh(wGeo, wMat));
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

  // Real grass ground plane + concrete sidewalk apron (visible grass around blocks & parks)
  const grassGround = new THREE.Mesh(
    new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2),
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
  const concreteDeckMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.82 });
  const pierMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.88 });
  const signGantryMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.65, roughness: 0.35 });
  const greenSignMat = new THREE.MeshBasicMaterial({ color: '#065f46' });
  const curbMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.78 });

  // 1. Roads + non-overlapping curbs (skipped inside intersection boxes)
  for (const r of params.roads) {
    const pts = r.points;
    if (!pts || pts.length < 2) continue;
    const rType = r.type ?? '';
    const rElev = r.elevation ?? 0;
    if (rType.endsWith('_link')) continue;
    const isHighway = rElev > 2;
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
      const y = isHighway ? rElev : 0.6;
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
          const inIntersection = params.intersections.some((n) => Math.hypot(mx - n.x, mz - n.z) < 13.5);

          if (!isHighway && !inIntersection) {
            for (const side of [-1, 1] as const) {
              const curb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, segLen + 0.1), curbMat);
              curb.position.set(mx + ux * side * (halfW + 0.2), 0.72, mz + uz * side * (halfW + 0.2));
              curb.rotation.y = yaw;
              group.add(curb);
            }
          } else if (isHighway && y > 1.8) {
            const slabH = 1.35;
            const slab = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2.02, slabH, segLen + 0.8), concreteDeckMat);
            slab.position.set(mx, y - slabH * 0.5 - 0.05, mz);
            slab.rotation.y = yaw;
            group.add(slab);
            if (i % 14 === 7) {
              const gantry = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2.1, 0.45, 0.45), signGantryMat);
              gantry.position.set(mx, y + 6.2, mz); gantry.rotation.y = yaw;
              const board = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.9, 0.18), greenSignMat);
              board.position.set(mx, y + 6.2, mz); board.rotation.y = yaw;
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

  // Road-clear Gardiner piers
  for (const p of params.piers ?? []) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.4, p.topY, 2.2), pierMat);
    pier.position.set(p.x, p.topY * 0.5, p.z);
    pier.rotation.y = p.yaw;
    group.add(pier);
  }

  // End-of-freeway turnaround loops so the Gardiner never dead-ends in midair
  const endLoopMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85, side: THREE.DoubleSide });
  for (const endX of [-760, 760]) {
    const dir = endX < 0 ? -1 : 1;
    const curvePts: THREE.Vector3[] = [];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16;
      const smooth = t * t * (3 - 2 * t);
      curvePts.push(new THREE.Vector3(endX + dir * t * 95, 9.5 * (1 - smooth) + 0.65 * smooth, 142 + Math.sin(t * Math.PI) * 34));
    }
    const loopGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 24, 6.2, 8, false);
    loopGeo.scale(1, 0.14, 1);
    const loopMesh = new THREE.Mesh(loopGeo, endLoopMat);
    loopMesh.position.y = 0.6;
    group.add(loopMesh);
  }

  // Smooth ramps
  const wallMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.78 });
  for (const ramp of params.rampRibbons ?? []) {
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

  // 2. Varied intersections + streetlights EVERYWHERE
  const poleMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.7, roughness: 0.35 });
  const lampGlow = new THREE.MeshBasicMaterial({ color: '#fef08a' });
  const redBulb = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  const greenBulb = new THREE.MeshBasicMaterial({ color: '#22c55e' });
  const padMat = new THREE.MeshStandardMaterial({ color: '#202630', roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -3 });
  const stripeMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
  const streetSignMat = new THREE.MeshBasicMaterial({ color: '#047857' });

  params.intersections.forEach((node, idx) => {
    const padSize = 18 + (idx % 3) * 3;
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(padSize, padSize).rotateX(-Math.PI / 2), padMat);
    pad.position.set(node.x, 0.59, node.z);
    group.add(pad);

    const barCount = 3 + (idx % 3);
    for (let s = -barCount; s <= barCount; s += 2) {
      const barN = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.8).rotateX(-Math.PI / 2), stripeMat);
      barN.position.set(node.x + s * 1.6, 0.61, node.z - padSize * 0.44);
      const barE = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.3).rotateX(-Math.PI / 2), stripeMat);
      barE.position.set(node.x + padSize * 0.44, 0.61, node.z + s * 1.6);
      group.add(barN, barE);
    }

    const nsGreen = idx % 2 === 0;
    for (const [ox, oz, isNs] of [[-10, -10, true], [10, 10, true], [10, -10, false], [-10, 10, false]] as const) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 6.2, 6), poleMat);
      pole.position.set(node.x + ox, 3.6, node.z + oz);
      const lit = (isNs ? nsGreen : !nsGreen) ? greenBulb : redBulb;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.95, 0.42), lit);
      head.position.set(node.x + ox, 5.4, node.z + oz);
      const armLamp = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.22, 0.35), lampGlow);
      armLamp.position.set(node.x + ox * 0.85, 6.7, node.z + oz * 0.85);
      const streetSign = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.35, 0.08), streetSignMat);
      streetSign.position.set(node.x + ox, 4.4, node.z + oz);
      group.add(pole, head, armLamp, streetSign);
    }
  });

  // Corridor streetlights every ~32m along ground streets
  for (let i = 0; i < groundCorridors.length; i += 3) {
    const c = groundCorridors[i];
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

  // 4. Buildings filtered so roads don't clip through them
  const facadeDefs = [
    { base: '#273849', win: '#93c5fd', mullion: '#111827' },
    { base: '#57493f', win: '#fde68a', mullion: '#1f2937' },
    { base: '#2b3d4f', win: '#bae6fd', mullion: '#0f172a' },
    { base: '#44403c', win: '#fcd34d', mullion: '#18181b' },
  ];
  const facadeMats = facadeDefs.map((d) => {
    const tex = makeFacadeTexture(d.base, d.win, d.mullion);
    return new THREE.MeshStandardMaterial({ map: tex, emissive: new THREE.Color('#fef3c7'), emissiveMap: tex, emissiveIntensity: 0.06, roughness: 0.58, metalness: 0.38 });
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 });

  params.buildings.forEach((bldg, idx) => {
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

  // 5. Random street sprites (crowds, cafés, cones) along sidewalks
  for (let i = 0; i < Math.min(420, groundCorridors.length * 2); i++) {
    const c = groundCorridors[i % groundCorridors.length];
    const t = ((i * 0.37) % 1);
    const dx = c.bx - c.ax, dz = c.bz - c.az, len = Math.hypot(dx, dz) || 1;
    const ux = -dz / len, uz = dx / len;
    const side = i % 2 === 0 ? 1 : -1;
    const mat = new THREE.SpriteMaterial({ map: makeStreetSpriteTexture(i), transparent: true });
    const sp = new THREE.Sprite(mat);
    sp.position.set(c.ax + dx * t + ux * side * (c.halfW + 2.4), 1.55, c.az + dz * t + uz * side * (c.halfW + 2.4));
    sp.scale.set(1.4, 1.8, 1);
    group.add(sp);
  }

  // 6. High-density Instanced Traffic & Pedestrians (frustumCulled=false so visible across the map)
  const validCorridors = params.corridors.filter((c) => Math.hypot(c.bx - c.ax, c.bz - c.az) > 2);
  const zones = params.constructionZones ?? [];
  const CAR_COUNT = 18000;
  const PED_COUNT = 24000;

  const carInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.75, 1.05, 3.8), new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.55 }), CAR_COUNT);
  carInst.frustumCulled = false;
  const pedInst = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.28, 1.05, 4, 6), new THREE.MeshStandardMaterial({ roughness: 0.78 }), PED_COUNT);
  pedInst.frustumCulled = false;

  const palette = ['#ef4444', '#3b82f6', '#f8fafc', '#111827', '#eab308', '#10b981', '#64748b'];
  const tmpColor = new THREE.Color();

  interface Agent { corrIdx: number; t: number; speed: number; laneOff: number; dir: number; }
  const carAgents: Agent[] = [];
  for (let i = 0; i < CAR_COUNT; i++) {
    const corrIdx = validCorridors.length ? i % validCorridors.length : 0;
    const c = validCorridors[corrIdx];
    const side = c?.oneway ? 0.35 : (i % 2 === 0 ? 0.45 : -0.45);
    carAgents.push({ corrIdx, t: (i * 0.37) % 1, speed: 0.04 + (i % 5) * 0.012, laneOff: (c?.halfW ?? 4) * side, dir: c?.oneway ? 1 : (i % 2 === 0 ? 1 : -1) });
    tmpColor.set(palette[i % palette.length]);
    carInst.setColorAt(i, tmpColor);
  }
  if (carInst.instanceColor) carInst.instanceColor.needsUpdate = true;
  group.add(carInst);

  const pedAgents: Agent[] = [];
  for (let i = 0; i < PED_COUNT; i++) {
    const corrIdx = validCorridors.length ? (i * 3) % validCorridors.length : 0;
    const c = validCorridors[corrIdx];
    const side = i % 2 === 0 ? 1 : -1;
    pedAgents.push({ corrIdx, t: (i * 0.19) % 1, speed: 0.012 + (i % 4) * 0.004, laneOff: side * ((c?.halfW ?? 4) + 1.4 + (i % 3) * 0.55), dir: i % 3 === 0 ? -1 : 1 });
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
        const a = carAgents[i], c = validCorridors[a.corrIdx];
        a.t += a.speed * a.dir * stepDt;
        if (a.t > 1) a.t -= 1; if (a.t < 0) a.t += 1;
        const dx = c.bx - c.ax, dz = c.bz - c.az, len = Math.hypot(dx, dz) || 1;
        const x = c.ax + dx * a.t + (-dz / len) * a.laneOff;
        const z = c.az + dz * a.t + (dx / len) * a.laneOff;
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
        const a = pedAgents[i], c = validCorridors[a.corrIdx];
        if (c.isElevated) { dummy.scale.set(0.001, 0.001, 0.001); dummy.updateMatrix(); pedInst.setMatrixAt(i, dummy.matrix); continue; }
        a.t += a.speed * a.dir * stepDt;
        if (a.t > 1) a.t -= 1; if (a.t < 0) a.t += 1;
        const dx = c.bx - c.ax, dz = c.bz - c.az, len = Math.hypot(dx, dz) || 1;
        const x = c.ax + dx * a.t + (-dz / len) * a.laneOff;
        const z = c.az + dz * a.t + (dx / len) * a.laneOff;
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
