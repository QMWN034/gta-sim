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
  yEnd: number;
  halfW: number;
  name: string;
  type: string;
  lanes: 2 | 3 | 4;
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

type DrivablePath = {
  pts: [number, number][];
  elevations: number[];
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
  elevations: number[];
  segIdx: number;
  t: number;
  speed: number;
  maxSpeed: number;
  laneOffset: number;
  maxOffset: number;
  kind: 'car' | 'taxi' | 'police' | 'streetcar';
  isElevated: boolean;
};

type PresetZone = {
  id: string;
  label: string;
  sub: string;
  x: number;
  z: number;
  y: number;
};

const PRESET_ZONES: PresetZone[] = [
  { id: 'bremner', label: '01', sub: 'Bremner', x: -18, z: 185, y: 0.6 },
  { id: 'gardiner', label: '02', sub: 'Gardiner', x: -60, z: 240, y: 11.65 },
  { id: 'bay', label: '03', sub: 'Bay & King', x: 260, z: -260, y: 0.6 },
  { id: 'queens', label: '04', sub: 'Harbour', x: 110, z: 360, y: 0.6 },
];

function seededRand(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function classifyRoad(road: RoadSegment, isElevated: boolean): { lanes: 2 | 3 | 4; halfW: number } {
  const n = (road.name || '').toLowerCase();
  if (isElevated || road.type === 'motorway' || road.type === 'trunk') {
    return { lanes: 3, halfW: 6.4 };
  }
  if (
    road.type === 'primary' ||
    road.type === 'secondary' ||
    /spadina|university|lake shore|queens quay|bay|yonge|jarvis|front|king|queen|bremner|adelaide|richmond|dundas|bathurst|york/i.test(
      n
    )
  ) {
    return { lanes: road.oneway ? 3 : 4, halfW: road.oneway ? 5.8 : 7.6 };
  }
  return { lanes: 2, halfW: 4.8 };
}

function createRoadTexture(lanes: 2 | 3 | 4, oneway: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = lanes === 3 ? '#111620' : '#151b24';
  ctx.fillRect(0, 0, 512, 512);

  const rand = seededRand(lanes * 151 + (oneway ? 23 : 0));
  for (let i = 0; i < 2000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(rand() * 512, rand() * 512, 2, 2);
  }

  // Sidewalks / shoulders
  const sideW = lanes === 3 ? 38 : 48;
  ctx.fillStyle = lanes === 3 ? '#252e3d' : '#4b5563';
  ctx.fillRect(0, 0, sideW, 512);
  ctx.fillRect(512 - sideW, 0, sideW, 512);

  // Green bike lanes on surface corridors
  if (lanes !== 3) {
    ctx.fillStyle = 'rgba(22, 163, 74, 0.55)';
    ctx.fillRect(sideW, 0, 18, 512);
    ctx.fillRect(512 - sideW - 18, 0, 18, 512);
  }

  const innerLeft = lanes === 3 ? sideW + 4 : sideW + 20;
  const innerRight = lanes === 3 ? 512 - sideW - 4 : 512 - sideW - 20;

  // Left solid yellow edge line
  ctx.fillStyle = lanes === 3 || oneway ? '#f59e0b' : 'rgba(248, 250, 252, 0.85)';
  ctx.fillRect(innerLeft, 0, 6, 512);

  // Right solid white edge line
  ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
  ctx.fillRect(innerRight - 6, 0, 6, 512);

  // Longer, crisper dashed lane dividers
  const usableW = innerRight - innerLeft;
  const dividers = lanes === 3 ? [0.33, 0.66] : [0.25, 0.5, 0.75];
  for (let idx = 0; idx < dividers.length; idx++) {
    const x = innerLeft + usableW * dividers[idx];
    if (!oneway && lanes === 4 && idx === 1) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(x - 4, 0, 3, 512);
      ctx.fillRect(x + 2, 0, 3, 512);
    } else {
      ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
      for (let y = 8; y < 512; y += 128) {
        ctx.fillRect(x - 3, y, 6, 82);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, lanes === 3 ? 6 : 9);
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

  ctx.fillStyle = 'rgba(255, 224, 160, 0.3)';
  ctx.fillRect(0, 474, 256, 38);

  const cols = style === 'glass' ? 8 : 6;
  const colW = 256 / cols;
  const rowH = style === 'brick' ? 20 : 14;
  const litProb = style === 'glass' ? 0.36 : style === 'stone' ? 0.24 : 0.16;

  for (let y = 6; y < 468; y += rowH) {
    const floorLit = rand() < 0.24;
    for (let c = 0; c < cols; c++) {
      const x = c * colW + 4;
      const w = colW - 8;
      const r = rand();
      ctx.fillStyle =
        r < litProb * (floorLit ? 1.4 : 0.65)
          ? r < litProb * 0.5
            ? 'rgba(255, 228, 168, 0.72)'
            : 'rgba(186, 230, 253, 0.45)'
          : 'rgba(8, 12, 22, 0.65)';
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

function createSignTexture(topLine: string, subLine: string, isToll = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isToll ? '#1e3a8a' : '#065f46';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = isToll ? '#fde047' : '#ecfdf5';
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

function createIntersectionTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#151b24';
  ctx.fillRect(0, 0, 256, 256);

  // Clean crosswalk bars + left/right turn arrows
  ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  for (let x = 24; x < 232; x += 28) {
    ctx.fillRect(x, 10, 14, 34);
    ctx.fillRect(x, 212, 14, 34);
  }
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(122, 62, 12, 48);
  ctx.fillRect(122, 146, 12, 48);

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

function buildTrafficMesh(kind: 'car' | 'taxi' | 'police' | 'streetcar', colorHex: string): THREE.Group {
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

function SpeedometerCluster({
  speedKmh,
  speedLimit,
  gear,
  sportMode,
  elevationM,
}: {
  speedKmh: number;
  speedLimit: number;
  gear: 'P' | 'R' | 'D';
  sportMode: boolean;
  elevationM: number;
}) {
  const maxKmh = 220;
  const clamped = Math.min(maxKmh, Math.max(0, speedKmh));
  const angle = -125 + (clamped / maxKmh) * 250;
  const speeding = speedKmh > speedLimit + 10;

  const ticks = useMemo(() => {
    const arr: { val: number; x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
    for (let v = 0; v <= maxKmh; v += 20) {
      const deg = -125 + (v / maxKmh) * 250;
      const rad = ((deg - 90) * Math.PI) / 180;
      const major = v % 40 === 0;
      arr.push({
        val: v,
        x1: 66 + Math.cos(rad) * (major ? 43 : 48),
        y1: 66 + Math.sin(rad) * (major ? 43 : 48),
        x2: 66 + Math.cos(rad) * 54,
        y2: 66 + Math.sin(rad) * 54,
        major,
      });
    }
    return arr;
  }, []);

  return (
    <div className="flex w-48 flex-col items-center rounded-2xl border border-white/15 bg-black/75 px-3 pt-2 pb-2.5 shadow-2xl backdrop-blur-md">
      <div className="flex w-full items-center justify-between px-1 text-[9px] tracking-[0.2em] uppercase">
        <span className={sportMode ? 'font-bold text-rose-400' : 'text-emerald-400'}>
          {sportMode ? 'SPORT' : 'NORMAL'}
        </span>
        <span className="text-zinc-400">{elevationM.toFixed(1)}M</span>
      </div>
      <svg viewBox="0 0 132 106" className="h-24 w-36 overflow-visible">
        <defs>
          <linearGradient id="yyzGauge" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="65%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#ef4444" />
          </linearGradient>
        </defs>
        <path
          d="M 21 96 A 54 54 0 1 1 111 96"
          fill="none"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M 21 96 A 54 54 0 1 1 111 96"
          fill="none"
          stroke="url(#yyzGauge)"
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
            stroke={t.val >= 160 ? '#f87171' : t.major ? '#f8fafc' : 'rgba(148,163,184,0.45)'}
            strokeWidth={t.major ? 2 : 1.2}
          />
        ))}
        <g transform={`translate(66 66) rotate(${angle})`}>
          <polygon points="-2.5,8 0,-46 2.5,8" fill={speeding ? '#f43f5e' : '#f59e0b'} />
          <circle cx="0" cy="0" r="5" fill="#090d16" stroke="#f8fafc" strokeWidth="1.5" />
        </g>
      </svg>
      <div className="-mt-3 flex w-full items-baseline justify-between px-1 tabular-nums">
        <div className="flex items-baseline gap-1">
          <span className={`text-2xl font-black tracking-tight ${speeding ? 'text-rose-400' : 'text-white'}`}>
            {speedKmh}
          </span>
          <span className="text-[9px] tracking-widest text-zinc-400">KM/H</span>
        </div>
        <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-bold text-amber-300">
          {gear}
        </span>
      </div>
    </div>
  );
}

function clampToRoadSurface(
  x: number,
  z: number,
  refY: number,
  segments: Array<{
    ax: number;
    az: number;
    bx: number;
    bz: number;
    yStart: number;
    yEnd: number;
    halfW: number;
    isElevated?: boolean;
    isRamp?: boolean;
    name?: string;
  }>
) {
  let best = null;
  let bestScore = Infinity;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const vx = seg.bx - seg.ax;
    const vz = seg.bz - seg.az;
    const lenSq = vx * vx + vz * vz || 1e-6;
    const u = Math.max(0, Math.min(1, ((x - seg.ax) * vx + (z - seg.az) * vz) / lenSq));
    const cx = seg.ax + vx * u;
    const cz = seg.az + vz * u;
    const dx = x - cx;
    const dz = z - cz;
    const dist = Math.hypot(dx, dz);
    const y = seg.yStart + (seg.yEnd - seg.yStart) * u;
    const layerDiff = seg.isRamp ? 0 : Math.abs(y - refY) * 3.0;
    const score = dist + layerDiff;
    if (score < bestScore) {
      bestScore = score;
      best = { cx, cz, dist, y, seg };
    }
  }
  if (!best) return null;
  const maxAllowed = Math.max(1.2, best.seg.halfW - 0.85);
  if (best.dist > maxAllowed) {
    const scale = maxAllowed / Math.max(best.dist, 1e-5);
    return {
      x: best.cx + (x - best.cx) * scale,
      z: best.cz + (z - best.cz) * scale,
      y: best.y,
      clamped: true,
      seg: best.seg,
    };
  }
  return { x, z, y: best.y, clamped: false, seg: best.seg };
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
    cameraMode: 'chase' as 'chase' | 'hood' | 'orbit',
    sportMode: false,
    activeZone: 'bremner',
    ready: false,
  });

  const cameraModeRef = useRef<'chase' | 'hood' | 'orbit'>('chase');
  const sportModeRef = useRef(false);
  const teleportRef = useRef<{ seq: number; zone: PresetZone | null }>({ seq: 0, zone: null });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let animationId = 0;
    let disposed = false;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c1b18');
    scene.fog = new THREE.FogExp2('#0c1b18', 0.000028);

    const skyGeo = new THREE.SphereGeometry(16000, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        zenith: { value: new THREE.Color('#08172b') },
        midSky: { value: new THREE.Color('#1f456e') },
        horizon: { value: new THREE.Color('#e28752') },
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

    scene.add(new THREE.HemisphereLight('#e0f2fe', '#1c3b2f', 1.55));
    const sun = new THREE.DirectionalLight('#ffedd5', 2.4);
    sun.position.set(1900, 1500, -1450);
    scene.add(sun);

    // Filled city turf & sidewalks (eliminates bare grey void)
    const turfPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(36000, 36000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#143326', roughness: 0.94 })
    );
    turfPlane.position.y = -0.35;
    scene.add(turfPlane);

    const lake = new THREE.Mesh(
      new THREE.PlaneGeometry(24000, 16000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#09273f', roughness: 0.24, metalness: 0.65 })
    );
    lake.position.set(0, -0.25, 8385);
    scene.add(lake);

    // CN Tower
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
    const roadSamples: RoadSample[] = [];
    const gardinerPolylines: [number, number][][] = [];
    const localPolylines: [number, number][][] = [];
    const signalNodes: SignalNode[] = [];
    const npcs: NpcVehicle[] = [];
    const drivablePaths: DrivablePath[] = [];

    const keys = new Set<string>();
    const clearKeys = () => keys.clear();
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      keys.add(k);
      if (k === 'c') {
        const order: ('chase' | 'hood' | 'orbit')[] = ['chase', 'hood', 'orbit'];
        const next = order[(order.indexOf(cameraModeRef.current) + 1) % order.length];
        cameraModeRef.current = next;
        setHud((prev) => ({ ...prev, cameraMode: next }));
      }
      if (k === 'm') {
        sportModeRef.current = !sportModeRef.current;
        setHud((prev) => ({ ...prev, sportMode: sportModeRef.current }));
      }
      if (k === 'r') {
        teleportRef.current = { seq: teleportRef.current.seq + 1, zone: PRESET_ZONES[0] };
      }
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
        const tex = createRoadTexture(lanes, oneway);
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

    const crosswalkMat = new THREE.MeshBasicMaterial({
      map: createIntersectionTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    const signMaterials = [
      new THREE.MeshBasicMaterial({ map: createSignTexture('EXIT 154 · SPADINA AVE', 'DOWNTOWN WEST / HARBOURFRONT') }),
      new THREE.MeshBasicMaterial({ map: createSignTexture('ETR 407 · TOLL CORRIDOR', 'TRANSPONDER / ELECTRONIC LANE', true) }),
      new THREE.MeshBasicMaterial({ map: createSignTexture('EXIT 156 · JARVIS ST', 'ST. LAWRENCE / DISTILLERY') }),
      new THREE.MeshBasicMaterial({ map: createSignTexture('GARDINER EXPY · QEW WEST', 'AIRPORT / HAMILTON') }),
    ];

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
    let pitch = 0;
    let driftAngle = 0;
    let steerVisual = 0;
    let currentY = 0.62;
    let lastTime = performance.now();
    let hudAccum = 0;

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

    fetch('/maps/downtown-core.json')
      .then((res) => res.json() as Promise<MapData>)
      .then((data) => {
        if (disposed) return;

        const wallMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.78 });
        const poleMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.6, roughness: 0.4 });
        const grassBlockMat = new THREE.MeshStandardMaterial({ color: '#1b4d34', roughness: 0.92 });
        const sidewalkMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.88 });

        // Build filled sidewalk + grass blocks along major corridors
        const seenRoadKeys = new Set<string>();
        const cleanRoads = data.roads.filter((r) => {
          if (r.points.length < 2) return false;
          if (['service', 'unclassified', 'footway', 'cycleway', 'runway', 'taxiway'].includes(r.type)) {
            return false;
          }
          const mid = r.points[Math.floor(r.points.length / 2)];
          const key = `${r.elevation > 1 ? 'E' : 'G'}:${Math.round(mid[0] / 18)}:${Math.round(mid[1] / 18)}:${r.oneway ? 1 : 0}`;
          if (seenRoadKeys.has(key) && r.type !== 'motorway_link') return false;
          seenRoadKeys.add(key);
          return true;
        });

        const nodeCounts = new Map<string, { x: number; z: number; count: number; angle: number }>();
        for (const road of cleanRoads) {
          const isElevated = road.elevation > 1 || road.type === 'motorway_link';
          if (!isElevated && ['primary', 'secondary', 'tertiary'].includes(road.type)) {
            for (const idx of [0, road.points.length - 1]) {
              const [nx, nz] = road.points[idx];
              const key = `${Math.round(nx / 14) * 14},${Math.round(nz / 14) * 14}`;
              const prev = nodeCounts.get(key);
              const nextPt = road.points[idx === 0 ? 1 : road.points.length - 2];
              nodeCounts.set(key, {
                x: nx,
                z: nz,
                count: (prev?.count || 0) + 1,
                angle: Math.atan2(nextPt[0] - nx, nextPt[1] - nz),
              });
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
          const { lanes, halfW } = classifyRoad(road, isElevated);

          const elevations = pts.map((_, i) =>
            isRamp ? 0.58 + (i / Math.max(1, pts.length - 1)) * 10.92 : isElevated ? 11.5 : 0.58
          );

          const mid = pts[Math.floor(pts.length / 2)];
          drivablePaths.push({
            pts,
            elevations,
            isElevated: isElevated || isRamp,
            name: road.name,
            lanes,
            halfW,
            midX: mid[0],
            midZ: mid[1],
          });

          if (isElevated) gardinerPolylines.push(pts);
          else if (!isRamp && lanes >= 3) localPolylines.push(pts);

          const positions: number[] = [];
          const uvs: number[] = [];
          const indices: number[] = [];
          let distSoFar = 0;

          for (let i = 0; i < pts.length; i++) {
            const [x, z] = pts[i];
            const yAtPt = elevations[i];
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

            if (i < pts.length - 1) {
              const base = i * 2;
              indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
              roadSamples.push({
                ax: x,
                az: z,
                bx: pts[i + 1][0],
                bz: pts[i + 1][1],
                yStart: yAtPt,
                yEnd: elevations[i + 1],
                halfW,
                name: road.name || (isRamp ? 'Gardiner Ramp' : 'Downtown St'),
                type: road.type,
                lanes,
                isElevated,
                isRamp,
                oneway: road.oneway,
              });
            }

            // Tall left/right concrete barrier walls on Gardiner & ramps (no crossing to opposing lanes)
            if ((isElevated || isRamp) && i % 4 === 0 && scene.children.length < 15000) {
              const segL = Math.max(6, Math.hypot(next[0] - prev[0], next[1] - prev[1]) * 4.2);
              for (const side of [-1, 1]) {
                const wall = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.35, segL), wallMat);
                wall.position.set(x + px * side, yAtPt + 1.15, z + pz * side);
                wall.rotation.y = Math.atan2(dx, dz);
                scene.add(wall);
              }

              if (isElevated && i % 36 === 0) {
                const gantry = new THREE.Group();
                const bar = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 2.2, 0.35, 0.35), poleMat);
                bar.position.set(0, 6.8, 0);
                const sign = new THREE.Mesh(
                  new THREE.BoxGeometry(11.6, 2.6, 0.16),
                  signMaterials[(road.id + i) % signMaterials.length]
                );
                sign.position.set(0, 6.45, 0.38);
                gantry.add(bar, sign);
                gantry.position.set(x, yAtPt, z);
                gantry.rotation.y = Math.atan2(dx, dz);
                scene.add(gantry);
              }
            }

            // Corner grass & sidewalk strips on surface streets
            if (!isElevated && !isRamp && i % 16 === 0 && scene.children.length < 15000) {
              for (const side of [-1, 1]) {
                const curb = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.35, 14), sidewalkMat);
                curb.position.set(x + px * 1.35 * side, 0.2, z + pz * 1.35 * side);
                curb.rotation.y = Math.atan2(dx, dz);
                const turf = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.42, 12), grassBlockMat);
                turf.position.set(x + px * 1.35 * side, 0.25, z + pz * 1.35 * side);
                turf.rotation.y = Math.atan2(dx, dz);
                scene.add(curb, turf);
              }
            }
          }

          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
          geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          geo.setIndex(indices);
          geo.computeVertexNormals();
          scene.add(new THREE.Mesh(geo, getRoadMaterial(lanes, road.oneway)));
        }

        // Intersection crosswalks + signals
        const housingMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.5 });
        for (const node of intersectionList) {
          const cw = new THREE.Mesh(new THREE.PlaneGeometry(16, 16).rotateX(-Math.PI / 2), crosswalkMat);
          cw.position.set(node.x, 0.61, node.z);
          cw.rotation.y = node.angle;
          scene.add(cw);

          const nsRed = new THREE.MeshBasicMaterial({ color: '#ef4444' });
          const nsYellow = new THREE.MeshBasicMaterial({ color: '#1f1606' });
          const nsGreen = new THREE.MeshBasicMaterial({ color: '#071f10' });
          const ewRed = new THREE.MeshBasicMaterial({ color: '#2a0909' });
          const ewYellow = new THREE.MeshBasicMaterial({ color: '#1f1606' });
          const ewGreen = new THREE.MeshBasicMaterial({ color: '#22c55e' });

          for (const side of [-1, 1]) {
            const sig = new THREE.Group();
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 6.2, 6), poleMat);
            post.position.set(0, 3.1, 0);
            const box = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.2, 0.35), housingMat);
            box.position.set(0, 5.5, 0);
            const gBulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), side === 1 ? nsGreen : ewGreen);
            gBulb.position.set(0, 5.2, 0.2);
            const rBulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), side === 1 ? nsRed : ewRed);
            rBulb.position.set(0, 5.85, 0.2);
            sig.add(post, box, gBulb, rBulb);
            sig.position.set(node.x + side * 9.8, 0.58, node.z + side * 9.8);
            scene.add(sig);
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

        // Dense NPC traffic seated strictly on road/ramp elevations
        const npcColors = ['#94a3b8', '#1e293b', '#38bdf8', '#e2e8f0', '#475569', '#cbd5e1'];
        if (drivablePaths.length > 0) {
          for (let i = 0; i < 420; i++) {
            const item = drivablePaths[(i * 7 + Math.floor(i / 14)) % drivablePaths.length];
            const isStreetcar =
              !item.isElevated &&
              i % 12 === 0 &&
              /king|queen|spadina|college|dundas|bathurst|queens quay/i.test(item.name || '');
            const kind: 'car' | 'taxi' | 'police' | 'streetcar' = isStreetcar
              ? 'streetcar'
              : i % 7 === 0
                ? 'taxi'
                : i % 13 === 0
                  ? 'police'
                  : 'car';
            const color = kind === 'taxi' ? '#eab308' : kind === 'police' ? '#f8fafc' : npcColors[i % npcColors.length];
            const mesh = buildTrafficMesh(kind, color);
            const segIdx = Math.floor(((i * 0.29) % 1) * Math.max(1, item.pts.length - 1));
            const [ax, az] = item.pts[segIdx];
            mesh.position.set(ax, item.elevations[segIdx] + 0.08, az);
            scene.add(mesh);

            const maxOffset = Math.max(0.5, item.halfW - 2.0);
            const laneOffset = Math.max(
              -maxOffset,
              Math.min(maxOffset, isStreetcar ? 0.4 : (i % 3 - 1) * 2.2)
            );

            npcs.push({
              mesh,
              path: item.pts,
              elevations: item.elevations,
              segIdx,
              t: (i * 0.17) % 1,
              speed: item.isElevated ? 24 : 11,
              maxSpeed: item.isElevated ? 27 : isStreetcar ? 10 : 13,
              laneOffset,
              maxOffset,
              kind,
              isElevated: item.isElevated,
            });
          }
        }

        // Buildings
        const roofMat = new THREE.MeshStandardMaterial({ color: '#1b2433', roughness: 0.88 });
        for (let idxB = 0; idxB < data.buildings.length; idxB++) {
          const bldg = data.buildings[idxB];
          if (bldg.footprint.length < 3) continue;
          let minX = Infinity,
            maxX = -Infinity,
            minZ = Infinity,
            maxZ = -Infinity;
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
            const bucket = bldg.height > 120 ? 0 : bldg.height > 42 ? 4 : 8;
            scene.add(new THREE.Mesh(geo, [roofMat, facadePool[bucket + (idxB % 4)]]));
          } catch {
            // Skip malformed footprints
          }
        }

        setHud((prev) => ({ ...prev, ready: true }));
      });

    const sampleRoadSurface = (x: number, z: number, refY: number) => {
      let bestY = 0.62;
      let bestPitch = 0;
      let bestDistSq = Infinity;
      let bestName = '';
      let bestLimit = 50;
      let found = false;

      for (let i = 0; i < roadSamples.length; i++) {
        const s = roadSamples[i];
        const { distSq, t } = closestPointOnSegment(x, z, s.ax, s.az, s.bx, s.bz);
        if (distSq > (s.halfW + 1.2) * (s.halfW + 1.2)) continue;
        const yAtT = s.yStart + (s.yEnd - s.yStart) * t;
        const yScore = distSq + Math.abs(yAtT - refY) * 14;
        if (yScore < bestDistSq) {
          bestDistSq = yScore;
          bestY = yAtT;
          const horiz = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1;
          bestPitch = Math.atan2(s.yEnd - s.yStart, horiz);
          bestName = s.name;
          bestLimit = s.isElevated ? 100 : s.lanes >= 3 ? 60 : 50;
          found = true;
        }
      }

      return { y: found ? bestY : 0.62, pitch: found ? bestPitch : 0, name: bestName, limit: bestLimit };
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
      ctx.fillStyle = '#080e14';
      ctx.fillRect(0, 0, size, size);

      ctx.save();
      ctx.translate(half, half);
      ctx.rotate(carHeading);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1.2;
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
          ctx.fillStyle = npc.kind === 'taxi' ? '#facc15' : npc.kind === 'police' ? '#60a5fa' : '#cbd5e1';
          ctx.fillRect(rx - 1.6, rz - 1.6, 3.2, 3.2);
        }
      }
      ctx.restore();

      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(half, half - 6);
      ctx.lineTo(half + 4.2, half + 5);
      ctx.lineTo(half, half + 2);
      ctx.lineTo(half - 4.2, half + 5);
      ctx.closePath();
      ctx.fill();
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
    let activeStreet = 'Bremner Blvd';
    let activeLimit = 50;

    const animate = (now: number) => {
      animationId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const sec = now * 0.001;
      beaconMat.emissiveIntensity = 0.4 + 0.6 * Math.abs(Math.sin(sec * 2.5));

      for (let i = 0; i < signalNodes.length; i++) {
        const sig = signalNodes[i];
        const t = (sec + sig.phaseOffset) % 18;
        if (t < 8) {
          sig.nsGreenActive = true;
          sig.ewGreenActive = false;
          sig.nsGreen.color.set('#22c55e');
          sig.nsRed.color.set('#2a0909');
          sig.ewGreen.color.set('#071f10');
          sig.ewRed.color.set('#ef4444');
        } else {
          sig.nsGreenActive = false;
          sig.ewGreenActive = true;
          sig.nsGreen.color.set('#071f10');
          sig.nsRed.color.set('#ef4444');
          sig.ewGreen.color.set('#22c55e');
          sig.ewRed.color.set('#2a0909');
        }
      }

      // NPC traffic following road & ramp elevations (no floating, no building clipping)
      for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i];
        const a = npc.path[npc.segIdx];
        const b = npc.path[(npc.segIdx + 1) % npc.path.length];
        const yA = npc.elevations[npc.segIdx];
        const yB = npc.elevations[(npc.segIdx + 1) % npc.elevations.length];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const segLen = Math.hypot(dx, dz) || 1;
        const yNow = yA + (yB - yA) * npc.t;

        let blocked = Math.hypot(npc.mesh.position.x - car.position.x, npc.mesh.position.z - car.position.z) < 9 && Math.abs(yNow - currentY) < 2.5;
        if (!blocked && yNow < 3) {
          for (let s = 0; s < signalNodes.length; s++) {
            const sig = signalNodes[s];
            const dSig = Math.hypot(sig.x - npc.mesh.position.x, sig.z - npc.mesh.position.z);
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
        if (collidesWithBuilding(candX, candZ, yNow, 1.4)) {
          npc.segIdx = (npc.segIdx + 1) % Math.max(1, npc.path.length - 1);
          npc.t = 0;
          continue;
        }
        npc.mesh.position.set(candX, yNow + 0.08, candZ);
        npc.mesh.rotation.y = Math.atan2(-dx, -dz);
        npc.mesh.rotation.x = -Math.atan2(yB - yA, segLen);
      }

      if (teleportRef.current.seq !== lastTeleportSeq) {
        lastTeleportSeq = teleportRef.current.seq;
        clearKeys();
        const z = teleportRef.current.zone || PRESET_ZONES[0];
        car.position.set(z.x, z.y, z.z);
        currentY = z.y;
        speed = 0;
      }

      const forward = keys.has('w') || keys.has('arrowup');
      const reverse = keys.has('s') || keys.has('arrowdown');
      const handbrake = keys.has(' ');
      const steer = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0);

      // Normal mode ~5s to 100 km/h (27.78 m/s); Sport mode faster
      const accelRate = sportModeRef.current ? 11.5 : 5.6;
      const gravitySlopePull = -Math.sin(pitch) * 14.5;

      if (handbrake) speed *= Math.pow(0.08, dt);
      else if (forward) speed += (accelRate + gravitySlopePull) * dt;
      else if (reverse) speed -= (12 + gravitySlopePull) * dt;
      else speed += (gravitySlopePull - speed * 0.45) * dt;

      speed = Math.max(-18, Math.min(sportModeRef.current ? 65 : 52, speed));

      if (Math.abs(speed) > 0.3) {
        heading += steer * 2.15 * Math.min(1, Math.abs(speed) / 8) * (speed >= 0 ? 1 : -1) * dt;
      }
      const targetDrift = handbrake && Math.abs(speed) > 8 ? steer * 0.22 : 0;
      driftAngle += (targetDrift - driftAngle) * Math.min(1, dt * 8);

      steerVisual += (steer * 0.4 - steerVisual) * Math.min(1, dt * 12);
      playerRig.frontLeftPivot.rotation.y = steerVisual;
      playerRig.frontRightPivot.rotation.y = steerVisual;
      for (const w of playerRig.wheels) w.rotation.x -= (speed * dt) / 0.36;

      playerRig.brakeMat.color.set(handbrake || (reverse && speed > 1) ? '#ff3b3b' : '#b91c1c');

      const travelAngle = heading - driftAngle * 0.45;
      let nextX = car.position.x - Math.sin(travelAngle) * speed * dt;
      let nextZ = car.position.z - Math.cos(travelAngle) * speed * dt;

      const surf = sampleRoadSurface(nextX, nextZ, currentY);
      currentY += (surf.y - currentY) * Math.min(1, dt * 14);
      pitch += (surf.pitch - pitch) * Math.min(1, dt * 10);
      if (surf.name) activeStreet = surf.name;
      activeLimit = surf.limit;

      if (collidesWithBuilding(nextX, nextZ, currentY, 1.25)) {
        nextX = car.position.x;
        nextZ = car.position.z;
        speed *= -0.2;
      }

      car.position.set(nextX, currentY, nextZ);
      car.rotation.y = heading + driftAngle;
      playerRig.bodyGroup.rotation.x = -pitch * 0.55;

      if (cameraModeRef.current === 'chase') {
        controls.enabled = false;
        chasePos.set(
          car.position.x + Math.sin(heading) * 11.2,
          car.position.y + 4.4,
          car.position.z + Math.cos(heading) * 11.2
        );
        camera.position.lerp(chasePos, 1 - Math.pow(0.0012, dt));
        lookPos.set(
          car.position.x - Math.sin(heading) * 16,
          car.position.y + 1.7 - Math.sin(pitch) * 6,
          car.position.z - Math.cos(heading) * 16
        );
        camera.lookAt(lookPos);
      } else if (cameraModeRef.current === 'hood') {
        controls.enabled = false;
        camera.position.set(
          car.position.x - Math.sin(heading) * 0.3,
          car.position.y + 1.48,
          car.position.z - Math.cos(heading) * 0.3
        );
        lookPos.set(
          car.position.x - Math.sin(heading) * 28,
          car.position.y + 1.35 - Math.sin(pitch) * 10,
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
        setHud((prev) => ({
          ...prev,
          speedKmh: kmh,
          gear: kmh === 0 ? 'P' : speed < 0 ? 'R' : 'D',
          elevationM: currentY,
          streetName: activeStreet,
          speedLimit: activeLimit,
          sportMode: sportModeRef.current,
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
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0c1b18] font-mono text-zinc-100 select-none">
      <div ref={mountRef} className="h-full w-full" />

      {!entered && (
        <div className="absolute inset-0 z-20 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/30 to-transparent p-10">
          <div className="text-xs tracking-[0.3em] text-amber-400 uppercase">407 / GARDINER · YYZ</div>
          <h1 className="mt-1 font-sans text-5xl font-black tracking-tight text-white">APEX // GTA-SIM</h1>
          <button
            type="button"
            onClick={() => setEntered(true)}
            className="mt-6 w-fit rounded-full bg-amber-400 px-8 py-3 font-sans text-xs font-extrabold tracking-[0.22em] text-black uppercase transition hover:bg-amber-300"
          >
            Start Session
          </button>
        </div>
      )}

      {/* Top Motorsport Strip */}
      <div className="pointer-events-none absolute top-4 right-4 left-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 rounded-full border border-white/15 bg-black/70 px-4 py-2 backdrop-blur-md">
          <span className="font-sans text-sm font-bold text-white">{hud.streetName}</span>
          <span className="rounded bg-white px-2 py-0.5 font-sans text-xs font-black text-black">
            {hud.speedLimit}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-white/15 bg-black/70 p-1 backdrop-blur-md">
          {PRESET_ZONES.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                teleportRef.current = { seq: teleportRef.current.seq + 1, zone: z };
                setHud((prev) => ({ ...prev, activeZone: z.id }));
              }}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                hud.activeZone === z.id ? 'bg-amber-400 text-black' : 'text-zinc-300 hover:bg-white/10'
              }`}
            >
              {z.sub}
            </button>
          ))}
        </div>
      </div>

      {/* Radar */}
      <div className="pointer-events-none absolute bottom-4 left-4 overflow-hidden rounded-2xl border border-white/15 bg-black/75 p-1 backdrop-blur-md">
        <canvas ref={radarRef} width={116} height={116} className="block rounded-xl" />
      </div>

      {/* Center Controls (no [E] Gardiner teleport) */}
      <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/15 bg-black/70 px-2 py-1.5 text-[10px] font-bold tracking-wider uppercase backdrop-blur-md">
        <span className="px-2.5 text-zinc-400">WASD · SPACE</span>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            sportModeRef.current = !sportModeRef.current;
            setHud((prev) => ({ ...prev, sportMode: sportModeRef.current }));
          }}
          className="rounded-full px-3 py-1 text-amber-300 hover:bg-white/10"
        >
          [M] {hud.sportMode ? 'SPORT' : 'NORMAL'}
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
          className="rounded-full px-3 py-1 text-white hover:bg-white/10"
        >
          [C] {hud.cameraMode}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            teleportRef.current = { seq: teleportRef.current.seq + 1, zone: PRESET_ZONES[0] };
          }}
          className="rounded-full px-2.5 py-1 text-zinc-300 hover:bg-white/10"
        >
          [R]
        </button>
      </div>

      {/* Speedometer */}
      <div className="pointer-events-none absolute right-4 bottom-4">
        <SpeedometerCluster
          speedKmh={hud.speedKmh}
          speedLimit={hud.speedLimit}
          gear={hud.gear}
          sportMode={hud.sportMode}
          elevationM={hud.elevationM}
        />
      </div>
    </main>
  );
}
