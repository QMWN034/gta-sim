import * as THREE from 'three';
import type { TimeOfDay } from '@/components/SimControlsHud';

export interface TorontoDistrictRig {
  group: THREE.Group;
  windowMaterials: THREE.MeshStandardMaterial[];
  waterMesh: THREE.Mesh;
  update: (timeOfDay: TimeOfDay, elapsed: number) => void;
}

export function buildTorontoDistrict(): TorontoDistrictRig {
  const group = new THREE.Group();
  const windowMaterials: THREE.MeshStandardMaterial[] = [];

  // Lake Ontario waterfront south of Queens Quay (z > 195)
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#0c4a6e',
    roughness: 0.22,
    metalness: 0.65,
  });
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(2600, 900).rotateX(-Math.PI / 2), waterMat);
  waterMesh.position.set(0, -0.25, 645);
  group.add(waterMesh);

  // Harbourfront concrete seawall & wooden boardwalk pier
  const seawall = new THREE.Mesh(
    new THREE.BoxGeometry(2600, 1.4, 8),
    new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85 })
  );
  seawall.position.set(0, 0.2, 196);
  group.add(seawall);

  for (const px of [-210, -45, 130]) {
    const pier = new THREE.Mesh(
      new THREE.BoxGeometry(26, 0.9, 58),
      new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.9 })
    );
    pier.position.set(px, 0.35, 224);
    group.add(pier);
  }

  // Iconic Toronto CN Tower (Bremner & Front)
  const cnGroup = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.55, metalness: 0.15 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 11.5, 215, 18), concreteMat);
  shaft.position.y = 107.5;
  const mainPod = new THREE.Mesh(new THREE.CylinderGeometry(16.5, 11.5, 18, 24), concreteMat);
  mainPod.position.y = 205;
  const ledRing = new THREE.Mesh(
    new THREE.TorusGeometry(16.6, 0.85, 10, 32).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.4 })
  );
  ledRing.position.y = 205;
  windowMaterials.push(ledRing.material as THREE.MeshStandardMaterial);
  const skyPod = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 5.4, 14, 18), concreteMat);
  skyPod.position.y = 248;
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 2.4, 78, 12), concreteMat);
  spire.position.y = 292;
  cnGroup.add(shaft, mainPod, ledRing, skyPod, spire);
  cnGroup.position.set(-145, 0, 105);
  group.add(cnGroup);

  // Rogers Centre (SkyDome) white dome west of CN Tower
  const domeBase = new THREE.Mesh(
    new THREE.CylinderGeometry(44, 46, 18, 28),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.7 })
  );
  domeBase.position.set(-215, 9, 108);
  const domeRoof = new THREE.Mesh(
    new THREE.SphereGeometry(44, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.48),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.1 })
  );
  domeRoof.position.set(-215, 17, 108);
  group.add(domeBase, domeRoof);

  // Scotiabank Arena (Bay & Lake Shore)
  const arena = new THREE.Mesh(
    new THREE.CylinderGeometry(34, 36, 24, 24),
    new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5, metalness: 0.45 })
  );
  arena.position.set(58, 12, 112);
  const arenaRoof = new THREE.Mesh(
    new THREE.CylinderGeometry(28, 34, 6, 24),
    new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#991b1b', emissiveIntensity: 0.35 })
  );
  arenaRoof.position.set(58, 26, 112);
  group.add(arena, arenaRoof);

  // Financial District Hero Towers (First Canadian Place, Scotia Plaza, TD Centre)
  const heroTowers = [
    { x: -35, z: -65, w: 34, h: 195, color: '#e2e8f0', glow: '#bae6fd' },
    { x: 25, z: -72, w: 30, h: 182, color: '#7f1d1d', glow: '#fed7aa' },
    { x: -82, z: -38, w: 32, h: 168, color: '#0f172a', glow: '#fef08a' },
    { x: 75, z: -45, w: 28, h: 156, color: '#1e3a5f', glow: '#93c5fd' },
  ];

  heroTowers.forEach((t) => {
    const mat = new THREE.MeshStandardMaterial({
      color: t.color,
      emissive: new THREE.Color(t.glow),
      emissiveIntensity: 0.16,
      roughness: 0.25,
      metalness: 0.72,
    });
    windowMaterials.push(mat);
    const body = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.w * 0.9), mat);
    body.position.set(t.x, t.h * 0.5, t.z);
    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(t.w * 0.72, 7, t.w * 0.68),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.8, roughness: 0.25 })
    );
    crown.position.set(t.x, t.h + 3.5, t.z);
    group.add(body, crown);
  });

  return {
    group,
    windowMaterials,
    waterMesh,
    update(timeOfDay, elapsed) {
      const targetGlow =
        timeOfDay === 'night' ? 0.95 : timeOfDay === 'sunset' ? 0.45 : 0.1;
      for (const m of windowMaterials) {
        m.emissiveIntensity += (targetGlow - m.emissiveIntensity) * 0.08;
      }
      waterMesh.position.y = -0.25 + Math.sin(elapsed * 0.9) * 0.05;
    },
  };
}
