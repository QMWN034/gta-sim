import * as THREE from 'three';
import type { TimeOfDay } from '@/components/SimControlsHud';

export interface LandmarkFootprint {
  x: number;
  z: number;
  r: number;
  name: string;
}

/**
 * Real downtown Toronto Lake Ontario shoreline Z coordinate for any X,
 * placed just south of Queens Quay West (curves slightly SW).
 */
export function lakeOntarioShoreZ(x: number): number {
  if (x >= -1500) return 478 - x * 0.24;
  // Southwest curve past Humber Bay, Sherway Gardens, and Port Credit / Square One
  return 838 + (-1500 - x) * 0.34;
}

/**
 * Shared exclusion zones so baked and procedural infill buildings never overlap
 * real downtown Toronto landmarks or stack on top of them.
 */
export const LANDMARK_FOOTPRINTS: LandmarkFootprint[] = [
  { x: -165, z: 98, r: 30, name: 'CN Tower' },
  { x: -116, z: 102, r: 22, name: "Ripley's Aquarium" },
  { x: -245, z: 96, r: 58, name: 'Rogers Centre' },
  { x: 68, z: 112, r: 42, name: 'Scotiabank Arena' },
  { x: 18, z: 118, r: 24, name: 'Maple Leaf Square' },
  { x: 100, z: 62, r: 62, name: 'Union Station' },
  { x: 182, z: 88, r: 24, name: 'CIBC Square' },
  { x: 248, z: 58, r: 22, name: 'L Tower' },
  { x: 165, z: -28, r: 28, name: 'Gooderham Flatiron' },
  { x: -225, z: -165, r: 34, name: 'ROM' },
  { x: -15, z: -195, r: 46, name: 'Nathan Phillips Square' },
  { x: -15, z: -232, r: 34, name: 'Toronto City Hall' },
  // Financial District Hero Towers
  { x: -38, z: -290, r: 28, name: 'First Canadian Place' },
  { x: 35, z: -305, r: 26, name: 'Scotia Plaza' },
  { x: -102, z: -265, r: 34, name: 'TD Centre' },
  { x: 105, z: -260, r: 26, name: 'Brookfield Place' },
  { x: 175, z: -315, r: 26, name: 'Commerce Court' },
  { x: 74, z: -158, r: 26, name: 'Royal Bank Plaza' },
];

export interface TorontoDistrictRig {
  group: THREE.Group;
  windowMaterials: THREE.MeshStandardMaterial[];
  waterMesh: THREE.Mesh;
  update: (timeOfDay: TimeOfDay, elapsed: number) => void;
}

function makeWaterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f3d5e';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 160; i++) {
    const x = (i * 47) % 256;
    const y = (i * 89) % 256;
    const w = 18 + (i % 24);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(148, 210, 245, 0.14)' : 'rgba(6, 28, 46, 0.25)';
    ctx.fillRect(x, y, w, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTorontoSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 96);
  ctx.font = 'bold 66px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const letters = ['T', 'O', 'R', 'O', 'N', 'T', 'O'];
  const colors = ['#f8fafc', '#38bdf8', '#fb7185', '#facc15', '#4ade80', '#f8fafc', '#fb923c'];
  letters.forEach((ch, idx) => {
    ctx.fillStyle = colors[idx];
    ctx.fillText(ch, 58 + idx * 66, 51);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCrownSignTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = fg;
  ctx.font = 'bold 42px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDiagridGlassTexture(baseHex: string, lineHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = lineHex;
  ctx.lineWidth = 4;
  for (let i = -256; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.moveTo(i + 256, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildTorontoDistrict(): TorontoDistrictRig {
  const group = new THREE.Group();
  const windowMaterials: THREE.MeshStandardMaterial[] = [];

  // ── Lake Ontario waterfront strictly south of Queens Quay (real angled shoreline!) ──
  const waterTex = makeWaterTexture();
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#17679a',
    map: waterTex,
    roughness: 0.14,
    metalness: 0.78,
  });
  // Huge shimmering Lake Ontario surface extending past the horizon fog fade-off
  const shoreAngle = Math.atan2(-0.24, 1);
  const lakeGroup = new THREE.Group();
  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4200, 1900).rotateX(-Math.PI / 2),
    waterMat
  );
  waterMesh.position.set(0, 0.22, 950);
  lakeGroup.add(waterMesh);

  // Harbourfront concrete promenade & seawall angled cleanly along Queens Quay South
  const seawall = new THREE.Mesh(
    new THREE.BoxGeometry(3600, 1.5, 18),
    new THREE.MeshStandardMaterial({ color: '#8492a6', roughness: 0.84 })
  );
  seawall.position.set(0, 0.45, 0);
  lakeGroup.add(seawall);

  // Boardwalk railing along the water's edge
  const railBar = new THREE.Mesh(
    new THREE.BoxGeometry(3600, 0.14, 0.22),
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.7, roughness: 0.3 })
  );
  railBar.position.set(0, 1.65, 8.6);
  lakeGroup.add(railBar);

  // Timber Harbourfront piers extending STRICTLY south INTO Lake Ontario (z > 9 local!)
  const pierMat = new THREE.MeshStandardMaterial({ color: '#6d4c35', roughness: 0.88 });
  const bollardMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.65, roughness: 0.35 });
  const bollardGlow = new THREE.MeshBasicMaterial({ color: '#fde68a' });
  for (const px of [-520, -260, -20, 220, 480, 740]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(22, 0.85, 76), pierMat);
    pier.position.set(px, 0.55, 46);
    lakeGroup.add(pier);
    for (const bx of [-9.5, 9.5]) {
      for (const bz of [24, 48, 72]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 1.35, 8), bollardMat);
        post.position.set(px + bx, 1.55, bz);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), bollardGlow);
        cap.position.set(px + bx, 2.25, bz);
        lakeGroup.add(post, cap);
      }
    }
  }

  // Toronto Islands lush tree-lined silhouette across the harbour bay
  const islandLand = new THREE.Mesh(
    new THREE.BoxGeometry(2600, 4.5, 220),
    new THREE.MeshStandardMaterial({ color: '#2d5a3b', roughness: 0.94 })
  );
  islandLand.position.set(40, 1.4, 720);
  const islandTreesMat = new THREE.MeshStandardMaterial({ color: '#1f4d32', roughness: 0.92 });
  for (let ix = -1100; ix <= 1100; ix += 85) {
    const grove = new THREE.Mesh(new THREE.DodecahedronGeometry(16 + (Math.abs(ix) % 9), 1), islandTreesMat);
    grove.position.set(ix, 10, 660 + Math.sin(ix * 0.01) * 24);
    grove.scale.set(1.8, 0.65, 1.2);
    lakeGroup.add(grove);
  }
  lakeGroup.add(islandLand);

  // Sailboats & Toronto Island Ferry gently bobbing on Lake Ontario
  const boats: Array<{ mesh: THREE.Group; baseX: number; baseZ: number; speed: number; phase: number }> = [];
  const hullWhite = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 });
  const sailMat = new THREE.MeshStandardMaterial({ color: '#fef9c3', roughness: 0.65, side: THREE.DoubleSide });
  const ferryBlue = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.42 });

  for (let i = 0; i < 8; i++) {
    const bg = new THREE.Group();
    const isFerry = i === 0;
    if (isFerry) {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(36, 3.2, 11), ferryBlue);
      hull.position.y = 1.6;
      const deck1 = new THREE.Mesh(new THREE.BoxGeometry(28, 3.2, 9.5), hullWhite);
      deck1.position.y = 4.5;
      const deck2 = new THREE.Mesh(new THREE.BoxGeometry(18, 2.8, 8.2), hullWhite);
      deck2.position.y = 7.2;
      bg.add(hull, deck1, deck2);
    } else {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(12, 1.6, 4.2), hullWhite);
      hull.position.y = 0.8;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 14, 6), hullWhite);
      mast.position.set(0, 7.6, 0);
      const sail = new THREE.Mesh(new THREE.ConeGeometry(4.6, 11, 3), sailMat);
      sail.position.set(-1.6, 7.6, 0);
      sail.scale.set(0.12, 1, 1);
      bg.add(hull, mast, sail);
    }
    const bx = -720 + i * 210;
    const bz = 140 + (i % 3) * 115;
    bg.position.set(bx, 0.28, bz);
    bg.rotation.y = i % 2 === 0 ? 0.1 : Math.PI - 0.1;
    lakeGroup.add(bg);
    boats.push({ mesh: bg, baseX: bx, baseZ: bz, speed: isFerry ? 7.5 : 3.2 + (i % 3) * 1.4, phase: i * 1.1 });
  }

  lakeGroup.position.set(0, 0, 478);
  lakeGroup.rotation.y = -shoreAngle;
  group.add(lakeGroup);

  // ── Elevated GO Transit Lakeshore Rail Corridor (clean overpass clearance at y=6.2m!) ──
  const railDeckY = 6.2;
  const viaductMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.86 });
  const ballastMat = new THREE.MeshStandardMaterial({ color: '#3b3733', roughness: 0.95 });
  const steelRailMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.88, roughness: 0.24 });

  const viaduct = new THREE.Mesh(new THREE.BoxGeometry(1920, 1.1, 15.5), viaductMat);
  viaduct.position.set(0, railDeckY - 0.55, 78);
  const ballast = new THREE.Mesh(new THREE.BoxGeometry(1920, 0.22, 13.0), ballastMat);
  ballast.position.set(0, railDeckY + 0.11, 78);
  group.add(viaduct, ballast);

  // Twin track pairs (Eastbound track z=81.5, Westbound track z=74.5)
  for (const trackZ of [74.5, 81.5]) {
    for (const off of [-0.72, 0.72]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1920, 0.12, 0.14), steelRailMat);
      rail.position.set(0, railDeckY + 0.28, trackZ + off);
      group.add(rail);
    }
  }
  // Wide-span concrete support piers (spaced 88m apart to clear major avenues)
  for (let x = -880; x <= 880; x += 88) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.0, railDeckY - 0.6, 10.2), viaductMat);
    pier.position.set(x, (railDeckY - 0.6) * 0.5, 78);
    group.add(pier);
  }

  // ── Union Station (Neoclassical Limestone Facade + Glass Train Shed!) ──
  const unionLimestone = new THREE.MeshStandardMaterial({ color: '#d6d0c4', roughness: 0.78 });
  const shedGlass = new THREE.MeshStandardMaterial({
    color: '#bae6fd',
    transparent: true,
    opacity: 0.36,
    metalness: 0.7,
    roughness: 0.15,
  });
  const unionFacade = new THREE.Mesh(new THREE.BoxGeometry(118, 17, 20), unionLimestone);
  unionFacade.position.set(100, 8.5, 58);
  const unionRoof = new THREE.Mesh(new THREE.BoxGeometry(122, 2.2, 22), viaductMat);
  unionRoof.position.set(100, 17.5, 58);
  for (let cx = 50; cx <= 150; cx += 10) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.05, 13, 10), unionLimestone);
    col.position.set(cx, 7.2, 47.4);
    group.add(col);
  }
  // Iconic arched glass train shed spanning over GO Tracks!
  const trainShed = new THREE.Mesh(new THREE.BoxGeometry(124, 10.5, 22), shedGlass);
  trainShed.position.set(100, railDeckY + 5.2, 78);
  const shedSign = new THREE.Mesh(
    new THREE.BoxGeometry(28, 3.2, 0.5),
    new THREE.MeshBasicMaterial({ map: makeCrownSignTexture('UNION STATION', '#0f172a', '#84cc16') })
  );
  shedSign.position.set(100, 15.2, 47.5);
  group.add(unionFacade, unionRoof, trainShed, shedSign);

  // ── CN Tower (tripod buttresses, shaft, main pod, sky pod, LED ring, spire) ──
  const cnGroup = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#d4dce6', roughness: 0.52, metalness: 0.14 });
  const basePlaza = new THREE.Mesh(
    new THREE.CylinderGeometry(24, 26, 1.2, 24),
    new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.86 })
  );
  basePlaza.position.y = 0.6;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 12.2, 215, 20), concreteMat);
  shaft.position.y = 107.5;
  for (let k = 0; k < 3; k++) {
    const ang = (k / 3) * Math.PI * 2;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(3.2, 95, 14), concreteMat);
    fin.position.set(Math.sin(ang) * 10, 44, Math.cos(ang) * 10);
    fin.rotation.y = ang;
    cnGroup.add(fin);
  }
  const mainPod = new THREE.Mesh(new THREE.CylinderGeometry(16.8, 12.0, 18, 24), concreteMat);
  mainPod.position.y = 205;
  const podGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(17.0, 16.5, 5.5, 24),
    new THREE.MeshStandardMaterial({
      color: '#0f172a',
      emissive: '#93c5fd',
      emissiveIntensity: 0.55,
      roughness: 0.18,
      metalness: 0.8,
    })
  );
  podGlass.position.y = 207;
  windowMaterials.push(podGlass.material as THREE.MeshStandardMaterial);
  const ledRing = new THREE.Mesh(
    new THREE.TorusGeometry(16.8, 0.9, 10, 32).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#e0f2fe', emissive: '#38bdf8', emissiveIntensity: 1.1 })
  );
  ledRing.position.y = 200;
  windowMaterials.push(ledRing.material as THREE.MeshStandardMaterial);
  const skyPod = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 5.4, 14, 18), concreteMat);
  skyPod.position.y = 248;
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 2.4, 78, 12), concreteMat);
  spire.position.y = 292;
  const aviationBeacon = new THREE.Mesh(
    new THREE.SphereGeometry(1.2, 10, 10),
    new THREE.MeshBasicMaterial({ color: '#ef4444' })
  );
  aviationBeacon.position.y = 331;
  cnGroup.add(basePlaza, shaft, mainPod, podGlass, ledRing, skyPod, spire, aviationBeacon);
  cnGroup.position.set(-165, 0, 98);
  group.add(cnGroup);

  // ── Ripley's Aquarium of Canada (beside CN Tower) ──
  const aquaMat = new THREE.MeshStandardMaterial({
    color: '#0284c7',
    emissive: '#0369a1',
    emissiveIntensity: 0.35,
    metalness: 0.65,
    roughness: 0.18,
  });
  windowMaterials.push(aquaMat);
  const aqua = new THREE.Mesh(new THREE.BoxGeometry(34, 12, 22), aquaMat);
  aqua.position.set(-116, 6, 102);
  const aquaRoof = new THREE.Mesh(
    new THREE.CylinderGeometry(11, 11, 34, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.45, metalness: 0.55 })
  );
  aquaRoof.position.set(-116, 12, 102);
  group.add(aqua, aquaRoof);

  // ── Rogers Centre retractable dome ──
  const domeBase = new THREE.Mesh(
    new THREE.CylinderGeometry(44, 46, 18, 28),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.68 })
  );
  domeBase.position.set(-245, 9, 96);
  const domeRoof = new THREE.Mesh(
    new THREE.SphereGeometry(44, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.48),
    new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.36, metalness: 0.12 })
  );
  domeRoof.position.set(-245, 17, 96);
  const domeRib = new THREE.Mesh(
    new THREE.TorusGeometry(44.2, 0.85, 8, 32).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5, metalness: 0.5 })
  );
  domeRib.position.set(-245, 17.6, 96);
  group.add(domeBase, domeRoof, domeRib);

  // ── Scotiabank Arena & Maple Leaf Square Twin Towers ──
  const arena = new THREE.Mesh(
    new THREE.CylinderGeometry(34, 36, 24, 24),
    new THREE.MeshStandardMaterial({ color: '#3b4656', roughness: 0.48, metalness: 0.48 })
  );
  arena.position.set(68, 12, 112);
  const arenaBand = new THREE.Mesh(
    new THREE.CylinderGeometry(34.5, 34.5, 3.2, 24),
    new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#b91c1c', emissiveIntensity: 0.55 })
  );
  arenaBand.position.set(68, 20, 112);
  windowMaterials.push(arenaBand.material as THREE.MeshStandardMaterial);
  const arenaRoof = new THREE.Mesh(
    new THREE.CylinderGeometry(28, 34, 6, 24),
    new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.45, metalness: 0.4 })
  );
  arenaRoof.position.set(68, 26, 112);
  group.add(arena, arenaBand, arenaRoof);

  // Maple Leaf Square twin red-accent residential towers
  for (const [tx, th] of [
    [10, 138],
    [28, 122],
  ] as const) {
    const mlMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.72, roughness: 0.24 });
    const t = new THREE.Mesh(new THREE.BoxGeometry(15, th, 15), mlMat);
    t.position.set(tx, th * 0.5, 118);
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(15.4, 3, 15.4),
      new THREE.MeshBasicMaterial({ color: '#dc2626' })
    );
    band.position.set(tx, th - 6, 118);
    group.add(t, band);
  }

  // ── CIBC Square (iconic diamond-diagrid glass tower at Bay & Lake Shore!) ──
  const diagridMat = new THREE.MeshStandardMaterial({
    map: makeDiagridGlassTexture('#1e3a5f', '#7dd3fc'),
    metalness: 0.8,
    roughness: 0.18,
    emissive: '#38bdf8',
    emissiveIntensity: 0.22,
  });
  windowMaterials.push(diagridMat);
  const cibc = new THREE.Mesh(new THREE.BoxGeometry(30, 168, 26), diagridMat);
  cibc.position.set(182, 84, 88);
  const cibcCrown = new THREE.Mesh(
    new THREE.BoxGeometry(30.4, 2.2, 26.4),
    new THREE.MeshBasicMaterial({ color: '#e0f2fe' })
  );
  cibcCrown.position.set(182, 168, 88);
  group.add(cibc, cibcCrown);

  // ── L Tower (dramatic curving sail tower at Yonge & Front!) ──
  const lTowerMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.75, roughness: 0.22 });
  for (let tier = 0; tier < 6; tier++) {
    const tH = 26;
    const tW = 24 - tier * 2.2;
    const block = new THREE.Mesh(new THREE.BoxGeometry(tW, tH, 20), lTowerMat);
    block.position.set(248 + tier * 1.4, tier * tH + tH * 0.5, 58);
    group.add(block);
  }

  // ── Royal Bank Plaza (iconic shimmering GOLD angled twin towers!) ──
  const goldGlass = new THREE.MeshStandardMaterial({
    color: '#d4a017',
    emissive: '#b45309',
    emissiveIntensity: 0.28,
    metalness: 0.92,
    roughness: 0.14,
  });
  windowMaterials.push(goldGlass);
  const rbp1 = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 138, 3), goldGlass);
  rbp1.position.set(66, 69, -158);
  const rbp2 = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 108, 3), goldGlass);
  rbp2.position.set(84, 54, -152);
  rbp2.rotation.y = Math.PI;
  group.add(rbp1, rbp2);

  // ── Gooderham Flatiron Building (red-brick wedge) ──
  const flatironShape = new THREE.Shape();
  flatironShape.moveTo(0, 0);
  flatironShape.lineTo(24, 6);
  flatironShape.lineTo(8, 28);
  flatironShape.closePath();
  const flatironGeo = new THREE.ExtrudeGeometry(flatironShape, { depth: 34, bevelEnabled: false });
  flatironGeo.rotateX(-Math.PI / 2);
  const flatiron = new THREE.Mesh(
    flatironGeo,
    new THREE.MeshStandardMaterial({ color: '#8b3a2b', roughness: 0.78 })
  );
  flatiron.position.set(165, 0.5, -28);
  group.add(flatiron);

  // ── ROM Lee-Chin Crystal shards ──
  const crystalMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.16,
    metalness: 0.82,
  });
  for (const [ox, oz, rotZ, h] of [
    [-228, -165, 0.25, 28],
    [-215, -158, -0.32, 34],
    [-222, -173, 0.12, 24],
  ] as const) {
    const shard = new THREE.Mesh(new THREE.ConeGeometry(8.5, h, 4), crystalMat);
    shard.position.set(ox, h * 0.45, oz);
    shard.rotation.z = rotZ;
    group.add(shard);
  }

  // ── Nathan Phillips Square + TORONTO Sign + Twin Curved Toronto City Hall Towers ──
  const plaza = new THREE.Mesh(
    new THREE.BoxGeometry(62, 0.35, 36),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.84 })
  );
  plaza.position.set(-15, 0.5, -195);
  const signTex = makeTorontoSignTexture();
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissive: '#ffffff',
    emissiveMap: signTex,
    emissiveIntensity: 0.72,
    roughness: 0.3,
  });
  const signBacking = new THREE.Mesh(new THREE.BoxGeometry(34, 5.4, 1.4), signMat);
  signBacking.position.set(-15, 3.2, -195);
  windowMaterials.push(signMat);

  // City Hall curved twin white shells + central council chamber dome
  const cityHallMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.52, metalness: 0.15 });
  const eastShell = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 56, 18, 1, false, 0, Math.PI), cityHallMat);
  eastShell.position.set(-4, 28, -234);
  eastShell.rotation.y = Math.PI * 0.5;
  const westShell = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 46, 18, 1, false, 0, Math.PI), cityHallMat);
  westShell.position.set(-28, 23, -234);
  westShell.rotation.y = -Math.PI * 0.5;
  const chamber = new THREE.Mesh(new THREE.CylinderGeometry(11, 8, 9, 20), cityHallMat);
  chamber.position.set(-15, 11, -232);
  group.add(plaza, signBacking, eastShell, westShell, chamber);

  // ── Financial District Hero Towers (First Canadian BMO, Scotia Plaza, TD Cluster, Brookfield, Commerce Court) ──
  const heroTowers = [
    { x: -38, z: -290, w: 32, h: 204, color: '#e2e8f0', glow: '#bae6fd', crownText: 'BMO', crownBg: '#0079c1' },
    { x: 35, z: -305, w: 30, h: 186, color: '#7f2424', glow: '#fed7aa', crownText: 'SCOTIA', crownBg: '#b91c1c' },
    { x: 105, z: -260, w: 28, h: 162, color: '#1e3a5f', glow: '#93c5fd' },
    { x: 175, z: -315, w: 30, h: 178, color: '#cbd5e1', glow: '#e0f2fe' },
  ];

  heroTowers.forEach((t) => {
    const mat = new THREE.MeshStandardMaterial({
      color: t.color,
      emissive: new THREE.Color(t.glow),
      emissiveIntensity: 0.16,
      roughness: 0.22,
      metalness: 0.74,
    });
    windowMaterials.push(mat);
    const podium = new THREE.Mesh(
      new THREE.BoxGeometry(t.w * 1.12, 16, t.w * 1.02),
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.72, metalness: 0.2 })
    );
    podium.position.set(t.x, 8, t.z);
    const body = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.w * 0.9), mat);
    body.position.set(t.x, t.h * 0.5, t.z);
    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(t.w * 0.74, 8, t.w * 0.7),
      new THREE.MeshStandardMaterial({ color: '#273244', metalness: 0.78, roughness: 0.24 })
    );
    crown.position.set(t.x, t.h + 4, t.z);
    group.add(podium, body, crown);

    if (t.crownText && t.crownBg) {
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(t.w * 0.62, 7.2, t.w * 0.93),
        new THREE.MeshBasicMaterial({ map: makeCrownSignTexture(t.crownText, t.crownBg, '#ffffff') })
      );
      sign.position.set(t.x, t.h - 10, t.z);
      group.add(sign);
    }
  });

  // Iconic TD Centre Black Mies van der Rohe Cluster (3 distinct black glass towers!)
  const tdMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    emissive: '#fde68a',
    emissiveIntensity: 0.2,
    metalness: 0.85,
    roughness: 0.16,
  });
  windowMaterials.push(tdMat);
  for (const [ox, oz, w, h] of [
    [-102, -265, 22, 174],
    [-124, -278, 18, 142],
    [-82, -280, 16, 128],
  ] as const) {
    const tdTower = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.78), tdMat);
    tdTower.position.set(ox, h * 0.5, oz);
    const tdLogo = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.5, 4.5, w * 0.82),
      new THREE.MeshBasicMaterial({ color: '#22c55e' })
    );
    tdLogo.position.set(ox, h - 8, oz);
    group.add(tdTower, tdLogo);
  }

  return {
    group,
    windowMaterials,
    waterMesh,
    update(timeOfDay, elapsed) {
      const targetGlow = timeOfDay === 'night' ? 0.92 : timeOfDay === 'sunset' ? 0.42 : 0.08;
      for (const m of windowMaterials) {
        m.emissiveIntensity += (targetGlow - m.emissiveIntensity) * 0.08;
      }
      waterTex.offset.x = (elapsed * 0.015) % 1;
      waterTex.offset.y = Math.sin(elapsed * 0.28) * 0.1;
      waterMat.color.set(
        timeOfDay === 'night' ? '#0b2c4d' : timeOfDay === 'sunset' ? '#2c6291' : '#1774b0'
      );
      for (const b of boats) {
        const dir = b.phase % 2 > 1 ? 1 : -1;
        b.mesh.position.x = ((b.baseX + elapsed * b.speed * dir + 1200) % 2400) - 1200;
        b.mesh.position.y = 0.28 + Math.sin(elapsed * 1.4 + b.phase) * 0.22;
        b.mesh.rotation.z = Math.sin(elapsed * 1.1 + b.phase) * 0.03;
      }
    },
  };
}
