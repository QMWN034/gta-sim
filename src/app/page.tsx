'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

type RoadSegment = {
  id: number;
  name: string;
  type: string;
  width: number;
  elevation: number;
  oneway: boolean;
  points: [number, number][];
};

type Building = {
  id: number;
  name: string | null;
  height: number;
  footprint: [number, number][];
};

type MapData = {
  meta: { region: string; origin: [number, number] };
  roads: RoadSegment[];
  buildings: Building[];
};

type BuildingCollider = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  footprint: [number, number][];
};

type RoadSample = {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  yStart: number;
  halfW: number;
  name: string;
  type: string;
  lanes: 2 | 3 | 4;
  isElevated: boolean;
  oneway: boolean;
};

type SignalNode = {
  x: number;
  z: number;
  phaseOffset: number;
  nsGreenActive: boolean;
  ewGreenActive: boolean;
  nsRed: THREE.MeshBasicMaterial;
  nsYellow: THREE.MeshBasicMaterial;
  nsGreen: THREE.MeshBasicMaterial;
  ewRed: THREE.MeshBasicMaterial;
  ewYellow: THREE.MeshBasicMaterial;
  ewGreen: THREE.MeshBasicMaterial;
};

type DrivablePath = {
  pts: [number, number][];
  isElevated: boolean;
  name: string;
  lanes: 2 | 3 | 4;
  midX: number;
  midZ: number;
};

type NpcVehicle = {
  mesh: THREE.Group;
  path: [number, number][];
  segIdx: number;
  t: number;
  speed: number;
  maxSpeed: number;
  laneOffset: number;
  kind: 'car' | 'taxi' | 'police' | 'streetcar';
  y: number;
  isElevated: boolean;
};

type InfractionEvent = {
  id: number;
  code: string;
  label: string;
  points: number;
};

type PresetZone = {
  id: string;
  label: string;
  sub: string;
  x: number;
  z: number;
  layer: 0 | 1;
};

const PRESET_ZONES: PresetZone[] = [
  { id: 'bremner', label: '01 / CN TOWER', sub: 'Bremner & Rees', x: -18, z: 185, layer: 0 },
  { id: 'gardiner', label: '02 / GARDINER EXPY', sub: 'Elevated Viaduct', x: -60, z: 240, layer: 1 },
  { id: 'bay', label: '03 / FINANCIAL CORE', sub: 'Bay & King', x: 260, z: -260, layer: 0 },
  { id: 'queens', label: '04 / HARBOURFRONT', sub: 'Queens Quay W', x: 110, z: 360, layer: 0 },
];

function seededRand(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function classifyTorontoRoad(
  road: RoadSegment,
  isElevated: boolean
): { lanes: 2 | 3 | 4; halfW: number } {
  const n = (road.name || '').toLowerCase();
  if (isElevated || road.type === 'motorway' || road.type === 'trunk') {
    return { lanes: 3, halfW: 5.8 }; // 3 lanes per Gardiner direction (6 total across both decks)
  }
  if (
    road.type === 'primary' ||
    road.type === 'secondary' ||
    /spadina|university|lake shore|queens quay|bay|yonge|jarvis|front|king|queen|bremner|adelaide|richmond|dundas|bathurst|york/i.test(
      n
    )
  ) {
    return { lanes: road.oneway ? 3 : 4, halfW: road.oneway ? 4.8 : 6.4 };
  }
  return { lanes: 2, halfW: 4.1 };
}

function createTorontoLaneTexture(lanes: 2 | 3 | 4, oneway: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = lanes === 3 ? '#141922' : '#171d27';
  ctx.fillRect(0, 0, 512, 512);

  const rand = seededRand(lanes * 137 + (oneway ? 19 : 0));
  for (let i = 0; i < 3600; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(rand() * 512, rand() * 512, 2, 2);
  }

  // Shoulders / concrete sidewalks
  const shoulderW = lanes === 3 ? 42 : 28;
  ctx.fillStyle = lanes === 3 ? '#222936' : '#333d4d';
  ctx.fillRect(0, 0, shoulderW, 512);
  ctx.fillRect(512 - shoulderW, 0, shoulderW, 512);

  // Curb shadow line on surface streets
  if (lanes !== 3) {
    ctx.fillStyle = '#0c1017';
    ctx.fillRect(shoulderW, 0, 3, 512);
    ctx.fillRect(512 - shoulderW - 3, 0, 3, 512);
  }

  const innerLeft = shoulderW + 5;
  const innerRight = 512 - shoulderW - 5;
  const laneW = (innerRight - innerLeft) / lanes;

  // Left edge: solid yellow on highway/one-way, white on two-way streets
  ctx.fillStyle = lanes === 3 || oneway ? '#f59e0b' : 'rgba(248, 250, 252, 0.8)';
  ctx.fillRect(innerLeft, 0, 5, 512);

  // Right edge: solid white
  ctx.fillStyle = 'rgba(248, 250, 252, 0.86)';
  ctx.fillRect(innerRight - 5, 0, 5, 512);

  const dashPeriod = lanes === 3 ? 128 : 96;
  const dashLen = lanes === 3 ? 60 : 44;

  for (let i = 1; i < lanes; i++) {
    const x = innerLeft + i * laneW;
    if (!oneway && lanes % 2 === 0 && i === lanes / 2) {
      // Ontario HTA double solid yellow centerline
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(x - 4.5, 0, 3, 512);
      ctx.fillRect(x + 1.5, 0, 3, 512);
    } else {
      ctx.fillStyle = 'rgba(248, 250, 252, 0.82)';
      for (let y = 12; y < 512; y += dashPeriod) {
        ctx.fillRect(x - 2, y, 4, dashLen);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, lanes === 3 ? 7 : 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 16;
  return tex;
}

function createFacadeVariant(seed: number, style: 'glass' | 'stone' | 'brick'): THREE.CanvasTexture {
  const rand = seededRand(seed * 97 + 13);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const palettes = {
    glass: ['#132538', '#1a324a', '#0f1f30', '#203a57'],
    stone: ['#353f4d', '#424e5e', '#2b3440', '#4d5a6b'],
    brick: ['#543832', '#47312c', '#61423b', '#3d2c28'],
  };
  const baseList = palettes[style];
  ctx.fillStyle = baseList[Math.floor(rand() * baseList.length)];
  ctx.fillRect(0, 0, 256, 512);

  // Warm retail lobby band at street level
  ctx.fillStyle = 'rgba(255, 224, 160, 0.34)';
  ctx.fillRect(0, 474, 256, 38);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  for (let x = 0; x < 256; x += 32) ctx.fillRect(x, 0, 1, 512);
  for (let y = 0; y < 512; y += 16) ctx.fillRect(0, y, 256, 2);

  const cols = style === 'glass' ? 8 : 6;
  const colW = 256 / cols;
  const rowH = style === 'brick' ? 20 : 14;
  const litProb = style === 'glass' ? 0.38 : style === 'stone' ? 0.24 : 0.16;

  for (let y = 6; y < 468; y += rowH) {
    const floorLit = rand() < 0.26;
    for (let c = 0; c < cols; c++) {
      const x = c * colW + 4;
      const w = colW - 8;
      const r = rand();
      if (r < litProb * (floorLit ? 1.5 : 0.68)) {
        ctx.fillStyle =
          r < litProb * 0.48 ? 'rgba(255, 228, 168, 0.72)' : 'rgba(186, 230, 253, 0.46)';
      } else {
        ctx.fillStyle = 'rgba(8, 12, 22, 0.65)';
      }
      ctx.fillRect(x, y, w, rowH - 5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createIntersectionTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#171d27';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
  ctx.fillRect(34, 6, 188, 5);
  ctx.fillRect(34, 245, 188, 5);
  for (let x = 40; x < 214; x += 22) {
    ctx.fillRect(x, 16, 11, 22);
    ctx.fillRect(x, 218, 11, 22);
  }
  ctx.fillRect(6, 34, 5, 188);
  ctx.fillRect(245, 34, 5, 188);
  for (let y = 40; y < 214; y += 22) {
    ctx.fillRect(16, y, 22, 11);
    ctx.fillRect(218, y, 22, 11);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createHighwaySignTexture(topLine: string, subLine: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#065f46';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#ecfdf5';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 23px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(topLine, 256, 58);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 17px monospace';
  ctx.fillText(subLine, 256, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRunwayTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#242b38';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.fillRect(10, 0, 6, 256);
  ctx.fillRect(240, 0, 6, 256);

  ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
  for (let y = 14; y < 256; y += 64) {
    ctx.fillRect(124, y, 8, 34);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 12);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

type CarRig = {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontLeftPivot: THREE.Group;
  frontRightPivot: THREE.Group;
  wheels: THREE.Mesh[];
  brakeMat: THREE.MeshBasicMaterial;
};

function createSculptedCar(
  primaryColor: string,
  variant: 'player' | 'car' | 'taxi' | 'police'
): CarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Sculpted fastback coupe silhouette (extruded laterally with smooth bevels)
  const profile = new THREE.Shape();
  profile.moveTo(-2.06, 0.34);
  profile.lineTo(-2.03, 0.6);
  profile.quadraticCurveTo(-1.82, 0.78, -1.12, 0.85); // sculpted hood
  profile.lineTo(-0.46, 1.25); // raked windshield
  profile.quadraticCurveTo(0.06, 1.32, 0.62, 1.24); // curved roofline
  profile.lineTo(1.44, 0.88); // fastback rear glass
  profile.lineTo(1.98, 0.82); // trunk deck
  profile.lineTo(2.06, 0.42); // rear bumper/diffuser
  profile.lineTo(-2.06, 0.34);

  const bodyGeo = new THREE.ExtrudeGeometry(profile, {
    depth: 1.54,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.08,
    bevelSegments: 3,
  });
  bodyGeo.rotateY(Math.PI / 2);
  bodyGeo.translate(-0.77, 0, 0);
  bodyGeo.computeVertexNormals();

  const paintMat = new THREE.MeshStandardMaterial({
    color: variant === 'player' ? '#f1f5f9' : primaryColor,
    metalness: 0.76,
    roughness: 0.18,
  });
  bodyGroup.add(new THREE.Mesh(bodyGeo, paintMat));

  // Tinted greenhouse glass canopy
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#080d17',
    metalness: 0.94,
    roughness: 0.06,
  });
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.37, 1.84), glassMat);
  cabin.position.set(0, 1.05, 0.06);
  cabin.rotation.x = -0.05;
  bodyGroup.add(cabin);

  // Lower carbon splitter, side skirts & rear diffuser
  const trimMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.55, metalness: 0.4 });
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.09, 4.18), trimMat);
  splitter.position.set(0, 0.33, 0);
  bodyGroup.add(splitter);

  // Front grille intake
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.18, 0.08), trimMat);
  grille.position.set(0, 0.46, -2.06);
  bodyGroup.add(grille);

  // Side mirrors
  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.14), paintMat);
    mirror.position.set(side * 0.93, 0.88, -0.52);
    bodyGroup.add(mirror);
  }

  // Sleek LED headlights
  const hlMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
  for (const hx of [-0.58, 0.58]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, 0.08), hlMat);
    hl.position.set(hx, 0.62, -2.06);
    hl.rotation.y = hx < 0 ? 0.14 : -0.14;
    bodyGroup.add(hl);
  }

  // Full-width LED taillight bar (brightens on braking)
  const brakeMat = new THREE.MeshBasicMaterial({ color: '#dc2626' });
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 0.08), brakeMat);
  tailBar.position.set(0, 0.72, 2.06);
  bodyGroup.add(tailBar);

  if (variant === 'player') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.05, 0.2), trimMat);
    wing.position.set(0, 0.95, 1.88);
    const rimMetal = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.2 });
    const exhaustL = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.14, 10).rotateX(Math.PI / 2),
      rimMetal
    );
    exhaustL.position.set(-0.48, 0.36, 2.08);
    const exhaustR = exhaustL.clone();
    exhaustR.position.set(0.48, 0.36, 2.08);
    bodyGroup.add(wing, exhaustL, exhaustR);

    // Subtle ground headlight beam cone
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 16).rotateX(-Math.PI / 2), beamMat);
    beam.position.set(0, 0.06, -9.8);
    root.add(beam);
  } else if (variant === 'taxi') {
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.15, 0.22),
      new THREE.MeshBasicMaterial({ color: '#fb923c' })
    );
    sign.position.set(0, 1.36, 0.05);
    bodyGroup.add(sign);
  } else if (variant === 'police') {
    const redBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.1, 0.18),
      new THREE.MeshBasicMaterial({ color: '#ef4444' })
    );
    redBar.position.set(-0.24, 1.36, 0.05);
    const blueBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.1, 0.18),
      new THREE.MeshBasicMaterial({ color: '#3b82f6' })
    );
    blueBar.position.set(0.24, 1.36, 0.05);
    bodyGroup.add(redBar, blueBar);
  }

  // Wheels with steering pivots on the front axle
  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.25, 20).rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.26, 12).rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: '#0b0f17', roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.88, roughness: 0.2 });

  const wheels: THREE.Mesh[] = [];
  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(-0.84, 0.36, -1.26);
  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(0.84, 0.36, -1.26);
  root.add(frontLeftPivot, frontRightPivot);

  const makeWheel = () => {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    tire.add(rim);
    wheels.push(tire);
    return tire;
  };

  frontLeftPivot.add(makeWheel());
  frontRightPivot.add(makeWheel());

  const rearLeft = makeWheel();
  rearLeft.position.set(-0.84, 0.36, 1.26);
  const rearRight = makeWheel();
  rearRight.position.set(0.84, 0.36, 1.26);
  root.add(rearLeft, rearRight);

  return { root, bodyGroup, frontLeftPivot, frontRightPivot, wheels, brakeMat };
}

