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
  yEnd: number;
  halfW: number;
  name: string;
  type: string;
  isElevated: boolean;
  isRamp: boolean;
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

type NpcVehicle = {
  mesh: THREE.Group;
  path: [number, number][];
  segIdx: number;
  t: number;
  speed: number;
  maxSpeed: number;
  laneOffset: number;
  isStreetcar: boolean;
  y: number;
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
  { id: 'gardiner', label: '02 / GARDINER EXPY', sub: 'Elevated Deck', x: -60, z: 240, layer: 1 },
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

function createGroundCityTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Concrete urban plaza base
  ctx.fillStyle = '#4c5666';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle paving slab grid
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 512; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Landscaped emerald grass courtyards & parkettes with concrete walkways
  const parks = [
    [28, 28, 175, 145],
    [290, 44, 190, 160],
    [48, 285, 185, 180],
    [305, 295, 165, 175],
  ];
  for (const [px, py, pw, ph] of parks) {
    ctx.fillStyle = '#2d4f3c';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#738094';
    ctx.lineWidth = 6;
    ctx.strokeRect(px, py, pw, ph);

    // Diagonal park footpath
    ctx.strokeStyle = '#828fa3';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(px, py + ph * 0.5);
    ctx.lineTo(px + pw, py + ph * 0.5);
    ctx.stroke();
  }

  const rand = seededRand(707);
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(rand() * 512, rand() * 512, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 24);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createFacadeVariant(seed: number, style: 'glass' | 'stone' | 'brick'): THREE.CanvasTexture {
  const rand = seededRand(seed * 97 + 13);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const palettes = {
    glass: ['#16293d', '#1e364f', '#122233', '#243f5c'],
    stone: ['#3a4452', '#475363', '#303845', '#525f70'],
    brick: ['#5c3e37', '#4d3731', '#694941', '#42322e'],
  };
  const baseList = palettes[style];
  ctx.fillStyle = baseList[Math.floor(rand() * baseList.length)];
  ctx.fillRect(0, 0, 256, 512);

  ctx.fillStyle = 'rgba(255, 224, 160, 0.28)';
  ctx.fillRect(0, 476, 256, 36);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  for (let x = 0; x < 256; x += 32) ctx.fillRect(x, 0, 1, 512);
  for (let y = 0; y < 512; y += 16) ctx.fillRect(0, y, 256, 2);

  const cols = style === 'glass' ? 8 : 6;
  const colW = 256 / cols;
  const rowH = style === 'brick' ? 20 : 14;
  const litProb = style === 'glass' ? 0.36 : style === 'stone' ? 0.22 : 0.14;

  for (let y = 6; y < 470; y += rowH) {
    const floorLit = rand() < 0.25;
    for (let c = 0; c < cols; c++) {
      const x = c * colW + 4;
      const w = colW - 8;
      const r = rand();
      if (r < litProb * (floorLit ? 1.5 : 0.68)) {
        ctx.fillStyle =
          r < litProb * 0.48 ? 'rgba(255, 228, 168, 0.65)' : 'rgba(186, 230, 253, 0.42)';
      } else {
        ctx.fillStyle = 'rgba(9, 14, 24, 0.6)';
      }
      ctx.fillRect(x, y, w, rowH - 5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createRoadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#181d26";
  ctx.fillRect(0, 0, 512, 512);

  const rand = seededRand(404);
  for (let i = 0; i < 4500; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.09)";
    ctx.fillRect(rand() * 512, rand() * 512, 2, 2);
  }

  // Dark curb borders (eliminates bright grey slab bleed on road edges)
  ctx.fillStyle = "#2b3340";
  ctx.fillRect(0, 0, 22, 512);
  ctx.fillRect(490, 0, 22, 512);

  // Solid white outer lane lines
  ctx.fillStyle = "rgba(241, 245, 249, 0.75)";
  ctx.fillRect(28, 0, 4, 512);
  ctx.fillRect(480, 0, 4, 512);

  // Dashed white inner lane dividers
  ctx.fillStyle = "rgba(241, 245, 249, 0.65)";
  for (let y = 0; y < 512; y += 96) {
    ctx.fillRect(140, y + 10, 4, 48);
    ctx.fillRect(368, y + 10, 4, 48);
  }

  // Double solid amber/yellow centerline strictly in the middle
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(249, 0, 4, 512);
  ctx.fillRect(259, 0, 4, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createIntersectionTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Clean asphalt box so crossing centerlines don't clash inside the box
  ctx.fillStyle = '#1f252e';
  ctx.fillRect(0, 0, 256, 256);

  // 4-sided white stop bars + zebra crosswalks on every side of the intersection
  ctx.fillStyle = 'rgba(248, 250, 252, 0.86)';
  // Top & Bottom crosswalks
  ctx.fillRect(36, 6, 184, 5);
  ctx.fillRect(36, 245, 184, 5);
  for (let x = 42; x < 212; x += 22) {
    ctx.fillRect(x, 16, 11, 24);
    ctx.fillRect(x, 216, 11, 24);
  }
  // Left & Right crosswalks
  ctx.fillRect(6, 36, 5, 184);
  ctx.fillRect(245, 36, 5, 184);
  for (let y = 42; y < 212; y += 22) {
    ctx.fillRect(16, y, 24, 11);
    ctx.fillRect(216, y, 24, 11);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHighwayDeckTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#161b24";
  ctx.fillRect(0, 0, 512, 512);

  const rand = seededRand(909);
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.09)";
    ctx.fillRect(rand() * 512, rand() * 512, 2, 2);
  }

  // Solid amber left shoulder (median) & solid white right shoulder
  ctx.fillStyle = "rgba(245, 158, 11, 0.85)";
  ctx.fillRect(18, 0, 6, 512);
  ctx.fillStyle = "rgba(248, 250, 252, 0.82)";
  ctx.fillRect(488, 0, 6, 512);

  // Realistic Ontario 400-series / Gardiner dashed white lane dividers (3 lanes across)
  ctx.fillStyle = "rgba(248, 250, 252, 0.78)";
  for (let y = 0; y < 512; y += 128) {
    ctx.fillRect(172, y + 14, 5, 68);
    ctx.fillRect(335, y + 14, 5, 68);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 7);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createHighwaySignTexture(text: string): THREE.CanvasTexture {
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
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, 256, 62);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(text.includes('EXIT') ? 'GARDINER EXPY WEST / EAST' : '↓   GARDINER EXPY   ↓', 256, 102);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRunwayTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#333b47';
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

function createRealisticCar(primaryColor: string, isPlayer = false): THREE.Group {
  const g = new THREE.Group();

  // Properly proportioned 1.62m wide x 3.85m long sedan/coupe so it fits comfortably inside a 3.6m lane
  const chassis = new THREE.Mesh(
    new THREE.BoxGeometry(1.62, 0.56, 3.85),
    new THREE.MeshStandardMaterial({ color: primaryColor, metalness: 0.72, roughness: 0.2 })
  );
  chassis.position.y = 0.62;

  // Tapered sloped cabin greenhouse
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 0.46, 1.92),
    new THREE.MeshStandardMaterial({ color: '#0b111e', metalness: 0.92, roughness: 0.08 })
  );
  cabin.position.set(0, 1.08, -0.12);

  // Roof cap matching body paint
  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(1.28, 0.07, 1.42),
    new THREE.MeshStandardMaterial({ color: primaryColor, metalness: 0.72, roughness: 0.2 })
  );
  roofCap.position.set(0, 1.32, -0.14);

  // Front grille & bumpers
  const bumperMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.7 });
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.24, 0.16), bumperMat);
  frontBumper.position.set(0, 0.44, -1.92);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.24, 0.16), bumperMat);
  rearBumper.position.set(0, 0.44, 1.92);

  // Side mirrors
  for (const mx of [-0.88, 0.88]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.14), bumperMat);
    mirror.position.set(mx, 0.94, -0.58);
    g.add(mirror);
  }

  // Wheels + rims
  const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 16).rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.85 });
  const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.26, 12).rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.8, roughness: 0.25 });
  for (const [wx, wz] of [
    [-0.82, -1.18],
    [0.82, -1.18],
    [-0.82, 1.18],
    [0.82, 1.18],
  ]) {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(wx, 0.34, wz);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(wx, 0.34, wz);
    g.add(tire, rim);
  }

  // Headlights & LED taillight bar
  const hlMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
  const tlMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  for (const hx of [-0.54, 0.54]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.11, 0.08), hlMat);
    hl.position.set(hx, 0.68, -1.93);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.08), tlMat);
    tl.position.set(hx, 0.68, 1.93);
    g.add(hl, tl);
  }

  if (isPlayer) {
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, 0.22), bumperMat);
    spoiler.position.set(0, 0.96, 1.76);
    g.add(spoiler);
  }

  g.add(chassis, cabin, roofCap, frontBumper, rearBumper);
  return g;
}

