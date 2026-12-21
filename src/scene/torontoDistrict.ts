import * as THREE from 'three';
import { TimeOfDay } from '@/sim/vehicles';

export interface DistrictHandles {
  group: THREE.Group;
  windowMaterials: THREE.MeshStandardMaterial[];
  waterMesh: THREE.Mesh;
  update: (timeOfDay: TimeOfDay, elapsed: number) => void;
}

function makeWindowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let y = 8; y < 248; y += 16) {
    for (let x = 8; x < 120; x += 16) {
      const lit = ((x * 31 + y * 17) % 11) > 6;
      ctx.fillStyle = lit ? '#fde68a' : '#1e293b';
      ctx.fillRect(x, y, 8, 10);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildTorontoDistrict(): DistrictHandles {
  const group = new THREE.Group();
  const windowTex = makeWindowTexture();
  const windowMaterials: THREE.MeshStandardMaterial[] = [];

  // Lake Ontario horizon plane south of Queens Quay / Gardiner
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#0c2d48',
    metalness: 0.72,
    roughness: 0.18,
  });
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(5200, 2200).rotateX(-Math.PI / 2), waterMat);
  waterMesh.position.set(0, -0.35, 1450);
  group.add(waterMesh);

  // CN Tower landmark near Bremner / Front corridor
  const cnGroup = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.75 });
  const podMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.5, roughness: 0.35 });
  const spireMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', emissive: '#f8fafc', emissiveIntensity: 0.25 });

  const legGeo = new THREE.CylinderGeometry(3.2, 9.5, 155, 6);
  const leg = new THREE.Mesh(legGeo, concreteMat);
  leg.position.y = 77.5;

  const lowerPod = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 7.5, 18, 16), podMat);
  lowerPod.position.y = 158;

  const skyPod = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 12.0, 14, 18), podMat);
  skyPod.position.y = 174;

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 2.4, 85, 10), spireMat);
  spire.position.y = 224;

  cnGroup.add(leg, lowerPod, skyPod, spire);
  cnGroup.position.set(-140, 0, 160);
  group.add(cnGroup);

  // Tiered podium + tower blocks for Financial District / South Core variety
  const palettes = [
    { podium: '#334155', tower: '#1e3a5f', emissive: '#fbbf24' },
    { podium: '#44403c', tower: '#57534e', emissive: '#fde68a' },
    { podium: '#1e293b', tower: '#0f766e', emissive: '#bae6fd' },
    { podium: '#27272a', tower: '#3f3f46', emissive: '#fed7aa' },
  ];

  const anchors: [number, number, number, number][] = [
    [-260, -140, 95, 34],
    [-120, -210, 145, 40],
    [40, -180, 175, 44],
    [190, -150, 125, 38],
    [-310, 40, 72, 30],
    [250, 20, 110, 36],
    [-40, -340, 195, 46],
    [135, -310, 155, 38],
  ];

  anchors.forEach(([x, z, h, w], idx) => {
    const pal = palettes[idx % palettes.length];
    const winMat = new THREE.MeshStandardMaterial({
      color: pal.tower,
      map: windowTex,
      emissiveMap: windowTex,
      emissive: new THREE.Color(pal.emissive),
      emissiveIntensity: 0.15,
      metalness: 0.6,
      roughness: 0.25,
    });
    windowMaterials.push(winMat);

    const podium = new THREE.Mesh(
      new THREE.BoxGeometry(w * 1.35, 16, w * 1.25),
      new THREE.MeshStandardMaterial({ color: pal.podium, roughness: 0.8 })
    );
    podium.position.set(x, 8, z);

    const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.92), winMat);
    tower.position.set(x, 16 + h * 0.5, z);

    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.65, 5, w * 0.6),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.7, roughness: 0.3 })
    );
    crown.position.set(x, 16 + h + 2.5, z);

    group.add(podium, tower, crown);
  });

  // Street tree canopies along avenues
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#2d6a4f', roughness: 0.85 });
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 3.2, 6);
  const leafGeo = new THREE.DodecahedronGeometry(2.1, 0);

  for (let i = 0; i < 64; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const tx = -360 + (i % 32) * 24;
    const tz = side * 92 + ((i * 19) % 28) - 14;
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 1.6;
    const leaves = new THREE.Mesh(leafGeo, leafMat);
    leaves.position.y = 4.2;
    tree.add(trunk, leaves);
    tree.position.set(tx, 0, tz);
    group.add(tree);
  }

  return {
    group,
    windowMaterials,
    waterMesh,
    update(timeOfDay, elapsed) {
      const targetGlow =
        timeOfDay === 'night' ? 1.15 : timeOfDay === 'sunset' || timeOfDay === 'sunrise' ? 0.65 : 0.12;
      for (const m of windowMaterials) {
        m.emissiveIntensity += (targetGlow - m.emissiveIntensity) * 0.08;
      }
      waterMesh.position.y = -0.35 + Math.sin(elapsed * 0.8) * 0.06;
    },
  };
}
