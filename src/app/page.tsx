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

function seededRand(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createFacadeVariant(seed: number, style: 'tower' | 'mid' | 'brick'): THREE.CanvasTexture {
  const rand = seededRand(seed * 97 + 13);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const palettes = {
    tower: ['#162638', '#1d3247', '#24384b', '#192938'],
    mid: ['#323943', '#3e4652', '#49525e', '#373e48'],
    brick: ['#543a33', '#473632', '#52423d', '#3b3433'],
  };
  const baseList = palettes[style];
  ctx.fillStyle = baseList[Math.floor(rand() * baseList.length)];
  ctx.fillRect(0, 0, 256, 512);

  // Subtle vertical curtain-wall mullions
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let x = 0; x < 256; x += 32) {
    ctx.fillRect(x, 0, 1, 512);
  }

  const cols = style === 'tower' ? 8 : 6;
  const colW = 256 / cols;
  const rowH = style === 'brick' ? 20 : 12;
  const litProb = style === 'tower' ? 0.34 : style === 'mid' ? 0.2 : 0.12;

  for (let y = 6; y < 506; y += rowH) {
    const bandLit = rand() < 0.22;
    for (let c = 0; c < cols; c++) {
      const x = c * colW + 4;
      const w = colW - 8;
      const r = rand();
      if (r < litProb * (bandLit ? 1.45 : 0.72)) {
        ctx.fillStyle =
          r < litProb * 0.42 ? 'rgba(255, 224, 163, 0.56)' : 'rgba(186, 230, 253, 0.36)';
      } else {
        ctx.fillStyle = 'rgba(8, 13, 22, 0.62)';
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

  ctx.fillStyle = '#202630';
  ctx.fillRect(0, 0, 256, 256);

  const rand = seededRand(404);
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }

  ctx.fillStyle = '#525d6e';
  ctx.fillRect(0, 0, 14, 256);
  ctx.fillRect(242, 0, 14, 256);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.38)';
  ctx.fillRect(68, 0, 3, 256);
  ctx.fillRect(185, 0, 3, 256);

  ctx.fillStyle = 'rgba(245, 158, 11, 0.78)';
  for (let y = 8; y < 256; y += 44) {
    ctx.fillRect(126, y, 4, 22);
  }

  ctx.fillStyle = 'rgba(241, 245, 249, 0.58)';
  for (let x = 22; x < 234; x += 26) {
    ctx.fillRect(x, 238, 12, 16);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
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
  const [hud, setHud] = useState({
    speedKmh: 0,
    gear: 'P' as 'P' | 'R' | 'D',
    elevationM: 0.6,
    streetName: 'Downtown Core',
    onGardiner: false,
    cameraMode: 'chase' as 'chase' | 'orbit',
    ready: false,
  });
  const cameraModeRef = useRef<'chase' | 'orbit'>('chase');
  const resetSignalRef = useRef(0);
  const deckToggleRef = useRef(0);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let animationId = 0;
    let disposed = false;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#132033', 0.00016);

    // Golden-dusk sky dome
    const skyGeo = new THREE.SphereGeometry(18000, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        zenith: { value: new THREE.Color('#071021') },
        horizon: { value: new THREE.Color('#334763') },
        glow: { value: new THREE.Color('#d9824b') },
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
          vec3 base = mix(horizon, zenith, pow(h, 0.55));
          float sunBand = pow(max(dot(d, normalize(vec3(0.68, 0.13, -0.72))), 0.0), 10.0);
          gl_FragColor = vec4(base + glow * sunBand * 0.55, 1.0);
        }
      `,
    });
    scene.add(new THREE.Mesh(skyGeo, skyMat));

    const camera = new THREE.PerspectiveCamera(
      56,
      container.clientWidth / container.clientHeight,
      0.5,
      28000
    );
    camera.position.set(-18, 14, 215);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;

    scene.add(new THREE.HemisphereLight('#cfe2f3', '#273447', 1.2));
    const sun = new THREE.DirectionalLight('#ffe4c4', 2.35);
    sun.position.set(1900, 1450, -1450);
    scene.add(sun);

    // Lake Ontario reflective surface + shoreline apron
    const lake = new THREE.Mesh(
      new THREE.PlaneGeometry(32000, 32000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#092236', roughness: 0.28, metalness: 0.65 })
    );
    lake.position.y = -2.2;
    scene.add(lake);

    const land = new THREE.Mesh(
      new THREE.PlaneGeometry(6400, 4100).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#242c37', roughness: 0.92 })
    );
    land.position.set(0, -0.35, -700);
    scene.add(land);

    // CN Tower with lit observation deck ring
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
      new THREE.TorusGeometry(17.6, 1.1, 10, 32).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#fbbf24' })
    );
    podRing.position.y = 358;
    const antenna = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 3.4, 120, 12),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: '#ef4444', emissiveIntensity: 0.65 })
    );
    antenna.position.y = 495;
    towerGroup.add(shaft, pod, podRing, antenna);
    scene.add(towerGroup);

    // Player sports coupe
    const car = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 0.82, 4.55),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.72, roughness: 0.2 })
    );
    body.position.y = 0.85;
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(1.66, 0.58, 2.2),
      new THREE.MeshStandardMaterial({ color: '#0b1320', metalness: 0.88, roughness: 0.12 })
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

    let spawnPos = { x: -18, z: 195, heading: 0 };
    car.position.set(spawnPos.x, 0.55, spawnPos.z);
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
        cameraModeRef.current = cameraModeRef.current === 'chase' ? 'orbit' : 'chase';
        setHud((prev) => ({ ...prev, cameraMode: cameraModeRef.current }));
      }
      if (k === 'r') resetSignalRef.current += 1;
      if (k === 'e') deckToggleRef.current += 1;
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', clearKeys);

    const roadTex = createRoadTexture();
    const facadePool: THREE.MeshStandardMaterial[] = ['tower', 'mid', 'brick'].flatMap((style) =>
      [1, 2, 3, 4].map(
        (n) =>
          new THREE.MeshStandardMaterial({
            map: createFacadeVariant(n * 31 + style.length * 17, style as 'tower' | 'mid' | 'brick'),
            roughness: style === 'tower' ? 0.3 : 0.68,
            metalness: style === 'tower' ? 0.48 : 0.14,
          })
      )
    );

    let speed = 0;
    let heading = 0;
    let currentY = 0.55;
    let lastTime = performance.now();
    let hudAccum = 0;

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
        const pillarMat = new THREE.MeshStandardMaterial({ color: '#5b6778', roughness: 0.78 });
        const runwayMat = new THREE.MeshStandardMaterial({ color: '#8b97a8', roughness: 0.9 });
        const lampPoleMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.6, roughness: 0.4 });
        const lampGlowMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });
        const railMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });

        for (const road of data.roads) {
          const pts = road.points;
          if (pts.length < 2) continue;

          const isMotorway = road.type === 'motorway' || road.type === 'motorway_link' || road.type === 'trunk';
          const isElevated = road.elevation > 1;
          const y = isElevated ? Math.max(road.elevation, 11) : 0.55;
          const halfW = road.width * (isMotorway ? 0.95 : 0.55);

          if (isElevated) gardinerPolylines.push(pts);
          else if (road.type === 'primary' || road.type === 'secondary') localPolylines.push(pts);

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
            const v = distSoFar / 26;
            uvs.push(0, v, 1, v);

            if (isElevated) {
              leftRail.push(new THREE.Vector3(x + px, y + 0.7, z + pz));
              rightRail.push(new THREE.Vector3(x - px, y + 0.7, z - pz));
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
                name: road.name || 'Downtown St',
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

          const mat =
            road.type === 'runway' || road.type === 'taxiway'
              ? runwayMat
              : isElevated
                ? gardinerMat
                : streetMat;
          scene.add(new THREE.Mesh(geo, mat));

          if (isElevated && leftRail.length > 1) {
            scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(leftRail), railMat));
            scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rightRail), railMat));
          }
        }

        const roofMat = new THREE.MeshStandardMaterial({ color: '#17202d', roughness: 0.88 });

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

        const groundRoad = data.roads.find(
          (r) => r.elevation <= 1 && r.points.length >= 2 && Math.hypot(r.points[0][0], r.points[0][1]) < 350
        );
        if (groundRoad) {
          const [sx, sz] = groundRoad.points[0];
          const [nx, nz] = groundRoad.points[1];
          spawnPos = { x: sx, z: sz, heading: Math.atan2(-(nx - sx), -(nz - sz)) };
          car.position.set(spawnPos.x, 0.55, spawnPos.z);
          heading = spawnPos.heading;
          car.rotation.y = heading;
        }

        setHud((prev) => ({
          ...prev,
          ready: true,
          streetName: groundRoad?.name || 'Downtown Core',
        }));
      })
      .catch(() => {
        if (!disposed) setHud((prev) => ({ ...prev, streetName: 'Map load error' }));
      });

    let activeLayer: 0 | 1 = 0;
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
      ctx.save();
      ctx.beginPath();
      ctx.arc(half, half, half - 2, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = 'rgba(9, 15, 28, 0.86)';
      ctx.fillRect(0, 0, size, size);

      ctx.translate(half, half);
      ctx.rotate(carHeading);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1.5;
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
      ctx.lineWidth = 2.6;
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

      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(-cx * scale, -cz * scale, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      ctx.save();
      ctx.translate(half, half);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(4.5, 5);
      ctx.lineTo(0, 2.5);
      ctx.lineTo(-4.5, 5);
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
    let lastReset = 0;
    let lastDeckToggle = 0;
    let activeStreet = 'Downtown Core';
    let onGardiner = false;

    const animate = (now: number) => {
      animationId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (resetSignalRef.current !== lastReset) {
        lastReset = resetSignalRef.current;
        clearKeys();
        car.position.set(spawnPos.x, 0.55, spawnPos.z);
        heading = spawnPos.heading;
        speed = 0;
        activeLayer = 0;
        currentY = 0.55;
      }

      if (deckToggleRef.current !== lastDeckToggle) {
        lastDeckToggle = deckToggleRef.current;
        if (activeLayer === 0) {
          let best: RoadSample | null = null;
          let bestD = Infinity;
          for (const s of elevatedSamples) {
            const { distSq } = closestPointOnSegment(car.position.x, car.position.z, s.ax, s.az, s.bx, s.bz);
            if (distSq < bestD) {
              bestD = distSq;
              best = s;
            }
          }
          if (best) {
            activeLayer = 1;
            car.position.set((best.ax + best.bx) * 0.5, best.y + 0.35, (best.az + best.bz) * 0.5);
            currentY = best.y + 0.35;
            heading = Math.atan2(-(best.bx - best.ax), -(best.bz - best.az));
            speed = 18;
          }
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
          car.position.x + Math.sin(heading) * 16,
          car.position.y + 7.2,
          car.position.z + Math.cos(heading) * 16
        );
        camera.position.lerp(chasePos, 1 - Math.pow(0.0015, dt));
        lookPos.set(
          car.position.x - Math.sin(heading) * 14,
          car.position.y + 2.4,
          car.position.z - Math.cos(heading) * 14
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

  const speedPct = Math.min(100, Math.round((hud.speedKmh / 160) * 100));

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#091326] text-slate-100 select-none">
      <div ref={mountRef} className="h-full w-full" />

      <div className="pointer-events-none absolute top-5 left-5 flex items-center gap-3 rounded-full border border-white/10 bg-slate-950/65 px-4 py-2 backdrop-blur-md">
        <span
          className={`h-2 w-2 rounded-full ${hud.onGardiner ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24]' : 'bg-sky-400'}`}
        />
        <div className="text-xs font-semibold tracking-wide text-slate-100">{hud.streetName}</div>
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium tracking-wider text-slate-300 uppercase">
          {hud.onGardiner ? 'Upper Deck' : 'Street Level'}
        </span>
      </div>

      <div className="pointer-events-none absolute bottom-5 left-5 flex flex-col items-center gap-1.5">
        <div className="relative rounded-full border-2 border-white/15 bg-slate-950/80 p-1 shadow-2xl backdrop-blur-md">
          <canvas ref={radarRef} width={136} height={136} className="block rounded-full" />
        </div>
        <span className="text-[10px] font-medium tracking-widest text-slate-400 uppercase">
          Gardiner Radar
        </span>
      </div>

      <div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/10 bg-slate-950/65 px-3.5 py-2 text-[11px] text-slate-300 backdrop-blur-md">
        <span className="hidden text-slate-400 sm:inline">WASD Drive</span>
        <span className="hidden text-white/20 sm:inline">•</span>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            deckToggleRef.current += 1;
          }}
          className="rounded-full bg-amber-500/20 px-2.5 py-0.5 font-medium text-amber-300 transition hover:bg-amber-500/30"
        >
          [E] {hud.onGardiner ? 'Drop to Street' : 'Jump to Gardiner'}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            const next = cameraModeRef.current === 'chase' ? 'orbit' : 'chase';
            cameraModeRef.current = next;
            setHud((prev) => ({ ...prev, cameraMode: next }));
          }}
          className="rounded-full bg-white/10 px-2.5 py-0.5 font-medium text-slate-200 transition hover:bg-white/20"
        >
          [C] {hud.cameraMode === 'chase' ? 'Chase' : 'Orbit'}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            resetSignalRef.current += 1;
          }}
          className="rounded-full bg-white/10 px-2.5 py-0.5 font-medium text-slate-200 transition hover:bg-white/20"
        >
          [R] Reset
        </button>
      </div>

      <div className="pointer-events-none absolute right-5 bottom-5 w-48 rounded-2xl border border-white/10 bg-slate-950/75 px-4 py-3 backdrop-blur-md">
        <div className="flex items-baseline justify-between">
          <div className="flex items-baseline gap-1.5 tabular-nums">
            <span className="text-3xl font-bold tracking-tight text-white">{hud.speedKmh}</span>
            <span className="text-[11px] font-medium text-slate-400">KM/H</span>
          </div>
          <span
            className={`rounded-md px-2 py-0.5 text-xs font-bold ${
              hud.gear === 'D'
                ? 'bg-emerald-500/20 text-emerald-300'
                : hud.gear === 'R'
                  ? 'bg-rose-500/20 text-rose-300'
                  : 'bg-white/10 text-slate-300'
            }`}
          >
            {hud.gear}
          </span>
        </div>

        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-sky-400 to-amber-400 transition-all duration-75"
            style={{ width: `${speedPct}%` }}
          />
        </div>

        <div className="mt-1.5 flex justify-between text-[10px] text-slate-400 tabular-nums">
          <span>ALT {hud.elevationM}m</span>
          <span>TORONTO CORE</span>
        </div>
      </div>
    </main>
  );
}
