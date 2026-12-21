import * as THREE from 'three';
import { VehicleSpec } from '@/sim/vehicles';

export function buildDetailedVehicle(
  spec: Pick<VehicleSpec, 'bodyColor' | 'accentColor' | 'length' | 'width' | 'height'>,
  isPolice = false
) {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: spec.bodyColor,
    metalness: 0.55,
    roughness: 0.28,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    metalness: 0.2,
    roughness: 0.65,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    metalness: 0.85,
    roughness: 0.12,
  });
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#111113', roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.8, roughness: 0.25 });
  const headMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });
  const tailMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });

  const bodyGroup = new THREE.Group();

  // Lower chassis + sculpted cabin (avoids flat box look)
  const lower = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width, spec.height * 0.48, spec.length),
    bodyMat
  );
  lower.position.set(0, spec.height * 0.42, 0);
  lower.castShadow = true;

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.82, spec.height * 0.42, spec.length * 0.54),
    glassMat
  );
  cabin.position.set(0, spec.height * 0.8, -spec.length * 0.06);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.78, spec.height * 0.1, spec.length * 0.46),
    bodyMat
  );
  roof.position.set(0, spec.height * 1.02, -spec.length * 0.08);

  const bumperF = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.96, 0.22, 0.22), trimMat);
  bumperF.position.set(0, 0.34, spec.length * 0.5);
  const bumperR = bumperF.clone();
  bumperR.position.z = -spec.length * 0.5;

  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.1), headMat);
  hlL.position.set(-spec.width * 0.34, spec.height * 0.52, spec.length * 0.5 + 0.02);
  const hlR = hlL.clone();
  hlR.position.x = spec.width * 0.34;

  const tlBar = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.82, 0.14, 0.1), tailMat);
  tlBar.position.set(0, spec.height * 0.54, -spec.length * 0.5 - 0.02);

  bodyGroup.add(lower, cabin, roof, bumperF, bumperR, hlL, hlR, tlBar);

  if (isPolice) {
    const red = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.24), new THREE.MeshBasicMaterial({ color: '#ef4444' }));
    red.position.set(-0.28, spec.height * 1.12, 0);
    const blue = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.24), new THREE.MeshBasicMaterial({ color: '#3b82f6' }));
    blue.position.set(0.28, spec.height * 1.12, 0);
    bodyGroup.add(red, blue);
  }

  root.add(bodyGroup);

  const wheels: THREE.Object3D[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 16).rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.3, 10).rotateZ(Math.PI / 2);
  const wx = spec.width * 0.48;
  const wz = spec.length * 0.31;

  for (const [sx, sz] of [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ]) {
    const wg = new THREE.Group();
    wg.add(new THREE.Mesh(wheelGeo, wheelMat), new THREE.Mesh(rimGeo, rimMat));
    wg.position.set(sx * wx, 0.36, sz * wz);
    root.add(wg);
    wheels.push(wg);
  }

  return { root, bodyGroup, wheels, hlL, hlR, tlBar };
}
