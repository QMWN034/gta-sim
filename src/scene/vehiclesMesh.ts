import * as THREE from 'three';
import type { VehicleSpec } from '@/sim/vehicles';

export interface VehicleRig {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  frontSteerPivots: THREE.Group[];
  paintMats: THREE.MeshStandardMaterial[];
  setPaint: (hex: string) => void;
  setSteer: (rad: number) => void;
  spinWheels: (distanceDelta: number) => void;
}

const _sharedTireMat = new THREE.MeshStandardMaterial({ color: '#11141a', roughness: 0.9 });
const _sharedRimMat = new THREE.MeshStandardMaterial({ color: '#dce4ef', metalness: 0.88, roughness: 0.18 });
const _sharedBrakeMat = new THREE.MeshStandardMaterial({ color: '#dc2626', metalness: 0.5, roughness: 0.3 });
const _sharedTrimMat = new THREE.MeshStandardMaterial({ color: '#121720', metalness: 0.32, roughness: 0.52 });
const _sharedChromeMat = new THREE.MeshStandardMaterial({ color: '#e5ecf5', metalness: 0.94, roughness: 0.14 });
const _sharedGlassMat = new THREE.MeshPhysicalMaterial({
  color: '#0c1829',
  metalness: 0.12,
  roughness: 0.06,
  clearcoat: 1.0,
  clearcoatRoughness: 0.05,
  transparent: true,
  opacity: 0.78,
});
const _sharedDashMat = new THREE.MeshStandardMaterial({ color: '#171c24', roughness: 0.8 });
const _sharedHeadMat = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  emissive: '#fef9c3',
  emissiveIntensity: 2.2,
});
const _sharedDrlMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
const _sharedTailMat = new THREE.MeshStandardMaterial({
  color: '#ef4444',
  emissive: '#dc2626',
  emissiveIntensity: 2.1,
});
const _sharedPlateMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.5 });
const _sharedPlateBlue = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.5 });
const _sharedRoofAmber = new THREE.MeshBasicMaterial({ color: '#fbbf24' });
const _sharedGreenTaxiMat = new THREE.MeshStandardMaterial({
  color: '#15803d',
  metalness: 0.38,
  roughness: 0.34,
});

