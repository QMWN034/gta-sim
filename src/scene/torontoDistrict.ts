import * as THREE from 'three';
import type { TimeOfDay } from '@/components/SimControlsHud';

export interface LandmarkFootprint {
  x: number;
  z: number;
  r: number;
  name: string;
}

/**
 * Shared exclusion zones so baked and procedural infill buildings never overlap
 * hero Toronto landmarks or stack on top of them.
 */
export const LANDMARK_FOOTPRINTS: LandmarkFootprint[] = [
  { x: -165, z: 98, r: 30, name: 'CN Tower' },
  { x: -245, z: 96, r: 58, name: 'Rogers Centre' },
  { x: 68, z: 108, r: 44, name: 'Scotiabank Arena' },
  { x: 165, z: -28, r: 28, name: 'Gooderham Flatiron' },
  { x: -225, z: -165, r: 34, name: 'ROM' },
  { x: -15, z: -195, r: 44, name: 'Nathan Phillips Square' },
  // Financial District Hero Towers
  { x: -38, z: -290, r: 26, name: 'First Canadian' },
  { x: 35, z: -305, r: 25, name: 'Scotia Plaza' },
  { x: -102, z: -265, r: 25, name: 'TD Centre' },
  { x: 105, z: -260, r: 24, name: 'Brookfield' },
  { x: 175, z: -315, r: 25, name: 'Commerce Court' },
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

export function buildTorontoDistrict(): TorontoDistrictRig {
  const group = new THREE.Group();
  const windowMaterials: THREE.MeshStandardMaterial[] = [];

  // Lake Ontario waterfront south of Queens Quay
  const waterTex = makeWaterTexture();
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#1b6088',
    map: waterTex,
    roughness: 0.16,
    metalness: 0.72,
  });
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(3400, 1400).rotateX(-Math.PI / 2), waterMat);
  waterMesh.position.set(0, -0.35, 910);
  group.add(waterMesh);

  // Harbourfront concrete promenade & seawall
  const seawall = new THREE.Mesh(
    new THREE.BoxGeometry(3200, 1.5, 14),
    new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85 })
  );
  seawall.position.set(0, 0.25, 224);
  group.add(seawall);

  // Timber Harbourfront piers with warm deck bollards
  const pierMat = new THREE.MeshStandardMaterial({ color: '#6d4c35', roughness: 0.88 });
  const bollardMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.65, roughness: 0.35 });
  const bollardGlow = new THREE.MeshBasicMaterial({ color: '#fde68a' });
  for (const px of [-280, -90, 120, 320]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(24, 0.9, 64), pierMat);
    pier.position.set(px, 0.35, 258);
    group.add(pier);
    for (const bx of [-10, 10]) {
      for (const bz of [238, 260, 282]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 1.4, 8), bollardMat);
        post.position.set(px + bx, 1.35, bz);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), bollardGlow);
        cap.position.set(px + bx, 2.05, bz);
        group.add(post, cap);
      }
    }
  }

  // CN Tower (with subtle pulsing-free glowing sky ring + tripod base)
  const cnGroup = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#d4dce6', roughness: 0.52, metalness: 0.14 });
  const basePlaza = new THREE.Mesh(
    new THREE.CylinderGeometry(24, 26, 1.2, 24),
    new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.86 })
  );
  basePlaza.position.y = 0.6;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 12.2, 215, 20), concreteMat);
  shaft.position.y = 107.5;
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
    new THREE.SphereGeometry(1.1, 10, 10),
    new THREE.MeshBasicMaterial({ color: '#ef4444' })
  );
  aviationBeacon.position.y = 331;
  cnGroup.add(basePlaza, shaft, mainPod, podGlass, ledRing, skyPod, spire, aviationBeacon);
  cnGroup.position.set(-165, 0, 98);
  group.add(cnGroup);

  // Rogers Centre dome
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

  // Scotiabank Arena
  const arena = new THREE.Mesh(
    new THREE.CylinderGeometry(34, 36, 24, 24),
    new THREE.MeshStandardMaterial({ color: '#3b4656', roughness: 0.48, metalness: 0.48 })
  );
  arena.position.set(68, 12, 108);
  const arenaBand = new THREE.Mesh(
    new THREE.CylinderGeometry(34.5, 34.5, 3.2, 24),
    new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#b91c1c', emissiveIntensity: 0.45 })
  );
  arenaBand.position.set(68, 20, 108);
  windowMaterials.push(arenaBand.material as THREE.MeshStandardMaterial);
  const arenaRoof = new THREE.Mesh(
    new THREE.CylinderGeometry(28, 34, 6, 24),
    new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.45, metalness: 0.4 })
  );
  arenaRoof.position.set(68, 26, 108);
  group.add(arena, arenaBand, arenaRoof);

  // Gooderham Flatiron Building (wedge prism)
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

  // ROM Lee-Chin Crystal shards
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

  // Nathan Phillips Square + illuminated TORONTO sign
  const plaza = new THREE.Mesh(
    new THREE.BoxGeometry(58, 0.35, 34),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.84 })
  );
  plaza.position.set(-15, 0.5, -195);
  const signTex = makeTorontoSignTexture();
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissive: '#ffffff',
    emissiveMap: signTex,
    emissiveIntensity: 0.7,
    roughness: 0.3,
  });
  const signBacking = new THREE.Mesh(new THREE.BoxGeometry(34, 5.4, 1.4), signMat);
  signBacking.position.set(-15, 3.2, -195);
  windowMaterials.push(signMat);
  group.add(plaza, signBacking);

  // Financial District Hero Towers (glass curtain walls with stepped crowns)
  const heroTowers = [
    { x: -38, z: -290, w: 32, h: 198, color: '#dce4ec', glow: '#bae6fd' },
    { x: 35, z: -305, w: 30, h: 184, color: '#7f2424', glow: '#fed7aa' },
    { x: -102, z: -265, w: 30, h: 170, color: '#111827', glow: '#fde68a' },
    { x: 105, z: -260, w: 28, h: 158, color: '#1e3a5f', glow: '#93c5fd' },
    { x: 175, z: -315, w: 30, h: 176, color: '#cbd5e1', glow: '#e0f2fe' },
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
    const crownTrim = new THREE.Mesh(
      new THREE.BoxGeometry(t.w * 0.76, 1.4, t.w * 0.72),
      new THREE.MeshStandardMaterial({ color: t.glow, emissive: t.glow, emissiveIntensity: 0.65 })
    );
    crownTrim.position.set(t.x, t.h + 8.5, t.z);
    windowMaterials.push(crownTrim.material as THREE.MeshStandardMaterial);
    group.add(podium, body, crown, crownTrim);
  });

  return {
    group,
    windowMaterials,
    waterMesh,
    update(timeOfDay, elapsed) {
      const targetGlow = timeOfDay === 'night' ? 0.92 : timeOfDay === 'sunset' ? 0.42 : 0.08;
      for (const m of windowMaterials) {
        m.emissiveIntensity += (targetGlow - m.emissiveIntensity) * 0.08;
      }
      waterTex.offset.x = (elapsed * 0.012) % 1;
      waterTex.offset.y = Math.sin(elapsed * 0.25) * 0.08;
      waterMat.color.set(timeOfDay === 'night' ? '#0b2540' : timeOfDay === 'sunset' ? '#365878' : '#1b6088');
    },
  };
}
