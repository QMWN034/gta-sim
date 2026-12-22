import * as THREE from 'three';

export type CombatMove = 'none' | 'jab' | 'hook' | 'kick';

export interface ArticulatedHuman {
  root: THREE.Group;
  torso: THREE.Group;
  animate: (dt: number, speed: number, move: CombatMove, moveProgress: number) => void;
}

export interface HumanStyle {
  jacketColor: string;
  pantsColor: string;
  skinColor?: string;
  shoeColor?: string;
  hatColor?: string | null;
  isPlayer?: boolean;
}

export function buildArticulatedHuman(style: HumanStyle): ArticulatedHuman {
  const root = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: style.skinColor ?? '#c68859', roughness: 0.6 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: style.jacketColor, roughness: 0.65, metalness: 0.08 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: style.pantsColor, roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: style.shoeColor ?? '#f8fafc', roughness: 0.5 });
  const soleMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.88 });

  const makeLeg = (xOff: number) => {
    const hip = new THREE.Group();
    hip.position.set(xOff, 0.92, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.095, 0.44, 12), pantsMat);
    thigh.position.y = -0.22;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.075, 0.42, 12), pantsMat);
    calf.position.y = -0.21;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.11, 0.31), shoeMat);
    shoe.position.set(0, -0.42, 0.05);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.32), soleMat);
    sole.position.set(0, -0.48, 0.05);
    knee.add(calf, shoe, sole);
    hip.add(knee);

    return { hip, knee };
  };

  const leftLeg = makeLeg(-0.14);
  const rightLeg = makeLeg(0.14);
  root.add(leftLeg.hip, rightLeg.hip);

  const torso = new THREE.Group();
  torso.position.set(0, 0.92, 0);
  root.add(torso);

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.16, 14), pantsMat);
  pelvis.scale.set(1.15, 1, 0.78);
  pelvis.position.y = 0.06;

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.21, 0.56, 14), jacketMat);
  chest.scale.set(1.18, 1, 0.76);
  chest.position.y = 0.38;

  const zipper = new THREE.Mesh(
    new THREE.BoxGeometry(0.028, 0.54, 0.03),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7, roughness: 0.3 })
  );
  zipper.position.set(0, 0.38, 0.19);

  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), jacketMat);
  hood.scale.set(1.05, 0.65, 0.9);
  hood.position.set(0, 0.64, -0.11);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 10), skinMat);
  neck.position.y = 0.70;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 14), skinMat);
  head.scale.set(0.92, 1.08, 0.98);
  head.position.y = 0.88;

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.172, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
    style.hatColor ? new THREE.MeshStandardMaterial({ color: style.hatColor, roughness: 0.75 }) : hairMat
  );
  hairCap.position.y = 0.89;

  const eyeMat = new THREE.MeshBasicMaterial({ color: '#09090b' });
  const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), eyeMat);
  leftEye.position.set(-0.055, 0.89, 0.148);
  const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), eyeMat);
  rightEye.position.set(0.055, 0.89, 0.148);

  torso.add(pelvis, chest, zipper, hood, neck, head, hairCap, leftEye, rightEye);

  if (style.hatColor) {
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.02, 14, 1, false, -Math.PI * 0.35, Math.PI * 0.7),
      new THREE.MeshStandardMaterial({ color: style.hatColor, roughness: 0.75 })
    );
    brim.position.set(0, 0.93, 0.09);
    torso.add(brim);
  }

  const makeArm = (xOff: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(xOff, 0.60, 0);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.072, 0.30, 10), jacketMat);
    upper.position.y = -0.15;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.30, 0);
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.058, 0.28, 10), jacketMat);
    forearm.position.y = -0.14;
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), skinMat);
    fist.position.y = -0.30;
    elbow.add(forearm, fist);
    shoulder.add(elbow);

    return { shoulder, elbow };
  };

  const leftArm = makeArm(-0.33);
  const rightArm = makeArm(0.33);
  torso.add(leftArm.shoulder, rightArm.shoulder);

  const talkRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.52, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: style.isPlayer ? '#38bdf8' : '#facc15', transparent: true, opacity: style.isPlayer ? 0.85 : 0.45, side: THREE.DoubleSide })
    );
    talkRing.position.y = 0.03;
    root.add(talkRing);
    if (style.isPlayer) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.56, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    ring.position.y = 0.03;
    root.add(ring);
  }

  let phase = Math.random() * Math.PI * 2;
  const animate = (dt: number, speed: number, move: CombatMove, p: number) => {
    // Reset defaults smoothly
    leftArm.elbow.rotation.set(-0.25, 0, 0);
    rightArm.elbow.rotation.set(-0.25, 0, 0);
    leftArm.shoulder.rotation.z = 0.1;
    rightArm.shoulder.rotation.z = -0.1;
    leftLeg.knee.rotation.x = 0;
    rightLeg.knee.rotation.x = 0;
    torso.rotation.set(0, 0, 0);

    if (speed > 0.15) {
      phase += dt * Math.min(14, 4.5 + speed * 1.4);
      const swing = Math.sin(phase) * Math.min(0.75, 0.25 + speed * 0.08);
      leftLeg.hip.rotation.x = swing;
      rightLeg.hip.rotation.x = -swing;
      leftLeg.knee.rotation.x = Math.max(0, -swing) * 0.7;
      rightLeg.knee.rotation.x = Math.max(0, swing) * 0.7;
      leftArm.shoulder.rotation.x = -swing * 0.8;
      rightArm.shoulder.rotation.x = swing * 0.8;
      torso.position.y = 0.92 + Math.abs(Math.cos(phase)) * 0.04;
    } else {
      leftLeg.hip.rotation.x *= 0.82;
      rightLeg.hip.rotation.x *= 0.82;
      leftArm.shoulder.rotation.x *= 0.82;
      rightArm.shoulder.rotation.x *= 0.82;
      torso.position.y = 0.92;
    }

    // Dynamic bent-elbow combos + roundhouse kick (0..1 bell curve)
    const arc = Math.sin(Math.min(1, Math.max(0, p)) * Math.PI);
    if (move === 'jab' && arc > 0.01) {
      // Guard up with left, snap right cross with bent elbow & torso twist
      torso.rotation.y = arc * 0.55;
      torso.rotation.x = arc * 0.12;
      leftArm.shoulder.rotation.set(-0.95 * arc, 0, 0.25);
      leftArm.elbow.rotation.x = -1.65 * arc;
      rightArm.shoulder.rotation.set(-1.15 * arc, -0.25 * arc, -0.15);
      rightArm.elbow.rotation.x = -0.55 * arc;
    } else if (move === 'hook' && arc > 0.01) {
      // Sweeping left hook with 90-deg bent elbow
      torso.rotation.y = -arc * 0.72;
      torso.rotation.z = -arc * 0.14;
      leftArm.shoulder.rotation.set(-1.1 * arc, 0.65 * arc, 0.85 * arc);
      leftArm.elbow.rotation.set(-1.45 * arc, 0, -0.65 * arc);
      rightArm.shoulder.rotation.x = -0.8 * arc;
      rightArm.elbow.rotation.x = -1.7 * arc;
    } else if (move === 'kick' && arc > 0.01) {
      // Roundhouse kick with chambered knee & counter-leaning torso
      torso.rotation.z = arc * 0.34;
      torso.rotation.y = arc * 0.48;
      rightLeg.hip.rotation.set(-1.45 * arc, 0, -0.45 * arc);
      rightLeg.knee.rotation.x = 0.35 * (1 - arc);
      leftArm.shoulder.rotation.z = 0.65 * arc;
      rightArm.shoulder.rotation.z = -0.65 * arc;
    }
  };

  return { root, torso, animate };
}
