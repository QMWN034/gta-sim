import * as THREE from 'three';
import { GTA_HUB_COORDS, type GtaHighwayNetwork } from '@/sim/gtaHighways';
import { lakeOntarioShoreZ } from './torontoDistrict';

export interface GtaHubsScene {
  group: THREE.Group;
  update: (elapsedSec: number) => void;
  dispose: () => void;
}

function makeAsphaltRoadTexture(lanes: number, isHighway: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = isHighway ? '#23272f' : '#2a2f38';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle asphalt grain
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect((i * 73) % 256, (i * 41) % 256, 3, 3);
  }

  // Yellow left shoulder line (Canada LHD expressway) + white right edge line
  ctx.fillStyle = isHighway ? '#eab308' : '#e2e8f0';
  ctx.fillRect(8, 0, 5, 256);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(243, 0, 5, 256);

  // Dashed lane dividers
  ctx.fillStyle = '#e2e8f0';
  const count = Math.max(2, lanes);
  for (let i = 1; i < count; i++) {
    const x = Math.round((i / count) * 256) - 2;
    for (let y = 0; y < 256; y += 64) {
      ctx.fillRect(x, y + 8, 4, 30);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeBarricadeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#ea580c';
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 24, 0);
    ctx.lineTo(x - 16, 64);
    ctx.lineTo(x - 40, 64);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#111827';
  ctx.fillRect(68, 16, 120, 32);
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 20px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CLOSED', 128, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRunwayTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#262b33';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = '#f8fafc';
  // Edge stripes
  ctx.fillRect(14, 0, 8, 512);
  ctx.fillRect(490, 0, 8, 512);
  // Centerline dashes
  for (let y = 16; y < 512; y += 96) {
    ctx.fillRect(250, y, 12, 48);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  return tex;
}

function buildRibbonGeometry(
  pts: Array<[number, number, number]>,
  halfW: number,
  yOffset = 0
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let distAccum = 0;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[2] - prev[2];
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * halfW;
    const nz = (dx / len) * halfW;
    if (i > 0) distAccum += Math.hypot(p[0] - prev[0], p[2] - prev[2]);
    positions.push(p[0] - nx, p[1] + yOffset, p[2] - nz, p[0] + nx, p[1] + yOffset, p[2] + nz);
    uvs.push(0, distAccum * 0.032, 1, distAccum * 0.032);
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
  return geo;
}

function buildSimpleAirliner(matBody: THREE.Material, matTail: THREE.Material, matDark: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 44, 12), matBody);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.position.y = 4.2;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(2.3, 12, 8), matBody);
  nose.scale.set(1, 1, 1.8);
  nose.position.set(0, 4.2, 22);
  const wings = new THREE.Mesh(new THREE.BoxGeometry(48, 0.55, 7.2), matBody);
  wings.position.set(0, 3.8, 2);
  const tailWing = new THREE.Mesh(new THREE.BoxGeometry(16, 0.45, 3.4), matBody);
  tailWing.position.set(0, 4.5, -18.5);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.65, 9.5, 6.2), matTail);
  fin.position.set(0, 8.8, -18);
  const engL = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 4.8, 8), matDark);
  engL.rotation.x = Math.PI / 2;
  engL.position.set(-10.5, 2.5, 3.6);
  const engR = engL.clone();
  engR.position.x = 10.5;
  g.add(fuselage, nose, wings, tailWing, fin, engL, engR);
  return g;
}

function buildParkedCarCluster(
  group: THREE.Group,
  cx: number,
  cz: number,
  rows: number,
  cols: number,
  spacingX: number,
  spacingZ: number,
  sharedGeo: THREE.BufferGeometry,
  palette: string[],
  disposables: Array<{ dispose: () => void }>
) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.35 });
  disposables.push(mat);
  const count = rows * cols;
  const mesh = new THREE.InstancedMesh(sharedGeo, mat, count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let idx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Leave realistic ~22% open parking stalls
      if (((r * 7 + c * 13) % 9) === 0) {
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0.001, 0.001, 0.001);
      } else {
        dummy.position.set(
          cx + (c - (cols - 1) * 0.5) * spacingX,
          1.35,
          cz + (r - (rows - 1) * 0.5) * spacingZ
        );
        dummy.rotation.set(0, r % 2 === 0 ? 0 : Math.PI, 0);
        dummy.scale.set(1, 1, 1);
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      color.set(palette[(r * 5 + c * 3) % palette.length]);
      mesh.setColorAt(idx, color);
      idx++;
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  group.add(mesh);
}

