import * as THREE from 'three';

export interface ArticulatedHuman {
  root: THREE.Group;
  leftHip: THREE.Group;
  rightHip: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  torso: THREE.Group;
  animate: (dt: number, speed: number, punching: boolean) => void;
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

  const skinMat = new THREE.MeshStandardMaterial({
    color: style.skinColor ?? '#c88a5b',
    roughness: 0.62,
  });
  const jacketMat = new THREE.MeshStandardMaterial({
    color: style.jacketColor,
    roughness: 0.68,
    metalness: 0.08,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: style.pantsColor,
    roughness: 0.85,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: style.shoeColor ?? '#f8fafc',
    roughness: 0.55,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.9,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: '#18181b',
    roughness: 0.88,
  });

  const makeLeg = (xOff: number) => {
    const hip = new THREE.Group();
    hip.position.set(xOff, 0.92, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.095, 0.44, 12), pantsMat);
    thigh.position.y = -0.22;

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.075, 0.42, 12), pantsMat);
    calf.position.y = -0.62;

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.11, 0.31), shoeMat);
    shoe.position.set(0, -0.84, 0.05);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.32), soleMat);
    sole.position.set(0, -0.90, 0.05);

    hip.add(thigh, calf, shoe, sole);
    return hip;
  };

  const leftHip = makeLeg(-0.14);
  const rightHip = makeLeg(0.14);
  root.add(leftHip, rightHip);

  const torso = new THREE.Group();
  torso.position.set(0, 0.92, 0);
  root.add(torso);

  // Pelvis + sculpted puffer/hoodie chest
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.16, 14), pantsMat);
  pelvis.scale.set(1.15, 1, 0.78);
  pelvis.position.y = 0.06;

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.21, 0.56, 14), jacketMat);
  chest.scale.set(1.18, 1, 0.76);
  chest.position.y = 0.38;

  // Puffer ribs / zipper detail
  const zipper = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.54, 0.03),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7, roughness: 0.3 })
  );
  zipper.position.set(0, 0.38, 0.19);

  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), jacketMat);
  hood.scale.set(1.05, 0.65, 0.9);
  hood.position.set(0, 0.64, -0.11);

  // Neck + rounded head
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

  // Eyes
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

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.058, 0.28, 10), jacketMat);
    forearm.position.y = -0.42;

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), skinMat);
    hand.position.y = -0.58;

    shoulder.add(upper, forearm, hand);
    return shoulder;
  };

  const leftShoulder = makeArm(-0.33);
  const rightShoulder = makeArm(0.33);
  torso.add(leftShoulder, rightShoulder);

  if (style.isPlayer) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.56, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    ring.position.y = 0.03;
    root.add(ring);
  }

  let phase = Math.random() * Math.PI * 2;
  const animate = (dt: number, speed: number, punching: boolean) => {
    if (speed > 0.15) {
      phase += dt * Math.min(14, 4.5 + speed * 1.4);
      const swing = Math.sin(phase) * Math.min(0.75, 0.25 + speed * 0.08);
      leftHip.rotation.x = swing;
      rightHip.rotation.x = -swing;
      leftShoulder.rotation.x = -swing * 0.8;
      if (!punching) rightShoulder.rotation.x = swing * 0.8;
      torso.position.y = 0.92 + Math.abs(Math.cos(phase)) * 0.04;
    } else {
      leftHip.rotation.x *= 0.82;
      rightHip.rotation.x *= 0.82;
      leftShoulder.rotation.x *= 0.82;
      if (!punching) rightShoulder.rotation.x *= 0.82;
      torso.position.y = 0.92;
    }

    if (punching) {
      rightShoulder.rotation.x = -1.45;
      torso.rotation.y = 0.35;
    } else {
      torso.rotation.y *= 0.8;
    }
  };

  return { root, leftHip, rightHip, leftShoulder, rightShoulder, torso, animate };
}