function buildTrafficMesh(isStreetcar: boolean, colorHex: string): THREE.Group {
  if (!isStreetcar) return createRealisticCar(colorHex, false);

  const g = new THREE.Group();
  const lower = new THREE.Mesh(
    new THREE.BoxGeometry(2.25, 1.35, 12.5),
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35, metalness: 0.3 })
  );
  lower.position.y = 0.88;
  const upper = new THREE.Mesh(
    new THREE.BoxGeometry(2.15, 1.15, 12.2),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.3 })
  );
  upper.position.y = 2.08;
  const windows = new THREE.Mesh(
    new THREE.BoxGeometry(2.22, 0.68, 11.2),
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15, metalness: 0.8 })
  );
  windows.position.y = 2.04;
  const hl = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.22, 0.14),
    new THREE.MeshBasicMaterial({ color: '#fef08a' })
  );
  hl.position.set(0, 1.0, -6.3);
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
    scene.fog = new THREE.FogExp2('#0b1424', 0.000045);

    const skyGeo = new THREE.SphereGeometry(14000, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        zenith: { value: new THREE.Color('#0b1c36') },
        midSky: { value: new THREE.Color('#2b5282') },
        horizon: { value: new THREE.Color('#e28a58') },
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
    renderer.toneMappingExposure = 1.25;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;

    scene.add(new THREE.HemisphereLight('#e0f2fe', '#334155', 1.45));
    const sun = new THREE.DirectionalLight('#ffedd5', 2.5);
    sun.position.set(1900, 1500, -1450);
    scene.add(sun);

    const lake = new THREE.Mesh(
      new THREE.PlaneGeometry(32000, 32000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#0c3554', roughness: 0.22, metalness: 0.7 })
    );
    lake.position.y = -2.0;
    scene.add(lake);

    const land = new THREE.Mesh(
      new THREE.PlaneGeometry(6600, 4200).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x070c14, roughness: 0.98 })
    );
    land.position.set(0, -0.45, -1715);
    scene.add(land);

    const seawall = new THREE.Mesh(
      new THREE.BoxGeometry(6600, 2.4, 8),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.75 })
    );
    seawall.position.set(0, -0.8, 385);
    scene.add(seawall);

    // Hero Toronto landmarks
    const towerGroup = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(4.5, 14.5, 440, 24),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.45, metalness: 0.35 })
    );
    shaft.position.y = 220;
    const pod = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 12, 24, 28),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.3, metalness: 0.5 })
    );
    pod.position.y = 355;
    const podRing = new THREE.Mesh(
      new THREE.TorusGeometry(17.6, 1.0, 10, 32).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#f59e0b' })
    );
    podRing.position.y = 358;
    const antenna = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 3.4, 120, 12),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: '#ef4444', emissiveIntensity: 0.7 })
    );
    antenna.position.y = 495;
    towerGroup.add(shaft, pod, podRing, antenna);
    scene.add(towerGroup);

    const domeGroup = new THREE.Group();
    const domeBowl = new THREE.Mesh(
      new THREE.CylinderGeometry(96, 86, 36, 32),
      new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.65 })
    );
    domeBowl.position.y = 18;
    const domeRoof = new THREE.Mesh(
      new THREE.SphereGeometry(96, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.46),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.38, metalness: 0.15 })
    );
    domeRoof.scale.set(1, 0.44, 1);
    domeRoof.position.y = 34;
    domeGroup.add(domeBowl, domeRoof);
    domeGroup.position.set(-155, 0, 55);
    scene.add(domeGroup);

    const fcpTower = new THREE.Mesh(
      new THREE.BoxGeometry(52, 298, 52),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.35, metalness: 0.25 })
    );
    fcpTower.position.set(275, 149, -310);
    const tdTower = new THREE.Mesh(
      new THREE.BoxGeometry(48, 223, 34),
      new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.25, metalness: 0.75 })
    );
    tdTower.position.set(345, 111.5, -245);
    scene.add(fcpTower, tdTower);

    // Realistic proportioned player car
    const car = createRealisticCar('#f8fafc', true);
    car.position.set(-18, 0.56, 185);
    scene.add(car);

    const colliders: BuildingCollider[] = [];
    const groundSamples: RoadSample[] = [];
    const elevatedSamples: RoadSample[] = [];
    const rampSamples: RoadSample[] = [];
    const gardinerPolylines: [number, number][][] = [];
    const localPolylines: [number, number][][] = [];
    const signalNodes: SignalNode[] = [];
    const npcs: NpcVehicle[] = [];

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

    const roadTex = createRoadTexture();
    const runwayTex = createRunwayTexture();
    const intersectionTex = createIntersectionTexture();
    const highwayDeckTex = createHighwayDeckTexture();
    const gardinerSigns = [
      "EXIT 154 · SPADINA AVE",
      "EXIT 155 · YORK / BAY / YONGE",
      "EXIT 156 · JARVIS ST",
      "QEW WEST · HAMILTON",
    ].map((lbl) => new THREE.MeshBasicMaterial({ map: createHighwaySignTexture(lbl) }));
    const highwaySignTex = createHighwaySignTexture('EXIT 155 · YORK / BAY / YONGE');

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
    let currentY = 0.56;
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
        // Center car right inside the inner right-hand lane
        const laneShift = layer === 1 ? 2.6 : 2.1;
        const rx = (-dz / len) * laneShift;
        const rz = (dx / len) * laneShift;
        const y = layer === 1 ? best.yStart + 0.15 : best.yStart;
        car.position.set((best.ax + best.bx) * 0.5 + rx, y, (best.az + best.bz) * 0.5 + rz);
        currentY = y;
        heading = Math.atan2(-dx, -dz);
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

        const streetMat = new THREE.MeshStandardMaterial({
          map: roadTex,
          emissiveMap: roadTex,
          emissive: new THREE.Color(0x11161f),
          emissiveIntensity: 0.25,
          roughness: 0.82,
          side: THREE.DoubleSide,
        });
        const intersectionMat = new THREE.MeshStandardMaterial({
          map: intersectionTex,
          emissiveMap: intersectionTex,
          emissive: new THREE.Color(0x1e2532),
          emissiveIntensity: 0.4,
          roughness: 0.82,
        });
        const gardinerMat = new THREE.MeshStandardMaterial({
          map: highwayDeckTex,
          color: 0xffffff,
          roughness: 0.72,
          metalness: 0.1,
          side: THREE.DoubleSide,
        });
        const rampMat = new THREE.MeshStandardMaterial({
          map: roadTex,
          color: 0xfde68a,
          roughness: 0.72,
          side: THREE.DoubleSide,
        });
        const pillarMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.8 });
        const runwayMat = new THREE.MeshStandardMaterial({
          map: runwayTex,
          roughness: 0.9,
          side: THREE.DoubleSide,
        });
        const lampPoleMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.6, roughness: 0.4 });
        const lampGlowMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });
        const railMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
        const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3728', roughness: 0.9 });
        const canopyMat = new THREE.MeshStandardMaterial({ color: '#274c37', roughness: 0.85 });
        const canopyLightMat = new THREE.MeshStandardMaterial({ color: '#356349', roughness: 0.85 });
        const signMat = new THREE.MeshBasicMaterial({ map: highwaySignTex });

        // First pass: detect intersections so we keep poles/trees clear of junctions
        const nodeCounts = new Map<string, { x: number; z: number; count: number; angle: number }>();
        for (const road of data.roads) {
          const pts = road.points;
          if (pts.length < 2) continue;
          const isRunway = road.type === 'runway' || road.type === 'taxiway';
          const isElevated = !isRunway && road.elevation > 1;
          if (!isElevated && !isRunway && (road.type === 'primary' || road.type === 'secondary' || road.type === 'tertiary')) {
            for (const idx of [0, pts.length - 1]) {
              const [nx, nz] = pts[idx];
              const key = `${Math.round(nx / 10) * 10},${Math.round(nz / 10) * 10}`;
              const prev = nodeCounts.get(key);
              const nextPt = pts[idx === 0 ? 1 : pts.length - 2];
              const ang = Math.atan2(nextPt[0] - nx, nextPt[1] - nz);
              nodeCounts.set(key, { x: nx, z: nz, count: (prev?.count || 0) + 1, angle: ang });
            }
          }
        }

        const intersectionList: { x: number; z: number; angle: number }[] = [];
        for (const [, node] of nodeCounts) {
          if (node.count >= 2 && intersectionList.length < 85) {
            intersectionList.push({ x: node.x, z: node.z, angle: node.angle });
          }
        }

        const isNearIntersection = (px: number, pz: number, radius = 16) => {
          const r2 = radius * radius;
          for (let i = 0; i < intersectionList.length; i++) {
            const dx = intersectionList[i].x - px;
            const dz = intersectionList[i].z - pz;
            if (dx * dx + dz * dz < r2) return true;
          }
          return false;
        };

        const drivablePaths: { pts: [number, number][]; isElevated: boolean; name: string }[] = [];

        for (const road of data.roads) {
          const pts = road.points;
          if (pts.length < 2) continue;

          const isRunway = road.type === 'runway' || road.type === 'taxiway';
          const isMotorwayLink = road.type === 'motorway_link' || road.type === 'trunk_link';
          const isMotorway = road.type === 'motorway' || road.type === 'trunk';
          const isElevated = !isRunway && !isMotorwayLink && road.elevation > 1;
          // Micro-offset y per road id so overlapping streets never z-fight
          const microY = 0.55 + (road.id % 9) * 0.004;
          const baseY = isElevated ? 11.5 : microY;
          // Generous 16.4m total width (8.2m halfW) so each of the 4 lanes is ~3.6m wide (more than 2x car width)
          const halfW = isRunway
            ? Math.max(14, road.width * 1.1)
            : isMotorway
              ? 9.6
              : isMotorwayLink
                ? 6.4
                : 8.2;

          if (!isRunway && !isMotorwayLink && pts.length >= 4 && (isElevated || road.type === 'primary' || road.type === 'secondary')) {
            drivablePaths.push({ pts, isElevated, name: road.name });
          }

          if (isElevated) gardinerPolylines.push(pts);
          else if (!isRunway && (road.type === 'primary' || road.type === 'secondary')) {
            localPolylines.push(pts);
          }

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

            // Sloped elevation for motorway_link ramps connecting street (0.56m) to Gardiner (11.5m)
            const tVert = pts.length > 1 ? i / (pts.length - 1) : 0;
            const yVert = isMotorwayLink ? 0.56 + (11.5 - 0.56) * tVert : baseY;

            const px = -dz * halfW;
            const pz = dx * halfW;
            positions.push(x + px, yVert, z + pz, x - px, yVert, z - pz);
            const v = distSoFar / (isRunway ? 60 : 32);
            uvs.push(0, v, 1, v);

            if (isElevated || isMotorwayLink) {
              leftRail.push(new THREE.Vector3(x + px, yVert + 0.65, z + pz));
              rightRail.push(new THREE.Vector3(x - px, yVert + 0.65, z - pz));
            }

            if (i < pts.length - 1) {
              const tNext = (i + 1) / (pts.length - 1);
              const yNext = isMotorwayLink ? 0.56 + (11.5 - 0.56) * tNext : baseY;
              const base = i * 2;
              indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);

              const sample: RoadSample = {
                ax: x,
                az: z,
                bx: pts[i + 1][0],
                bz: pts[i + 1][1],
                yStart: yVert,
                yEnd: yNext,
                halfW,
                name: road.name || (isMotorwayLink ? 'Gardiner Ramp' : isRunway ? 'Billy Bishop YTZ' : 'Downtown St'),
                type: road.type,
                isElevated,
                isRamp: isMotorwayLink,
                oneway: road.oneway,
              };
              if (isMotorwayLink) rampSamples.push(sample);
              else if (isElevated) elevatedSamples.push(sample);
              else groundSamples.push(sample);
            }

            if (isElevated && i % 6 === 0 && yVert > 4) {
              for (const side of [-1, 1]) {
                const col = new THREE.Mesh(new THREE.BoxGeometry(1.6, yVert - 0.4, 1.6), pillarMat);
                col.position.set(x + (-dz) * (halfW + 1.1) * side, (yVert - 0.4) * 0.5, z + dx * (halfW + 1.1) * side);
                scene.add(col);
              }

              if (i % 56 === 0 && scene.children.length < 8500) {
                const gantry = new THREE.Group();
                const leftPost = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 7, 8), lampPoleMat);
                leftPost.position.set(halfW + 0.6, 3.5, 0);
                const rightPost = leftPost.clone();
                rightPost.position.set(-(halfW + 0.6), 3.5, 0);
                const crossbar = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 1.6, 0.3, 0.3), lampPoleMat);
                crossbar.position.set(0, 6.8, 0);
                const signBoard = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.5, 0.25), gardinerSigns[(road.id + i) % gardinerSigns.length] || signMat);
                signBoard.position.set(0, 6.4, 0);
                gantry.add(leftPost, rightPost, crossbar, signBoard);
                gantry.position.set(x, yVert, z);
                gantry.rotation.y = Math.atan2(dx, dz);
                scene.add(gantry);
              }
            }

            // Place streetlamps & multi-cluster trees ONLY outside intersections
            if (
              !isElevated &&
              !isMotorwayLink &&
              !isRunway &&
              (road.type === 'primary' || road.type === 'secondary') &&
              i % 7 === 0 &&
              !isNearIntersection(x, z, 18) &&
              scene.children.length < 8500
            ) {
              const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 7.2, 6), lampPoleMat);
              pole.position.set(x + px * 0.94, yVert + 3.6, z + pz * 0.94);
              const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.22, 0.35), lampGlowMat);
              bulb.position.set(x + px * 0.85, yVert + 7.2, z + pz * 0.85);
              scene.add(pole, bulb);

              if (i % 14 === 0) {
                const tx = x - px * 1.04;
                const tz = z - pz * 1.04;
                const tree = new THREE.Group();
                const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 3.0, 6), trunkMat);
                trunk.position.y = 1.5;
                const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75, 1), canopyMat);
                c1.position.set(0, 3.7, 0);
                const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.3, 1), canopyLightMat);
                c2.position.set(0.8, 4.3, 0.5);
                const c3 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 1), canopyMat);
                c3.position.set(-0.7, 4.1, -0.5);
                tree.add(trunk, c1, c2, c3);
                tree.position.set(tx, yVert, tz);
                scene.add(tree);
              }
            }
          }

          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
          geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          geo.setIndex(indices);
          geo.computeVertexNormals();

          const mat = isRunway ? runwayMat : isMotorwayLink ? rampMat : isElevated ? gardinerMat : streetMat;
          scene.add(new THREE.Mesh(geo, mat));

          if ((isElevated || isMotorwayLink) && leftRail.length > 1) {
            scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(leftRail), railMat));
            scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rightRail), railMat));
          }
        }

        // Also build 4 dedicated drivable sloped on/off ramps linking Bremner/Rees/Spadina/York to the Gardiner!
        const customRamps: { a: [number, number]; b: [number, number]; name: string }[] = [
          { a: [-22, 185], b: [-22, 245], name: 'Rees St -> Gardiner Ramp' },
          { a: [-165, 175], b: [-165, 238], name: 'Spadina Ave -> Gardiner Ramp' },
          { a: [145, 165], b: [145, 228], name: 'York St -> Gardiner Ramp' },
          { a: [320, 145], b: [320, 208], name: 'Yonge St -> Gardiner Ramp' },
        ];
        for (const r of customRamps) {
          const [ax, az] = r.a;
          const [bx, bz] = r.b;
          const dx = bx - ax;
          const dz = bz - az;
          const len = Math.hypot(dx, dz) || 1;
          const px = (-dz / len) * 5.2;
          const pz = (dx / len) * 5.2;

          const rGeo = new THREE.BufferGeometry();
          rGeo.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(
              [
                ax + px, 0.58, az + pz,
                ax - px, 0.58, az - pz,
                bx + px, 11.55, bz + pz,
                bx - px, 11.55, bz - pz,
              ],
              3
            )
          );
          rGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 3, 1, 3], 2));
          rGeo.setIndex([0, 1, 2, 1, 3, 2]);
          rGeo.computeVertexNormals();
          scene.add(new THREE.Mesh(rGeo, rampMat));

          rampSamples.push({
            ax,
            az,
            bx,
            bz,
            yStart: 0.58,
            yEnd: 11.55,
            halfW: 5.5,
            name: r.name,
            type: 'motorway_link',
            isElevated: false,
            isRamp: true,
            oneway: false,
          });
        }

        // Clean Intersection Aprons + Corner Traffic Signals
        const poleBoxGeo = new THREE.BoxGeometry(0.42, 1.25, 0.32);
        const bulbGeo = new THREE.SphereGeometry(0.13, 8, 8);
        const housingMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.5 });

        for (const node of intersectionList) {
          // Clean 16.4m x 16.4m asphalt junction apron with 4-way crosswalks (eliminates z-fighting & stray centerlines)
          const apron = new THREE.Mesh(new THREE.PlaneGeometry(16.4, 16.4).rotateX(-Math.PI / 2), intersectionMat);
          apron.position.set(node.x, 0.615, node.z);
          apron.rotation.y = node.angle;
          scene.add(apron);

          const nsRed = new THREE.MeshBasicMaterial({ color: '#ef4444' });
          const nsYellow = new THREE.MeshBasicMaterial({ color: '#451a03' });
          const nsGreen = new THREE.MeshBasicMaterial({ color: '#052e16' });
          const ewRed = new THREE.MeshBasicMaterial({ color: '#450a0a' });
          const ewYellow = new THREE.MeshBasicMaterial({ color: '#451a03' });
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
            sigGroup.position.set(node.x + side * 8.6, 0.58, node.z + side * 8.6);
            sigGroup.rotation.y = node.angle + (side === 1 ? 0 : Math.PI / 2);
            scene.add(sigGroup);
          }

          signalNodes.push({
            x: node.x,
            z: node.z,
            phaseOffset: Math.abs(Math.round(node.x + node.z)) % 14,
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

        // Spawn 90 realistic-scale AI cars + TTC streetcars centered in their lanes
        const npcColors = ['#94a3b8', '#1e293b', '#facc15', '#38bdf8', '#e2e8f0', '#475569', '#dc2626'];
        for (let i = 0; i < Math.min(90, drivablePaths.length * 2); i++) {
          const item = drivablePaths[(i * 3) % drivablePaths.length];
          const isStreetcar =
            !item.isElevated &&
            i % 7 === 0 &&
            /king|queen|spadina|college|dundas|bathurst/i.test(item.name || '');
          const color = npcColors[i % npcColors.length];
          const mesh = buildTrafficMesh(isStreetcar, color);
          const y = item.isElevated ? 11.55 : 0.62;
          const segIdx = Math.floor(((i * 0.37) % 1) * Math.max(1, item.pts.length - 1));
          const [ax, az] = item.pts[segIdx];
          mesh.position.set(ax, y, az);
          scene.add(mesh);

          npcs.push({
            mesh,
            path: item.pts,
            segIdx,
            t: 0,
            speed: item.isElevated ? 24 : 11,
            maxSpeed: item.isElevated ? 26 : isStreetcar ? 10 : 13,
            laneOffset: isStreetcar ? 0 : item.isElevated ? 2.6 : 2.1,
            isStreetcar,
            y,
          });
        }

        const roofMat = new THREE.MeshStandardMaterial({ color: '#1b2433', roughness: 0.88 });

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
      // 1. Check sloped freeway ramps first so driving onto a ramp smoothly transitions between street & Gardiner!
      for (let i = 0; i < rampSamples.length; i++) {
        const r = rampSamples[i];
        const { t, distSq } = closestPointOnSegment(x, z, r.ax, r.az, r.bx, r.bz);
        if (distSq <= r.halfW * r.halfW) {
          const rampY = r.yStart + (r.yEnd - r.yStart) * t;
          activeLayer = rampY > 6.5 ? 1 : 0;
          return {
            y: rampY,
            name: r.name,
            limit: 70,
            wrongWay: false,
            isElevated: rampY > 6.5,
            onRamp: true,
          };
        }
      }

      const pool = activeLayer === 1 ? elevatedSamples : groundSamples;
      let bestY = 0.62;
      let bestDistSq = Infinity;
      let bestName = '';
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
          bestLimit = activeLayer === 1 ? 100 : s.type === 'primary' ? 60 : 50;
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
        limit: bestLimit,
        wrongWay,
        isElevated: activeLayer === 1,
        onRamp: false,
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
          ctx.fillStyle = npc.isStreetcar ? '#ef4444' : '#38bdf8';
          ctx.fillRect(rx - 2, rz - 2, 4, 4);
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
    let activeLimit = 50;
    let onGardiner = false;

    const animate = (now: number) => {
      animationId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const sec = now * 0.001;
      for (let i = 0; i < signalNodes.length; i++) {
        const sig = signalNodes[i];
        const t = (sec + sig.phaseOffset) % 14;
        if (t < 6) {
          sig.nsGreenActive = true;
          sig.ewGreenActive = false;
          sig.nsGreen.color.set('#22c55e');
          sig.nsYellow.color.set('#451a03');
          sig.nsRed.color.set('#450a0a');
          sig.ewGreen.color.set('#052e16');
          sig.ewYellow.color.set('#451a03');
          sig.ewRed.color.set('#ef4444');
        } else if (t < 7) {
          sig.nsGreenActive = false;
          sig.ewGreenActive = false;
          sig.nsGreen.color.set('#052e16');
          sig.nsYellow.color.set('#facc15');
          sig.nsRed.color.set('#450a0a');
          sig.ewGreen.color.set('#052e16');
          sig.ewYellow.color.set('#451a03');
          sig.ewRed.color.set('#ef4444');
        } else if (t < 13) {
          sig.nsGreenActive = false;
          sig.ewGreenActive = true;
          sig.nsGreen.color.set('#052e16');
          sig.nsYellow.color.set('#451a03');
          sig.nsRed.color.set('#ef4444');
          sig.ewGreen.color.set('#22c55e');
          sig.ewYellow.color.set('#451a03');
          sig.ewRed.color.set('#450a0a');
        } else {
          sig.nsGreenActive = false;
          sig.ewGreenActive = false;
          sig.nsGreen.color.set('#052e16');
          sig.nsYellow.color.set('#451a03');
          sig.nsRed.color.set('#ef4444');
          sig.ewGreen.color.set('#052e16');
          sig.ewYellow.color.set('#facc15');
          sig.ewRed.color.set('#450a0a');
        }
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

        if (Math.hypot(nx - car.position.x, nz - car.position.z) < (npc.isStreetcar ? 13 : 8.5) && Math.abs(npc.y - currentY) < 3) {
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
          npc.segIdx = (npc.segIdx + 1) % (npc.path.length - 1);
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
          speed = 16;
        } else {
          activeLayer = 0;
          currentY = 0.62;
          car.position.y = 0.62;
        }
      }

      const forwardPressed = keys.has('w') || keys.has('arrowup');
      const reversePressed = keys.has('s') || keys.has('arrowdown');
      const handbrake = keys.has(' ');
      const steer =
        (keys.has('a') || keys.has('arrowleft') ? 1 : 0) -
        (keys.has('d') || keys.has('arrowright') ? 1 : 0);

      if (handbrake) speed *= Math.pow(0.01, dt);
      else if (forwardPressed) speed += 44 * dt;
      else if (reversePressed) speed -= 48 * dt;
      else speed *= Math.pow(0.08, dt);

      if (!forwardPressed && !reversePressed && Math.abs(speed) < 0.25) speed = 0;
      speed = Math.max(-22, Math.min(88, speed));

      if (Math.abs(speed) > 0.35) heading += steer * 2.15 * (speed >= 0 ? 1 : -1) * dt;

      let nextX = car.position.x - Math.sin(heading) * speed * dt;
      let nextZ = car.position.z - Math.cos(heading) * speed * dt;

      const roadInfo = sampleRoadAt(nextX, nextZ);
      const targetY = roadInfo.onRamp
        ? roadInfo.y + 0.1
        : roadInfo.isElevated
          ? roadInfo.y + 0.15
          : roadInfo.y;
      currentY += (targetY - currentY) * Math.min(1, dt * (roadInfo.onRamp ? 24 : 12));
      if (roadInfo.name) activeStreet = roadInfo.name;
      activeLimit = roadInfo.limit;
      onGardiner = roadInfo.isElevated || currentY > 6;

      const kmhNow = Math.abs(speed) * 3.6;
      if (kmhNow > activeLimit + 22) {
        recordInfraction('HTA-128', `SPEEDING (${Math.round(kmhNow)} IN ${activeLimit} ZONE)`, 3, now);
      }
      if (roadInfo.wrongWay && kmhNow > 18) {
        recordInfraction('HTA-153', 'WRONG-WAY ONE-WAY STREET', 3, now);
      }
      if (!onGardiner && !roadInfo.onRamp && kmhNow > 25) {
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
        const hitDist = npc.isStreetcar ? 4.8 : 2.7;
        const dx = nextX - npc.mesh.position.x;
        const dz = nextZ - npc.mesh.position.z;
        const d = Math.hypot(dx, dz);
        if (d < hitDist && d > 0.01) {
          nextX += (dx / d) * (hitDist - d + 0.2);
          nextZ += (dz / d) * (hitDist - d + 0.2);
          speed *= -0.25;
          recordInfraction('HTA-130', npc.isStreetcar ? 'TTC STREETCAR COLLISION' : 'TRAFFIC COLLISION', 4, now);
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
      car.rotation.y = heading;

      if (cameraModeRef.current === 'chase') {
        controls.enabled = false;
        chasePos.set(
          car.position.x + Math.sin(heading) * 12.5,
          car.position.y + 5.2,
          car.position.z + Math.cos(heading) * 12.5
        );
        camera.position.lerp(chasePos, 1 - Math.pow(0.0015, dt));
        lookPos.set(
          car.position.x - Math.sin(heading) * 16,
          car.position.y + 1.9,
          car.position.z - Math.cos(heading) * 16
        );
        camera.lookAt(lookPos);
      } else if (cameraModeRef.current === 'hood') {
        controls.enabled = false;
        camera.position.set(
          car.position.x - Math.sin(heading) * 0.35,
          car.position.y + 1.55,
          car.position.z - Math.cos(heading) * 0.35
        );
        lookPos.set(
          car.position.x - Math.sin(heading) * 28,
          car.position.y + 1.4,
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
            <span>ONTARIO HTA TELEMETRY · LIVE TRAFFIC</span>
          </div>

          <div className="max-w-xl">
            <div className="text-xs tracking-[0.28em] text-amber-400 uppercase">
              TORONTO CORE DRIVING SIMULATOR
            </div>
            <h1 className="mt-2 font-sans text-4xl font-semibold tracking-tight text-white sm:text-6xl">
              GTA-SIM // YYZ
            </h1>
            <p className="mt-3 font-sans text-sm leading-relaxed text-zinc-300">
              Properly scaled 4-lane Toronto avenues, clean 4-way crosswalk intersections, sloped Gardiner on/off ramps, live traffic, and Ontario HTA rule enforcement.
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
                {hud.onGardiner ? 'LAYER 01 // ELEVATED EXPRESSWAY' : 'LAYER 00 // SURFACE GRID'}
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
          <span>YYZ LIVE</span>
          <span>N↑</span>
        </div>
      </div>

      <div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center border border-white/15 bg-[#070b12]/85 text-[11px] tracking-wider uppercase backdrop-blur-sm">
        <span className="border-r border-white/10 px-3 py-2 text-zinc-400">WASD</span>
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
                  active ? (isSpeeding ? 'bg-rose-500' : idx >= 9 ? 'bg-amber-400' : 'bg-zinc-100') : 'bg-white/10'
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
