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
  if (isTtc) return buildTtcStreetcar();

  const root = new THREE.Group();
  const w = spec.width ?? 1.96;
  const h = spec.height ?? 1.42;
  const len = spec.length ?? 4.58;

  const paintMat = new THREE.MeshStandardMaterial({
    color: colorOverride ?? spec.accentColor ?? '#2563eb',
    metalness: 0.68,
    roughness: 0.22,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.4, roughness: 0.55 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.9, roughness: 0.18 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    metalness: 0.85,
    roughness: 0.1,
    transparent: true,
    opacity: 0.86,
  });
  const headMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: '#fef9c3', emissiveIntensity: 2.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 2.0 });

  if (spec.id === 'suv') {
    // Forde F-150 style pickup truck: cab + open bed + roll bar
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.46, len * 0.46), paintMat);
    cab.position.set(0, 0.96, len * 0.14);
    const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, h * 0.26, len * 0.34), glassMat);
    cabGlass.position.set(0, 1.34, len * 0.14);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.34, len * 0.32), paintMat);
    hood.position.set(0, 0.92, len * 0.36);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.38, 0.12), trimMat);
    grille.position.set(0, 0.92, len * 0.52);
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.18, len * 0.42), trimMat);
    bedFloor.position.set(0, 0.86, -len * 0.28);
    const bedL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, len * 0.42), paintMat);
    bedL.position.set(-w * 0.46, 1.06, -len * 0.28);
    const bedR = bedL.clone();
    bedR.position.x = w * 0.46;
    const rollBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.12, 0.14), chromeMat);
    rollBar.position.set(0, 1.48, -len * 0.12);
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.08), headMat);
    hlL.position.set(-w * 0.36, 0.98, len * 0.525);
    const hlR = hlL.clone();
    hlR.position.x = w * 0.36;
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.14, 0.08), tailMat);
    tailBar.position.set(0, 1.08, -len * 0.495);
    root.add(cab, cabGlass, hood, grille, bedFloor, bedL, bedR, rollBar, hlL, hlR, tailBar);
  } else if (spec.id === 'van') {
    // Toyoda Van style family minivan
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.52, len), paintMat);
    body.position.set(0, 0.88, 0);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, h * 0.34, len * 0.78), glassMat);
    glass.position.set(0, 1.38, -0.05);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.1, len * 0.74), paintMat);
    roof.position.set(0, 1.72, -0.05);
    const doorLineL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.58, len * 0.38), trimMat);
    doorLineL.position.set(-w * 0.505, 0.88, -0.2);
    const doorLineR = doorLineL.clone();
    doorLineR.position.x = w * 0.505;
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.08), headMat);
    hlL.position.set(-w * 0.34, 0.82, len * 0.505);
    const hlR = hlL.clone();
    hlR.position.x = w * 0.34;
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.14, 0.08), tailMat);
    tailBar.position.set(0, 1.02, -len * 0.505);
    root.add(body, glass, roof, doorLineL, doorLineR, hlL, hlR, tailBar);
  } else if (spec.id === 'sedan') {
    // Telsa Y style EV crossover
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.44, len), paintMat);
    lower.position.set(0, 0.68, 0);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, h * 0.36, len * 0.64), glassMat);
    canopy.position.set(0, 1.08, -len * 0.06);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.08, len * 0.54), glassMat);
    roof.position.set(0, 1.38, -len * 0.08);
    const aeroNose = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.12, 0.14), trimMat);
    aeroNose.position.set(0, 0.66, len * 0.505);
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.08), headMat);
    hlL.position.set(-w * 0.33, 0.76, len * 0.505);
    const hlR = hlL.clone();
    hlR.position.x = w * 0.33;
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.1, 0.08), tailMat);
    tailBar.position.set(0, 0.88, -len * 0.505);
    root.add(lower, canopy, roof, aeroNose, hlL, hlR, tailBar);
  } else {
    // Bavaria M3 style sport coupe: twin kidney grilles + splitter + lip spoiler
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.44, len), paintMat);
    lower.position.set(0, 0.58, 0);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, h * 0.36, len * 0.48), glassMat);
    cabin.position.set(0, 0.98, -len * 0.05);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8, 0.08, len * 0.42), paintMat);
    roof.position.set(0, 1.24, -len * 0.06);
    const grilleL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.09), trimMat);
    grilleL.position.set(-0.17, 0.56, len * 0.505);
    const grilleR = grilleL.clone();
    grilleR.position.x = 0.17;
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(w * 1.03, 0.08, 0.34), trimMat);
    splitter.position.set(0, 0.28, len * 0.49);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.07, 0.2), trimMat);
    wing.position.set(0, 0.88, -len * 0.46);
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.08), headMat);
    hlL.position.set(-w * 0.36, 0.64, len * 0.505);
    const hlR = hlL.clone();
    hlR.position.x = w * 0.36;
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.11, 0.08), tailMat);
    tailBar.position.set(0, 0.68, -len * 0.505);
    root.add(lower, cabin, roof, grilleL, grilleR, splitter, wing, hlL, hlR, tailBar);
  }

  // 4 Wheels
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const tireMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.85, roughness: 0.2 });

  const wheelRadius = spec.id === 'suv' ? 0.52 : spec.id === 'van' ? 0.43 : 0.37;
  const wheelW = spec.id === 'suv' ? 0.34 : 0.26;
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
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelW, 18).rotateZ(Math.PI / 2), tireMat);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.64, wheelRadius * 0.64, wheelW + 0.02, 12).rotateZ(Math.PI / 2), rimMat);
    wg.add(tire, rim);
    pivot.add(wg);
    root.add(pivot);
    wheels.push(wg);
    if (isFront) frontSteerPivots.push(pivot);
  }

  return {
    root,
    wheels,
    frontSteerPivots,
    setSteer(rad: number) { for (const p of frontSteerPivots) p.rotation.y = rad; },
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
  const glassMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15, metalness: 0.7, transparent: true, opacity: 0.85 });
  const signMat = new THREE.MeshBasicMaterial({ color: '#fbbf24' });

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
  const bellows = new THREE.Mesh(new THREE.BoxGeometry(2.35, 2.55, 1.0), darkMat);
  bellows.position.set(0, 1.75, 0);
  const destSign = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.34, 0.12), signMat);
  destSign.position.set(0, 2.88, 7.02);
  root.add(bellows, destSign);
  return { root, wheels: [], frontSteerPivots: [], setSteer() {}, spinWheels() {} };
}
