'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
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
  halfW: number;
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
  maxOffset: number;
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
  { id: 'bremner', label: '01', sub: 'CN Tower', x: -18, z: 185, layer: 0 },
  { id: 'gardiner', label: '02', sub: 'Gardiner', x: -60, z: 240, layer: 1 },
  { id: 'bay', label: '03', sub: 'Financial', x: 260, z: -260, layer: 0 },
  { id: 'queens', label: '04', sub: 'Harbour', x: 110, z: 360, layer: 0 },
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
    return { lanes: 3, halfW: 6.2 };
  }
  if (
    road.type === 'primary' ||
    road.type === 'secondary' ||
    /spadina|university|lake shore|queens quay|bay|yonge|jarvis|front|king|queen|bremner|adelaide|richmond|dundas|bathurst|york/i.test(
      n
    )
  ) {
    return { lanes: road.oneway ? 3 : 4, halfW: road.oneway ? 5.6 : 7.4 };
  }
  return { lanes: 2, halfW: 4.6 };
}

function createTorontoLaneTexture(lanes: 2 | 3 | 4, oneway: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Asphalt base
  ctx.fillStyle = lanes === 3 ? '#121720' : '#151b24';
  ctx.fillRect(0, 0, 512, 512);

  const rand = seededRand(lanes * 137 + (oneway ? 19 : 0));
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(rand() * 512, rand() * 512, 2, 2);
  }

  // Sidewalks / shoulders
  const sideW = lanes === 3 ? 34 : 46;
  ctx.fillStyle = lanes === 3 ? '#252d3b' : '#475569';
  ctx.fillRect(0, 0, sideW, 512);
  ctx.fillRect(512 - sideW, 0, sideW, 512);

  // Green bike lanes on surface avenues
  if (lanes !== 3) {
    ctx.fillStyle = 'rgba(21, 128, 61, 0.52)';
    ctx.fillRect(sideW, 0, 18, 512);
    ctx.fillRect(512 - sideW - 18, 0, 18, 512);
  }

  const innerLeft = lanes === 3 ? sideW + 4 : sideW + 20;
  const innerRight = lanes === 3 ? 512 - sideW - 4 : 512 - sideW - 20;

  // Center raised median on 4-lane arterials
  if (!oneway && lanes === 4) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(244, 0, 24, 512);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(242, 0, 3, 512);
    ctx.fillRect(267, 0, 3, 512);
  }

  // Edge markings: yellow left, white right
  ctx.fillStyle = lanes === 3 || oneway ? '#f59e0b' : 'rgba(248, 250, 252, 0.85)';
  ctx.fillRect(innerLeft, 0, 5, 512);
  ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  ctx.fillRect(innerRight - 5, 0, 5, 512);

  // Dashed lane dividers + turn pocket arrows
  const usableW = innerRight - innerLeft;
  const dividers = lanes === 3 ? [0.33, 0.66] : [0.25, 0.75];
  ctx.fillStyle = 'rgba(248, 250, 252, 0.82)';
  for (const frac of dividers) {
    const x = innerLeft + usableW * frac;
    for (let y = 12; y < 512; y += 96) {
      ctx.fillRect(x - 2, y, 4, 48);
    }
  }

  // Bus stop zone marking on right curb
  if (lanes !== 3) {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(innerRight - 14, 180, 8, 130);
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

  ctx.fillStyle = 'rgba(255, 224, 160, 0.32)';
  ctx.fillRect(0, 474, 256, 38);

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
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(topLine, 256, 56);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 18px monospace';
  ctx.fillText(subLine, 256, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCrosswalkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  for (let x = 18; x < 238; x += 28) {
    ctx.fillRect(x, 12, 14, 42);
    ctx.fillRect(x, 202, 14, 42);
  }
  const tex = new THREE.CanvasTexture(canvas);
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

  const profile = new THREE.Shape();
  profile.moveTo(-2.06, 0.34);
  profile.lineTo(-2.03, 0.6);
  profile.quadraticCurveTo(-1.82, 0.78, -1.12, 0.85);
  profile.lineTo(-0.46, 1.25);
  profile.quadraticCurveTo(0.06, 1.32, 0.62, 1.24);
  profile.lineTo(1.44, 0.88);
  profile.lineTo(1.98, 0.82);
  profile.lineTo(2.06, 0.42);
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

  const glassMat = new THREE.MeshStandardMaterial({
    color: '#080d17',
    metalness: 0.94,
    roughness: 0.06,
  });
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.37, 1.84), glassMat);
  cabin.position.set(0, 1.05, 0.06);
  cabin.rotation.x = -0.05;
  bodyGroup.add(cabin);

  const trimMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.55, metalness: 0.4 });
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.09, 4.18), trimMat);
  splitter.position.set(0, 0.33, 0);
  bodyGroup.add(splitter);

  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.14), paintMat);
    mirror.position.set(side * 0.93, 0.88, -0.52);
    bodyGroup.add(mirror);
  }

  const hlMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
  for (const hx of [-0.58, 0.58]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, 0.08), hlMat);
    hl.position.set(hx, 0.62, -2.06);
    hl.rotation.y = hx < 0 ? 0.14 : -0.14;
    bodyGroup.add(hl);
  }

  const brakeMat = new THREE.MeshBasicMaterial({ color: '#dc2626' });
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 0.08), brakeMat);
  tailBar.position.set(0, 0.72, 2.06);
  bodyGroup.add(tailBar);

  if (variant === 'player') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.05, 0.2), trimMat);
    wing.position.set(0, 0.95, 1.88);
    bodyGroup.add(wing);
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

  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.25, 16).rotateZ(Math.PI / 2);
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

