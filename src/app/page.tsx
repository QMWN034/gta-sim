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
  y: number;
  halfW: number;
  name: string;
  isElevated: boolean;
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

function createFacadeVariant(seed: number, style: 'glass' | 'stone' | 'brick'): THREE.CanvasTexture {
  const rand = seededRand(seed * 97 + 13);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const palettes = {
    glass: ['#18293d', '#1f344d', '#142233', '#253c57'],
    stone: ['#39424f', '#46505e', '#2f3641', '#505b6b'],
    brick: ['#543b35', '#473530', '#61463f', '#3d302d'],
  };
  const baseList = palettes[style];
  ctx.fillStyle = baseList[Math.floor(rand() * baseList.length)];
  ctx.fillRect(0, 0, 256, 512);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  for (let x = 0; x < 256; x += 32) ctx.fillRect(x, 0, 1, 512);
  for (let y = 0; y < 512; y += 16) ctx.fillRect(0, y, 256, 2);

  const cols = style === 'glass' ? 8 : 6;
  const colW = 256 / cols;
  const rowH = style === 'brick' ? 20 : 14;
  const litProb = style === 'glass' ? 0.34 : style === 'stone' ? 0.2 : 0.13;

  for (let y = 6; y < 506; y += rowH) {
    const floorLit = rand() < 0.25;
    for (let c = 0; c < cols; c++) {
      const x = c * colW + 4;
      const w = colW - 8;
      const r = rand();
      if (r < litProb * (floorLit ? 1.5 : 0.68)) {
        ctx.fillStyle =
          r < litProb * 0.48 ? 'rgba(255, 228, 168, 0.58)' : 'rgba(186, 230, 253, 0.38)';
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
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2d3542';
  ctx.fillRect(0, 0, 256, 256);

  const rand = seededRand(404);
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }

  // Sidewalk curbs
  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 0, 18, 256);
  ctx.fillRect(238, 0, 18, 256);

  // Crisp white lane dividers
  ctx.fillStyle = 'rgba(241, 245, 249, 0.42)';
  ctx.fillRect(74, 0, 2, 256);
  ctx.fillRect(180, 0, 2, 256);

  // Subtle dashed amber center line
  ctx.fillStyle = 'rgba(245, 158, 11, 0.75)';
  for (let y = 10; y < 256; y += 44) {
    ctx.fillRect(126, y, 4, 20);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRunwayTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Billy Bishop dark weathered tarmac (no highway yellow lines)
  ctx.fillStyle = '#333b47';
  ctx.fillRect(0, 0, 256, 256);

  // Edge stripes in aviation white
  ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.fillRect(10, 0, 6, 256);
  ctx.fillRect(240, 0, 6, 256);

  // Dashed runway centerline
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

function closestPointOnSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + t * vx;
  const cz = az + t * vz;
  const dx = px - cx;
  const dz = pz - cz;
  return { cx, cz, distSq: dx * dx + dz * dz };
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
    onGardiner: false,
    cameraMode: 'chase' as 'chase' | 'hood' | 'orbit',
    activeZone: 'bremner',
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
    scene.fog = new THREE.FogExp2('#1b2d45', 0.00014);

    // Warm blue-hour Toronto sky dome
    const skyGeo = new THREE.SphereGeometry(18000, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        zenith: { value: new THREE.Color('#0c192e') },
        horizon: { value: new THREE.Color('#47648a') },
        glow: { value: new THREE.Color('#e09963') },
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
        uniform vec3 horizon;
        uniform vec3 glow;
        varying vec3 vWorldPos;
        void main() {
          vec3 d = normalize(vWorldPos);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 base = mix(horizon, zenith, pow(h, 0.58));
          float sunBand = pow(max(dot(d, normalize(vec3(0.68, 0.14, -0.72))), 0.0), 10.0);
          gl_FragColor = vec4(base + glow * sunBand * 0.58, 1.0);
        }
      `,
    });
    scene.add(new THREE.Mesh(skyGeo, skyMat));

    const camera = new THREE.PerspectiveCamera(
      54,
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

    scene.add(new THREE.HemisphereLight('#dcebfa', '#2c3a4f', 1.35));
    const sun = new THREE.DirectionalLight('#ffedd5', 2.45);
    sun.position.set(1900, 1500, -1450);
    scene.add(sun);

    // Lake Ontario + land ground
    const lake = new THREE.Mesh(
      new THREE.PlaneGeometry(32000, 32000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#0e2d47', roughness: 0.25, metalness: 0.65 })
    );
    lake.position.y = -2.2;
    scene.add(lake);

    const land = new THREE.Mesh(
      new THREE.PlaneGeometry(6400, 4100).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#394352', roughness: 0.92 })
    );
    land.position.set(0, -0.35, -700);
    scene.add(land);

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

    // Player car
    const car = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 0.82, 4.55),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.75, roughness: 0.18 })
    );
    body.position.y = 0.85;
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(1.66, 0.58, 2.2),
      new THREE.MeshStandardMaterial({ color: '#090d16', metalness: 0.9, roughness: 0.1 })
    );
    roof.position.set(0, 1.52, -0.2);
    const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.32, 16).rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.85 });
    for (const [wx, wz] of [
      [-1.06, -1.4],
      [1.06, -1.4],
      [-1.06, 1.4],
      [1.06, 1.4],
    ]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, 0.42, wz);
      car.add(w);
    }
    const headlightMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
    const taillightMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    for (const hx of [-0.68, 0.68]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.12), headlightMat);
      hl.position.set(hx, 0.88, -2.3);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.12), taillightMat);
      tl.position.set(hx, 0.88, 2.3);
      car.add(hl, tl);
    }
    car.add(body, roof);

    car.position.set(-18, 0.55, 185);
    scene.add(car);

    const colliders: BuildingCollider[] = [];
    const groundSamples: RoadSample[] = [];
    const elevatedSamples: RoadSample[] = [];
    const gardinerPolylines: [number, number][][] = [];
    const localPolylines: [number, number][][] = [];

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
    let currentY = 0.55;
    let lastTime = performance.now();
    let hudAccum = 0;
    let activeLayer: 0 | 1 = 0;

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
        const y = layer === 1 ? best.y + 0.35 : best.y;
        car.position.set((best.ax + best.bx) * 0.5, y, (best.az + best.bz) * 0.5);
        currentY = y;
        heading = Math.atan2(-(best.bx - best.ax), -(best.bz - best.az));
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
          roughness: 0.84,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        });
        const gardinerMat = new THREE.MeshStandardMaterial({
          color: '#343c48',
          roughness: 0.65,
          metalness: 0.25,
        });
        const pillarMat = new THREE.MeshStandardMaterial({ color: '#586475', roughness: 0.8 });
        const runwayMat = new THREE.MeshStandardMaterial({
          map: runwayTex,
          roughness: 0.9,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        });
        const lampPoleMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.6, roughness: 0.4 });
        const lampGlowMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });
        const railMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });

        for (const road of data.roads) {
          const pts = road.points;
          if (pts.length < 2) continue;

          const isRunway = road.type === 'runway' || road.type === 'taxiway';
          const isMotorway = road.type === 'motorway' || road.type === 'motorway_link' || road.type === 'trunk';
          const isElevated = !isRunway && road.elevation > 1;
          const y = isElevated ? Math.max(road.elevation, 11) : 0.55;
          const halfW = road.width * (isMotorway ? 0.95 : isRunway ? 1.1 : 0.62);

          if (isElevated) gardinerPolylines.push(pts);
          else if (!isRunway && (road.type === 'primary' || road.type === 'secondary')) localPolylines.push(pts);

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
            positions.push(x + px, y, z + pz, x - px, y, z - pz);
            const v = distSoFar / (isRunway ? 60 : 26);
            uvs.push(0, v, 1, v);

            if (isElevated) {
              leftRail.push(new THREE.Vector3(x + px, y + 0.65, z + pz));
              rightRail.push(new THREE.Vector3(x - px, y + 0.65, z - pz));
            }

            if (i < pts.length - 1) {
              const base = i * 2;
              indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
              (isElevated ? elevatedSamples : groundSamples).push({
                ax: x,
                az: z,
                bx: pts[i + 1][0],
                bz: pts[i + 1][1],
                y,
                halfW: isElevated ? halfW : halfW + 3.5,
                name: road.name || (isRunway ? 'Billy Bishop YTZ' : 'Downtown St'),
                isElevated,
              });
            }

            if (isElevated && i % 5 === 0 && y > 4) {
              const col = new THREE.Mesh(new THREE.BoxGeometry(2.3, y, 2.3), pillarMat);
              col.position.set(x, y * 0.5, z);
              scene.add(col);
            }

            if (
              !isElevated &&
              !isRunway &&
              (road.type === 'primary' || road.type === 'secondary') &&
              i % 7 === 0 &&
              scene.children.length < 7500
            ) {
              const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 7.5, 6), lampPoleMat);
              pole.position.set(x + px * 0.96, y + 3.75, z + pz * 0.96);
              const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.4), lampGlowMat);
              bulb.position.set(x + px * 0.86, y + 7.5, z + pz * 0.86);
              scene.add(pole, bulb);
            }
          }

          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
          geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          geo.setIndex(indices);
          geo.computeVertexNormals();

          const mat = isRunway ? runwayMat : isElevated ? gardinerMat : streetMat;
          scene.add(new THREE.Mesh(geo, mat));

          if (isElevated && leftRail.length > 1) {
            scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(leftRail), railMat));
            scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rightRail), railMat));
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
      const pool = activeLayer === 1 ? elevatedSamples : groundSamples;
      let bestY = 0.55;
      let bestDistSq = Infinity;
      let bestName = '';
      let foundOnLayer = false;

      for (let i = 0; i < pool.length; i++) {
        const s = pool[i];
        const { distSq } = closestPointOnSegment(x, z, s.ax, s.az, s.bx, s.bz);
        if (distSq <= s.halfW * s.halfW && distSq < bestDistSq) {
          bestDistSq = distSq;
          bestY = s.y;
          bestName = s.name;
          foundOnLayer = true;
        }
      }

      if (activeLayer === 1 && !foundOnLayer) {
        activeLayer = 0;
        return sampleRoadAt(x, z);
      }

      return { y: foundOnLayer ? bestY : 0.55, name: bestName, isElevated: activeLayer === 1 };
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

      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(-cx * scale, -cz * scale, 2.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(half, 0);
      ctx.lineTo(half, size);
      ctx.moveTo(0, half);
      ctx.lineTo(size, half);
      ctx.stroke();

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
    let onGardiner = false;

    const animate = (now: number) => {
      animationId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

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
          currentY = 0.55;
          car.position.y = 0.55;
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
      const targetY = roadInfo.isElevated ? roadInfo.y + 0.35 : roadInfo.y;
      currentY += (targetY - currentY) * Math.min(1, dt * 10);
      if (roadInfo.name) activeStreet = roadInfo.name;
      onGardiner = roadInfo.isElevated || currentY > 6;

      const carRadius = 1.35;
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
          car.position.x + Math.sin(heading) * 15,
          car.position.y + 6.4,
          car.position.z + Math.cos(heading) * 15
        );
        camera.position.lerp(chasePos, 1 - Math.pow(0.0015, dt));
        lookPos.set(
          car.position.x - Math.sin(heading) * 16,
          car.position.y + 2.2,
          car.position.z - Math.cos(heading) * 16
        );
        camera.lookAt(lookPos);
      } else if (cameraModeRef.current === 'hood') {
        controls.enabled = false;
        camera.position.set(
          car.position.x - Math.sin(heading) * 0.4,
          car.position.y + 1.85,
          car.position.z - Math.cos(heading) * 0.4
        );
        lookPos.set(
          car.position.x - Math.sin(heading) * 28,
          car.position.y + 1.65,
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
        setHud((prev) => ({
          ...prev,
          speedKmh: kmh,
          gear,
          elevationM: Number(currentY.toFixed(1)),
          streetName: activeStreet,
          onGardiner,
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

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#060b14] font-mono text-zinc-100 select-none">
      <div ref={mountRef} className="h-full w-full" />

      {!entered && (
        <div className="absolute inset-0 z-20 flex flex-col justify-between bg-gradient-to-t from-[#060b14] via-[#060b14]/55 to-transparent p-8 sm:p-12">
          <div className="flex items-center justify-between border-b border-white/15 pb-4 text-[11px] tracking-[0.22em] text-zinc-400 uppercase">
            <span>43.6426° N · 79.3871° W</span>
            <span>OFFLINE OSM GEOMETRY · WEBGL</span>
          </div>

          <div className="max-w-xl">
            <div className="text-xs tracking-[0.28em] text-amber-400 uppercase">
              TORONTO CORE DRIVING SIMULATOR
            </div>
            <h1 className="mt-2 font-sans text-4xl font-semibold tracking-tight text-white sm:text-6xl">
              GTA-SIM // YYZ
            </h1>
            <p className="mt-3 font-sans text-sm leading-relaxed text-zinc-300">
              Downtown Toronto street grid, Gardiner Expressway upper deck, and Billy Bishop waterfront rendered from baked OpenStreetMap footprints.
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
                {hud.ready ? 'MAP READY' : 'INDEXING SECTORS...'}
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute top-0 right-0 left-0 flex items-start justify-between p-5">
        <div className="border-l-2 border-amber-400 bg-[#070b12]/85 px-3.5 py-2 backdrop-blur-sm">
          <div className="text-[10px] tracking-[0.24em] text-zinc-400 uppercase">
            {hud.onGardiner ? 'LAYER 01 // ELEVATED EXPRESSWAY' : 'LAYER 00 // SURFACE GRID'}
          </div>
          <div className="mt-0.5 font-sans text-base font-semibold tracking-tight text-white">
            {hud.streetName}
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
          <span>YYZ CORE</span>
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
            <span className="text-3xl font-bold tracking-tight text-white">{hud.speedKmh}</span>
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
                  active ? (idx >= 9 ? 'bg-amber-400' : 'bg-zinc-100') : 'bg-white/10'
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
