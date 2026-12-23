import * as THREE from 'three';
import type { VehicleSpec } from '@/sim/vehicles';

export interface VehicleRig {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  frontSteerPivots: THREE.Group[];
  setSteer: (rad: number) => void;
  spinWheels: (distanceDelta: number) => void;
}

const _sharedTireMat = new THREE.MeshStandardMaterial({ color: '#14171d', roughness: 0.88 });
const _sharedRimMat = new THREE.MeshStandardMaterial({ color: '#d8e0eb', metalness: 0.86, roughness: 0.22 });
const _sharedTrimMat = new THREE.MeshStandardMaterial({ color: '#11161f', metalness: 0.35, roughness: 0.56 });
const _sharedChromeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.92, roughness: 0.16 });
const _sharedGlassMat = new THREE.MeshStandardMaterial({
  color: '#0e1726',
  metalness: 0.88,
  roughness: 0.08,
  transparent: true,
  opacity: 0.72,
});
const _sharedDashMat = new THREE.MeshStandardMaterial({ color: '#1b2029', roughness: 0.78 });
const _sharedHeadMat = new THREE.MeshStandardMaterial({
  color: '#f8fafc',
  emissive: '#fef9c3',
  emissiveIntensity: 2.3,
});
const _sharedTailMat = new THREE.MeshStandardMaterial({
  color: '#ef4444',
  emissive: '#dc2626',
  emissiveIntensity: 2.1,
});
const _sharedPlateMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.5 });
const _sharedPlateBlue = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.5 });
const _sharedRoofAmber = new THREE.MeshBasicMaterial({ color: '#fbbf24' });