function buildInstancedBuildings(
  group: THREE.Group,
  specs: Array<{ x: number; z: number; width: number; depth: number; height: number }>,
  palette: string[],
  disposables: Array<{ dispose: () => void }>
) {
  if (specs.length === 0) return;
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.32, metalness: 0.48 });
  const buildings = new THREE.InstancedMesh(geometry, material, specs.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  specs.forEach((spec, idx) => {
    dummy.position.set(spec.x, spec.height * 0.5 + 0.5, spec.z);
    dummy.scale.set(spec.width, spec.height, spec.depth);
    dummy.rotation.y = ((idx % 5) - 2) * 0.035;
    dummy.updateMatrix();
    buildings.setMatrixAt(idx, dummy.matrix);
    color.set(palette[idx % palette.length]);
    buildings.setColorAt(idx, color);
  });
  buildings.instanceMatrix.needsUpdate = true;
  if (buildings.instanceColor) buildings.instanceColor.needsUpdate = true;
  group.add(buildings);
  disposables.push(geometry, material);
}

export function buildGtaHubs(gta: GtaHighwayNetwork): GtaHubsScene {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // ── 1. Vast Seamless Ontario Countryside Ground & Lake Ontario Horizon ──
  const countryShape = new THREE.Shape();
  const xMin = -29000;
  const xMax = 10000;
  const zNorth = -19000;
  countryShape.moveTo(xMin, -zNorth);
  countryShape.lineTo(xMax, -zNorth);
  const shoreSamples = 40;
  for (let i = shoreSamples; i >= 0; i--) {
    const sx = xMin + ((xMax - xMin) * i) / shoreSamples;
    countryShape.lineTo(sx, -lakeOntarioShoreZ(sx));
  }
  countryShape.closePath();

  const countryGeo = new THREE.ShapeGeometry(countryShape);
  countryGeo.rotateX(-Math.PI / 2);
  const countryMat = new THREE.MeshStandardMaterial({ color: '#295738', roughness: 0.96 });
  const countryMesh = new THREE.Mesh(countryGeo, countryMat);
  countryMesh.position.y = 0.08;
  group.add(countryMesh);
  disposables.push(countryGeo, countryMat);

  // Extended Lake Ontario water sheet south of the shoreline out to horizon
  const lakeGeo = new THREE.PlaneGeometry(42000, 18000);
  lakeGeo.rotateX(-Math.PI / 2);
  const lakeMat = new THREE.MeshStandardMaterial({
    color: '#0e4f7a',
    roughness: 0.24,
    metalness: 0.48,
  });
  const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat);
  lakeMesh.position.set(-9500, 0.0, 11200);
  group.add(lakeMesh);
  disposables.push(lakeGeo, lakeMat);

  // ── 2. Highway Ribbons (merged BufferGeometries = ultra low draw calls!) ──
  const hwyTex3 = makeAsphaltRoadTexture(3, true);
  const hwyTex4 = makeAsphaltRoadTexture(4, true);
  const hwyTex10 = makeAsphaltRoadTexture(10, true);
  const localTex = makeAsphaltRoadTexture(4, false);
  const localTex2 = makeAsphaltRoadTexture(2, false);
  const hwyMat3 = new THREE.MeshStandardMaterial({ map: hwyTex3, roughness: 0.86, side: THREE.DoubleSide });
  const hwyMat4 = new THREE.MeshStandardMaterial({ map: hwyTex4, roughness: 0.86, side: THREE.DoubleSide });
  const localMat = new THREE.MeshStandardMaterial({ map: localTex, roughness: 0.88, side: THREE.DoubleSide });
  const localMat2 = new THREE.MeshStandardMaterial({ map: localTex2, roughness: 0.88, side: THREE.DoubleSide });
  const hwyMat10 = new THREE.MeshStandardMaterial({ map: hwyTex10, roughness: 0.86, side: THREE.DoubleSide });
  const closedDeckMat = new THREE.MeshStandardMaterial({ color: '#3b4252', roughness: 0.9, side: THREE.DoubleSide });
  const concreteDeckMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85, side: THREE.DoubleSide });
  disposables.push(
    hwyTex3,
    hwyTex4,
    hwyTex10,
    localTex,
    localTex2,
    hwyMat3,
    hwyMat4,
    hwyMat10,
    localMat,
    localMat2,
    closedDeckMat,
    concreteDeckMat
  );

  for (const d of gta.decks) {
    const roadGeo = buildRibbonGeometry(d.points, d.halfW, 0);
    const mat = d.isClosedStub
      ? closedDeckMat
      : d.isLocal
        ? d.lanes >= 4
          ? localMat
          : localMat2
        : d.lanes >= 10
          ? hwyMat10
          : d.lanes >= 4
            ? hwyMat4
            : hwyMat3;
    const roadMesh = new THREE.Mesh(roadGeo, mat);
    group.add(roadMesh);
    disposables.push(roadGeo);

    if (!d.isLocal) {
      // Concrete deck underside thickness
      const subGeo = buildRibbonGeometry(d.points, d.halfW * 1.05, -0.85);
      const subMesh = new THREE.Mesh(subGeo, concreteDeckMat);
      group.add(subMesh);
      disposables.push(subGeo);
    }
  }

  // Instanced highway support piers
  if (gta.pierPositions.length > 0) {
    const pierGeo = new THREE.BoxGeometry(3.2, 1, 2.8);
    const pierMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.9 });
    const piersMesh = new THREE.InstancedMesh(pierGeo, pierMat, gta.pierPositions.length);
    const dummy = new THREE.Object3D();
    gta.pierPositions.forEach((p, idx) => {
      dummy.position.set(p.x, p.topY * 0.5, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(1, Math.max(2, p.topY), 1);
      dummy.updateMatrix();
      piersMesh.setMatrixAt(idx, dummy.matrix);
    });
    piersMesh.instanceMatrix.needsUpdate = true;
    group.add(piersMesh);
    disposables.push(pierGeo, pierMat);
  }

  // Instanced highway light poles
  if (gta.lightPositions.length > 0) {
    const poleGeo = new THREE.CylinderGeometry(0.14, 0.18, 8.2, 6);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.65, roughness: 0.4 });
    const polesMesh = new THREE.InstancedMesh(poleGeo, poleMat, gta.lightPositions.length);
    const dummy = new THREE.Object3D();
    gta.lightPositions.forEach((l, idx) => {
      dummy.position.set(l.x, l.y + 4.1, l.z);
      dummy.rotation.set(0, l.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      polesMesh.setMatrixAt(idx, dummy.matrix);
    });
    polesMesh.instanceMatrix.needsUpdate = true;
    group.add(polesMesh);
    disposables.push(poleGeo, poleMat);
  }

  // ── 3. Inaccessible Intermediate Exit Ramp Stubs + Striped CLOSED Barricades ──
  const barricadeTex = makeBarricadeTexture();
  const barricadeMat = new THREE.MeshBasicMaterial({ map: barricadeTex, side: THREE.DoubleSide });
  const stubMat = new THREE.MeshStandardMaterial({ color: '#333944', roughness: 0.9 });
  disposables.push(barricadeTex, barricadeMat, stubMat);

  for (const ex of gta.closedExits) {
    const stubPoints: Array<[number, number, number]> =
      ex.points ??
      [
        [ex.startX, ex.startY, ex.startZ],
        [(ex.startX + ex.endX) * 0.5, (ex.startY + ex.endY) * 0.5, (ex.startZ + ex.endZ) * 0.5],
        [ex.endX, ex.endY, ex.endZ],
      ];
    const stubGeo = buildRibbonGeometry(
      stubPoints,
      4.4,
      0.04
    );
    const stubMesh = new THREE.Mesh(stubGeo, stubMat);
    group.add(stubMesh);
    disposables.push(stubGeo);

    // Striped CLOSED barricade wall spanning the ramp mouth near the diverge
    const gateIndex = Math.max(1, Math.floor((stubPoints.length - 1) * 0.16));
    const gatePoint = ex.points
      ? stubPoints[gateIndex]
      : [
          ex.startX + (ex.endX - ex.startX) * 0.16,
          ex.startY + (ex.endY - ex.startY) * 0.16,
          ex.startZ + (ex.endZ - ex.startZ) * 0.16,
        ];
    const nextPoint = stubPoints[Math.min(stubPoints.length - 1, gateIndex + 1)];
    const bx = gatePoint[0];
    const by = gatePoint[1] + 1.15;
    const bz = gatePoint[2];
    const gate = new THREE.Mesh(new THREE.BoxGeometry(9.2, 1.9, 0.7), barricadeMat);
    gate.position.set(bx, by, bz);
    gate.rotation.y = ex.points
      ? Math.atan2(nextPoint[0] - gatePoint[0], nextPoint[2] - gatePoint[2])
      : ex.yaw;
    group.add(gate);
    disposables.push(gate.geometry);
  }

  // Shared materials for hubs
  const glassBlue = new THREE.MeshStandardMaterial({ color: '#5c95c2', roughness: 0.22, metalness: 0.65 });
  const stoneLight = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.78 });
  const concretePlaza = new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.92 });
  const lotMat = new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.94 });
  const mallAccent = new THREE.MeshStandardMaterial({ color: '#c2410c', roughness: 0.62 });
  const roofWhite = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.55 });
  const towerGlass = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.25, metalness: 0.75 });
  const parkCarGeo = new THREE.BoxGeometry(2.0, 1.45, 4.35);
  const carPalette = ['#e2e8f0', '#1e293b', '#dc2626', '#2563eb', '#64748b', '#0f766e', '#f59e0b'];
  disposables.push(
    glassBlue,
    stoneLight,
    concretePlaza,
    lotMat,
    mallAccent,
    roofWhite,
    towerGlass,
    parkCarGeo
  );

  // ── 4. HUB 2: SHERWAY GARDENS (QEW / Hwy 427) ──
  const swX = GTA_HUB_COORDS.sherway.x;
  const swZ = GTA_HUB_COORDS.sherway.z + 360;
  const swLot = new THREE.Mesh(new THREE.BoxGeometry(740, 0.3, 440), lotMat);
  swLot.position.set(swX, 0.34, swZ);
  const swMain = new THREE.Mesh(new THREE.BoxGeometry(310, 16, 170), stoneLight);
  swMain.position.set(swX, 8.2, swZ);
  const swGlass = new THREE.Mesh(new THREE.BoxGeometry(316, 9, 120), glassBlue);
  swGlass.position.set(swX, 6.2, swZ);
  const swWingW = new THREE.Mesh(new THREE.BoxGeometry(110, 19, 125), roofWhite);
  swWingW.position.set(swX - 185, 9.5, swZ + 12);
  const swWingE = new THREE.Mesh(new THREE.BoxGeometry(105, 18, 120), mallAccent);
  swWingE.position.set(swX + 185, 9.0, swZ - 8);
  group.add(swLot, swMain, swGlass, swWingW, swWingE);
  disposables.push(swLot.geometry, swMain.geometry, swGlass.geometry, swWingW.geometry, swWingE.geometry);

  // Signature Sherway Gardens sculptural white roof sail arches
  for (let i = -2; i <= 2; i++) {
    const sail = new THREE.Mesh(new THREE.CylinderGeometry(36, 48, 8, 16, 1, false, 0, Math.PI), roofWhite);
    sail.position.set(swX + i * 56, 16.5, swZ);
    sail.rotation.z = Math.PI * 0.5;
    sail.scale.set(0.55, 1.0, 1.5);
    group.add(sail);
    disposables.push(sail.geometry);
  }
  buildParkedCarCluster(group, swX, swZ - 145, 4, 24, 10.5, 13, parkCarGeo, carPalette, disposables);
  buildParkedCarCluster(group, swX, swZ + 150, 4, 24, 10.5, 13, parkCarGeo, carPalette, disposables);
  buildInstancedBuildings(
    group,
    [
      { x: swX - 520, z: swZ - 300, width: 120, depth: 100, height: 38 },
      { x: swX - 520, z: swZ + 300, width: 105, depth: 115, height: 52 },
      { x: swX + 520, z: swZ - 300, width: 145, depth: 105, height: 44 },
      { x: swX + 520, z: swZ + 300, width: 110, depth: 100, height: 35 },
      { x: swX - 690, z: swZ, width: 150, depth: 125, height: 24 },
      { x: swX + 700, z: swZ + 30, width: 160, depth: 135, height: 30 },
      { x: swX - 300, z: swZ - 470, width: 190, depth: 88, height: 24 },
      { x: swX + 330, z: swZ + 470, width: 180, depth: 95, height: 29 },
    ],
    ['#93a9b5', '#bcc8cf', '#667f8e', '#d2d7d9'],
    disposables
  );

  // ── 5. HUB 3: TORONTO PEARSON INTERNATIONAL AIRPORT (YYZ) ──
  const apX = GTA_HUB_COORDS.airport.x;
  const apZ = GTA_HUB_COORDS.airport.z;
  const apTarmac = new THREE.Mesh(new THREE.BoxGeometry(1650, 0.3, 1200), concretePlaza);
  apTarmac.position.set(apX, 0.3, apZ - 420);
  // Iconic sweeping crescent Terminal 1
  const t1 = new THREE.Mesh(new THREE.CylinderGeometry(165, 175, 22, 24, 1, false, 0, Math.PI), glassBlue);
  t1.position.set(apX, 11.2, apZ + 45);
  t1.rotation.y = Math.PI;
  const t1Roof = new THREE.Mesh(new THREE.CylinderGeometry(176, 176, 3.2, 24, 1, false, 0, Math.PI), roofWhite);
  t1Roof.position.set(apX, 23.2, apZ + 45);
  t1Roof.rotation.y = Math.PI;
  // Terminal 3 pier
  const t3 = new THREE.Mesh(new THREE.BoxGeometry(260, 18, 72), stoneLight);
  t3.position.set(apX - 240, 9.2, apZ - 190);
  // Tall Pearson ATC Control Tower
  const atcStem = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 8.5, 82, 12), stoneLight);
  atcStem.position.set(apX + 225, 41, apZ - 140);
  const atcCab = new THREE.Mesh(new THREE.CylinderGeometry(12, 8, 9.5, 12), glassBlue);
  atcCab.position.set(apX + 225, 84, apZ - 140);
  group.add(apTarmac, t1, t1Roof, t3, atcStem, atcCab);
  disposables.push(apTarmac.geometry, t1.geometry, t1Roof.geometry, t3.geometry, atcStem.geometry, atcCab.geometry);

  // Two life-sized runways (05/23 & 06L/24R)
  const rwyTex = makeRunwayTexture();
  const rwyMat = new THREE.MeshStandardMaterial({ map: rwyTex, roughness: 0.88 });
  const rwy1 = new THREE.Mesh(new THREE.PlaneGeometry(58, 2200), rwyMat);
  rwy1.rotation.x = -Math.PI / 2;
  rwy1.rotation.z = Math.PI * 0.42;
  rwy1.position.set(apX - 180, 0.56, apZ - 640);
  const rwy2 = rwy1.clone();
  rwy2.position.set(apX + 90, 0.56, apZ - 890);
  group.add(rwy1, rwy2);
  disposables.push(rwyTex, rwyMat, rwy1.geometry);

  // 5 static widebody airliners parked at gates
  const planeBodyMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.25 });
  const planeTailMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 });
  const planeDarkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6 });
  disposables.push(planeBodyMat, planeTailMat, planeDarkMat);

  for (let i = 0; i < 5; i++) {
    const parkedPlane = buildSimpleAirliner(planeBodyMat, planeTailMat, planeDarkMat);
    parkedPlane.position.set(apX - 145 + i * 74, 0.5, apZ - 145 - (i % 2) * 35);
    parkedPlane.rotation.y = Math.PI;
    group.add(parkedPlane);
  }

  buildInstancedBuildings(
    group,
    [
      { x: apX - 1120, z: apZ - 560, width: 310, depth: 190, height: 18 },
      { x: apX - 1080, z: apZ + 110, width: 270, depth: 160, height: 15 },
      { x: apX + 1100, z: apZ - 520, width: 290, depth: 180, height: 21 },
      { x: apX + 1140, z: apZ + 160, width: 260, depth: 170, height: 16 },
      { x: apX + 860, z: apZ + 710, width: 150, depth: 120, height: 68 },
      { x: apX + 650, z: apZ + 820, width: 135, depth: 110, height: 52 },
      { x: apX - 800, z: apZ + 720, width: 220, depth: 130, height: 20 },
      { x: apX - 520, z: apZ + 760, width: 190, depth: 120, height: 22 },
    ],
    ['#8897a0', '#a8b2b8', '#c4cbd0', '#64717b'],
    disposables
  );

  // Live animated widebody airliner flying approach & climb over Hwy 401!
  const flyingPlane = buildSimpleAirliner(planeBodyMat, planeTailMat, planeDarkMat);
  group.add(flyingPlane);

  // ── 6. HUB 4: SQUARE ONE / MISSISSAUGA CITY CENTRE ──
  const sqX = GTA_HUB_COORDS.sq1.x;
  const sqZ = GTA_HUB_COORDS.sq1.z + 390;
  const sqLot = new THREE.Mesh(new THREE.BoxGeometry(920, 0.3, 620), lotMat);
  sqLot.position.set(sqX, 0.34, sqZ);
  // Square One mega-mall footprint
  const sqMall = new THREE.Mesh(new THREE.BoxGeometry(420, 18, 250), stoneLight);
  sqMall.position.set(sqX - 60, 9.2, sqZ);
  const sqSkylight = new THREE.Mesh(new THREE.BoxGeometry(360, 4.5, 42), glassBlue);
  sqSkylight.position.set(sqX - 60, 19.5, sqZ);
  // Mississauga Civic Centre & iconic Clock Tower
  const civic = new THREE.Mesh(new THREE.BoxGeometry(115, 22, 85), mallAccent);
  civic.position.set(sqX - 310, 11.2, sqZ + 125);
  const clockTower = new THREE.Mesh(new THREE.BoxGeometry(18, 92, 18), stoneLight);
  clockTower.position.set(sqX - 270, 46, sqZ + 150);
  group.add(sqLot, sqMall, sqSkylight, civic, clockTower);
  disposables.push(sqLot.geometry, sqMall.geometry, sqSkylight.geometry, civic.geometry, clockTower.geometry);

  // Iconic Twisting Absolute World ("Marilyn Monroe") Towers at Burnhamthorpe & Hurontario!
  const buildAbsoluteTower = (tx: number, tz: number, levels: number) => {
    const tGroup = new THREE.Group();
    const plateGeo = new THREE.CylinderGeometry(16, 16, 3.1, 18);
    disposables.push(plateGeo);
    for (let lv = 0; lv < levels; lv++) {
      const plate = new THREE.Mesh(plateGeo, lv % 2 === 0 ? roofWhite : towerGlass);
      plate.position.set(0, lv * 3.4 + 2, 0);
      plate.scale.set(1.38, 1, 0.82);
      plate.rotation.y = (lv / levels) * Math.PI * 1.15;
      tGroup.add(plate);
    }
    tGroup.position.set(tx, 0.4, tz);
    group.add(tGroup);
  };
  buildAbsoluteTower(sqX + 275, sqZ - 75, 46); // Tower 1 (56 floors look)
  buildAbsoluteTower(sqX + 335, sqZ - 15, 40); // Tower 2 (50 floors look)

  // Surrounding Mississauga City Centre condo cluster
  const condoSpecs: Array<[number, number, number, number, number]> = [
    [sqX + 260, sqZ + 115, 38, 115, 32],
    [sqX + 195, sqZ + 170, 34, 98, 34],
    [sqX - 295, sqZ - 115, 44, 128, 36],
    [sqX - 365, sqZ - 45, 36, 94, 38],
    [sqX + 145, sqZ - 195, 48, 134, 34],
    [sqX - 110, sqZ + 195, 42, 86, 32],
  ];
  for (const [bx, bz, bw, bh, bd] of condoSpecs) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), towerGlass);
    b.position.set(bx, bh * 0.5 + 0.4, bz);
    group.add(b);
    disposables.push(b.geometry);
  }

  buildParkedCarCluster(group, sqX - 60, sqZ - 210, 4, 28, 10.5, 13, parkCarGeo, carPalette, disposables);
  buildParkedCarCluster(group, sqX - 60, sqZ + 215, 4, 26, 10.5, 13, parkCarGeo, carPalette, disposables);

  const cityCentreTowers: Array<{ x: number; z: number; width: number; depth: number; height: number }> = [];
  const towerOffsets = [-800, -560, -180, 180, 560, 800];
  towerOffsets.forEach((dx, col) => {
    towerOffsets.forEach((dz, row) => {
      if (Math.abs(dx) < 270 && Math.abs(dz) < 180) return;
      if (Math.hypot(dx - 275, dz + 75) < 120 || Math.hypot(dx - 335, dz + 15) < 120) return;
      if (Math.hypot(dx + 310, dz - 125) < 120) return;
      const height = 32 + ((col * 7 + row * 11) % 8) * 13;
      cityCentreTowers.push({
        x: sqX + dx,
        z: sqZ + dz,
        width: 48 + ((col + row) % 3) * 12,
        depth: 42 + ((col * 2 + row) % 4) * 8,
        height,
      });
    });
  });
  buildInstancedBuildings(
    group,
    cityCentreTowers,
    ['#718ba0', '#8ca4b4', '#b6c1c7', '#4b6578', '#aeb8bf'],
    disposables
  );

  // Hazel McCallion LRT runs in the Hurontario median between the QEW and 401.
  const lrtRoute: Array<[number, number, number]> = [
    [-21120, 1.05, 7400],
    [-21140, 1.05, 6650],
    [-21120, 1.05, sqZ],
    [-21120, 1.05, 4300],
    [-21170, 1.05, 2500],
    [-21200, 1.05, 0],
  ];
  const offsetTrack = (offset: number) =>
    lrtRoute.map((p, i) => {
      const prev = lrtRoute[Math.max(0, i - 1)];
      const next = lrtRoute[Math.min(lrtRoute.length - 1, i + 1)];
      const dx = next[0] - prev[0];
      const dz = next[2] - prev[2];
      const len = Math.hypot(dx, dz) || 1;
      return [p[0] - (dz / len) * offset, p[1], p[2] + (dx / len) * offset] as [number, number, number];
    });
  const lrtBedMat = new THREE.MeshStandardMaterial({ color: '#555b60', roughness: 0.95 });
  const lrtRailMat = new THREE.MeshStandardMaterial({ color: '#aeb6bd', metalness: 0.82, roughness: 0.28 });
  const lrtBed = new THREE.Mesh(buildRibbonGeometry(lrtRoute, 3.0), lrtBedMat);
  group.add(lrtBed);
  disposables.push(lrtBed.geometry, lrtBedMat);
  for (const offset of [-0.95, 0.95]) {
    const railGeo = buildRibbonGeometry(offsetTrack(offset), 0.11, 0.13);
    group.add(new THREE.Mesh(railGeo, lrtRailMat));
    disposables.push(railGeo);
  }
  disposables.push(lrtRailMat);

  const lrtLength = lrtRoute.slice(1).reduce(
    (sum, point, idx) => sum + Math.hypot(point[0] - lrtRoute[idx][0], point[2] - lrtRoute[idx][2]),
    0
  );
  const sleeperGeo = new THREE.BoxGeometry(5.4, 0.22, 0.36);
  const sleeperMat = new THREE.MeshStandardMaterial({ color: '#3e4348', roughness: 0.95 });
  const sleeperCount = Math.ceil(lrtLength / 42);
  const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCount);
  const sleeperDummy = new THREE.Object3D();
  for (let i = 0; i < sleeperCount; i++) {
    const distance = (i / sleeperCount) * lrtLength;
    let remaining = distance;
    let segment = 0;
    while (segment < lrtRoute.length - 2) {
      const a = lrtRoute[segment];
      const b = lrtRoute[segment + 1];
      const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (remaining <= length) {
        const t = remaining / (length || 1);
        sleeperDummy.position.set(a[0] + (b[0] - a[0]) * t, 1.08, a[2] + (b[2] - a[2]) * t);
        sleeperDummy.rotation.y = Math.atan2(b[0] - a[0], b[2] - a[2]);
        break;
      }
      remaining -= length;
      segment++;
    }
    sleeperDummy.updateMatrix();
    sleepers.setMatrixAt(i, sleeperDummy.matrix);
  }
  sleepers.instanceMatrix.needsUpdate = true;
  group.add(sleepers);
  disposables.push(sleeperGeo, sleeperMat);

  const stationSigns: Array<{ z: number; label: string }> = [
    { z: 7280, label: 'QEW' },
    { z: 6620, label: 'DUNDAS' },
    { z: sqZ, label: 'SQUARE ONE' },
    { z: 4200, label: 'EGLINTON' },
    { z: 250, label: '401' },
  ];
  const makeLrtStationTexture = (label: string) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#006b54';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 52px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`HURONTARIO · ${label}`, 256, 64, 470);
    return new THREE.CanvasTexture(canvas);
  };
  stationSigns.forEach((station) => {
    const texture = makeLrtStationTexture(station.label);
    texture.colorSpace = THREE.SRGBColorSpace;
    const signMat = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(18, 4.5), signMat);
    sign.position.set(-21134, 6.5, station.z);
    sign.rotation.y = Math.PI * 0.5;
    group.add(sign);
    disposables.push(texture, signMat, sign.geometry);

    for (const side of [-1, 1]) {
      const platform = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.45, 58), concretePlaza);
      platform.position.set(-21120 + side * 2.35, 0.62, station.z);
      group.add(platform);
      disposables.push(platform.geometry);
    }
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.45, 8), roofWhite);
    canopy.position.set(-21120, 5.2, station.z);
    group.add(canopy);
    disposables.push(canopy.geometry);
  });

  const lrtTrains: THREE.Group[] = [];
  for (let trainIndex = 0; trainIndex < 2; trainIndex++) {
    const train = new THREE.Group();
    for (let carIndex = 0; carIndex < 2; carIndex++) {
      const car = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 3.2, 20),
        new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.32, metalness: 0.38 })
      );
      car.position.z = carIndex * 20 - 10;
      train.add(car);
      const windows = new THREE.Mesh(
        new THREE.BoxGeometry(2.88, 1.15, 17.2),
        new THREE.MeshStandardMaterial({ color: '#18364b', metalness: 0.5, roughness: 0.2 })
      );
      windows.position.set(0, 0.55, car.position.z);
      train.add(windows);
      disposables.push(car.geometry, car.material, windows.geometry, windows.material);
    }
    train.position.y = 2.2;
    group.add(train);
    lrtTrains.push(train);
  }

  // Subtle greenbelt roadside trees near the 3 outer hubs
  const treeGeo = new THREE.ConeGeometry(5.5, 14, 7);
  const treeMat = new THREE.MeshStandardMaterial({ color: '#1f5e36', roughness: 0.92 });
  const treePts: Array<[number, number]> = [];
  for (const [hx, hz, rad] of [
    [swX, swZ, 420],
    [apX, apZ + 160, 490],
    [sqX, sqZ, 520],
  ] as const) {
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      treePts.push([hx + Math.cos(a) * (rad + (i % 3) * 28), hz + Math.sin(a) * (rad * 0.72 + (i % 4) * 24)]);
    }
  }
  const treeMesh = new THREE.InstancedMesh(treeGeo, treeMat, treePts.length);
  const td = new THREE.Object3D();
  treePts.forEach(([tx, tz], idx) => {
    td.position.set(tx, 7.2, tz);
    td.scale.setScalar(0.85 + (idx % 4) * 0.14);
    td.rotation.set(0, idx * 0.7, 0);
    td.updateMatrix();
    treeMesh.setMatrixAt(idx, td.matrix);
  });
  treeMesh.instanceMatrix.needsUpdate = true;
  group.add(treeMesh);
  disposables.push(treeGeo, treeMat);

  const update = (elapsedSec: number) => {
    for (let i = 0; i < lrtTrains.length; i++) {
      let distance = (elapsedSec * 18 + i * lrtLength * 0.5) % lrtLength;
      if (i === 1) distance = lrtLength - distance;
      for (let segment = 0; segment < lrtRoute.length - 1; segment++) {
        const a = lrtRoute[segment];
        const b = lrtRoute[segment + 1];
        const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
        if (distance <= length || segment === lrtRoute.length - 2) {
          const t = Math.min(1, distance / (length || 1));
          const train = lrtTrains[i];
          train.position.set(a[0] + (b[0] - a[0]) * t, 2.2, a[2] + (b[2] - a[2]) * t);
          train.rotation.y = Math.atan2(b[0] - a[0], b[2] - a[2]) + (i === 1 ? Math.PI : 0);
          break;
        }
        distance -= length;
      }
    }

    // Animate widebody airliner gliding smoothly in a wide oval over Pearson Airport
    const a = elapsedSec * 0.09;
    const fx = apX - 180 + Math.cos(a) * 1050;
    const fz = apZ - 640 + Math.sin(a) * 580;
    const fy = 125 + Math.sin(a) * 48;
    const nextX = apX - 180 + Math.cos(a + 0.05) * 1050;
    const nextZ = apZ - 640 + Math.sin(a + 0.05) * 580;
    flyingPlane.position.set(fx, fy, fz);
    flyingPlane.rotation.y = Math.atan2(nextX - fx, nextZ - fz);
    flyingPlane.rotation.z = -0.18;
  };

  const dispose = () => {
    for (const d of disposables) d.dispose();
  };

  return { group, update, dispose };
}