function buildTrafficMesh(
  kind: 'car' | 'taxi' | 'police' | 'streetcar',
  colorHex: string
): THREE.Group {
  if (kind !== 'streetcar') return createSculptedCar(colorHex, kind).root;

  const g = new THREE.Group();
  const lower = new THREE.Mesh(
    new THREE.BoxGeometry(2.25, 1.35, 13.0),
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35, metalness: 0.3 })
  );
  lower.position.y = 0.88;
  const upper = new THREE.Mesh(
    new THREE.BoxGeometry(2.15, 1.15, 12.6),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.3 })
  );
  upper.position.y = 2.08;
  const windows = new THREE.Mesh(
    new THREE.BoxGeometry(2.22, 0.68, 11.6),
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15, metalness: 0.8 })
  );
  windows.position.y = 2.04;
  const hl = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.22, 0.14),
    new THREE.MeshBasicMaterial({ color: '#fef08a' })
  );
  hl.position.set(0, 1.0, -6.52);
  g.add(lower, upper, windows, hl);
  return g;
}

function closestPointOnSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + t * vx;
  const cz = az + t * vz;
  const dx = px - cx;
  const dz = pz - cz;
  return { cx, cz, t, distSq: dx * dx + dz * dz };
}

function pointInPolygon(px: number, pz: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    const intersect = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export default function Home() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const radarRef = useRef<HTMLCanvasElement | null>(null);
  const [entered, setEntered] = useState(false);
  const [hud, setHud] = useState({
    speedKmh: 0,
    gear: 'P' as 'P' | 'R' | 'D',
    elevationM: 0.6,
    streetName: 'Bremner Blvd',
    laneLabel: '4-LANE AVENUE',
    speedLimit: 50,
    onGardiner: false,
    cameraMode: 'chase' as 'chase' | 'hood' | 'orbit',
    activeZone: 'bremner',
    demerits: 0,
    wantedStars: 0,
    infractions: [] as InfractionEvent[],
    ready: false,
  });

  const cameraModeRef = useRef<'chase' | 'hood' | 'orbit'>('chase');
  const teleportRef = useRef<{ seq: number; zone: PresetZone | null }>({ seq: 0, zone: null });
  const deckToggleRef = useRef(0);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let animationId = 0;
    let disposed = false;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#09111f', 0.000038);

    const skyGeo = new THREE.SphereGeometry(14000, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        zenith: { value: new THREE.Color('#09172e') },
        midSky: { value: new THREE.Color('#244773') },
        horizon: { value: new THREE.Color('#e08452') },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 zenith;
        uniform vec3 midSky;
        uniform vec3 horizon;
        varying vec3 vWorldPos;
        void main() {
          vec3 d = normalize(vWorldPos);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 lower = mix(horizon, midSky, smoothstep(0.0, 0.22, h));
          vec3 col = mix(lower, zenith, smoothstep(0.18, 0.75, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    scene.add(new THREE.Mesh(skyGeo, skyMat));

    const camera = new THREE.PerspectiveCamera(
      52,
      container.clientWidth / container.clientHeight,
      0.5,
      28000
    );
    camera.position.set(-18, 13, 205);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.28;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;

    scene.add(new THREE.HemisphereLight('#e0f2fe', '#1e293b', 1.55));
    const sun = new THREE.DirectionalLight('#ffedd5', 2.6);
    sun.position.set(1900, 1500, -1450);
    scene.add(sun);

    const lake = new THREE.Mesh(
      new THREE.PlaneGeometry(32000, 32000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#0a2e4a', roughness: 0.2, metalness: 0.75 })
    );
    lake.position.y = -2.0;
    scene.add(lake);

    const land = new THREE.Mesh(
      new THREE.PlaneGeometry(6600, 4200).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#0b1019', roughness: 0.96 })
    );
    land.position.set(0, -0.45, -1715);
    scene.add(land);

    const seawall = new THREE.Mesh(
      new THREE.BoxGeometry(6600, 2.4, 8),
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.75 })
    );
    seawall.position.set(0, -0.8, 385);
    scene.add(seawall);

    // Hero Toronto landmarks (CN Tower + Financial Core towers)
    const towerGroup = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(4.5, 14.5, 440, 24),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.42, metalness: 0.38 })
    );
    shaft.position.y = 220;
    const pod = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 12, 24, 28),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.28, metalness: 0.52 })
    );
    pod.position.y = 355;
    const podRing = new THREE.Mesh(
      new THREE.TorusGeometry(17.6, 1.0, 10, 32).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#f59e0b' })
    );
    podRing.position.y = 358;
    const beaconMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      emissive: '#ef4444',
      emissiveIntensity: 0.85,
    });
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 3.4, 120, 12), beaconMat);
    antenna.position.y = 495;
    towerGroup.add(shaft, pod, podRing, antenna);
    scene.add(towerGroup);

    const fcpTower = new THREE.Mesh(
      new THREE.BoxGeometry(52, 298, 52),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.35, metalness: 0.25 })
    );
    fcpTower.position.set(275, 149, -310);
    const tdTower = new THREE.Mesh(
      new THREE.BoxGeometry(48, 223, 34),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.25, metalness: 0.78 })
    );
    tdTower.position.set(345, 111.5, -245);
    scene.add(fcpTower, tdTower);

    const playerRig = createSculptedCar('#f8fafc', 'player');
    const car = playerRig.root;
    car.position.set(-18, 0.62, 185);
    scene.add(car);

    const colliders: BuildingCollider[] = [];
    const groundSamples: RoadSample[] = [];
    const elevatedSamples: RoadSample[] = [];
    const gardinerPolylines: [number, number][][] = [];
    const localPolylines: [number, number][][] = [];
    const signalNodes: SignalNode[] = [];
    const npcs: NpcVehicle[] = [];
    const drivablePaths: DrivablePath[] = [];

    const keys = new Set<string>();
    const clearKeys = () => keys.clear();
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }
      keys.add(k);
      if (k === 'c') {
        const order: ('chase' | 'hood' | 'orbit')[] = ['chase', 'hood', 'orbit'];
        const next = order[(order.indexOf(cameraModeRef.current) + 1) % order.length];
        cameraModeRef.current = next;
        setHud((prev) => ({ ...prev, cameraMode: next }));
      }
      if (k === 'r') {
        teleportRef.current = { seq: teleportRef.current.seq + 1, zone: PRESET_ZONES[0] };
      }
      if (k === 'e') deckToggleRef.current += 1;
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', clearKeys);

    const roadMaterials = new Map<string, THREE.MeshStandardMaterial>();
    const getRoadMaterial = (lanes: 2 | 3 | 4, oneway: boolean) => {
      const key = `${lanes}-${oneway ? '1w' : '2w'}`;
      let mat = roadMaterials.get(key);
      if (!mat) {
        const tex = createTorontoLaneTexture(lanes, oneway);
        mat = new THREE.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: new THREE.Color(0x0e141f),
          emissiveIntensity: 0.08,
          roughness: 0.82,
          side: THREE.DoubleSide,
        });
        roadMaterials.set(key, mat);
      }
      return mat;
    };

    const runwayTex = createRunwayTexture();
    const intersectionTex = createIntersectionTexture();
    const gardinerSigns = [
      ['EXIT 154 · SPADINA AVE', 'DOWNTOWN WEST / HARBOURFRONT'],
      ['EXIT 155 · YORK / BAY / YONGE', 'FINANCIAL DISTRICT'],
      ['EXIT 156 · JARVIS ST', 'ST. LAWRENCE / DISTILLERY'],
      ['GARDINER EXPY · QEW WEST', 'AIRPORT / HAMILTON'],
    ].map(([t, sub]) => new THREE.MeshBasicMaterial({ map: createHighwaySignTexture(t, sub) }));

    const facadePool: THREE.MeshStandardMaterial[] = ['glass', 'stone', 'brick'].flatMap((style) =>
      [1, 2, 3, 4].map(
        (n) =>
          new THREE.MeshStandardMaterial({
            map: createFacadeVariant(n * 31 + style.length * 17, style as 'glass' | 'stone' | 'brick'),
            roughness: style === 'glass' ? 0.28 : 0.72,
            metalness: style === 'glass' ? 0.52 : 0.14,
          })
      )
    );

    let speed = 0;
    let heading = 0;
    let driftAngle = 0;
    let steerVisual = 0;
    let pitchVisual = 0;
    let rollVisual = 0;
    let currentY = 0.62;
    let lastTime = performance.now();
    let hudAccum = 0;
    let activeLayer: 0 | 1 = 0;
    let demerits = 0;
    let infractionsList: InfractionEvent[] = [];
    let infSeq = 1;
    const infractionCooldowns = new Map<string, number>();

    const recordInfraction = (code: string, label: string, points: number, nowMs: number) => {
      const lastAt = infractionCooldowns.get(code) || 0;
      if (nowMs - lastAt < 4500) return;
      infractionCooldowns.set(code, nowMs);
      demerits += points;
      infractionsList = [{ id: infSeq++, code, label, points }, ...infractionsList].slice(0, 3);
    };

    const snapToNearestRoad = (targetX: number, targetZ: number, layer: 0 | 1) => {
      const pool = layer === 1 ? elevatedSamples : groundSamples;
      let best: RoadSample | null = null;
      let bestD = Infinity;
      for (const s of pool) {
        const mx = (s.ax + s.bx) * 0.5;
        const mz = (s.az + s.bz) * 0.5;
        const d = (mx - targetX) ** 2 + (mz - targetZ) ** 2;
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      if (best) {
        activeLayer = layer;
        const dx = best.bx - best.ax;
        const dz = best.bz - best.az;
        const len = Math.hypot(dx, dz) || 1;
        const laneShift = best.lanes === 3 ? 2.4 : 1.8;
        const rx = (-dz / len) * laneShift;
        const rz = (dx / len) * laneShift;
        const y = layer === 1 ? best.yStart + 0.15 : best.yStart;
        car.position.set((best.ax + best.bx) * 0.5 + rx, y, (best.az + best.bz) * 0.5 + rz);
        currentY = y;
        heading = Math.atan2(-dx, -dz);
        driftAngle = 0;
        car.rotation.y = heading;
        speed = 0;
      }
    };

    fetch('/maps/downtown-core.json')
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load map JSON (${res.status})`);
        return res.json() as Promise<MapData>;
      })
      .then((data) => {
        if (disposed) return;

        const intersectionMat = new THREE.MeshStandardMaterial({
          map: intersectionTex,
          emissiveMap: intersectionTex,
          emissive: new THREE.Color(0x0c1118),
          emissiveIntensity: 0.08,
          roughness: 0.9,
        });
        const pillarMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.8 });
        const runwayMat = new THREE.MeshStandardMaterial({
          map: runwayTex,
          roughness: 0.9,
          side: THREE.DoubleSide,
        });
        const lampPoleMat = new THREE.MeshStandardMaterial({
          color: '#475569',
          metalness: 0.6,
          roughness: 0.4,
        });
        const lampGlowMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });
        const railMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
        const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3728', roughness: 0.9 });
        const canopyMat = new THREE.MeshStandardMaterial({ color: '#244734', roughness: 0.85 });
        const canopyLightMat = new THREE.MeshStandardMaterial({ color: '#315c45', roughness: 0.85 });

        // Filter out noisy link ramps & duplicate service/unclassified split ways that create fork wedges
        const cleanRoads = data.roads.filter(
          (r) =>
            r.points.length >= 2 &&
            r.type !== 'motorway_link' &&
            r.type !== 'trunk_link' &&
            r.type !== 'service' &&
            r.type !== 'unclassified'
        );

        const nodeCounts = new Map<string, { x: number; z: number; count: number; angle: number }>();
        for (const road of cleanRoads) {
          const pts = road.points;
          const isRunway = road.type === 'runway' || road.type === 'taxiway';
          const isElevated = !isRunway && road.elevation > 1;
          if (
            !isElevated &&
            !isRunway &&
            (road.type === 'primary' || road.type === 'secondary' || road.type === 'tertiary')
          ) {
            for (const idx of [0, pts.length - 1]) {
              const [nx, nz] = pts[idx];
              const key = `${Math.round(nx / 12) * 12},${Math.round(nz / 12) * 12}`;
              const prev = nodeCounts.get(key);
              const nextPt = pts[idx === 0 ? 1 : pts.length - 2];
              const ang = Math.atan2(nextPt[0] - nx, nextPt[1] - nz);
              nodeCounts.set(key, { x: nx, z: nz, count: (prev?.count || 0) + 1, angle: ang });
            }
          }
        }

        const intersectionList: { x: number; z: number; angle: number }[] = [];
        for (const [, node] of nodeCounts) {
          if (node.count >= 2 && intersectionList.length < 95) {
            intersectionList.push({ x: node.x, z: node.z, angle: node.angle });
          }
        }

        const isNearIntersection = (px: number, pz: number, radius = 26) => {
          const r2 = radius * radius;
          for (let i = 0; i < intersectionList.length; i++) {
            const dx = intersectionList[i].x - px;
            const dz = intersectionList[i].z - pz;
            if (dx * dx + dz * dz < r2) return true;
          }
          return false;
        };

        for (const road of cleanRoads) {
          const pts = road.points;
          const isRunway = road.type === 'runway' || road.type === 'taxiway';
          const isElevated = !isRunway && road.elevation > 1;
          const microY = 0.55 + (road.id % 9) * 0.004;
          const baseY = isElevated ? 11.5 : microY;
          const { lanes, halfW: roadHalfW } = classifyTorontoRoad(road, isElevated);
          const halfW = isRunway ? Math.max(14, road.width * 1.1) : roadHalfW;

          if (!isRunway && pts.length >= 2) {
            const mid = pts[Math.floor(pts.length / 2)];
            drivablePaths.push({
              pts,
              isElevated,
              name: road.name,
              lanes,
              midX: mid[0],
              midZ: mid[1],
            });
          }

          if (isElevated) gardinerPolylines.push(pts);
          else if (!isRunway && lanes >= 3) localPolylines.push(pts);

          const positions: number[] = [];
          const uvs: number[] = [];
          const indices: number[] = [];
          const leftRail: THREE.Vector3[] = [];
          const rightRail: THREE.Vector3[] = [];
          let distSoFar = 0;

          for (let i = 0; i < pts.length; i++) {
            const [x, z] = pts[i];
            if (i > 0) distSoFar += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
            const prev = pts[Math.max(0, i - 1)];
            const next = pts[Math.min(pts.length - 1, i + 1)];
            let dx = next[0] - prev[0];
            let dz = next[1] - prev[1];
            const len = Math.hypot(dx, dz) || 1;
            dx /= len;
            dz /= len;

            const px = -dz * halfW;
            const pz = dx * halfW;
            positions.push(x + px, baseY, z + pz, x - px, baseY, z - pz);
            const v = distSoFar / (isRunway ? 60 : lanes === 3 ? 38 : 28);
            uvs.push(0, v, 1, v);

            if (isElevated) {
              leftRail.push(new THREE.Vector3(x + px, baseY + 0.65, z + pz));
              rightRail.push(new THREE.Vector3(x - px, baseY + 0.65, z - pz));
            }

            if (i < pts.length - 1) {
              const base = i * 2;
              indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
              const sample: RoadSample = {
                ax: x,
                az: z,
                bx: pts[i + 1][0],
                bz: pts[i + 1][1],
                yStart: baseY,
                halfW,
                name: road.name || (isRunway ? 'Billy Bishop YTZ' : 'Downtown St'),
                type: road.type,
                lanes,
                isElevated,
                oneway: road.oneway,
              };
              if (isElevated) elevatedSamples.push(sample);
              else groundSamples.push(sample);
            }

            if (isElevated && i % 6 === 0 && baseY > 4) {
              for (const side of [-1, 1]) {
                const col = new THREE.Mesh(new THREE.BoxGeometry(1.5, baseY - 0.4, 1.5), pillarMat);
                col.position.set(
                  x + -dz * (halfW + 1.0) * side,
                  (baseY - 0.4) * 0.5,
                  z + dx * (halfW + 1.0) * side
                );
                scene.add(col);
              }

              if (i % 34 === 0 && scene.children.length < 15000) {
                const gantry = new THREE.Group();
                const leftPost = new THREE.Mesh(
                  new THREE.CylinderGeometry(0.22, 0.25, 7, 8),
                  lampPoleMat
                );
                leftPost.position.set(halfW + 0.6, 3.5, 0);
                const rightPost = leftPost.clone();
                rightPost.position.set(-(halfW + 0.6), 3.5, 0);
                const crossbar = new THREE.Mesh(
                  new THREE.BoxGeometry(halfW * 2 + 1.6, 0.3, 0.3),
                  lampPoleMat
                );
                crossbar.position.set(0, 6.8, 0);
                const signBoard = new THREE.Mesh(
                  new THREE.BoxGeometry(11.2, 2.5, 0.25),
                  gardinerSigns[(road.id + i) % gardinerSigns.length]
                );
                signBoard.position.set(0, 6.4, 0);
                gantry.add(leftPost, rightPost, crossbar, signBoard);
                gantry.position.set(x, baseY, z);
                gantry.rotation.y = Math.atan2(dx, dz);
                scene.add(gantry);
              }
            }

            const segLen = Math.hypot(next[0] - prev[0], next[1] - prev[1]);
            if (
              !isElevated &&
              !isRunway &&
              lanes >= 3 &&
              segLen > 8 &&
              i % 9 === 0 &&
              !isNearIntersection(x, z, 28) &&
              scene.children.length < 15000
            ) {
              const pole = new THREE.Mesh(
                new THREE.CylinderGeometry(0.11, 0.15, 7.2, 6),
                lampPoleMat
              );
              pole.position.set(x + px * 0.96, baseY + 3.6, z + pz * 0.96);
              const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.22, 0.35), lampGlowMat);
              bulb.position.set(x + px * 0.88, baseY + 7.2, z + pz * 0.88);
              scene.add(pole, bulb);

              if (i % 18 === 0) {
                const tx = x - px * 1.08;
                const tz = z - pz * 1.08;
                const tree = new THREE.Group();
                const trunk = new THREE.Mesh(
                  new THREE.CylinderGeometry(0.18, 0.28, 3.0, 6),
                  trunkMat
                );
                trunk.position.y = 1.5;
                const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75, 1), canopyMat);
                c1.position.set(0, 3.7, 0);
                const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.3, 1), canopyLightMat);
                c2.position.set(0.8, 4.3, 0.5);
                const c3 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 1), canopyMat);
                c3.position.set(-0.7, 4.1, -0.5);
                tree.add(trunk, c1, c2, c3);
                tree.position.set(tx, baseY, tz);
                scene.add(tree);
              }
            }
          }

          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
          geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          geo.setIndex(indices);
          geo.computeVertexNormals();

          const mat = isRunway ? runwayMat : getRoadMaterial(lanes, road.oneway);
          scene.add(new THREE.Mesh(geo, mat));

          if (isElevated && leftRail.length > 1) {
            scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(leftRail), railMat));
            scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rightRail), railMat));
          }
        }

        // Clean Intersection Aprons + Corner Traffic Signals
        const poleBoxGeo = new THREE.BoxGeometry(0.42, 1.25, 0.32);
        const bulbGeo = new THREE.SphereGeometry(0.13, 8, 8);
        const housingMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.5 });

        for (const node of intersectionList) {
          const apron = new THREE.Mesh(
            new THREE.PlaneGeometry(14.5, 14.5).rotateX(-Math.PI / 2),
            intersectionMat
          );
          apron.position.set(node.x, 0.615, node.z);
          apron.rotation.y = node.angle;
          scene.add(apron);

          const nsRed = new THREE.MeshBasicMaterial({ color: '#ef4444' });
          const nsYellow = new THREE.MeshBasicMaterial({ color: '#1f1606' });
          const nsGreen = new THREE.MeshBasicMaterial({ color: '#071f10' });
          const ewRed = new THREE.MeshBasicMaterial({ color: '#2a0909' });
          const ewYellow = new THREE.MeshBasicMaterial({ color: '#1f1606' });
          const ewGreen = new THREE.MeshBasicMaterial({ color: '#22c55e' });

          for (const side of [-1, 1]) {
            const sigGroup = new THREE.Group();
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 6.2, 6), lampPoleMat);
            post.position.set(0, 3.1, 0);
            const arm = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.13, 0.13), lampPoleMat);
            arm.position.set(-side * 1.8, 5.9, 0);

            const box = new THREE.Mesh(poleBoxGeo, housingMat);
            box.position.set(-side * 3.3, 5.45, 0);

            const rBulb = new THREE.Mesh(bulbGeo, side === 1 ? nsRed : ewRed);
            rBulb.position.set(-side * 3.3, 5.8, 0.17);
            const yBulb = new THREE.Mesh(bulbGeo, side === 1 ? nsYellow : ewYellow);
            yBulb.position.set(-side * 3.3, 5.45, 0.17);
            const gBulb = new THREE.Mesh(bulbGeo, side === 1 ? nsGreen : ewGreen);
            gBulb.position.set(-side * 3.3, 5.1, 0.17);

            sigGroup.add(post, arm, box, rBulb, yBulb, gBulb);
            sigGroup.position.set(node.x + side * 8.2, 0.58, node.z + side * 8.2);
            sigGroup.rotation.y = node.angle + (side === 1 ? 0 : Math.PI / 2);
            scene.add(sigGroup);
          }

          signalNodes.push({
            x: node.x,
            z: node.z,
            phaseOffset: Math.abs(Math.round(node.x + node.z)) % 18,
            nsGreenActive: false,
            ewGreenActive: true,
            nsRed,
            nsYellow,
            nsGreen,
            ewRed,
            ewYellow,
            ewGreen,
          });
        }

        // Spawn 450 dense sector-recycled vehicles (cars, Beck taxis, TPS cruisers, TTC streetcars)
        const npcColors = ['#94a3b8', '#1e293b', '#38bdf8', '#e2e8f0', '#475569', '#0f172a', '#cbd5e1'];
        if (drivablePaths.length > 0) {
          for (let i = 0; i < 450; i++) {
            const item = drivablePaths[(i * 7 + Math.floor(i / 15)) % drivablePaths.length];
            const isStreetcar =
              !item.isElevated &&
              i % 10 === 0 &&
              /king|queen|spadina|college|dundas|bathurst|queens quay/i.test(item.name || '');
            const kind: 'car' | 'taxi' | 'police' | 'streetcar' = isStreetcar
              ? 'streetcar'
              : i % 7 === 0
                ? 'taxi'
                : i % 13 === 0
                  ? 'police'
                  : 'car';
            const color =
              kind === 'taxi'
                ? '#eab308'
                : kind === 'police'
                  ? '#f8fafc'
                  : npcColors[i % npcColors.length];
            const mesh = buildTrafficMesh(kind, color);
            const y = item.isElevated ? 11.65 : 0.62;
            const segIdx = Math.floor(((i * 0.29) % 1) * Math.max(1, item.pts.length - 1));
            const [ax, az] = item.pts[segIdx];
            mesh.position.set(ax, y, az);
            scene.add(mesh);

            const outerLane = i % 2 === 1 && item.lanes >= 3;
            const laneOffset = isStreetcar
              ? 0.5
              : item.lanes === 3
                ? i % 3 === 0
                  ? -3.4
                  : i % 3 === 1
                    ? 0
                    : 3.4
                : outerLane
                  ? 3.8
                  : 1.5;

            npcs.push({
              mesh,
              path: item.pts,
              segIdx,
              t: (i * 0.17) % 1,
              speed: item.isElevated ? 25 : 12,
              maxSpeed: item.isElevated ? 28 : isStreetcar ? 10 : 14,
              laneOffset,
              kind,
              y,
              isElevated: item.isElevated,
            });
          }
        }

        const roofMat = new THREE.MeshStandardMaterial({ color: '#1b2433', roughness: 0.88 });
        const plinthMat = new THREE.MeshStandardMaterial({ color: '#27303f', roughness: 0.92 });

        for (let idxB = 0; idxB < data.buildings.length; idxB++) {
          const bldg = data.buildings[idxB];
          if (bldg.footprint.length < 3) continue;

          let minX = Infinity;
          let maxX = -Infinity;
          let minZ = Infinity;
          let maxZ = -Infinity;
          const shape = new THREE.Shape();

          bldg.footprint.forEach(([x, z], idx) => {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (z < minZ) minZ = z;
            if (z > maxZ) maxZ = z;
            if (idx === 0) shape.moveTo(x, -z);
            else shape.lineTo(x, -z);
          });
          shape.closePath();

          colliders.push({
            minX: minX - 2,
            maxX: maxX + 2,
            minZ: minZ - 2,
            maxZ: maxZ + 2,
            height: bldg.height,
            footprint: bldg.footprint,
          });

          try {
            const geo = new THREE.ExtrudeGeometry(shape, {
              depth: bldg.height,
              bevelEnabled: bldg.height > 40,
              bevelThickness: 0.9,
              bevelSize: 0.6,
              bevelSegments: 1,
            });
            geo.rotateX(-Math.PI / 2);

            const pos = geo.attributes.position;
            const uv = geo.attributes.uv;
            const scale = 0.025 + (idxB % 5) * 0.005;
            for (let i = 0; i < pos.count; i++) {
              uv.setXY(i, (pos.getX(i) + pos.getZ(i)) * scale, pos.getY(i) * scale);
            }
            uv.needsUpdate = true;

            const bucket = bldg.height > 120 ? 0 : bldg.height > 42 ? 4 : 8;
            const sideMat = facadePool[bucket + (idxB % 4)];
            scene.add(new THREE.Mesh(geo, [roofMat, sideMat]));

            // Concrete sidewalk plinth framing the building footprint
            if (idxB % 2 === 0 && bldg.height > 12) {
              const padW = Math.min(90, maxX - minX + 6);
              const padD = Math.min(90, maxZ - minZ + 6);
              const pad = new THREE.Mesh(new THREE.BoxGeometry(padW, 0.48, padD), plinthMat);
              pad.position.set((minX + maxX) * 0.5, 0.24, (minZ + maxZ) * 0.5);
              scene.add(pad);
            }
          } catch {
            // Skip malformed OSM footprints
          }
        }

        snapToNearestRoad(PRESET_ZONES[0].x, PRESET_ZONES[0].z, 0);
        setHud((prev) => ({ ...prev, ready: true }));
      })
      .catch(() => {
        if (!disposed) setHud((prev) => ({ ...prev, streetName: 'MAP LOAD ERROR' }));
      });

    const sampleRoadAt = (x: number, z: number) => {
      const pool = activeLayer === 1 ? elevatedSamples : groundSamples;
      let bestY = 0.62;
      let bestDistSq = Infinity;
      let bestName = '';
      let bestLanes: 2 | 3 | 4 = activeLayer === 1 ? 3 : 4;
      let bestLimit = activeLayer === 1 ? 100 : 50;
      let wrongWay = false;
      let foundOnLayer = false;

      const carFwdX = -Math.sin(heading);
      const carFwdZ = -Math.cos(heading);

      for (let i = 0; i < pool.length; i++) {
        const s = pool[i];
        const { distSq } = closestPointOnSegment(x, z, s.ax, s.az, s.bx, s.bz);
        if (distSq <= s.halfW * s.halfW && distSq < bestDistSq) {
          bestDistSq = distSq;
          bestY = s.yStart;
          bestName = s.name;
          bestLanes = s.lanes;
          bestLimit = activeLayer === 1 ? 100 : s.lanes >= 3 ? 60 : 50;
          foundOnLayer = true;

          if (s.oneway) {
            const sdx = s.bx - s.ax;
            const sdz = s.bz - s.az;
            const slen = Math.hypot(sdx, sdz) || 1;
            const dot = (carFwdX * sdx + carFwdZ * sdz) / slen;
            wrongWay = dot < -0.55;
          }
        }
      }

      if (activeLayer === 1 && !foundOnLayer) {
        activeLayer = 0;
        return sampleRoadAt(x, z);
      }

      return {
        y: foundOnLayer ? bestY : 0.62,
        name: bestName,
        lanes: bestLanes,
        limit: bestLimit,
        wrongWay,
        isElevated: activeLayer === 1,
      };
    };

    const drawRadar = (cx: number, cz: number, carHeading: number) => {
      const canvas = radarRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const size = canvas.width;
      const half = size * 0.5;
      const scale = 0.16;

      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = '#070b12';
      ctx.fillRect(0, 0, size, size);

      ctx.save();
      ctx.translate(half, half);
      ctx.rotate(carHeading);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1.25;
      for (const poly of localPolylines) {
        ctx.beginPath();
        poly.forEach(([px, pz], idx) => {
          const rx = (px - cx) * scale;
          const rz = (pz - cz) * scale;
          if (idx === 0) ctx.moveTo(rx, rz);
          else ctx.lineTo(rx, rz);
        });
        ctx.stroke();
      }

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.4;
      for (const poly of gardinerPolylines) {
        ctx.beginPath();
        poly.forEach(([px, pz], idx) => {
          const rx = (px - cx) * scale;
          const rz = (pz - cz) * scale;
          if (idx === 0) ctx.moveTo(rx, rz);
          else ctx.lineTo(rx, rz);
        });
        ctx.stroke();
      }

      for (const npc of npcs) {
        const rx = (npc.mesh.position.x - cx) * scale;
        const rz = (npc.mesh.position.z - cz) * scale;
        if (Math.abs(rx) < half && Math.abs(rz) < half) {
          ctx.fillStyle =
            npc.kind === 'streetcar'
              ? '#ef4444'
              : npc.kind === 'police'
                ? '#60a5fa'
                : npc.kind === 'taxi'
                  ? '#facc15'
                  : '#94a3b8';
          ctx.fillRect(rx - 1.8, rz - 1.8, 3.6, 3.6);
        }
      }

      ctx.restore();

      ctx.save();
      ctx.translate(half, half);
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(4.2, 5);
      ctx.lineTo(0, 2.2);
      ctx.lineTo(-4.2, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    const chasePos = new THREE.Vector3();
    const lookPos = new THREE.Vector3();
    let lastTeleportSeq = 0;
    let lastDeckToggle = 0;
    let activeStreet = 'Bremner Blvd';
    let activeLaneLabel = '4-LANE AVENUE';
    let activeLimit = 50;
    let onGardiner = false;
    let recycleCursor = 0;

    const animate = (now: number) => {
      animationId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const sec = now * 0.001;
      beaconMat.emissiveIntensity = 0.4 + 0.6 * Math.abs(Math.sin(sec * 2.5));

      for (let i = 0; i < signalNodes.length; i++) {
        const sig = signalNodes[i];
        const t = (sec + sig.phaseOffset) % 18;
        if (t < 7.5) {
          sig.nsGreenActive = true;
          sig.ewGreenActive = false;
          sig.nsGreen.color.set('#22c55e');
          sig.nsYellow.color.set('#1f1606');
          sig.nsRed.color.set('#2a0909');
          sig.ewGreen.color.set('#071f10');
          sig.ewYellow.color.set('#1f1606');
          sig.ewRed.color.set('#ef4444');
        } else if (t < 9) {
          sig.nsGreenActive = false;
          sig.ewGreenActive = false;
          sig.nsGreen.color.set('#071f10');
          sig.nsYellow.color.set('#facc15');
          sig.nsRed.color.set('#2a0909');
          sig.ewGreen.color.set('#071f10');
          sig.ewYellow.color.set('#1f1606');
          sig.ewRed.color.set('#ef4444');
        } else if (t < 16.5) {
          sig.nsGreenActive = false;
          sig.ewGreenActive = true;
          sig.nsGreen.color.set('#071f10');
          sig.nsYellow.color.set('#1f1606');
          sig.nsRed.color.set('#ef4444');
          sig.ewGreen.color.set('#22c55e');
          sig.ewYellow.color.set('#1f1606');
          sig.ewRed.color.set('#2a0909');
        } else {
          sig.nsGreenActive = false;
          sig.ewGreenActive = false;
          sig.nsGreen.color.set('#071f10');
          sig.nsYellow.color.set('#1f1606');
          sig.nsRed.color.set('#ef4444');
          sig.ewGreen.color.set('#071f10');
          sig.ewYellow.color.set('#facc15');
          sig.ewRed.color.set('#2a0909');
        }
      }

      // Recycle far-away NPCs onto active corridors near the player so avenues are always lively
      if (npcs.length > 0 && drivablePaths.length > 0) {
        for (let step = 0; step < 6; step++) {
          const idx = (recycleCursor + step) % npcs.length;
          const npc = npcs[idx];
          const distToPlayer = Math.hypot(
            npc.mesh.position.x - car.position.x,
            npc.mesh.position.z - car.position.z
          );
          if (distToPlayer > 520) {
            const candidate = drivablePaths[(idx * 13 + Math.floor(sec * 7)) % drivablePaths.length];
            const dCand = Math.hypot(candidate.midX - car.position.x, candidate.midZ - car.position.z);
            if (dCand < 380 && dCand > 55) {
              npc.path = candidate.pts;
              npc.segIdx = 0;
              npc.t = 0.1;
              npc.isElevated = candidate.isElevated;
              npc.y = candidate.isElevated ? 11.65 : 0.62;
              npc.maxSpeed = candidate.isElevated ? 28 : npc.kind === 'streetcar' ? 10 : 14;
            }
          }
        }
        recycleCursor = (recycleCursor + 6) % npcs.length;
      }

      for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i];
        const a = npc.path[npc.segIdx];
        const b = npc.path[(npc.segIdx + 1) % npc.path.length];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const segLen = Math.hypot(dx, dz) || 1;
        const dirX = dx / segLen;
        const dirZ = dz / segLen;

        let blocked = false;
        const nx = npc.mesh.position.x;
        const nz = npc.mesh.position.z;

        if (
          Math.hypot(nx - car.position.x, nz - car.position.z) <
            (npc.kind === 'streetcar' ? 13 : 8.5) &&
          Math.abs(npc.y - currentY) < 3
        ) {
          blocked = true;
        }

        if (!blocked && npc.y < 4) {
          for (let s = 0; s < signalNodes.length; s++) {
            const sig = signalNodes[s];
            const dSig = Math.hypot(sig.x - nx, sig.z - nz);
            if (dSig < 13 && dSig > 4) {
              const movingNS = Math.abs(dirZ) >= Math.abs(dirX);
              const hasGreen = movingNS ? sig.nsGreenActive : sig.ewGreenActive;
              if (!hasGreen) {
                blocked = true;
                break;
              }
            }
          }
        }

        const targetSpd = blocked ? 0 : npc.maxSpeed;
        npc.speed += (targetSpd - npc.speed) * Math.min(1, dt * 4);
        npc.t += (npc.speed * dt) / segLen;

        if (npc.t >= 1) {
          npc.t = 0;
          npc.segIdx = (npc.segIdx + 1) % Math.max(1, npc.path.length - 1);
        }

        const rx = -dirZ * npc.laneOffset;
        const rz = dirX * npc.laneOffset;
        npc.mesh.position.set(a[0] + dx * npc.t + rx, npc.y, a[1] + dz * npc.t + rz);
        npc.mesh.rotation.y = Math.atan2(-dx, -dz);
      }

      if (teleportRef.current.seq !== lastTeleportSeq) {
        lastTeleportSeq = teleportRef.current.seq;
        clearKeys();
        const z = teleportRef.current.zone || PRESET_ZONES[0];
        snapToNearestRoad(z.x, z.z, z.layer);
      }

      if (deckToggleRef.current !== lastDeckToggle) {
        lastDeckToggle = deckToggleRef.current;
        if (activeLayer === 0) {
          snapToNearestRoad(car.position.x, car.position.z, 1);
          speed = 18;
        } else {
          activeLayer = 0;
          currentY = 0.62;
          car.position.y = 0.62;
        }
      }

      const forwardPressed = keys.has('w') || keys.has('arrowup');
      const reversePressed = keys.has('s') || keys.has('arrowdown');
      const handbrake = keys.has(' ');
      const steerInput =
        (keys.has('a') || keys.has('arrowleft') ? 1 : 0) -
        (keys.has('d') || keys.has('arrowright') ? 1 : 0);

      // Braking & acceleration dynamics
      const isBraking = handbrake || (reversePressed && speed > 1.5);
      playerRig.brakeMat.color.set(isBraking ? '#ff3b3b' : '#b91c1c');

      if (handbrake) {
        speed *= Math.pow(0.06, dt);
      } else if (forwardPressed) {
        speed += 46 * dt;
      } else if (reversePressed) {
        speed -= 52 * dt;
      } else {
        speed *= Math.pow(0.14, dt);
      }

      if (!forwardPressed && !reversePressed && Math.abs(speed) < 0.25) speed = 0;
      speed = Math.max(-24, Math.min(92, speed));

      // Speed-sensitive steering + handbrake drift slip
      const speedFactor = Math.min(1, Math.abs(speed) / 8);
      const highSpeedDamp = 1 - Math.min(0.42, Math.abs(speed) / 145);
      const driftMult = handbrake && Math.abs(speed) > 10 ? 1.48 : 1.0;

      if (Math.abs(speed) > 0.35) {
        heading +=
          steerInput *
          2.25 *
          speedFactor *
          highSpeedDamp *
          driftMult *
          (speed >= 0 ? 1 : -1) *
          dt;
      }

      const targetDrift = handbrake && Math.abs(speed) > 10 ? steerInput * 0.24 : 0;
      driftAngle += (targetDrift - driftAngle) * Math.min(1, dt * 8);

      // Visual wheel turn, wheel spin, and suspension pitch/roll
      steerVisual += (steerInput * 0.42 - steerVisual) * Math.min(1, dt * 12);
      playerRig.frontLeftPivot.rotation.y = steerVisual;
      playerRig.frontRightPivot.rotation.y = steerVisual;

      const wheelSpin = -(speed * dt) / 0.36;
      for (let w = 0; w < playerRig.wheels.length; w++) {
        playerRig.wheels[w].rotation.x += wheelSpin;
      }

      const targetPitch = forwardPressed ? -0.025 : isBraking ? 0.038 : 0;
      const targetRoll = -steerInput * Math.min(0.055, (Math.abs(speed) / 45) * 0.055);
      pitchVisual += (targetPitch - pitchVisual) * Math.min(1, dt * 10);
      rollVisual += (targetRoll - rollVisual) * Math.min(1, dt * 10);
      playerRig.bodyGroup.rotation.x = pitchVisual;
      playerRig.bodyGroup.rotation.z = rollVisual;

      const travelAngle = heading - driftAngle * 0.45;
      let nextX = car.position.x - Math.sin(travelAngle) * speed * dt;
      let nextZ = car.position.z - Math.cos(travelAngle) * speed * dt;

      const roadInfo = sampleRoadAt(nextX, nextZ);
      const targetY = roadInfo.isElevated ? roadInfo.y + 0.15 : roadInfo.y;
      currentY += (targetY - currentY) * Math.min(1, dt * 12);
      if (roadInfo.name) activeStreet = roadInfo.name;
      activeLaneLabel = `${roadInfo.lanes}-LANE ${
        roadInfo.isElevated ? 'EXPRESSWAY' : roadInfo.lanes >= 3 ? 'AVENUE' : 'STREET'
      }`;
      activeLimit = roadInfo.limit;
      onGardiner = roadInfo.isElevated || currentY > 6;

      const kmhNow = Math.abs(speed) * 3.6;
      if (kmhNow > activeLimit + 22) {
        recordInfraction('HTA-128', `SPEEDING (${Math.round(kmhNow)} IN ${activeLimit} ZONE)`, 3, now);
      }
      if (roadInfo.wrongWay && kmhNow > 18) {
        recordInfraction('HTA-153', 'WRONG-WAY ONE-WAY STREET', 3, now);
      }
      if (!onGardiner && kmhNow > 25) {
        const carFwdX = -Math.sin(heading);
        const carFwdZ = -Math.cos(heading);
        const movingNS = Math.abs(carFwdZ) >= Math.abs(carFwdX);
        for (let s = 0; s < signalNodes.length; s++) {
          const sig = signalNodes[s];
          if (Math.hypot(sig.x - nextX, sig.z - nextZ) < 6.5) {
            const hasGreen = movingNS ? sig.nsGreenActive : sig.ewGreenActive;
            if (!hasGreen) {
              recordInfraction('HTA-144', 'RED LIGHT CAMERA VIOLATION', 3, now);
            }
            break;
          }
        }
      }

      for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i];
        if (Math.abs(npc.y - currentY) > 2.5) continue;
        const hitDist = npc.kind === 'streetcar' ? 4.8 : 2.6;
        const dx = nextX - npc.mesh.position.x;
        const dz = nextZ - npc.mesh.position.z;
        const d = Math.hypot(dx, dz);
        if (d < hitDist && d > 0.01) {
          nextX += (dx / d) * (hitDist - d + 0.2);
          nextZ += (dz / d) * (hitDist - d + 0.2);
          speed *= -0.25;
          recordInfraction(
            'HTA-130',
            npc.kind === 'streetcar'
              ? 'TTC STREETCAR COLLISION'
              : npc.kind === 'police'
                ? 'TPS CRUISER COLLISION'
                : 'TRAFFIC COLLISION',
            4,
            now
          );
        }
      }

      const carRadius = 1.15;
      for (let i = 0; i < colliders.length; i++) {
        const b = colliders[i];
        if (nextX < b.minX || nextX > b.maxX || nextZ < b.minZ || nextZ > b.maxZ) continue;
        if (currentY > b.height + 1.5) continue;

        const fp = b.footprint;
        const inside = pointInPolygon(nextX, nextZ, fp);
        let bestDistSq = Infinity;
        let bestCx = nextX;
        let bestCz = nextZ;

        for (let j = 0; j < fp.length; j++) {
          const [ax, az] = fp[j];
          const [bx, bz] = fp[(j + 1) % fp.length];
          const { cx, cz, distSq } = closestPointOnSegment(nextX, nextZ, ax, az, bx, bz);
          if (distSq < bestDistSq) {
            bestDistSq = distSq;
            bestCx = cx;
            bestCz = cz;
          }
        }

        if (inside || bestDistSq < carRadius * carRadius) {
          const dist = Math.sqrt(bestDistSq) || 0.001;
          const dirX = inside ? (bestCx - nextX) / dist : (nextX - bestCx) / dist;
          const dirZ = inside ? (bestCz - nextZ) / dist : (nextZ - bestCz) / dist;
          const push = inside ? dist + carRadius + 0.25 : carRadius - dist + 0.15;
          nextX += dirX * push;
          nextZ += dirZ * push;
          speed *= 0.2;
        }
      }

      car.position.set(nextX, currentY, nextZ);
      car.rotation.y = heading + driftAngle;

      // Dynamic speed-FOV camera pull for sense of speed
      const targetFov = 50 + Math.min(18, (Math.abs(speed) / 85) * 18);
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
        camera.updateProjectionMatrix();
      }

      if (cameraModeRef.current === 'chase') {
        controls.enabled = false;
        chasePos.set(
          car.position.x + Math.sin(heading) * 11.5,
          car.position.y + 4.6,
          car.position.z + Math.cos(heading) * 11.5
        );
        camera.position.lerp(chasePos, 1 - Math.pow(0.0012, dt));
        lookPos.set(
          car.position.x - Math.sin(heading) * 17,
          car.position.y + 1.8,
          car.position.z - Math.cos(heading) * 17
        );
        camera.lookAt(lookPos);
      } else if (cameraModeRef.current === 'hood') {
        controls.enabled = false;
        camera.position.set(
          car.position.x - Math.sin(heading) * 0.32,
          car.position.y + 1.48,
          car.position.z - Math.cos(heading) * 0.32
        );
        lookPos.set(
          car.position.x - Math.sin(heading) * 28,
          car.position.y + 1.35,
          car.position.z - Math.cos(heading) * 28
        );
        camera.lookAt(lookPos);
      } else {
        controls.enabled = true;
        controls.update();
      }

      hudAccum += dt;
      if (hudAccum >= 0.07) {
        hudAccum = 0;
        drawRadar(nextX, nextZ, heading);
        const kmh = Math.round(Math.abs(speed) * 3.6);
        const gear = kmh === 0 ? 'P' : speed < 0 ? 'R' : 'D';
        const wantedStars = Math.min(5, Math.floor(demerits / 3));
        setHud((prev) => ({
          ...prev,
          speedKmh: kmh,
          gear,
          elevationM: Number(currentY.toFixed(1)),
          streetName: activeStreet,
          laneLabel: activeLaneLabel,
          speedLimit: activeLimit,
          onGardiner,
          demerits,
          wantedStars,
          infractions: infractionsList,
        }));
      }

      renderer.render(scene, camera);
    };
    animationId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(animationId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', clearKeys);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const isSpeeding = hud.speedKmh > hud.speedLimit + 10;

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#060b14] font-mono text-zinc-100 select-none">
      <div ref={mountRef} className="h-full w-full" />

      {!entered && (
        <div className="absolute inset-0 z-20 flex flex-col justify-between bg-gradient-to-t from-[#060b14] via-[#060b14]/55 to-transparent p-8 sm:p-12">
          <div className="flex items-center justify-between border-b border-white/15 pb-4 text-[11px] tracking-[0.22em] text-zinc-400 uppercase">
            <span>43.6426° N · 79.3871° W</span>
            <span>ONTARIO HTA TELEMETRY · 450 LIVE VEHICLES</span>
          </div>

          <div className="max-w-xl">
            <div className="text-xs tracking-[0.28em] text-amber-400 uppercase">
              TORONTO CORE DRIVING SIMULATOR
            </div>
            <h1 className="mt-2 font-sans text-4xl font-semibold tracking-tight text-white sm:text-6xl">
              GTA-SIM // YYZ
            </h1>
            <p className="mt-3 font-sans text-sm leading-relaxed text-zinc-300">
              Sculpted sport coupe with suspension &amp; drift dynamics, 3-lane Gardiner Expressways, clean Toronto avenues, dense local traffic, and live HTA enforcement.
            </p>
            <div className="mt-6 flex items-center gap-4">
              <button
                type="button"
                onClick={() => setEntered(true)}
                className="border border-amber-400 bg-amber-400 px-6 py-2.5 text-xs font-bold tracking-[0.2em] text-zinc-950 uppercase transition hover:bg-amber-300"
              >
                Enter Simulation
              </button>
              <span className="text-[11px] tracking-widest text-zinc-400 uppercase">
                {hud.ready ? 'MAP & TRAFFIC READY' : 'SPAWNING SECTORS...'}
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute top-0 right-0 left-0 flex items-start justify-between p-5">
        <div className="flex flex-col gap-2.5">
          <div className="flex items-stretch gap-3">
            <div className="border-l-2 border-amber-400 bg-[#070b12]/85 px-3.5 py-2 backdrop-blur-sm">
              <div className="text-[10px] tracking-[0.24em] text-zinc-400 uppercase">
                {hud.laneLabel}
              </div>
              <div className="mt-0.5 font-sans text-base font-semibold tracking-tight text-white">
                {hud.streetName}
              </div>
            </div>

            <div
              className={`flex flex-col items-center justify-center border-2 px-2.5 py-1 font-sans transition ${
                isSpeeding
                  ? 'border-rose-500 bg-rose-950/90 text-rose-100'
                  : 'border-zinc-900 bg-white text-zinc-950'
              }`}
            >
              <span className="text-[8px] font-extrabold tracking-tighter uppercase">MAX</span>
              <span className="text-lg leading-none font-black">{hud.speedLimit}</span>
              <span className="text-[7px] font-bold uppercase">km/h</span>
            </div>
          </div>

          <div className="border border-white/15 bg-[#070b12]/85 px-3 py-2 backdrop-blur-sm">
            <div className="flex items-center justify-between gap-4 text-[10px] tracking-widest uppercase">
              <span className="text-zinc-400">TPS PURSUIT</span>
              <span className="tracking-normal text-amber-400">
                {'★'.repeat(hud.wantedStars)}
                <span className="text-zinc-700">{'★'.repeat(5 - hud.wantedStars)}</span>
              </span>
              <span className="text-rose-400">{hud.demerits} PTS</span>
            </div>

            {hud.infractions.length > 0 && (
              <div className="mt-1.5 space-y-1 border-t border-white/10 pt-1.5">
                {hud.infractions.map((inf) => (
                  <div key={inf.id} className="flex items-center justify-between gap-3 text-[10px]">
                    <span className="font-bold text-rose-400">{inf.code}</span>
                    <span className="truncate text-zinc-200">{inf.label}</span>
                    <span className="text-amber-300">+{inf.points}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="pointer-events-auto hidden border border-white/15 bg-[#070b12]/85 backdrop-blur-sm md:flex">
          {PRESET_ZONES.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                teleportRef.current = { seq: teleportRef.current.seq + 1, zone: z };
                setHud((prev) => ({ ...prev, activeZone: z.id }));
              }}
              className={`border-r border-white/10 px-3.5 py-2 text-left transition last:border-r-0 ${
                hud.activeZone === z.id
                  ? 'bg-amber-400/15 text-amber-300'
                  : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
              }`}
            >
              <div className="text-[10px] font-bold tracking-wider">{z.label}</div>
              <div className="font-sans text-[10px] text-zinc-500">{z.sub}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-5 left-5 border border-white/15 bg-[#070b12]/90 p-1.5">
        <canvas ref={radarRef} width={132} height={132} className="block" />
        <div className="mt-1 flex justify-between px-0.5 text-[9px] tracking-[0.18em] text-zinc-500 uppercase">
          <span>450 LIVE</span>
          <span>N↑</span>
        </div>
      </div>

      <div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center border border-white/15 bg-[#070b12]/85 text-[11px] tracking-wider uppercase backdrop-blur-sm">
        <span className="border-r border-white/10 px-3 py-2 text-zinc-400">WASD + SPACE DRIFT</span>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            deckToggleRef.current += 1;
          }}
          className="border-r border-white/10 px-3 py-2 text-amber-300 transition hover:bg-amber-400/10"
        >
          [E] {hud.onGardiner ? 'STREET' : 'GARDINER'}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            const order: ('chase' | 'hood' | 'orbit')[] = ['chase', 'hood', 'orbit'];
            const next = order[(order.indexOf(cameraModeRef.current) + 1) % order.length];
            cameraModeRef.current = next;
            setHud((prev) => ({ ...prev, cameraMode: next }));
          }}
          className="border-r border-white/10 px-3 py-2 text-zinc-200 transition hover:bg-white/5"
        >
          [C] {hud.cameraMode}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            teleportRef.current = { seq: teleportRef.current.seq + 1, zone: PRESET_ZONES[0] };
          }}
          className="px-3 py-2 text-zinc-400 transition hover:bg-white/5 hover:text-zinc-200"
        >
          [R]
        </button>
      </div>

      <div className="pointer-events-none absolute right-5 bottom-5 w-44 border border-white/15 bg-[#070b12]/90 px-4 py-3">
        <div className="flex items-baseline justify-between">
          <div className="flex items-baseline gap-1.5 tabular-nums">
            <span
              className={`text-3xl font-bold tracking-tight ${
                isSpeeding ? 'text-rose-400' : 'text-white'
              }`}
            >
              {hud.speedKmh}
            </span>
            <span className="text-[10px] tracking-widest text-zinc-400">KM/H</span>
          </div>
          <span
            className={`border px-1.5 py-0.5 text-[11px] font-bold ${
              hud.gear === 'D'
                ? 'border-amber-400/60 text-amber-300'
                : hud.gear === 'R'
                  ? 'border-rose-400/60 text-rose-300'
                  : 'border-white/15 text-zinc-400'
            }`}
          >
            {hud.gear}
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-12 gap-1">
          {Array.from({ length: 12 }).map((_, idx) => {
            const active = hud.speedKmh >= ((idx + 1) / 12) * 150;
            return (
              <div
                key={idx}
                className={`h-1.5 ${
                  active
                    ? isSpeeding
                      ? 'bg-rose-500'
                      : idx >= 9
                        ? 'bg-amber-400'
                        : 'bg-zinc-100'
                    : 'bg-white/10'
                }`}
              />
            );
          })}
        </div>

        <div className="mt-2 flex justify-between text-[9px] tracking-[0.16em] text-zinc-500 tabular-nums uppercase">
          <span>ALT {hud.elevationM}M</span>
          <span>60HZ</span>
        </div>
      </div>
    </main>
  );
}