function makeTextBannerTexture(text: string, bg: string, fg: string, w = 256, h = 64) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = fg;
  ctx.font = `bold ${Math.round(h * 0.58)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w * 0.5, h * 0.53);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Adds a visible Canadian LHD interior (dashboard + steering wheel on the LEFT side = +X when facing +Z!).
 */
function addLhdInterior(root: THREE.Group, w: number, dashY: number, cabinZ: number) {
  const dash = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.24, 0.42), _sharedDashMat);
  dash.position.set(0, dashY, cabinZ + 0.52);
  // Canadian Left-Hand-Drive: facing +Z, driver's LEFT side is +X!
  const wheelRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.025, 6, 14),
    _sharedTrimMat
  );
  wheelRim.position.set(w * 0.22, dashY + 0.16, cabinZ + 0.34);
  wheelRim.rotation.x = 0.32;
  const seatL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.44), _sharedDashMat);
  seatL.position.set(w * 0.22, dashY - 0.14, cabinZ - 0.1);
  const seatR = seatL.clone();
  seatR.position.x = -w * 0.22;
  root.add(dash, wheelRim, seatL, seatR);
}

function addWheelSet(
  root: THREE.Group,
  w: number,
  len: number,
  wheelRadius: number,
  wheelW: number,
  addArches = true
) {
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const frontZ = len * 0.315;
  const rearZ = -len * 0.315;
  const trackX = w * 0.485;

  for (const [wx, wz, isFront] of [
    [-trackX, frontZ, true],
    [trackX, frontZ, true],
    [-trackX, rearZ, false],
    [trackX, rearZ, false],
  ] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wheelRadius, wz);
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelW, 18).rotateZ(Math.PI / 2),
      _sharedTireMat
    );
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius * 0.64, wheelRadius * 0.64, wheelW + 0.025, 10).rotateZ(
        Math.PI / 2
      ),
      _sharedRimMat
    );
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(wheelW + 0.032, wheelRadius * 1.15, 0.07),
      _sharedTrimMat
    );
    wg.add(tire, rim, spoke);
    pivot.add(wg);
    root.add(pivot);
    wheels.push(wg);
    if (isFront) frontSteerPivots.push(pivot);

    if (addArches) {
      const arch = new THREE.Mesh(
        new THREE.BoxGeometry(wheelW + 0.1, wheelRadius * 0.38, wheelRadius * 2.1),
        _sharedTrimMat
      );
      arch.position.set(wx > 0 ? w * 0.46 : -w * 0.46, wheelRadius + wheelRadius * 0.72, wz);
      root.add(arch);
    }
  }
  return { wheels, frontSteerPivots };
}

function addPlatesAndMirrors(root: THREE.Group, w: number, len: number, mirrorY: number, mirrorZ: number) {
  const plateFront = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.04), _sharedPlateMat);
  plateFront.position.set(0, 0.46, len * 0.515);
  const plateRear = plateFront.clone();
  plateRear.position.set(0, 0.54, -len * 0.515);
  const plateBlueBar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.04, 0.046), _sharedPlateBlue);
  plateBlueBar.position.set(0, 0.59, -len * 0.515);

  const mirrorL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.16), _sharedTrimMat);
  mirrorL.position.set(w * 0.54, mirrorY, mirrorZ);
  const mirrorR = mirrorL.clone();
  mirrorR.position.x = -w * 0.54;
  root.add(plateFront, plateRear, plateBlueBar, mirrorL, mirrorR);
}

export function buildDetailedVehicle(
  spec: VehicleSpec,
  isTtc = false,
  colorOverride?: string
): VehicleRig {
  if (isTtc) return buildTtcStreetcar();

  const root = new THREE.Group();
  const w = spec.width ?? 1.94;
  const h = spec.height ?? 1.44;
  const len = spec.length ?? 4.62;
  const isTaxi = spec.bodyStyle === 'taxi';

  const paintMat = new THREE.MeshStandardMaterial({
    color: colorOverride ?? spec.accentColor ?? '#2563eb',
    metalness: isTaxi ? 0.4 : 0.72,
    roughness: isTaxi ? 0.34 : 0.2,
  });
  const secondMat = isTaxi
    ? new THREE.MeshStandardMaterial({ color: '#15803d', metalness: 0.38, roughness: 0.35 })
    : paintMat;

  const wheelRadius =
    spec.bodyStyle === 'pickup'
      ? 0.5
      : spec.bodyStyle === 'box_suv'
        ? 0.47
        : spec.bodyStyle === 'minivan' || spec.bodyStyle === 'compact_suv'
          ? 0.42
          : 0.37;
  const wheelW = spec.bodyStyle === 'pickup' || spec.bodyStyle === 'box_suv' ? 0.32 : 0.26;

  // Sculpted lower rocker / bumpers
  const rocker = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.18, len * 0.96), _sharedTrimMat);
  rocker.position.set(0, wheelRadius * 0.76, 0);
  root.add(rocker);

  if (spec.bodyStyle === 'pickup') {
    // Forde F-150 Crew Cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.44, len * 0.44), paintMat);
    cab.position.set(0, 0.98, len * 0.12);
    const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, h * 0.28, len * 0.36), _sharedGlassMat);
    cabGlass.position.set(0, 1.44, len * 0.1);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.1, len * 0.34), paintMat);
    roof.position.set(0, 1.72, len * 0.1);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.4, len * 0.32), paintMat);
    hood.position.set(0, 0.98, len * 0.35);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.42, 0.12), _sharedChromeMat);
    grille.position.set(0, 0.98, len * 0.51);
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.18, len * 0.44), _sharedTrimMat);
    bedFloor.position.set(0, 0.84, -len * 0.28);
    const bedL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, len * 0.44), paintMat);
    bedL.position.set(-w * 0.46, 1.06, -len * 0.28);
    const bedR = bedL.clone();
    bedR.position.x = w * 0.46;
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.52, 0.12), paintMat);
    tailgate.position.set(0, 1.06, -len * 0.49);
    const rollBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.12, 0.14), _sharedChromeMat);
    rollBar.position.set(0, 1.48, -len * 0.1);
    addLhdInterior(root, w, 1.24, len * 0.08);
    root.add(cab, cabGlass, roof, hood, grille, bedFloor, bedL, bedR, tailgate, rollBar);
  } else if (spec.bodyStyle === 'box_suv') {
    // Merc G-Class (iconic Yorkville boxy SUV)
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.48, len), paintMat);
    lower.position.set(0, 0.92, 0);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, h * 0.38, len * 0.72), _sharedGlassMat);
    cabin.position.set(0, 1.5, -len * 0.08);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.12, len * 0.74), paintMat);
    roof.position.set(0, 1.88, -len * 0.08);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.74, 0.36, 0.1), _sharedChromeMat);
    grille.position.set(0, 0.94, len * 0.505);
    const bullBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.14, 0.18), _sharedChromeMat);
    bullBar.position.set(0, 0.78, len * 0.55);
    const spareTire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.24, 14).rotateX(Math.PI / 2),
      paintMat
    );
    spareTire.position.set(0, 1.08, -len * 0.53);
    addLhdInterior(root, w, 1.28, -0.05);
    root.add(lower, cabin, roof, grille, bullBar, spareTire);
  } else if (spec.bodyStyle === 'compact_suv') {
    // Toyoda RAV4 (classic Toronto daily SUV)
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.46, len), paintMat);
    lower.position.set(0, 0.78, 0);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.18, len * 0.32), paintMat);
    hood.position.set(0, 1.06, len * 0.32);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, h * 0.34, len * 0.62), _sharedGlassMat);
    cabin.position.set(0, 1.32, -len * 0.09);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.1, len * 0.58), paintMat);
    roof.position.set(0, 1.62, -len * 0.1);
    const railL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, len * 0.52), _sharedChromeMat);
    railL.position.set(w * 0.36, 1.7, -len * 0.1);
    const railR = railL.clone();
    railR.position.x = -w * 0.36;
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.28, 0.1), _sharedTrimMat);
    grille.position.set(0, 0.76, len * 0.505);
    addLhdInterior(root, w, 1.12, -0.05);
    root.add(lower, hood, cabin, roof, railL, railR, grille);
  } else if (spec.bodyStyle === 'minivan') {
    // Toyoda Sienna family minivan
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.5, len), paintMat);
    body.position.set(0, 0.84, 0);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, h * 0.34, len * 0.78), _sharedGlassMat);
    glass.position.set(0, 1.4, -0.06);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.1, len * 0.74), paintMat);
    roof.position.set(0, 1.74, -0.06);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.3, 0.1), _sharedChromeMat);
    grille.position.set(0, 0.68, len * 0.505);
    addLhdInterior(root, w, 1.16, 0.02);
    root.add(body, glass, roof, grille);
  } else if (spec.bodyStyle === 'ev_suv') {
    // Telsa Model Y EV crossover
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.42, len), paintMat);
    lower.position.set(0, 0.72, 0);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.18, len * 0.28), paintMat);
    nose.position.set(0, 0.98, len * 0.34);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, h * 0.36, len * 0.64), _sharedGlassMat);
    canopy.position.set(0, 1.18, -len * 0.07);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.08, len * 0.54), _sharedGlassMat);
    roof.position.set(0, 1.5, -len * 0.08);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.07, 0.18), _sharedTrimMat);
    lip.position.set(0, 0.48, len * 0.51);
    addLhdInterior(root, w, 1.0, -0.04);
    root.add(lower, nose, canopy, roof, lip);
  } else if (spec.bodyStyle === 'sedan' || spec.bodyStyle === 'taxi') {
    // Hondu Civic R or iconic Toronto Beck Taxi!
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.42, len), paintMat);
    lower.position.set(0, 0.62, 0);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.16, len * 0.3), secondMat);
    hood.position.set(0, 0.9, len * 0.32);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, h * 0.34, len * 0.52), _sharedGlassMat);
    cabin.position.set(0, 1.06, -len * 0.06);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.09, len * 0.46), secondMat);
    roof.position.set(0, 1.32, -len * 0.06);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.22, 0.1), _sharedTrimMat);
    grille.position.set(0, 0.58, len * 0.505);
    addLhdInterior(root, w, 0.92, -0.06);
    root.add(lower, hood, cabin, roof, grille);

    if (isTaxi) {
      // Classic Toronto Beck Taxi green doors + glowing roof beacon!
      const sideGreenL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, len * 0.44), secondMat);
      sideGreenL.position.set(w * 0.5, 0.62, -0.05);
      const sideGreenR = sideGreenL.clone();
      sideGreenR.position.x = -w * 0.5;
      const taxiBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.22, 0.28),
        new THREE.MeshBasicMaterial({
          map: makeTextBannerTexture('BECK', '#fef08a', '#18181b', 128, 48),
        })
      );
      taxiBox.position.set(0, 1.48, -0.04);
      root.add(sideGreenL, sideGreenR, taxiBox);
    } else {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.08, 0.24), _sharedTrimMat);
      wing.position.set(0, 1.0, -len * 0.46);
      const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.14), _sharedTrimMat);
      strutL.position.set(w * 0.28, 0.88, -len * 0.46);
      const strutR = strutL.clone();
      strutR.position.x = -w * 0.28;
      root.add(wing, strutL, strutR);
    }
  } else {
    // Bavaria M3 Sport Coupe
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.42, len), paintMat);
    lower.position.set(0, 0.58, 0);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.15, len * 0.34), paintMat);
    hood.position.set(0, 0.84, len * 0.3);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, h * 0.35, len * 0.48), _sharedGlassMat);
    cabin.position.set(0, 1.0, -len * 0.06);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8, 0.08, len * 0.42), _sharedTrimMat);
    roof.position.set(0, 1.25, -len * 0.06);
    const grilleL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.09), _sharedTrimMat);
    grilleL.position.set(-0.17, 0.56, len * 0.505);
    const grilleR = grilleL.clone();
    grilleR.position.x = 0.17;
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(w * 1.03, 0.08, 0.34), _sharedTrimMat);
    splitter.position.set(0, 0.3, len * 0.49);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.07, 0.22), _sharedTrimMat);
    wing.position.set(0, 0.9, -len * 0.46);
    addLhdInterior(root, w, 0.88, -0.06);
    root.add(lower, hood, cabin, roof, grilleL, grilleR, splitter, wing);
  }

  // Headlights & crisp full-width/dual taillights
  const hlY = spec.bodyStyle === 'pickup' || spec.bodyStyle === 'box_suv' ? 0.96 : 0.7;
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.08), _sharedHeadMat);
  hlL.position.set(-w * 0.35, hlY, len * 0.505);
  const hlR = hlL.clone();
  hlR.position.x = w * 0.35;
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.12, 0.08), _sharedTailMat);
  tailBar.position.set(0, hlY + 0.1, -len * 0.505);
  root.add(hlL, hlR, tailBar);

  addPlatesAndMirrors(root, w, len, hlY + 0.28, len * 0.16);
  const { wheels, frontSteerPivots } = addWheelSet(root, w, len, wheelRadius, wheelW);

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

/**
 * Iconic Toronto TTC Flexity Outlook articulated streetcar with pantograph & amber route headsign.
 */
export function buildTtcStreetcar(routeCode = '504 KING'): VehicleRig {
  const root = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({ color: '#da291c', roughness: 0.32, metalness: 0.26 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.38 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.58 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    emissive: '#fef3c7',
    emissiveIntensity: 0.22,
    roughness: 0.14,
    metalness: 0.65,
  });
  const signTex = makeTextBannerTexture(routeCode, '#0b0e13', '#fbbf24', 256, 56);
  const signMat = new THREE.MeshBasicMaterial({ map: signTex });

  for (const zOff of [4.2, -4.2]) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.55, 2.75, 7.2), redMat);
    body.position.set(0, 1.72, zOff);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.59, 0.48, 7.22), whiteMat);
    stripe.position.set(0, 1.24, zOff);
    const windows = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.12, 6.4), glassMat);
    windows.position.set(0, 2.26, zOff);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.26, 7.0), whiteMat);
    roof.position.set(0, 3.2, zOff);
    root.add(body, stripe, windows, roof);
  }
  const bellows = new THREE.Mesh(new THREE.BoxGeometry(2.35, 2.55, 1.3), darkMat);
  bellows.position.set(0, 1.7, 0);
  // Roof pantograph
  const pantoBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 1.2), darkMat);
  pantoBase.position.set(0, 3.4, 2.8);
  const pantoArm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.45, 0.1), _sharedChromeMat);
  pantoArm.position.set(0, 4.05, 2.5);
  pantoArm.rotation.x = -0.35;
  const pantoShoe = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.07, 0.18), _sharedChromeMat);
  pantoShoe.position.set(0, 4.7, 2.25);
  const destSign = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.4, 0.12), signMat);
  destSign.position.set(0, 2.86, 7.82);
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.08), _sharedHeadMat);
  hlL.position.set(-0.85, 0.92, 7.82);
  const hlR = hlL.clone();
  hlR.position.x = 0.85;
  root.add(bellows, pantoBase, pantoArm, pantoShoe, destSign, hlL, hlR);
  return { root, wheels: [], frontSteerPivots: [], setSteer() {}, spinWheels() {} };
}

/**
 * Iconic Toronto TTC Nova Bus LFS city bus (red/white/black livery + AC roof pods + amber route sign).
 */
export function buildTtcBus(routeCode = '6 BAY'): VehicleRig {
  const root = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.4 });
  const redMat = new THREE.MeshStandardMaterial({ color: '#da291c', roughness: 0.34, metalness: 0.22 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    emissive: '#fde68a',
    emissiveIntensity: 0.18,
    roughness: 0.15,
    metalness: 0.65,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.58, 2.68, 11.4), whiteMat);
  body.position.set(0, 1.72, 0);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.68, 11.44), darkMat);
  skirt.position.set(0, 0.72, 0);
  const redBand = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.46, 11.46), redMat);
  redBand.position.set(0, 1.24, 0);
  const windows = new THREE.Mesh(new THREE.BoxGeometry(2.61, 1.02, 10.2), glassMat);
  windows.position.set(0, 2.18, -0.2);
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.25, 0.12), glassMat);
  frontGlass.position.set(0, 2.08, 5.7);
  const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.34, 3.6), whiteMat);
  acPod.position.set(0, 3.22, -0.6);

  const headsign = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 0.38, 0.12),
    new THREE.MeshBasicMaterial({ map: makeTextBannerTexture(routeCode, '#0b0e13', '#fbbf24', 256, 56) })
  );
  headsign.position.set(0, 2.86, 5.72);
  const ttcLogoRear = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.34, 0.12), redMat);
  ttcLogoRear.position.set(0, 2.55, -5.72);
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.08), _sharedHeadMat);
  hlL.position.set(-0.92, 0.88, 5.73);
  const hlR = hlL.clone();
  hlR.position.x = 0.92;
  const amber = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.1), _sharedRoofAmber);
  amber.position.set(0, 3.4, 5.3);
  root.add(body, skirt, redBand, windows, frontGlass, acPod, headsign, ttcLogoRear, hlL, hlR, amber);

  const wheels: THREE.Object3D[] = [];
  for (const [wx, wz] of [
    [-1.24, 3.5],
    [1.24, 3.5],
    [-1.24, -3.5],
    [1.24, -3.5],
  ] as const) {
    const wh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, 0.32, 14).rotateZ(Math.PI / 2),
      _sharedTireMat
    );
    wh.position.set(wx, 0.5, wz);
    root.add(wh);
    wheels.push(wh);
  }
  return {
    root,
    wheels,
    frontSteerPivots: [],
    setSteer() {},
    spinWheels(d: number) {
      for (const wh of wheels) wh.rotation.x += d / 0.5;
    },
  };
}

/**
 * Iconic Toronto GO Transit MP40 locomotive + 4 green-and-white BiLevel double-decker coaches!
 */
export function buildGoTrain(label = 'GO LAKESHORE'): VehicleRig {
  const root = new THREE.Group();
  const goGreen = new THREE.MeshStandardMaterial({ color: '#006341', roughness: 0.34, metalness: 0.25 });
  const goLime = new THREE.MeshStandardMaterial({ color: '#78be20', roughness: 0.32 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.36 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.65 });
  const winMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    emissive: '#fef3c7',
    emissiveIntensity: 0.32,
    roughness: 0.14,
  });

  // MP40PH-3C Locomotive at lead (+Z)
  const loco = new THREE.Group();
  loco.position.set(0, 0, 36);
  const locoBody = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.6, 18.5), whiteMat);
  locoBody.position.set(0, 2.3, 0);
  const locoTop = new THREE.Mesh(new THREE.BoxGeometry(3.24, 0.9, 18.55), goGreen);
  locoTop.position.set(0, 3.85, 0);
  const locoStripe = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.48, 18.6), goLime);
  locoStripe.position.set(0, 1.45, 0);
  const cabWin = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.95, 0.2), winMat);
  cabWin.position.set(0, 3.0, 9.26);
  const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 0.14), _sharedHeadMat);
  headlight.position.set(0, 2.2, 9.3);
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.46, 0.14),
    new THREE.MeshBasicMaterial({ map: makeTextBannerTexture(label, '#004d33', '#ffffff', 256, 56) })
  );
  banner.position.set(0, 3.8, 9.3);
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.85, 18.4), darkMat);
  chassis.position.set(0, 0.45, 0);
  loco.add(locoBody, locoTop, locoStripe, cabWin, headlight, banner, chassis);
  root.add(loco);

  // 4 Iconic Octagonal BiLevel Double-Decker Coaches trailing behind
  for (let c = 0; c < 4; c++) {
    const coach = new THREE.Group();
    coach.position.set(0, 0, 15.5 - c * 20.5);
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.8, 19.2), darkMat);
    base.position.set(0, 0.45, 0);
    const lower = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.6, 19.2), whiteMat);
    lower.position.set(0, 2.55, 0);
    const greenStripe = new THREE.Mesh(new THREE.BoxGeometry(3.24, 0.65, 19.24), goGreen);
    greenStripe.position.set(0, 2.55, 0);
    const limeBand = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.28, 19.26), goLime);
    limeBand.position.set(0, 1.35, 0);
    // Double-decker window ribbons
    const winLow = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.72, 17.6), winMat);
    winLow.position.set(0, 1.88, 0);
    const winHigh = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.72, 17.6), winMat);
    winHigh.position.set(0, 3.45, 0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.55, 19.1), goGreen);
    roof.position.set(0, 4.55, 0);
    coach.add(base, lower, greenStripe, limeBand, winLow, winHigh, roof);
    root.add(coach);
  }

  return { root, wheels: [], frontSteerPivots: [], setSteer() {}, spinWheels() {} };
}
