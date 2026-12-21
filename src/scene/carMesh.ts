import * as THREE from 'three';

export interface CarRig {
  root: THREE.Group;
  wheels: THREE.Object3D[];
}

export function createCarMesh(
  spec: { length: number; width: number; height: number; body: string; trim: string },
  opts?: { isStreetcar?: boolean; isPolice?: boolean }
): CarRig {
  const root = new THREE.Group();
  const wheels: THREE.Object3D[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: spec.body,
    metalness: opts?.isStreetcar ? 0.2 : 0.55,
    roughness: opts?.isStreetcar ? 0.55 : 0.28,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: spec.trim, roughness: 0.7 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    metalness: 0.85,
    roughness: 0.14,
  });

  if (opts?.isStreetcar) {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.7, 13.5), bodyMat);
    hull.position.y = 1.65;
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.55, 13.6), trimMat);
    band.position.y = 1.95;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.25, 11.5), trimMat);
    roof.position.y = 3.12;
    root.add(hull, band, roof);
    return { root, wheels };
  }

  const lower = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width, spec.height * 0.45, spec.length),
    bodyMat
  );
  lower.position.y = 0.36 + spec.height * 0.22;

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.8, spec.height * 0.42, spec.length * 0.52),
    glassMat
  );
  cabin.position.set(0, 0.36 + spec.height * 0.62, -spec.length * 0.06);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.74, 0.1, spec.length * 0.44),
    bodyMat
  );
  roof.position.set(0, 0.36 + spec.height * 0.85, -spec.length * 0.08);

  const bumperF = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.94, 0.2, 0.2), trimMat);
  bumperF.position.set(0, 0.36, spec.length * 0.5);
  const bumperR = bumperF.clone();
  bumperR.position.z = -spec.length * 0.5;

  const hlMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), hlMat);
  hlL.position.set(-spec.width * 0.33, 0.52, spec.length * 0.5 + 0.02);
  const hlR = hlL.clone();
  hlR.position.x = spec.width * 0.33;

  const tl = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.78, 0.14, 0.08),
    new THREE.MeshBasicMaterial({ color: '#ef4444' })
  );
  tl.position.set(0, 0.54, -spec.length * 0.5 - 0.02);

  root.add(lower, cabin, roof, bumperF, bumperR, hlL, hlR, tl);

  if (opts?.isPolice) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 0.22), new THREE.MeshBasicMaterial({ color: '#ef4444' }));
    r.position.set(-0.24, 0.36 + spec.height * 0.96, 0);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 0.22), new THREE.MeshBasicMaterial({ color: '#3b82f6' }));
    b.position.set(0.24, 0.36 + spec.height * 0.96, 0);
    root.add(r, b);
  }

  const wGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14).rotateZ(Math.PI / 2);
  const wMat = new THREE.MeshStandardMaterial({ color: '#111113', roughness: 0.85 });
  for (const [sx, sz] of [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ]) {
    const w = new THREE.Mesh(wGeo, wMat);
    w.position.set(sx * spec.width * 0.47, 0.36, sz * spec.length * 0.3);
    root.add(w);
    wheels.push(w);
  }

  return { root, wheels };
}