function SpeedometerGauge({
  speedKmh,
  speedLimit,
  gear,
  elevationM,
}: {
  speedKmh: number;
  speedLimit: number;
  gear: 'P' | 'R' | 'D';
  elevationM: number;
}) {
  const maxKmh = 220;
  const clamped = Math.min(maxKmh, Math.max(0, speedKmh));
  const startAngle = -125;
  const sweep = 250;
  const angle = startAngle + (clamped / maxKmh) * sweep;
  const speeding = speedKmh > speedLimit + 10;

  const ticks = useMemo(() => {
    const arr: { val: number; x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
    for (let v = 0; v <= maxKmh; v += 20) {
      const deg = startAngle + (v / maxKmh) * sweep;
      const rad = ((deg - 90) * Math.PI) / 180;
      const major = v % 40 === 0;
      const rOuter = 54;
      const rInner = major ? 43 : 48;
      arr.push({
        val: v,
        x1: 66 + Math.cos(rad) * rInner,
        y1: 66 + Math.sin(rad) * rInner,
        x2: 66 + Math.cos(rad) * rOuter,
        y2: 66 + Math.sin(rad) * rOuter,
        major,
      });
    }
    return arr;
  }, []);

  return (
    <div className="relative flex w-44 flex-col items-center rounded-xl border border-white/10 bg-[#080d16]/85 px-3 pt-2.5 pb-2 shadow-2xl backdrop-blur-md">
      <svg viewBox="0 0 132 108" className="h-24 w-36 overflow-visible">
        <defs>
          <linearGradient id="spdArc" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="68%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#ef4444" />
          </linearGradient>
        </defs>

        <path
          d="M 21 96 A 54 54 0 1 1 111 96"
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M 21 96 A 54 54 0 1 1 111 96"
          fill="none"
          stroke="url(#spdArc)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray="236"
          strokeDashoffset={236 - (clamped / maxKmh) * 236}
        />

        {ticks.map((t) => (
          <line
            key={t.val}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={t.val >= 160 ? '#f87171' : t.major ? '#e2e8f0' : 'rgba(148,163,184,0.45)'}
            strokeWidth={t.major ? 2 : 1.2}
          />
        ))}

        <g transform={`translate(66 66) rotate(${angle})`}>
          <polygon points="-2.2,8 0,-46 2.2,8" fill={speeding ? '#f43f5e' : '#f59e0b'} />
          <circle cx="0" cy="0" r="5" fill="#0f172a" stroke="#f8fafc" strokeWidth="1.5" />
        </g>
      </svg>

      <div className="-mt-3 flex w-full items-baseline justify-between px-1 tabular-nums">
        <div className="flex items-baseline gap-1">
          <span className={`text-2xl font-bold tracking-tight ${speeding ? 'text-rose-400' : 'text-white'}`}>
            {speedKmh}
          </span>
          <span className="text-[9px] tracking-widest text-zinc-400">KM/H</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[9px] text-zinc-500">{elevationM}M</span>
          <span
            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
              gear === 'D'
                ? 'border-amber-400/50 text-amber-300'
                : gear === 'R'
                  ? 'border-rose-400/50 text-rose-300'
                  : 'border-white/15 text-zinc-400'
            }`}
          >
            {gear}
          </span>
        </div>
      </div>
    </div>
  );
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
    scene.background = new THREE.Color('#080e18');
    scene.fog = new THREE.FogExp2('#080e18', 0.000032);

    const skyGeo = new THREE.SphereGeometry(16000, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        zenith: { value: new THREE.Color('#071224') },
        midSky: { value: new THREE.Color('#1d3b61') },
        horizon: { value: new THREE.Color('#d97d4b') },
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
    renderer.toneMappingExposure = 1.24;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;

    scene.add(new THREE.HemisphereLight('#e0f2fe', '#1e293b', 1.5));
    const sun = new THREE.DirectionalLight('#ffedd5', 2.4);
    sun.position.set(1900, 1500, -1450);
    scene.add(sun);

    const basePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(36000, 36000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#0b141c', roughness: 0.96 })
    );
    basePlane.position.y = -0.35;
    scene.add(basePlane);

    const lake = new THREE.Mesh(
      new THREE.PlaneGeometry(24000, 16000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#09273f', roughness: 0.24, metalness: 0.65 })
    );
    lake.position.set(0, -0.25, 8385);
    scene.add(lake);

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
    const beaconMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      emissive: '#ef4444',
      emissiveIntensity: 0.85,
    });
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 3.4, 120, 12), beaconMat);
    antenna.position.y = 495;
    towerGroup.add(shaft, pod, antenna);
    scene.add(towerGroup);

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
          roughness: 0.85,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
          side: THREE.DoubleSide,
        });
        roadMaterials.set(key, mat);
      }
      return mat;
    };

    const crosswalkTex = createCrosswalkTexture();
    const crosswalkMat = new THREE.MeshBasicMaterial({
      map: crosswalkTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    const gardinerSigns = [
      ['EXIT 154 · SPADINA AVE', 'DOWNTOWN WEST / HARBOURFRONT'],
      ['EXIT 155 · YORK / BAY / YONGE', 'FINANCIAL DISTRICT'],
      ['EXIT 156 · JARVIS ST', 'ST. LAWRENCE / DISTILLERY'],
      ['GARDINER EXPY · QEW WEST', 'AIRPORT / HAMILTON'],
    ].map(
      ([t, sub]) =>
        new THREE.MeshBasicMaterial({
          map: createHighwaySignTexture(t, sub),
          polygonOffset: true,
          polygonOffsetFactor: -2,
        })
    );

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
      infractionsList = [{ id: infSeq++, code, label, points }, ...infractionsList].slice(0, 2);
    };

    const collidesWithBuilding = (px: number, pz: number, py: number, radius: number) => {
      for (let i = 0; i < colliders.length; i++) {
        const b = colliders[i];
        if (px < b.minX || px > b.maxX || pz < b.minZ || pz > b.maxZ) continue;
        if (py > b.height + 1.5) continue;
        if (pointInPolygon(px, pz, b.footprint)) return true;
        for (let j = 0; j < b.footprint.length; j++) {
          const [ax, az] = b.footprint[j];
          const [bx, bz] = b.footprint[(j + 1) % b.footprint.length];
          if (closestPointOnSegment(px, pz, ax, az, bx, bz).distSq < radius * radius) return true;
        }
      }
      return false;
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
        const laneShift = best.lanes === 3 ? 2.2 : 1.7;
        const y = layer === 1 ? best.yStart + 0.15 : best.yStart;
        car.position.set(
          (best.ax + best.bx) * 0.5 + (-dz / len) * laneShift,
          y,
          (best.az + best.bz) * 0.5 + (dx / len) * laneShift
        );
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

        const pillarMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.8 });
        const lampPoleMat = new THREE.MeshStandardMaterial({
          color: '#475569',
          metalness: 0.6,
          roughness: 0.4,
        });
        const railMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
        const grassMat = new THREE.MeshStandardMaterial({ color: '#1b4332', roughness: 0.92 });
        const shelterMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.4, metalness: 0.6 });

        // Deduplicate overlapping OSM ways by midpoint & elevation bucket
        const seenRoadKeys = new Set<string>();
        const cleanRoads = data.roads.filter((r) => {
          if (r.points.length < 2) return false;
          if (
            r.type === 'service' ||
            r.type === 'unclassified' ||
            r.type === 'footway' ||
            r.type === 'cycleway' ||
            r.type === 'runway' ||
            r.type === 'taxiway'
          ) {
            return false;
          }
          const mid = r.points[Math.floor(r.points.length / 2)];
          const elevBucket = r.elevation > 1 ? 'E' : 'G';
          const key = `${elevBucket}:${Math.round(mid[0] / 18)}:${Math.round(mid[1] / 18)}:${r.oneway ? 1 : 0}`;
          if (seenRoadKeys.has(key) && r.type !== 'motorway_link') return false;
          seenRoadKeys.add(key);
          return true;
        });

        const nodeCounts = new Map<string, { x: number; z: number; count: number; angle: number }>();
        for (const road of cleanRoads) {
          const pts = road.points;
          const isElevated = road.elevation > 1 || road.type === 'motorway_link';
          if (!isElevated && (road.type === 'primary' || road.type === 'secondary' || road.type === 'tertiary')) {
            for (const idx of [0, pts.length - 1]) {
              const [nx, nz] = pts[idx];
              const key = `${Math.round(nx / 14) * 14},${Math.round(nz / 14) * 14}`;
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

        for (const road of cleanRoads) {
          const pts = road.points;
          const isRamp = road.type === 'motorway_link' || road.type === 'trunk_link';
          const isElevated = road.elevation > 1;
          const { lanes, halfW } = classifyTorontoRoad(road, isElevated);

          if (pts.length >= 2) {
            const mid = pts[Math.floor(pts.length / 2)];
            drivablePaths.push({
              pts,
              isElevated,
              name: road.name,
              lanes,
              halfW,
              midX: mid[0],
              midZ: mid[1],
            });
          }

          if (isElevated) gardinerPolylines.push(pts);
          else if (!isRamp && lanes >= 3) localPolylines.push(pts);

          const positions: number[] = [];
          const uvs: number[] = [];
          const indices: number[] = [];
          const leftRail: THREE.Vector3[] = [];
          const rightRail: THREE.Vector3[] = [];
          let distSoFar = 0;

          for (let i = 0; i < pts.length; i++) {
            const [x, z] = pts[i];
            const yAtPt = isRamp
              ? 0.58 + (i / Math.max(1, pts.length - 1)) * 10.92
              : isElevated
                ? 11.5
                : 0.58;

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
            positions.push(x + px, yAtPt, z + pz, x - px, yAtPt, z - pz);
            const v = distSoFar / (lanes === 3 ? 38 : 28);
            uvs.push(0, v, 1, v);

            if (isElevated || isRamp) {
              leftRail.push(new THREE.Vector3(x + px, yAtPt + 0.65, z + pz));
              rightRail.push(new THREE.Vector3(x - px, yAtPt + 0.65, z - pz));
            }

            if (i < pts.length - 1) {
              const base = i * 2;
              indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
              const sample: RoadSample = {
                ax: x,
                az: z,
                bx: pts[i + 1][0],
                bz: pts[i + 1][1],
                yStart: yAtPt,
                halfW,
                name: road.name || (isRamp ? 'Gardiner Ramp' : 'Downtown St'),
                type: road.type,
                lanes,
                isElevated: isElevated || isRamp,
                oneway: road.oneway,
              };
              if (isElevated || isRamp) elevatedSamples.push(sample);
              else groundSamples.push(sample);
            }

            if ((isElevated || isRamp) && i % 7 === 0 && yAtPt > 3) {
              for (const side of [-1, 1]) {
                const col = new THREE.Mesh(new THREE.BoxGeometry(1.4, yAtPt - 0.3, 1.4), pillarMat);
                col.position.set(
                  x + -dz * (halfW + 0.9) * side,
                  (yAtPt - 0.3) * 0.5,
                  z + dx * (halfW + 0.9) * side
                );
                scene.add(col);
              }

              // Overhead gantry with signboard mounted IN FRONT of the crossbar (+0.34 Z)
              if (isElevated && i % 38 === 0 && scene.children.length < 14000) {
                const gantry = new THREE.Group();
                const leftPost = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 7, 8), lampPoleMat);
                leftPost.position.set(halfW + 0.6, 3.5, 0);
                const rightPost = leftPost.clone();
                rightPost.position.set(-(halfW + 0.6), 3.5, 0);
                const crossbar = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 1.6, 0.3, 0.3), lampPoleMat);
                crossbar.position.set(0, 6.8, 0);

                const signBoard = new THREE.Mesh(
                  new THREE.BoxGeometry(11.4, 2.5, 0.14),
                  gardinerSigns[(road.id + i) % gardinerSigns.length]
                );
                signBoard.position.set(0, 6.45, 0.34);

                gantry.add(leftPost, rightPost, crossbar, signBoard);
                gantry.position.set(x, yAtPt, z);
                gantry.rotation.y = Math.atan2(dx, dz);
                scene.add(gantry);
              }
            }

            // Bus shelter on major surface corridors
            if (!isElevated && !isRamp && lanes >= 3 && i % 44 === 12 && scene.children.length < 14000) {
              const shelter = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.4, 1.2), shelterMat);
              shelter.position.set(x - px * 1.04, 1.75, z - pz * 1.04);
              shelter.rotation.y = Math.atan2(dx, dz);
              scene.add(shelter);
            }
          }

          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
          geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          geo.setIndex(indices);
          geo.computeVertexNormals();

          scene.add(new THREE.Mesh(geo, getRoadMaterial(lanes, road.oneway)));

          if ((isElevated || isRamp) && leftRail.length > 1) {
            scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(leftRail), railMat));
            scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rightRail), railMat));
          }
        }

        // Crosswalks, corner grass plots, and signal heads
        const poleBoxGeo = new THREE.BoxGeometry(0.42, 1.25, 0.32);
        const bulbGeo = new THREE.SphereGeometry(0.13, 8, 8);
        const housingMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.5 });

        for (const node of intersectionList) {
          const cw = new THREE.Mesh(new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2), crosswalkMat);
          cw.position.set(node.x, 0.61, node.z);
          cw.rotation.y = node.angle;
          scene.add(cw);

          const grass = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 5.5).rotateX(-Math.PI / 2), grassMat);
          grass.position.set(node.x + 11.5, 0.42, node.z + 11.5);
          scene.add(grass);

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

            const maxOffset = Math.max(0.5, item.halfW - 1.8);
            const rawOffset = isStreetcar ? 0.4 : item.lanes === 3 ? (i % 3 - 1) * 2.4 : (i % 2 === 0 ? -1 : 1) * 2.0;
            const laneOffset = Math.max(-maxOffset, Math.min(maxOffset, rawOffset));

            npcs.push({
              mesh,
              path: item.pts,
              segIdx,
              t: (i * 0.17) % 1,
              speed: item.isElevated ? 25 : 12,
              maxSpeed: item.isElevated ? 28 : isStreetcar ? 10 : 14,
              laneOffset,
              maxOffset,
              kind,
              y,
              isElevated: item.isElevated,
            });
          }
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
            minX: minX - 2.2,
            maxX: maxX + 2.2,
            minZ: minZ - 2.2,
            maxZ: maxZ + 2.2,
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
      ctx.fillStyle = '#080d16';
      ctx.fillRect(0, 0, size, size);

      ctx.save();
      ctx.translate(half, half);
      ctx.rotate(carHeading);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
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
      ctx.lineWidth = 2.2;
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
          ctx.fillRect(rx - 1.7, rz - 1.7, 3.4, 3.4);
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
              npc.maxOffset = Math.max(0.5, candidate.halfW - 1.8);
              npc.laneOffset = Math.max(-npc.maxOffset, Math.min(npc.maxOffset, npc.laneOffset));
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
              const movingNS = Math.abs(dz) >= Math.abs(dx);
              if (!(movingNS ? sig.nsGreenActive : sig.ewGreenActive)) {
                blocked = true;
                break;
              }
            }
          }
        }

        npc.speed += ((blocked ? 0 : npc.maxSpeed) - npc.speed) * Math.min(1, dt * 4);
        npc.t += (npc.speed * dt) / segLen;
        if (npc.t >= 1) {
          npc.t = 0;
          npc.segIdx = (npc.segIdx + 1) % Math.max(1, npc.path.length - 1);
        }

        const candX = a[0] + dx * npc.t + (-dz / segLen) * npc.laneOffset;
        const candZ = a[1] + dz * npc.t + (dx / segLen) * npc.laneOffset;

        // Hard building-collision check for NPCs (no passing through walls)
        if (collidesWithBuilding(candX, candZ, npc.y, 1.4)) {
          npc.segIdx = (npc.segIdx + 1) % Math.max(1, npc.path.length - 1);
          npc.t = 0;
          continue;
        }

        npc.mesh.position.set(candX, npc.y, candZ);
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

      const isBraking = handbrake || (reversePressed && speed > 1.5);
      playerRig.brakeMat.color.set(isBraking ? '#ff3b3b' : '#b91c1c');

      if (handbrake) speed *= Math.pow(0.06, dt);
      else if (forwardPressed) speed += 46 * dt;
      else if (reversePressed) speed -= 52 * dt;
      else speed *= Math.pow(0.14, dt);

      if (!forwardPressed && !reversePressed && Math.abs(speed) < 0.25) speed = 0;
      speed = Math.max(-24, Math.min(92, speed));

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

      steerVisual += (steerInput * 0.42 - steerVisual) * Math.min(1, dt * 12);
      playerRig.frontLeftPivot.rotation.y = steerVisual;
      playerRig.frontRightPivot.rotation.y = steerVisual;

      const wheelSpin = -(speed * dt) / 0.36;
      for (let w = 0; w < playerRig.wheels.length; w++) playerRig.wheels[w].rotation.x += wheelSpin;

      pitchVisual += ((forwardPressed ? -0.025 : isBraking ? 0.038 : 0) - pitchVisual) * Math.min(1, dt * 10);
      rollVisual += (-steerInput * Math.min(0.055, (Math.abs(speed) / 45) * 0.055) - rollVisual) * Math.min(1, dt * 10);
      playerRig.bodyGroup.rotation.x = pitchVisual;
      playerRig.bodyGroup.rotation.z = rollVisual;

      const travelAngle = heading - driftAngle * 0.45;
      let nextX = car.position.x - Math.sin(travelAngle) * speed * dt;
      let nextZ = car.position.z - Math.cos(travelAngle) * speed * dt;

      const roadInfo = sampleRoadAt(nextX, nextZ);
      const targetY = roadInfo.isElevated ? roadInfo.y + 0.15 : roadInfo.y;
      currentY += (targetY - currentY) * Math.min(1, dt * 14);
      if (roadInfo.name) activeStreet = roadInfo.name;
      activeLaneLabel = `${roadInfo.lanes}-LANE ${
        roadInfo.isElevated ? 'EXPRESSWAY' : roadInfo.lanes >= 3 ? 'AVENUE' : 'STREET'
      }`;
      activeLimit = roadInfo.limit;
      onGardiner = roadInfo.isElevated || currentY > 6;

      const kmhNow = Math.abs(speed) * 3.6;
      if (kmhNow > activeLimit + 22) {
        recordInfraction('HTA-128', `SPEEDING (${Math.round(kmhNow)} IN ${activeLimit})`, 3, now);
      }
      if (roadInfo.wrongWay && kmhNow > 18) {
        recordInfraction('HTA-153', 'WRONG-WAY STREET', 3, now);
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
          recordInfraction('HTA-130', 'COLLISION', 4, now);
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
      if (hudAccum >= 0.1) {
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
    <main className="relative h-screen w-screen overflow-hidden bg-[#080e18] font-mono text-zinc-100 select-none">
      <div ref={mountRef} className="h-full w-full" />

      {!entered && (
        <div className="absolute inset-0 z-20 flex flex-col justify-between bg-gradient-to-t from-[#080e18] via-[#080e18]/50 to-transparent p-8 sm:p-12">
          <div className="flex items-center justify-between border-b border-white/10 pb-3 text-[11px] tracking-[0.22em] text-zinc-400 uppercase">
            <span>YYZ · TORONTO CORE</span>
            <span>450 LIVE VEHICLES</span>
          </div>
          <div className="max-w-lg">
            <h1 className="font-sans text-4xl font-semibold tracking-tight text-white sm:text-6xl">
              GTA-SIM
            </h1>
            <p className="mt-2 font-sans text-sm text-zinc-300">
              Deduplicated corridors, bike lanes, medians, ramps, front-mounted signs, and hard building/lane boundaries.
            </p>
            <button
              type="button"
              onClick={() => setEntered(true)}
              className="mt-5 rounded-lg bg-amber-400 px-6 py-2.5 text-xs font-bold tracking-[0.2em] text-zinc-950 uppercase transition hover:bg-amber-300"
            >
              Drive
            </button>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute top-4 right-4 left-4 flex items-start justify-between gap-4">
        <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#080d16]/80 px-3.5 py-2 backdrop-blur-md">
          <div>
            <div className="text-[9px] tracking-[0.2em] text-zinc-400 uppercase">{hud.laneLabel}</div>
            <div className="font-sans text-sm font-semibold text-white">{hud.streetName}</div>
          </div>
          <div
            className={`ml-2 flex h-10 w-10 flex-col items-center justify-center rounded-md border font-sans ${
              isSpeeding
                ? 'border-rose-500 bg-rose-950/90 text-rose-100'
                : 'border-zinc-900 bg-white text-zinc-950'
            }`}
          >
            <span className="text-sm leading-none font-black">{hud.speedLimit}</span>
            <span className="text-[7px] font-bold uppercase">km/h</span>
          </div>
          <div className="ml-2 border-l border-white/10 pl-3 text-right">
            <div className="text-[10px] text-amber-400">
              {'★'.repeat(hud.wantedStars)}
              <span className="text-zinc-700">{'★'.repeat(5 - hud.wantedStars)}</span>
            </div>
            <div className="text-[9px] text-rose-400">{hud.demerits} PTS</div>
          </div>
        </div>

        <div className="pointer-events-auto hidden overflow-hidden rounded-xl border border-white/10 bg-[#080d16]/80 backdrop-blur-md md:flex">
          {PRESET_ZONES.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                teleportRef.current = { seq: teleportRef.current.seq + 1, zone: z };
                setHud((prev) => ({ ...prev, activeZone: z.id }));
              }}
              className={`border-r border-white/10 px-3 py-2 text-left transition last:border-r-0 ${
                hud.activeZone === z.id
                  ? 'bg-amber-400/15 text-amber-300'
                  : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
              }`}
            >
              <div className="text-[10px] font-bold">{z.label}</div>
              <div className="font-sans text-[10px] text-zinc-400">{z.sub}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-4 left-4 rounded-xl border border-white/10 bg-[#080d16]/85 p-1.5 backdrop-blur-md">
        <canvas ref={radarRef} width={120} height={120} className="block rounded-lg" />
      </div>

      <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center overflow-hidden rounded-xl border border-white/10 bg-[#080d16]/80 text-[10px] tracking-wider uppercase backdrop-blur-md">
        <span className="border-r border-white/10 px-3 py-2 text-zinc-400">WASD · SPACE</span>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            deckToggleRef.current += 1;
          }}
          className="border-r border-white/10 px-3 py-2 text-amber-300 hover:bg-amber-400/10"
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
          className="border-r border-white/10 px-3 py-2 text-zinc-200 hover:bg-white/5"
        >
          [C] {hud.cameraMode}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            teleportRef.current = { seq: teleportRef.current.seq + 1, zone: PRESET_ZONES[0] };
          }}
          className="px-3 py-2 text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
        >
          [R]
        </button>
      </div>

      <div className="pointer-events-none absolute right-4 bottom-4">
        <SpeedometerGauge
          speedKmh={hud.speedKmh}
          speedLimit={hud.speedLimit}
          gear={hud.gear}
          elevationM={hud.elevationM}
        />
      </div>
    </main>
  );
}
