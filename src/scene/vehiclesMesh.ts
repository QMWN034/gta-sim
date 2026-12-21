import * as THREE from 'three';
import type { VehicleSpec } from '@/sim/vehicles';

export interface VehicleRig {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  frontSteerPivots: THREE.Group[];
  setSteer: (rad: number) => void;
  spinWheels: (distanceDelta: number) => void;
}

export function buildDetailedVehicle(spec: VehicleSpec, isTtc = false, colorOverride?: string): VehicleRig {
  if (isTtc) {
    return buildTtcStreetcar();
  }

  const root = new THREE.Group();
  const w = spec.width ?? 1.96;
  const h = spec.height ?? 1.42;
  const len = spec.length ?? 4.55;

  const paintMat = new THREE.MeshStandardMaterial({
    color: colorOverride ?? spec.accentColor ?? "#38bdf8",
    metalness: 0.65,
    roughness: 0.24,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#111827',
    metalness: 0.35,
    roughness: 0.55,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    metalness: 0.85,
    roughness: 0.12,
    transparent: true,
    opacity: 0.86,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    emissive: new THREE.Color('#fef9c3'),
    emissiveIntensity: 2.2,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: new THREE.Color('#dc2626'),
    emissiveIntensity: 2.0,
  });

  // Lower sculpted chassis + side skirts + front splitter
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.44, len), paintMat);
  lowerBody.position.y = 0.56;

  const hoodSlope = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, h * 0.14, len * 0.34), paintMat);
  hoodSlope.position.set(0, 0.78, len * 0.27);
  hoodSlope.rotation.x = 0.08;

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(w * 1.02, 0.26, 0.32), trimMat);
  frontBumper.position.set(0, 0.38, len * 0.49);

  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(w * 1.01, 0.26, 0.3), trimMat);
  rearDiffuser.position.set(0, 0.38, -len * 0.49);

  // Sloped glasshouse cabin
  const isSuv = spec.id === 'suv';
  const cabinLen = isSuv ? len * 0.64 : len * 0.48;
  const cabinZ = isSuv ? -len * 0.08 : -len * 0.05;
  const cabinH = isSuv ? h * 0.46 : h * 0.38;

  const cabinGlass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, cabinH, cabinLen), glassMat);
  cabinGlass.position.set(0, 0.76 + cabinH * 0.48, cabinZ);

  const roofPanel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.08, cabinLen * 0.86), paintMat);
  roofPanel.position.set(0, 0.76 + cabinH + 0.02, cabinZ - 0.04);

  // Side mirrors
  const mirrorL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.14), paintMat);
  mirrorL.position.set(-w * 0.54, 0.86, len * 0.14);
  const mirrorR = mirrorL.clone();
  mirrorR.position.x = w * 0.54;

  // Grille + LED headlights + taillight bar
  const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, 0.2, 0.08), trimMat);
  grille.position.set(0, 0.52, len * 0.502);

  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.08), headMat);
  hlL.position.set(-w * 0.34, 0.62, len * 0.501);
  const hlR = hlL.clone();
  hlR.position.x = w * 0.34;

  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.11, 0.08), tailMat);
  tailBar.position.set(0, 0.66, -len * 0.501);

  // Subtle lip spoiler on coupe
  if (!isSuv) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.06, 0.2), trimMat);
    wing.position.set(0, 0.84, -len * 0.46);
    root.add(wing);
  }

  root.add(lowerBody, hoodSlope, frontBumper, rearDiffuser, cabinGlass, roofPanel, mirrorL, mirrorR, grille, hlL, hlR, tailBar);

  // Detailed wheels with tires + alloy rims
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const tireMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.85, roughness: 0.2 });

  const wheelRadius = isSuv ? 0.42 : 0.36;
  const wheelW = 0.26;
  const frontZ = len * 0.31;
  const rearZ = -len * 0.31;
  const trackX = w * 0.48;

  for (const [wx, wz, isFront] of [
    [-trackX, frontZ, true],
    [trackX, frontZ, true],
    [-trackX, rearZ, false],
    [trackX, rearZ, false],
  ] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wheelRadius, wz);

    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelW, 20).rotateZ(Math.PI / 2),
      tireMat
    );
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius * 0.66, wheelRadius * 0.66, wheelW + 0.015, 14).rotateZ(Math.PI / 2),
      rimMat
    );
    wheelGroup.add(tire, rim);
    pivot.add(wheelGroup);
    root.add(pivot);

    wheels.push(wheelGroup);
    if (isFront) frontSteerPivots.push(pivot);
  }

  return {
    root,
    wheels,
    frontSteerPivots,
    setSteer(rad: number) {
      for (const p of frontSteerPivots) p.rotation.y = rad;
    },
    spinWheels(distanceDelta: number) {
      const dTheta = distanceDelta / Math.max(0.2, wheelRadius);
      for (const wh of wheels) wh.rotation.x += dTheta;
    },
  };
}

export function buildTtcStreetcar(): VehicleRig {
  const root = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35, metalness: 0.25 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.15,
    metalness: 0.7,
    transparent: true,
    opacity: 0.85,
  });
  const signMat = new THREE.MeshBasicMaterial({ color: '#fbbf24' });

  // 2 articulated modules + accordion bellows (14.5m total length)
  for (const zOff of [3.7, -3.7]) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.55, 2.75, 6.6), redMat);
    body.position.set(0, 1.75, zOff);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.55, 6.62), whiteMat);
    stripe.position.set(0, 1.35, zOff);

    const windows = new THREE.Mesh(new THREE.BoxGeometry(2.59, 1.05, 5.8), glassMat);
    windows.position.set(0, 2.25, zOff);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.24, 6.4), whiteMat);
    roof.position.set(0, 3.22, zOff);

    root.add(body, stripe, windows, roof);
  }

  // Accordion connector
  const bellows = new THREE.Mesh(new THREE.BoxGeometry(2.35, 2.55, 1.0), darkMat);
  bellows.position.set(0, 1.75, 0);
  root.add(bellows);

  // Route 504 KING destination sign + headlights
  const destSign = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.34, 0.12), signMat);
  destSign.position.set(0, 2.88, 7.02);
  const pantograph = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.65, 0.9), darkMat);
  pantograph.position.set(0, 3.62, 3.2);
  root.add(destSign, pantograph);

  return {
    root,
    wheels: [],
    frontSteerPivots: [],
    setSteer() {},
    spinWheels() {},
  };
}