function makeTextBannerTexture(text: string, bg: string, fg: string, w = 256, h = 64) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = fg;
  ctx.font = `700 ${Math.round(h * 0.58)}px "Chakra Petch", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w * 0.5, h * 0.53);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Extrudes a realistic side-profile car body along X width, centered on Z (front = +Z).
 */
function buildExtrudedProfile(
  pts: Array<[number, number]>,
  width: number,
  bevelSize = 0.08
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  pts.forEach(([z, y], idx) => (idx === 0 ? s.moveTo(z, y) : s.lineTo(z, y)));
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: width - bevelSize * 2,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
  });
  // Rotate so profile X (length) aligns with world +Z and extrusion depth aligns with world X!
  geo.translate(0, 0, -(width - bevelSize * 2) * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Build a sculpted alloy wheel with 5 spokes and subtle brake caliper. */
function buildWheelSet(
  root: THREE.Group,
  w: number,
  frontZ: number,
  rearZ: number,
  wheelRadius: number,
  wheelW: number
) {
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const trackX = w * 0.465;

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
      new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelW, 20).rotateZ(Math.PI / 2),
      _sharedTireMat
    );
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius * 0.68, wheelRadius * 0.68, wheelW + 0.02, 16).rotateZ(
        Math.PI / 2
      ),
      _sharedRimMat
    );
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius * 0.19, wheelRadius * 0.19, wheelW + 0.04, 10).rotateZ(
        Math.PI / 2
      ),
      _sharedTrimMat
    );
    wg.add(tire, rim, hub);
    for (let s = 0; s < 5; s++) {
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(wheelW + 0.032, wheelRadius * 0.62, 0.055),
        _sharedTrimMat
      );
      const a = (s / 5) * Math.PI * 2;
      spoke.position.set(0, Math.cos(a) * wheelRadius * 0.34, Math.sin(a) * wheelRadius * 0.34);
      spoke.rotation.x = a;
      wg.add(spoke);
    }
    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(wheelW * 0.72, wheelRadius * 0.34, wheelRadius * 0.28),
      _sharedBrakeMat
    );
    caliper.position.set(wx > 0 ? 0.03 : -0.03, wheelRadius * 0.24, -wheelRadius * 0.36);
    pivot.add(caliper, wg);
    root.add(pivot);
    wheels.push(wg);
    if (isFront) frontSteerPivots.push(pivot);

    // Subtle dark wheel-well liner tucked cleanly inside fender
    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius + 0.06, wheelRadius + 0.06, wheelW + 0.12, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2),
      _sharedTrimMat
    );
    arch.position.set(wx > 0 ? wx - 0.05 : wx + 0.05, wheelRadius, wz);
    root.add(arch);
  }
  return { wheels, frontSteerPivots };
}

function addLhdInterior(root: THREE.Group, w: number, dashY: number, cabinZ: number) {
  const dash = new THREE.Mesh(new THREE.BoxGeometry(w * 0.74, 0.22, 0.42), _sharedDashMat);
  dash.position.set(0, dashY, cabinZ + 0.46);
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 6, 14), _sharedTrimMat);
  wheelRim.position.set(w * 0.2, dashY + 0.16, cabinZ + 0.28);
  wheelRim.rotation.x = 0.32;
  const seatL = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.42, 0.42), _sharedDashMat);
  seatL.position.set(w * 0.2, dashY - 0.12, cabinZ - 0.12);
  const seatR = seatL.clone();
  seatR.position.x = -w * 0.2;
  root.add(dash, wheelRim, seatL, seatR);
}

function addDetails(
  root: THREE.Group,
  w: number,
  len: number,
  mirrorY: number,
  mirrorZ: number,
  dualExhaust = true
) {
  // Ontario front & rear license plates (white + blue accent strip)
  const plateF = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.03), _sharedPlateMat);
  plateF.position.set(0, 0.4, len * 0.505);
  const plateR = plateF.clone();
  plateR.position.set(0, 0.52, -len * 0.505);
  const blueStrip = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.035, 0.036), _sharedPlateBlue);
  blueStrip.position.set(0, 0.57, -len * 0.505);

  // Aerodynamic side mirrors
  const mirrorL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.16), _sharedTrimMat);
  mirrorL.position.set(w * 0.52, mirrorY, mirrorZ);
  const mirrorR = mirrorL.clone();
  mirrorR.position.x = -w * 0.52;

  root.add(plateF, plateR, blueStrip, mirrorL, mirrorR);

  // Rear diffuser + chrome dual exhaust tips
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.14, 0.14), _sharedTrimMat);
  diffuser.position.set(0, 0.3, -len * 0.49);
  root.add(diffuser);
  if (dualExhaust) {
    for (const side of [-1, 1] as const) {
      const tip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.14, 10).rotateX(Math.PI / 2),
        _sharedChromeMat
      );
      tip.position.set(side * w * 0.28, 0.28, -len * 0.52);
      root.add(tip);
    }
  }
}

export function buildDetailedVehicle(
  spec: VehicleSpec,
  isTtc = false,
  colorOverride?: string
): VehicleRig {
  if (isTtc) return buildTtcStreetcar();

  const root = new THREE.Group();
  const w = spec.width ?? 1.92;
  const len = spec.length ?? 4.65;
  const isTaxi = spec.bodyStyle === 'taxi';
  const style = spec.bodyStyle;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: colorOverride ?? spec.accentColor ?? '#1d4ed8',
    metalness: isTaxi ? 0.35 : 0.68,
    roughness: isTaxi ? 0.32 : 0.22,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const paintMats: THREE.MeshStandardMaterial[] = [paintMat];

  const isSuv = style === 'toyota_suv' || style === 'volvo_suv';
  const isPickup = style === 'pickup';
  const isVan = style === 'minivan';
  const isHatch = style === 'vw_hatch';

  const wheelRadius = isPickup ? 0.46 : isSuv ? 0.41 : isVan ? 0.39 : 0.35;
  const wheelW = isPickup ? 0.3 : 0.25;
  const halfL = len * 0.5;
  const frontZ = len * 0.31;
  const rearZ = -len * 0.31;

  if (isPickup) {
    // Ford F-150 Crew Cab sculpted silhouette
    const lowerGeo = buildExtrudedProfile(
      [
        [-halfL, 0.42],
        [-halfL, 1.18],
        [-0.55, 1.2],
        [-0.5, 1.84],
        [0.62, 1.84],
        [1.1, 1.24],
        [halfL - 0.12, 1.22],
        [halfL, 1.04],
        [halfL, 0.42],
      ],
      w,
      0.08
    );
    const body = new THREE.Mesh(lowerGeo, paintMat);
    const glassGeo = buildExtrudedProfile(
      [
        [-0.44, 1.24],
        [-0.42, 1.72],
        [0.54, 1.72],
        [1.02, 1.26],
      ],
      w * 0.88,
      0.04
    );
    const glass = new THREE.Mesh(glassGeo, _sharedGlassMat);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.42, 0.1), _sharedChromeMat);
    grille.position.set(0, 0.88, halfL + 0.02);
    const bedLiner = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.14, len * 0.39), _sharedTrimMat);
    bedLiner.position.set(0, 1.15, -halfL + len * 0.21);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.09, 0.12), _sharedChromeMat);
    bar.position.set(0, 1.48, -0.58);
    addLhdInterior(root, w, 1.24, 0.25);
    root.add(body, glass, grille, bedLiner, bar);
  } else if (isSuv || isVan) {
    // Sculpted modern SUV / Minivan profile (Toyota RAV4 XSE, Volvo XC60, Toyota Sienna)
    const roofH = isVan ? 1.74 : 1.64;
    const bodyGeo = buildExtrudedProfile(
      [
        [-halfL, 0.34],
        [-halfL + 0.08, 1.05],
        [-halfL + 0.34, roofH - 0.06],
        [0.62, roofH],
        [1.22, 1.1],
        [halfL - 0.2, 0.96],
        [halfL, 0.72],
        [halfL - 0.06, 0.34],
      ],
      w,
      0.09
    );
    const body = new THREE.Mesh(bodyGeo, paintMat);
    const glassGeo = buildExtrudedProfile(
      [
        [-halfL + 0.26, 1.08],
        [-halfL + 0.44, roofH - 0.11],
        [0.54, roofH - 0.07],
        [1.14, 1.12],
      ],
      w * 0.92,
      0.04
    );
    const glass = new THREE.Mesh(glassGeo, _sharedGlassMat);
    root.add(body, glass);

    // Subtle roof rails
    for (const side of [-1, 1] as const) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, len * 0.48), _sharedChromeMat);
      rail.position.set(side * w * 0.36, roofH + 0.03, -0.35);
      root.add(rail);
    }

    if (style === 'volvo_suv') {
      // Iconic Volvo diagonal iron-mark slash grille + Thor-hammer DRLs
      const vGrille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, 0.3, 0.08), _sharedTrimMat);
      vGrille.position.set(0, 0.76, halfL + 0.01);
      const slash = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.34, 0.09), _sharedChromeMat);
      slash.position.set(0, 0.76, halfL + 0.02);
      slash.rotation.z = -0.68;
      root.add(vGrille, slash);
      for (const side of [-1, 1] as const) {
        const thor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.06), _sharedDrlMat);
        thor.position.set(side * w * 0.34, 0.86, halfL - 0.01);
        root.add(thor);
      }
    } else if (style === 'toyota_suv') {
      // Toyota RAV4 XSE angular twin-tier grille + contrast dark roof cap
      const tGrille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.34, 0.08), _sharedTrimMat);
      tGrille.position.set(0, 0.68, halfL + 0.01);
      const upperSlot = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, 0.08, 0.09), _sharedChromeMat);
      upperSlot.position.set(0, 0.9, halfL - 0.01);
      const blackRoof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.06, len * 0.56), _sharedTrimMat);
      blackRoof.position.set(0, roofH + 0.01, -0.35);
      root.add(tGrille, upperSlot, blackRoof);
    } else {
      const sGrille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.28, 0.08), _sharedChromeMat);
      sGrille.position.set(0, 0.68, halfL + 0.01);
      root.add(sGrille);
    }
    addLhdInterior(root, w, 1.08, 0.16);
  } else if (isHatch) {
    // VW Golf R crisp hatchback silhouette
    const bodyGeo = buildExtrudedProfile(
      [
        [-halfL, 0.28],
        [-halfL + 0.06, 0.96],
        [-halfL + 0.32, 1.44],
        [0.48, 1.46],
        [1.1, 0.96],
        [halfL - 0.18, 0.82],
        [halfL, 0.58],
        [halfL - 0.04, 0.28],
      ],
      w,
      0.09
    );
    const body = new THREE.Mesh(bodyGeo, paintMat);
    const glassGeo = buildExtrudedProfile(
      [
        [-halfL + 0.26, 0.98],
        [-halfL + 0.42, 1.38],
        [0.4, 1.39],
        [1.04, 0.98],
      ],
      w * 0.91,
      0.04
    );
    const glass = new THREE.Mesh(glassGeo, _sharedGlassMat);
    // Signature VW horizontal lightbar + emblem strip
    const vwBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8, 0.05, 0.07), _sharedDrlMat);
    vwBar.position.set(0, 0.78, halfL - 0.01);
    const lowerIntake = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.2, 0.08), _sharedTrimMat);
    lowerIntake.position.set(0, 0.46, halfL + 0.01);
    const hatchWing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.06, 0.24), _sharedTrimMat);
    hatchWing.position.set(0, 1.44, -halfL + 0.28);
    addLhdInterior(root, w, 0.92, 0.06);
    root.add(body, glass, vwBar, lowerIntake, hatchWing);
  } else {
    // Sleek 3-box sculpted sedans: BMW M340i, Honda Civic Touring, and Beck Taxi!
    const roofH = style === 'bmw_sedan' ? 1.39 : 1.41;
    const bodyGeo = buildExtrudedProfile(
      [
        [-halfL, 0.28],
        [-halfL + 0.06, 0.88],
        [-halfL + 0.52, 0.94],
        [-1.08, roofH - 0.05],
        [0.36, roofH],
        [1.02, 0.96],
        [halfL - 0.2, 0.82],
        [halfL, 0.58],
        [halfL - 0.04, 0.28],
      ],
      w,
      0.09
    );
    const body = new THREE.Mesh(bodyGeo, paintMat);
    const glassGeo = buildExtrudedProfile(
      [
        [-1.02, 0.96],
        [-0.78, roofH - 0.08],
        [0.3, roofH - 0.07],
        [0.95, 0.97],
      ],
      w * 0.9,
      0.04
    );
    const glass = new THREE.Mesh(glassGeo, _sharedGlassMat);
    root.add(body, glass);

    if (style === 'bmw_sedan') {
      // Iconic BMW twin kidney grille + lip spoiler + angel-eye DRLs
      for (const side of [-1, 1] as const) {
        const kidneyFrame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.25, 0.07), _sharedChromeMat);
        kidneyFrame.position.set(side * 0.2, 0.62, halfL + 0.01);
        const kidneyCore = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.08), _sharedTrimMat);
        kidneyCore.position.set(side * 0.2, 0.62, halfL + 0.015);
        root.add(kidneyFrame, kidneyCore);
      }
      const lip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.06, 0.16), _sharedTrimMat);
      lip.position.set(0, 0.95, -halfL + 0.16);
      const splitter = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.06, 0.22), _sharedTrimMat);
      splitter.position.set(0, 0.26, halfL - 0.06);
      root.add(lip, splitter);
    } else if (style === 'honda_sedan') {
      // Honda Civic crisp lower honeycomb intake + chrome wing bar
      const hIntake = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.2, 0.08), _sharedTrimMat);
      hIntake.position.set(0, 0.44, halfL + 0.01);
      const hWing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, 0.06, 0.09), _sharedChromeMat);
      hWing.position.set(0, 0.72, halfL + 0.01);
      const duck = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.05, 0.14), _sharedTrimMat);
      duck.position.set(0, 0.93, -halfL + 0.22);
      root.add(hIntake, hWing, duck);
    } else if (isTaxi) {
      // Toronto Beck Taxi signature green doors + illuminated roof sign!
      const gDoorL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, len * 0.44), _sharedGreenTaxiMat);
      gDoorL.position.set(w * 0.505, 0.62, -0.05);
      const gDoorR = gDoorL.clone();
      gDoorR.position.x = -w * 0.505;
      const roofSign = new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 0.22, 0.28),
        new THREE.MeshBasicMaterial({
          map: makeTextBannerTexture('BECK', '#fef08a', '#18181b', 128, 48),
        })
      );
      roofSign.position.set(0, roofH + 0.12, -0.04);
      root.add(gDoorL, gDoorR, roofSign);
    }
    addLhdInterior(root, w, 0.88, 0.04);
  }

  // Headlights & crisp wrap-around LED taillights
  const hlY = isPickup ? 0.95 : isSuv || isVan ? 0.8 : 0.68;
  for (const side of [-1, 1] as const) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.08), _sharedHeadMat);
    hl.position.set(side * w * 0.34, hlY, halfL - 0.01);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.1, 0.08), _sharedTailMat);
    tl.position.set(side * w * 0.32, hlY + 0.16, -halfL + 0.01);
    root.add(tl);
  }
  // Thin rear LED connecting strip
  const tailStrip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.04, 0.06), _sharedTailMat);
  tailStrip.position.set(0, hlY + 0.16, -halfL + 0.01);
  root.add(tailStrip);

  addDetails(root, w, len, hlY + 0.28, len * 0.16, !isTaxi);
  const { wheels, frontSteerPivots } = buildWheelSet(root, w, frontZ, rearZ, wheelRadius, wheelW);

  return {
    root,
    wheels,
    frontSteerPivots,
    paintMats,
    setPaint(hex: string) {
      for (const m of paintMats) m.color.set(hex);
    },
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
    emissiveIntensity: 0.24,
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
  return { root, wheels: [], frontSteerPivots: [], paintMats: [], setPaint() {}, setSteer() {}, spinWheels() {} };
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
    paintMats: [],
    setPaint() {},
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
    const winLow = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.72, 17.6), winMat);
    winLow.position.set(0, 1.88, 0);
    const winHigh = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.72, 17.6), winMat);
    winHigh.position.set(0, 3.45, 0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.55, 19.1), goGreen);
    roof.position.set(0, 4.55, 0);
    coach.add(base, lower, greenStripe, limeBand, winLow, winHigh, roof);
    root.add(coach);
  }

  return { root, wheels: [], frontSteerPivots: [], paintMats: [], setPaint() {}, setSteer() {}, spinWheels() {} };
}
