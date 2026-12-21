import * as THREE from 'three';
import { TIME_PRESETS, TimeOfDay } from '@/sim/vehicles';

export interface DistrictHandles {
  group: THREE.Group;
  waterMesh: THREE.Mesh;
  update: (timeOfDay: TimeOfDay, elapsed: number) => void;
}

export function buildTorontoDistrict(): DistrictHandles {
  const group = new THREE.Group();

  const waterMat = new THREE.MeshStandardMaterial({
    color: '#0c2d48',
    metalness: 0.72,
    roughness: 0.18,
  });
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(5200, 2200).rotateX(-Math.PI / 2), waterMat);
  waterMesh.position.set(0, -0.35, 1450);
  group.add(waterMesh);

  // CN Tower silhouette
  const cnGroup = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.75 });
  const podMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.5, roughness: 0.35 });
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 9.5, 155, 6), concreteMat);
  leg.position.y = 77.5;
  const lowerPod = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 7.5, 18, 16), podMat);
  lowerPod.position.y = 158;
  const skyPod = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 12.0, 14, 18), podMat);
  skyPod.position.y = 174;
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 2.4, 85, 10), concreteMat);
  spire.position.y = 224;
  cnGroup.add(leg, lowerPod, skyPod, spire);
  cnGroup.position.set(-140, 0, 160);
  group.add(cnGroup);

  return {
    group,
    waterMesh,
    update(timeOfDay, elapsed) {
      waterMesh.position.y = -0.35 + Math.sin(elapsed * 0.8) * 0.06;
      const preset = TIME_PRESETS[timeOfDay];
      waterMat.emissiveIntensity = preset.windowGlow * 0.08;
    },
  };
}
