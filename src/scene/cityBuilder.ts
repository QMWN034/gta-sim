import * as THREE from 'three';
import type { BakedBuilding, BakedRoad, RoadCorridor } from '@/sim/mapLoader';
import { getDirectionSignal, signalHex } from '@/sim/trafficSignals';
import {
  distToSegmentSq,
  isSafeSidewalkPoint,
  type BoundaryLock,
  type ConstructionZone,
  type GardinerLight,
  type HighwaySign,
  type IntersectionNode,
  type PierSpot,
  type PotholeSpot,
  type RampRibbon,
  type TtcRoute,
  type TurnFillet,
  type WallSegment,
} from '@/sim/roadNetwork';
import { LANDMARK_FOOTPRINTS, lakeOntarioShoreZ } from '@/scene/torontoDistrict';
import { TORONTO_STOREFRONTS } from '@/sim/storefronts';
import { buildParkedCarsInstanced, type ParkedCarSpot } from '@/scene/trafficCrowd';

export interface HeroParkingSpot {
  lotName: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface ParkingLotSummary {
  name: string;
  x: number;
  z: number;
  stalls: number;
}

function configureTex(tex: THREE.CanvasTexture, maxAnisotropy: number, repeat = false) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  if (repeat) {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  return tex;
}

function makeRoadTexture(isHighway: boolean, lanes: number, oneway: boolean, maxAniso: number) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = isHighway ? '#2a303a' : '#252a33';
  ctx.fillRect(0, 0, 256, 512);
  // Subtle aggregate grain
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(5,8,15,0.12)';
    ctx.fillRect((i * 73) % 256, (i * 137) % 512, 3 + (i % 4), 2 + (i % 3));
  }
  // Painted emerald-green downtown bike lanes along curb edges on city streets!
  if (!isHighway) {
    ctx.fillStyle = 'rgba(22, 163, 74, 0.85)';
    ctx.fillRect(0, 0, 26, 512);
    ctx.fillRect(230, 0, 26, 512);
    // Crisp white bike-lane separator stripes
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(26, 0, 4, 512);
    ctx.fillRect(226, 0, 4, 512);
    // Subtle bike lane diamond ticks
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    for (let y = 40; y < 512; y += 160) {
      ctx.fillRect(10, y, 6, 18);
      ctx.fillRect(240, y, 6, 18);
    }
  } else {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(8, 0, 5, 512);
    ctx.fillRect(243, 0, 5, 512);
  }
  // Center double yellow on two-way roads
  if (!oneway) {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(123, 0, 4, 512);
    ctx.fillRect(130, 0, 4, 512);
  }
  // Lane dividers
  const divCount = Math.max(1, lanes - 1);
  ctx.fillStyle = 'rgba(241, 245, 249, 0.82)';
  for (let d = 1; d <= divCount; d++) {
    const x = Math.round((256 * d) / (divCount + 1));
    if (!oneway && Math.abs(x - 128) < 18) continue;
    if (!isHighway && (x < 38 || x > 218)) continue;
    for (let y = 0; y < 512; y += 64) ctx.fillRect(x - 2, y + 10, 4, 30);
  }
  return configureTex(new THREE.CanvasTexture(c), maxAniso, true);
}

/**
 * Crisp Ontario highway sign texture (green/amber) with crisp arrow and optional sublabel.
 */
function makeHighwaySignTexture(
  label: string,
  bg: string,
  maxAniso: number,
  sublabel?: string,
  arrow?: 'left' | 'right' | 'up' | 'none'
) {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 768, 192);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 748, 172);

  const hasArrow = arrow && arrow !== 'none';
  const textCenterX = hasArrow ? (arrow === 'left' ? 424 : arrow === 'right' ? 344 : 398) : 384;

  // Draw crisp vector directional arrow
  if (arrow === 'up') {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(86, 44);
    ctx.lineTo(122, 86);
    ctx.lineTo(99, 86);
    ctx.lineTo(99, 148);
    ctx.lineTo(73, 148);
    ctx.lineTo(73, 86);
    ctx.lineTo(50, 86);
    ctx.closePath();
    ctx.fill();
  } else if (arrow === 'right') {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(718, 96);
    ctx.lineTo(668, 52);
    ctx.lineTo(668, 79);
    ctx.lineTo(616, 79);
    ctx.lineTo(616, 113);
    ctx.lineTo(668, 113);
    ctx.lineTo(668, 140);
    ctx.closePath();
    ctx.fill();
  } else if (arrow === 'left') {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(50, 96);
    ctx.lineTo(100, 52);
    ctx.lineTo(100, 79);
    ctx.lineTo(152, 79);
    ctx.lineTo(152, 113);
    ctx.lineTo(100, 113);
    ctx.lineTo(100, 140);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (sublabel) {
    ctx.font = 'bold 48px "Chakra Petch", system-ui, sans-serif';
    ctx.fillText(label, textCenterX, 76);
    ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
    ctx.font = 'bold 26px "Chakra Petch", system-ui, sans-serif';
    ctx.fillText(sublabel, textCenterX, 134);
  } else {
    ctx.font = 'bold 52px "Chakra Petch", system-ui, sans-serif';
    ctx.fillText(label, textCenterX, 98);
  }
  return configureTex(new THREE.CanvasTexture(c), maxAniso);
}

/**
 * Big X no-blocking intersection box texture (covers overlapping lanes cleanly!).
 */
function makeIntersectionBoxTexture(maxAniso: number, isStopSign: boolean) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  // Solid dark asphalt base cleanly hiding overlapping road stripes underneath
  ctx.fillStyle = '#20252e';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle asphalt grain
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect((i * 83) % 512, (i * 127) % 512, 4, 4);
  }

  const m = 66; // Margin outside open turning box for zebra crosswalks
  const inner = 512 - m * 2;

  if (!isStopSign) {
    // Open clean dark asphalt turning box in the center (NO overlapping lines blocking middle!)
    ctx.fillStyle = '#1e242d';
    ctx.fillRect(m, m, inner, inner);

    // Subtle crisp corner turning guide arcs
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.25)';
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 12]);
    ctx.strokeRect(m + 20, m + 20, inner - 40, inner - 40);
    ctx.setLineDash([]);

    // Green bike-box strips hugging the inside edge of each crosswalk
    ctx.fillStyle = 'rgba(22, 163, 74, 0.82)';
    ctx.fillRect(m + 4, m - 14, inner - 8, 12);
    ctx.fillRect(m + 4, 512 - m + 2, inner - 8, 12);
    ctx.fillRect(m - 14, m + 4, 12, inner - 8);
    ctx.fillRect(512 - m + 2, m + 4, 12, inner - 8);
  } else {
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.5)';
    ctx.lineWidth = 5;
    ctx.strokeRect(m + 14, m + 14, inner - 28, inner - 28);
  }

  // Bright crisp zebra crosswalks on all 4 sides
  ctx.fillStyle = '#f1f5f9';
  for (let p = m + 12; p < 512 - m - 16; p += 36) {
    ctx.fillRect(p, 10, 20, 38);
    ctx.fillRect(p, 512 - 48, 20, 38);
    ctx.fillRect(10, p, 38, 20);
    ctx.fillRect(512 - 48, p, 38, 20);
  }

  // Crisp white stop bars before each crosswalk
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(m, 0, inner, 8);
  ctx.fillRect(m, 504, inner, 8);
  ctx.fillRect(0, m, 8, inner);
  ctx.fillRect(504, m, 8, inner);

  return configureTex(new THREE.CanvasTexture(c), maxAniso);
}

/**
 * Painted left-turn lane arrow decal placed on intersection approaches.
 */
function makeLeftTurnArrowTexture(maxAniso: number) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#252a33';
  ctx.fillRect(0, 0, 128, 256);
  // Solid white lane divider on right edge separating left-turn pocket
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(114, 0, 8, 256);
  // Curved left-turn arrow
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(58, 122, 20, 114);
  ctx.beginPath();
  ctx.moveTo(78, 122);
  ctx.quadraticCurveTo(78, 84, 38, 84);
  ctx.lineTo(38, 104);
  ctx.quadraticCurveTo(58, 104, 58, 122);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, 94);
  ctx.lineTo(44, 62);
  ctx.lineTo(44, 126);
  ctx.closePath();
  ctx.fill();
  return configureTex(new THREE.CanvasTexture(c), maxAniso);
}

function makeLeftTurnSignTexture(maxAniso: number) {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 192, 192);
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 176, 176);
  // Left turn arrow icon
  ctx.fillStyle = '#111827';
  ctx.fillRect(104, 72, 22, 66);
  ctx.beginPath();
  ctx.moveTo(126, 72);
  ctx.quadraticCurveTo(126, 46, 74, 46);
  ctx.lineTo(74, 68);
  ctx.quadraticCurveTo(104, 68, 104, 72);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(42, 57);
  ctx.lineTo(80, 26);
  ctx.lineTo(80, 88);
  ctx.closePath();
  ctx.fill();
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ONLY', 96, 162);
  return configureTex(new THREE.CanvasTexture(c), maxAniso);
}

function makeStopSignTexture(maxAniso: number) {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 192, 192);
  const cx = 96;
  const cy = 96;
  const r = 88;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#c81e1e';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 48px "Chakra Petch", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('STOP', 96, 100);
  return configureTex(new THREE.CanvasTexture(c), maxAniso);
}

function makeDiverseFacadeTexture(style: number, maxAniso: number) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  if (style === 0) {
    // Sleek Toronto blue-steel glass curtain wall
    ctx.fillStyle = '#1e334d';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 20) {
      for (let x = 0; x < 256; x += 32) {
        const lit = (x * 7 + y * 13) % 11 === 0;
        ctx.fillStyle = lit ? '#fde68a' : (x + y) % 64 === 0 ? '#5b8fb9' : '#325a82';
        ctx.fillRect(x + 2, y + 3, 28, 14);
      }
    }
    ctx.fillStyle = '#0f1d2e';
    for (let x = 0; x < 256; x += 32) ctx.fillRect(x, 0, 2, 256);
  } else if (style === 1) {
    // Warm King West red-brick loft
    ctx.fillStyle = '#733529';
    ctx.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 6; col++) {
        const lit = (r * 5 + col * 3) % 7 === 0;
        ctx.fillStyle = lit ? '#fed7aa' : '#263040';
        ctx.fillRect(col * 42 + 7, r * 32 + 6, 26, 20);
      }
    }
  } else if (style === 2) {
    // Limestone & dark bronze Financial District tower
    ctx.fillStyle = '#c9d1da';
    ctx.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 12; r++) {
      for (let col = 0; col < 8; col++) {
        const lit = (r * 11 + col * 17) % 13 === 0;
        ctx.fillStyle = lit ? '#fef3c7' : '#24303f';
        ctx.fillRect(col * 32 + 5, r * 21 + 3, 20, 15);
      }
    }
  } else {
    // Charcoal condominium tower with warm evening lights
    ctx.fillStyle = '#242933';
    ctx.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 12; r++) {
      for (let col = 0; col < 10; col++) {
        const h = (r * 19 + col * 37) % 15;
        ctx.fillStyle = h === 0 ? '#fde68a' : h < 4 ? '#3d4c63' : '#12161e';
        ctx.fillRect(col * 25 + 3, r * 21 + 3, 19, 15);
      }
    }
  }

  const tex = configureTex(new THREE.CanvasTexture(c), maxAniso, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.055, 0.055);
  return tex;
}

/** Build a smooth tapered ramp ribbon mesh (supports varying halfW per sample). */
function buildTaperedRampMesh(ramp: RampRibbon, mat: THREE.Material, wallMat: THREE.Material) {
  const g = new THREE.Group();
  const pts = ramp.points;
  if (pts.length < 2) return g;

  const topPos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  let dist = 0;

  for (let i = 0; i < pts.length; i++) {
    const [x, y, z, hw] = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[2] - prev[2];
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * hw;
    const nz = (dx / len) * hw;

    if (i > 0) dist += Math.hypot(x - prev[0], z - prev[2]);
    topPos.push(x - nx, y + 0.015, z - nz, x + nx, y + 0.015, z + nz);
    uvs.push(0, dist * 0.05, 1, dist * 0.05);

    if (i < pts.length - 1) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }

  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPos, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  deckGeo.setIndex(idx);
  deckGeo.computeVertexNormals();

  const rMat = (mat as THREE.MeshStandardMaterial).clone();
  rMat.side = THREE.DoubleSide;
  g.add(new THREE.Mesh(deckGeo, rMat));

  // Concrete underside skirt so elevated ramps look solid from street view
  const underPos: number[] = [];
  const underIdx: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, y, z, hw] = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[2] - prev[2];
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * hw;
    const nz = (dx / len) * hw;
    const thick = y > 2.2 ? 0.9 : 0.25;
    underPos.push(x - nx, y - thick, z - nz, x + nx, y - thick, z + nz);
    if (i < pts.length - 1) {
      const b = i * 2;
      underIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  const underGeo = new THREE.BufferGeometry();
  underGeo.setAttribute('position', new THREE.Float32BufferAttribute(underPos, 3));
  underGeo.setIndex(underIdx);
  underGeo.computeVertexNormals();
  const underMat = wallMat.clone();
  underMat.side = THREE.DoubleSide;
  g.add(new THREE.Mesh(underGeo, underMat));

  // Solid side fascia panels (skip deck-facing side inside merge/diverge gore so asphalt blends flush!)
  const goreStart = ramp.goreStartIdx ?? -1;
  const goreEnd = ramp.goreEndIdx ?? -1;
  const isInGore = (i: number) => goreStart >= 0 && goreEnd >= 0 && i >= goreStart && i < goreEnd;

  for (const side of [-1, 1] as const) {
    const fPos: number[] = [];
    const fIdx: number[] = [];
    let fCount = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay, az, ahw] = pts[i];
      const [bx, by, bz, bhw] = pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      const facesDeck =
        ramp.zSide !== undefined && (ramp.zSide > 0 ? nz * side < 0 : nz * side > 0);
      if (ramp.kind !== 'loop' && isInGore(i) && facesDeck) continue;

      const aThick = ay > 2.2 ? 0.9 : 0.25;
      const bThick = by > 2.2 ? 0.9 : 0.25;
      const base = fCount * 4;
      fPos.push(
        ax + nx * side * ahw, ay - aThick, az + nz * side * ahw,
        ax + nx * side * ahw, ay + 0.015, az + nz * side * ahw,
        bx + nx * side * bhw, by - bThick, bz + nz * side * bhw,
        bx + nx * side * bhw, by + 0.015, bz + nz * side * bhw
      );
      fIdx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      fCount++;
    }
    if (fPos.length > 0) {
      const fGeo = new THREE.BufferGeometry();
      fGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
      fGeo.setIndex(fIdx);
      fGeo.computeVertexNormals();
      g.add(new THREE.Mesh(fGeo, underMat));
    }
  }

  // Low outer guardrail walls along mid-slope & outer edge of gore (completely open at deck merge & street apron!)
  for (const side of [-1, 1] as const) {
    const wPos: number[] = [];
    const wIdx: number[] = [];
    let wCount = 0;

    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay, az, ahw] = pts[i];
      const [bx, by, bz, bhw] = pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;

      if (ramp.kind !== 'loop') {
        // Leave wide street apron completely open so cars turn cleanly from city streets
        if (ramp.kind === 'entrance' && i < 3) continue;
        if (ramp.kind === 'exit' && i > pts.length - 5) continue;
        // Leave deck-facing merge/diverge side completely open across the gore AND shoulder transition
        const facesDeck =
          ramp.zSide !== undefined && (ramp.zSide > 0 ? nz * side < 0 : nz * side > 0);
        if (facesDeck && (isInGore(i) || isInGore(i + 1) || isInGore(i - 1))) continue;
      }

      const aOff = side * (ahw - 0.22);
      const bOff = side * (bhw - 0.22);
      const base = wCount * 4;
      wPos.push(
        ax + nx * aOff, ay, az + nz * aOff,
        ax + nx * aOff, ay + 1.05, az + nz * aOff,
        bx + nx * bOff, by, bz + nz * bOff,
        bx + nx * bOff, by + 1.05, bz + nz * bOff
      );
      wIdx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      wCount++;
    }

    if (wPos.length > 0) {
      const wGeo = new THREE.BufferGeometry();
      wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
      wGeo.setIndex(wIdx);
      wGeo.computeVertexNormals();
      const wMat = wallMat.clone();
      wMat.side = THREE.DoubleSide;
      g.add(new THREE.Mesh(wGeo, wMat));
    }
  }

  return g;
}

export interface CrowdTrafficRig {
  update: (elapsed: number, dt: number) => void;
}

interface PlacedRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cx: number;
  cz: number;
  r: number;
}

function rectsOverlap(a: PlacedRect, b: PlacedRect, pad = 2.8) {
  return (
    a.minX - pad < b.maxX &&
    a.maxX + pad > b.minX &&
    a.minZ - pad < b.maxZ &&
    a.maxZ + pad > b.minZ
  );
}

export function buildCityMeshes(params: {
  roads: BakedRoad[];
  corridors: RoadCorridor[];
  walls: WallSegment[];
  turnFillets: TurnFillet[];
  intersections: IntersectionNode[];
  boundaryLocks?: BoundaryLock[];
  potholes?: PotholeSpot[];
  constructionZones?: ConstructionZone[];
  rampRibbons?: RampRibbon[];
  piers?: PierSpot[];
  highwaySigns?: HighwaySign[];
  gardinerLights?: GardinerLight[];
  ttcRoutes?: TtcRoute[];
  buildings: BakedBuilding[];
  maxAnisotropy?: number;
}) {
  const maxAniso = params.maxAnisotropy ?? 4;
  const group = new THREE.Group();

  const roadMatCache = new Map<string, THREE.MeshStandardMaterial>();
  const getRoadMat = (isHighway: boolean, lanes: number, oneway: boolean) => {
    const key = `${isHighway ? 1 : 0}:${lanes}:${oneway ? 1 : 0}`;
    let m = roadMatCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        map: makeRoadTexture(isHighway, lanes, oneway, maxAniso),
        roughness: 0.86,
        metalness: 0.08,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      roadMatCache.set(key, m);
    }
    return m;
  };

  // Grass terrain & urban core base clipped STRICTLY NORTH of angled Lake Ontario shoreline!
  const makeShoreClippedShape = (xMin: number, xMax: number, zNorth: number, inset = 0) => {
    const s = new THREE.Shape();
    // After rotateX(-PI/2), shape Y maps to -world Z, so we pass (-z)
    s.moveTo(xMin, -zNorth);
    s.lineTo(xMax, -zNorth);
    s.lineTo(xMax, -(lakeOntarioShoreZ(xMax) - inset));
    s.lineTo(xMin, -(lakeOntarioShoreZ(xMin) - inset));
    s.closePath();
    return s;
  };
  const grassGeo = new THREE.ShapeGeometry(makeShoreClippedShape(-1800, 1800, -1800, 4));
  grassGeo.rotateX(-Math.PI / 2);
  const grassGround = new THREE.Mesh(
    grassGeo,
    new THREE.MeshStandardMaterial({ color: '#2b5e3b', roughness: 0.94 })
  );
  grassGround.position.y = 0.25;
  group.add(grassGround);

  // Textured lush green downtown lawn/park ground (NO lifeless drab gray slab!)
  const lawnCanvas = document.createElement('canvas');
  lawnCanvas.width = 256;
  lawnCanvas.height = 256;
  const lctx = lawnCanvas.getContext('2d')!;
  lctx.fillStyle = '#336b44';
  lctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    lctx.fillStyle = i % 3 === 0 ? 'rgba(134, 239, 172, 0.08)' : 'rgba(20, 60, 35, 0.12)';
    lctx.fillRect((i * 53) % 256, (i * 97) % 256, 6 + (i % 8), 6 + (i % 6));
  }
  const lawnTex = configureTex(new THREE.CanvasTexture(lawnCanvas), maxAniso, true);
  lawnTex.wrapS = THREE.RepeatWrapping;
  lawnTex.wrapT = THREE.RepeatWrapping;
  lawnTex.repeat.set(0.03, 0.03);

  const urbanGeo = new THREE.ShapeGeometry(makeShoreClippedShape(-1050, 1050, -1080, 6));
  urbanGeo.rotateX(-Math.PI / 2);
  const sidewalkBase = new THREE.Mesh(
    urbanGeo,
    new THREE.MeshStandardMaterial({ map: lawnTex, roughness: 0.95 })
  );
  sidewalkBase.position.y = 0.42;
  group.add(sidewalkBase);

  const groundCorridors = params.corridors.filter((c) => !c.isElevated && !c.isRamp);
  const concreteDeckMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.82 });
  const pierMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.88 });
  const poleMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.68, roughness: 0.36 });
  const gantrySteelMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.72, roughness: 0.34 });
  const lampGlow = new THREE.MeshBasicMaterial({ color: '#fef3c7' });
  const curbMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.78 });
  const sidewalkSlabMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.88 });
  const wallMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.78 });

  // ── 1. Ground Roads & Elevated Gardiner Decks ──
  for (const r of params.roads) {
    const pts = r.points;
    if (!pts || pts.length < 2) continue;
    if ((r.type ?? '').endsWith('_link')) continue;
    const isHighway = (r.elevation ?? 0) > 2;
    const lanes = Math.max(2, r.lanes || 2);
    const halfW = (r.width || lanes * 3.8) * 0.5;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let distAccum = 0;

    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const dx = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * halfW;
      const nz = (dx / len) * halfW;
      if (i > 0) distAccum += Math.hypot(x - prev[0], z - prev[1]);
      const y = isHighway ? r.elevation ?? 10.2 : 0.6;
      positions.push(x - nx, y, z - nz, x + nx, y, z + nz);
      uvs.push(0, distAccum * 0.05, 1, distAccum * 0.05);

      if (i < pts.length - 1) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        const [bx, bz] = pts[i + 1];
        const segLen = Math.hypot(bx - x, bz - z);
        if (segLen > 1.2) {
          const mx = (x + bx) * 0.5;
          const mz = (z + bz) * 0.5;
          const yaw = Math.atan2(bx - x, bz - z);
          const ux = -dz / len;
          const uz = dx / len;

          if (isHighway && y > 2) {
            const slab = new THREE.Mesh(
              new THREE.BoxGeometry(halfW * 2.04, 1.15, segLen + 0.5),
              concreteDeckMat
            );
            slab.position.set(mx, y - 0.57, mz);
            slab.rotation.y = yaw;
            group.add(slab);
          } else {
            const nearNode = params.intersections.some((n) => Math.hypot(mx - n.x, mz - n.z) < n.boxHalfW + 14);
            if (!nearNode && segLen > 6) {
              for (const side of [-1, 1] as const) {
                const swX = mx + ux * side * (halfW + 1.8);
                const swZ = mz + uz * side * (halfW + 1.8);
                // NEVER draw a sidewalk slab across an intersecting cross-street lane!
                if (!isSafeSidewalkPoint(swX, swZ, groundCorridors, params.intersections, 0.35)) continue;

                const cx = mx + ux * side * (halfW + 0.22);
                const cz = mz + uz * side * (halfW + 0.22);
                const curb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, segLen * 0.94), curbMat);
                curb.position.set(cx, 0.56, cz);
                curb.rotation.y = yaw;
                group.add(curb);

                const swSlab = new THREE.Mesh(
                  new THREE.BoxGeometry(2.75, 0.16, segLen * 0.94),
                  sidewalkSlabMat
                );
                swSlab.position.set(swX, 0.54, swZ);
                swSlab.rotation.y = yaw;
                group.add(swSlab);
              }
            }
          }
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, getRoadMat(isHighway, lanes, Boolean(r.oneway))));
  }

  // Gardiner concrete piers (road-clear)
  for (const p of params.piers ?? []) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.6, p.topY, 2.4), pierMat);
    pier.position.set(p.x, p.topY * 0.5, p.z);
    pier.rotation.y = p.yaw;
    group.add(pier);
  }

  // Gardiner cobra-head streetlights
  for (const gl of params.gardinerLights ?? []) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 7.2, 6), poleMat);
    pole.position.set(gl.x, gl.y + 3.6, gl.z);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 0.16), poleMat);
    arm.position.set(gl.x, gl.y + 7.1, gl.z);
    arm.rotation.y = gl.yaw;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 6, 6), lampGlow);
    bulb.position.set(gl.x, gl.y + 6.95, gl.z);
    group.add(pole, arm, bulb);
  }

  // ── 2. Overhead Steel Truss Gantries (bar strictly BEHIND readable sign face!) ──
  for (const hs of params.highwaySigns ?? []) {
    const signH = hs.height ?? 2.4;
    const fx = Math.sin(hs.yaw);
    const fz = Math.cos(hs.yaw);
    const tex = makeHighwaySignTexture(hs.label, hs.color, maxAniso, hs.sublabel, hs.arrow);
    const boardMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });

    // Readable sign board cleanly in FRONT of backing & steel gantry bar
    const board = new THREE.Mesh(new THREE.PlaneGeometry(hs.width, signH), boardMat);
    board.position.set(hs.x + fx * 0.26, hs.y, hs.z + fz * 0.26);
    board.rotation.y = hs.yaw;
    group.add(board);

    // Steel backing panel tucked neatly BEHIND the readable front face
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(hs.width + 0.14, signH + 0.14, 0.12),
      gantrySteelMat
    );
    backing.position.set(hs.x + fx * 0.08, hs.y, hs.z + fz * 0.08);
    backing.rotation.y = hs.yaw;
    group.add(backing);

    const postHalfSpan = Math.max(hs.width * 0.5 + 0.9, hs.roadHalfW ?? 6.8);
    const groundY = hs.y > 12 ? hs.y - 6.4 : 0.42;
    const postH = hs.y - groundY + 0.5;
    const ux = Math.cos(hs.yaw);
    const uz = -Math.sin(hs.yaw);
    // Shift entire gantry frame 0.52m BEHIND sign so the steel bar NEVER crosses sign text!
    const frameX = hs.x - fx * 0.52;
    const frameZ = hs.z - fz * 0.52;

    if (hs.isGantry) {
      for (const side of [-1, 1] as const) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, postH, 8), gantrySteelMat);
        post.position.set(frameX + ux * side * postHalfSpan, groundY + postH * 0.5, frameZ + uz * side * postHalfSpan);
        group.add(post);
      }
      const truss = new THREE.Mesh(
        new THREE.BoxGeometry(postHalfSpan * 2 + 0.6, 0.34, 0.3),
        gantrySteelMat
      );
      truss.position.set(frameX, hs.y, frameZ);
      truss.rotation.y = hs.yaw;
      group.add(truss);
    } else {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, postH, 8), gantrySteelMat);
      post.position.set(frameX - ux * postHalfSpan, groundY + postH * 0.5, frameZ - uz * postHalfSpan);
      group.add(post);
    }
  }

  // ── 3. Smooth Tapered Gardiner Ramps & Turnaround Loops ──
  for (const ramp of params.rampRibbons ?? []) {
    if ((ramp.points ?? []).length < 2) continue;
    group.add(buildTaperedRampMesh(ramp, getRoadMat(true, 1, true), wallMat));
  }

  // Gardiner outer barrier walls
  for (const w of params.walls) {
    const dx = w.bx - w.ax;
    const dz = w.bz - w.az;
    const len = Math.hypot(dx, dz);
    if (len < 0.8) continue;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.25, len + 0.25), wallMat);
    mesh.position.set((w.ax + w.bx) * 0.5, w.y + 0.62, (w.az + w.bz) * 0.5);
    mesh.rotation.y = Math.atan2(dx, dz);
    group.add(mesh);
  }

  // ── 4. TTC Streetcar Twin Steel Rails along Continuous Routes ──
  const railMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.85, roughness: 0.28 });
  for (const route of params.ttcRoutes ?? []) {
    const pts = route.points;
    if (pts.length < 3) continue;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const dx = b[0] - a[0];
      const dz = b[2] - a[2];
      const len = Math.hypot(dx, dz);
      if (len < 0.8) continue;
      const yaw = Math.atan2(dx, dz);
      const nx = (-dz / len) * 0.72;
      const nz = (dx / len) * 0.72;
      for (const side of [-1, 1] as const) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, len + 0.2), railMat);
        rail.position.set((a[0] + b[0]) * 0.5 + nx * side, 0.63, (a[2] + b[2]) * 0.5 + nz * side);
        rail.rotation.y = yaw;
        group.add(rail);
      }
    }
  }

  // ── 5. Clean Intersections: BIG X Box, Left-Turn Lanes & Signs, 4-Phase Lights ──
  const boxTexSignal = makeIntersectionBoxTexture(maxAniso, false);
  const boxTexStop = makeIntersectionBoxTexture(maxAniso, true);
  const leftTurnArrowTex = makeLeftTurnArrowTexture(maxAniso);
  const leftTurnSignTex = makeLeftTurnSignTexture(maxAniso);
  const stopTex = makeStopSignTexture(maxAniso);

  const boxMatSignal = new THREE.MeshStandardMaterial({
    map: boxTexSignal,
    roughness: 0.9,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -16,
  });
  const boxMatStop = new THREE.MeshStandardMaterial({
    map: boxTexStop,
    roughness: 0.9,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -16,
  });
  const leftArrowMat = new THREE.MeshStandardMaterial({
    map: leftTurnArrowTex,
    roughness: 0.88,
    polygonOffset: true,
    polygonOffsetFactor: -12,
  });
  const leftSignMat = new THREE.MeshBasicMaterial({ map: leftTurnSignTex, side: THREE.DoubleSide });
  const stopSignMat = new THREE.MeshBasicMaterial({ map: stopTex, transparent: true, side: THREE.DoubleSide });

  interface SignalHeadRig {
    nodeIdx: number;
    axis: 'NS' | 'EW';
    red: THREE.MeshBasicMaterial;
    yellow: THREE.MeshBasicMaterial;
    green: THREE.MeshBasicMaterial;
    leftArrow: THREE.MeshBasicMaterial;
    pedWalk: THREE.MeshBasicMaterial;
    pedStop: THREE.MeshBasicMaterial;
  }
  const signalRigs: SignalHeadRig[] = [];

  for (const node of params.intersections) {
    const capSize = node.boxHalfW * 2.3;
    const cap = new THREE.Mesh(
      new THREE.PlaneGeometry(capSize, capSize).rotateX(-Math.PI / 2),
      node.isStopSign ? boxMatStop : boxMatSignal
    );
    cap.position.set(node.x, node.y + 0.095, node.z);
    group.add(cap);

    if (node.isStopSign) {
      // Crisp octagonal red STOP signs on the Canadian LHD RIGHT curb for approaching drivers!
      for (const ap of node.approaches.slice(0, 4)) {
        // Approaching driver moves IN along (-ap.dx, -ap.dz); their RIGHT side is (+ap.dz, -ap.dx)!
        const rx = ap.dz;
        const rz = -ap.dx;
        const sx = node.x + ap.dx * (node.boxHalfW + 1.8) + rx * (ap.halfW + 1.7);
        const sz = node.z + ap.dz * (node.boxHalfW + 1.8) + rz * (ap.halfW + 1.7);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 3.2, 6), poleMat);
        post.position.set(sx, 2.2, sz);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), stopSignMat);
        sign.position.set(sx, 3.65, sz);
        sign.rotation.y = Math.atan2(ap.dx, ap.dz);
        group.add(post, sign);
      }
      continue;
    }

    // Canadian LHD 4-phase signalized intersection: poles on RIGHT curb, left-turn pocket right of yellow centerline!
    for (const ap of node.approaches) {
      // Approaching driver moves IN along (-ap.dx, -ap.dz); RIGHT curb = (ap.dz, -ap.dx)!
      const rx = ap.dz;
      const rz = -ap.dx;
      const yawOut = Math.atan2(ap.dx, ap.dz);

      // 1) Dedicated Left-Turn Lane Pocket painted just right of the yellow centerline
      const ltDist = node.boxHalfW + 7.4;
      const ltX = node.x + ap.dx * ltDist + rx * 1.45;
      const ltZ = node.z + ap.dz * ltDist + rz * 1.45;
      const ltDecal = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 10.2).rotateX(-Math.PI / 2), leftArrowMat);
      ltDecal.position.set(ltX, node.y + 0.052, ltZ);
      ltDecal.rotation.y = yawOut;
      group.add(ltDecal);

      // 2) Corner Mast Pole on the RIGHT curb & Cantilever Arm reaching LEFT over driver's lanes
      const cornerX = node.x + ap.dx * (node.boxHalfW + 1.8) + rx * (ap.halfW + 1.8);
      const cornerZ = node.z + ap.dz * (node.boxHalfW + 1.8) + rz * (ap.halfW + 1.8);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 6.4, 8), poleMat);
      pole.position.set(cornerX, 3.8, cornerZ);
      group.add(pole);

      const armLen = Math.min(9.5, ap.halfW + 3.2);
      const armMidX = cornerX - rx * (armLen * 0.5);
      const armMidZ = cornerZ - rz * (armLen * 0.5);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.22, 0.22), poleMat);
      arm.position.set(armMidX, 6.65, armMidZ);
      arm.rotation.y = yawOut;
      group.add(arm);

      // 3) 3-Lens R/Y/G Signal Housing facing oncoming drivers
      const headX = cornerX - rx * (armLen * 0.68);
      const headZ = cornerZ - rz * (armLen * 0.68);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.95, 0.48), poleMat);
      housing.position.set(headX, 6.1, headZ);
      housing.rotation.y = yawOut;
      group.add(housing);

      const redMat = new THREE.MeshBasicMaterial({ color: '#3b0a0a' });
      const yellowMat = new THREE.MeshBasicMaterial({ color: '#3b2805' });
      const greenMat = new THREE.MeshBasicMaterial({ color: '#053b1a' });
      const leftArrowMatSig = new THREE.MeshBasicMaterial({ color: '#053b1a' });
      const pedWalkMat = new THREE.MeshBasicMaterial({ color: '#1e293b' });
      const pedStopMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });

      const faceX = ap.dx * 0.25;
      const faceZ = ap.dz * 0.25;
      const redBulb = new THREE.Mesh(new THREE.CircleGeometry(0.21, 12), redMat);
      redBulb.position.set(headX + faceX, 6.65, headZ + faceZ);
      redBulb.rotation.y = yawOut;
      const yellowBulb = new THREE.Mesh(new THREE.CircleGeometry(0.21, 12), yellowMat);
      yellowBulb.position.set(headX + faceX, 6.1, headZ + faceZ);
      yellowBulb.rotation.y = yawOut;
      const greenBulb = new THREE.Mesh(new THREE.CircleGeometry(0.21, 12), greenMat);
      greenBulb.position.set(headX + faceX, 5.55, headZ + faceZ);
      greenBulb.rotation.y = yawOut;
      group.add(redBulb, yellowBulb, greenBulb);

      // 4) Dedicated Left-Turn Arrow Signal Box + Overhead "LEFT TURN ONLY" Sign (to the LEFT of through head)
      const ltBoxX = headX - rx * 0.88;
      const ltBoxZ = headZ - rz * 0.88;
      const ltBox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.44), poleMat);
      ltBox.position.set(ltBoxX, 5.65, ltBoxZ);
      ltBox.rotation.y = yawOut;
      const ltBulb = new THREE.Mesh(new THREE.CircleGeometry(0.2, 12), leftArrowMatSig);
      ltBulb.position.set(ltBoxX + faceX, 5.65, ltBoxZ + faceZ);
      ltBulb.rotation.y = yawOut;
      const ltSign = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), leftSignMat);
      ltSign.position.set(ltBoxX + faceX, 6.55, ltBoxZ + faceZ);
      ltSign.rotation.y = yawOut;
      group.add(ltBox, ltBulb, ltSign);

      // 5) Corner Pedestrian Walk / Don't Walk Signal Head
      const pedHead = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.72, 0.34), poleMat);
      pedHead.position.set(cornerX, 3.0, cornerZ);
      pedHead.rotation.y = yawOut;
      const pWalk = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.06), pedWalkMat);
      pWalk.position.set(cornerX + ap.dx * 0.18, 2.84, cornerZ + ap.dz * 0.18);
      pWalk.rotation.y = yawOut;
      const pStop = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.06), pedStopMat);
      pStop.position.set(cornerX + ap.dx * 0.18, 3.16, cornerZ + ap.dz * 0.18);
      pStop.rotation.y = yawOut;
      group.add(pedHead, pWalk, pStop);

      signalRigs.push({
        nodeIdx: node.idx,
        axis: ap.axis,
        red: redMat,
        yellow: yellowMat,
        green: greenMat,
        leftArrow: leftArrowMatSig,
        pedWalk: pedWalkMat,
        pedStop: pedStopMat,
      });
    }
  }

  // Downtown avenue streetlights strictly on outer sidewalk edges (NEVER in roads or intersections!)
  const placedLights: Array<[number, number]> = [];
  for (let i = 0; i < groundCorridors.length; i += 2) {
    const c = groundCorridors[i];
    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz) || 1;
    if (len < 12) continue;
    const ux = -dz / len;
    const uz = dx / len;
    const side = i % 4 === 0 ? 1 : -1;
    const sx = (c.ax + c.bx) * 0.5 + ux * side * (c.halfW + 2.4);
    const sz = (c.az + c.bz) * 0.5 + uz * side * (c.halfW + 2.4);
    if (sz > lakeOntarioShoreZ(sx) - 10) continue;
    if (!isSafeSidewalkPoint(sx, sz, groundCorridors, params.intersections, 1.0)) continue;
    if (placedLights.some(([ox, oz]) => Math.hypot(sx - ox, sz - oz) < 26)) continue;
    placedLights.push([sx, sz]);

    const yaw = Math.atan2(dx, dz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 6.8, 6), poleMat);
    pole.position.set(sx, 3.85, sz);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.14, 0.14), poleMat);
    arm.position.set(sx - ux * side * 0.85, 7.2, sz - uz * side * 0.85);
    arm.rotation.y = yaw;
    const fixture = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, 0.34), lampGlow);
    fixture.position.set(sx - ux * side * 1.6, 7.06, sz - uz * side * 1.6);
    fixture.rotation.y = yaw;
    group.add(pole, arm, fixture);
  }

  // ── 6. Concentrated, STRICTLY Non-Overlapping Downtown Buildings ──
  const placedBuildings: PlacedRect[] = [];

  // Register hero Toronto landmarks first so nothing overlaps or stacks on top of them
  for (const lm of LANDMARK_FOOTPRINTS) {
    placedBuildings.push({
      minX: lm.x - lm.r,
      maxX: lm.x + lm.r,
      minZ: lm.z - lm.r,
      maxZ: lm.z + lm.r,
      cx: lm.x,
      cz: lm.z,
      r: lm.r,
    });
  }

  const overlapsRoadOrRamp = (minX: number, maxX: number, minZ: number, maxZ: number, pad = 3.2) => {
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const rad = Math.hypot(maxX - minX, maxZ - minZ) * 0.42;
    const samples: Array<[number, number]> = [
      [cx, cz],
      [minX, minZ],
      [maxX, minZ],
      [minX, maxZ],
      [maxX, maxZ],
    ];
    for (const n of params.intersections) {
      if (Math.hypot(cx - n.x, cz - n.z) < n.boxHalfW + rad + 5) return true;
    }
    for (const c of params.corridors) {
      const clear = c.halfW + pad + (c.isElevated || c.isRamp ? 5.5 : 2.8);
      if (distToSegmentSq(cx, cz, c.ax, c.az, c.bx, c.bz) < (clear + rad * 0.55) ** 2) return true;
      for (const [sx, sz] of samples) {
        if (distToSegmentSq(sx, sz, c.ax, c.az, c.bx, c.bz) < clear * clear) return true;
      }
    }
    for (const rb of params.rampRibbons ?? []) {
      const clear = (rb.halfW || 4.5) + pad + 4.5;
      for (let i = 0; i < rb.points.length - 1; i++) {
        const a = rb.points[i];
        const b = rb.points[i + 1];
        if (distToSegmentSq(cx, cz, a[0], a[2], b[0], b[2]) < (clear + rad * 0.5) ** 2) return true;
      }
    }
    return false;
  };

  const canPlaceBuildingRect = (rect: PlacedRect, minGap = 2.6) => {
    if (rect.maxZ > lakeOntarioShoreZ(rect.cx) - 12) return false; // Keep Lake Ontario & boardwalk clear!
    if (overlapsRoadOrRamp(rect.minX, rect.maxX, rect.minZ, rect.maxZ, minGap)) return false;
    for (const other of placedBuildings) {
      if (rectsOverlap(rect, other, minGap)) return false;
    }
    return true;
  };

  const facadeMats = [0, 1, 2, 3].map((style) => {
    const tex = makeDiverseFacadeTexture(style, maxAniso);
    return new THREE.MeshStandardMaterial({
      map: tex,
      emissive: '#ffdca8',
      emissiveIntensity: 0.14,
      roughness: style === 0 || style === 3 ? 0.26 : 0.72,
      metalness: style === 0 || style === 3 ? 0.58 : 0.12,
    });
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.78, metalness: 0.1 });
  const glassTowerA = new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.22, metalness: 0.76 });
  const glassTowerB = new THREE.MeshStandardMaterial({ color: '#2b3a4f', roughness: 0.28, metalness: 0.65 });
  const mullionMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.38, metalness: 0.68 });
  const crownGlowMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });

  // 6a. Real baked downtown footprints (prioritize tallest iconic downtown buildings first)
  const coreBaked = params.buildings
    .map((b) => {
      const fp = b.footprint ?? b.pts ?? [];
      if (fp.length < 3) return null;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const [px, pz] of fp) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      const cx = (minX + maxX) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const w = maxX - minX;
      const d = maxZ - minZ;
      if (Math.abs(cx) > 980 || cz > lakeOntarioShoreZ(cx) - 12 || cz < -960) return null;
      if (w < 6 || d < 6 || w > 120 || d > 120) return null;
      return { b, fp, rect: { minX, maxX, minZ, maxZ, cx, cz, r: Math.hypot(w, d) * 0.5 } };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => (b.b.height ?? 20) - (a.b.height ?? 20));

  let placedCount = 0;
  for (const item of coreBaked) {
    if (placedCount >= 2600) break;
    if (!canPlaceBuildingRect(item.rect, 1.4)) continue;
    try {
      const shape = new THREE.Shape();
      item.fp.forEach(([x, z], i) => (i === 0 ? shape.moveTo(x, -z) : shape.lineTo(x, -z)));
      const h = Math.min(195, Math.max(12, item.b.height || 28));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, [roofMat, facadeMats[placedCount % facadeMats.length]]);
      mesh.position.y = 0.42;
      group.add(mesh);
      placedBuildings.push(item.rect);
      placedCount++;
    } catch {
      /* skip degenerate polygon */
    }
  }

  // 6b. Concentrated articulated skyline infill filling empty downtown blocks (STRICT no-overlap!)
  const infillRng = (seed: number) => {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  };

  const makeArticulatedBuilding = (seed: number, w: number, d: number, totalH: number, mat: THREE.Material) => {
    const g = new THREE.Group();
    const arch = seed % 5;
    if (arch === 0) {
      const pH = Math.min(14, totalH * 0.22);
      const pod = new THREE.Mesh(new THREE.BoxGeometry(w, pH, d), stoneMat);
      pod.position.y = pH * 0.5;
      g.add(pod);
      let curY = pH;
      for (let t = 0; t < 3; t++) {
        const frac = 0.9 - t * 0.18;
        const h = (totalH - pH) / 3;
        const tier = new THREE.Mesh(new THREE.BoxGeometry(w * frac, h, d * frac), t === 0 ? mat : glassTowerA);
        tier.position.y = curY + h * 0.5;
        g.add(tier);
        curY += h;
      }
      const crown = new THREE.Mesh(new THREE.BoxGeometry(w * 0.36, 2.2, d * 0.36), crownGlowMat);
      crown.position.y = curY + 1.1;
      g.add(crown);
    } else if (arch === 1) {
      const sW = w * 0.44;
      const h1 = totalH * 0.84;
      const t1 = new THREE.Mesh(new THREE.BoxGeometry(sW, h1, d * 0.9), mat);
      t1.position.set(-w * 0.26, h1 * 0.5, 0);
      const t2 = new THREE.Mesh(new THREE.BoxGeometry(sW, totalH, d * 0.86), glassTowerB);
      t2.position.set(w * 0.26, totalH * 0.5, 0);
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(w * 0.4, 4.6, d * 0.42), mullionMat);
      bridge.position.set(0, h1 * 0.65, 0);
      g.add(t1, t2, bridge);
    } else if (arch === 2) {
      const core = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, totalH, d * 0.88), mat);
      core.position.y = totalH * 0.5;
      g.add(core);
      const bands = Math.max(3, Math.min(7, Math.floor(totalH / 16)));
      for (let b = 1; b <= bands; b++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 1.1, d * 0.96), mullionMat);
        rib.position.y = (totalH / (bands + 1)) * b;
        g.add(rib);
      }
    } else if (arch === 3) {
      const r = Math.min(w, d) * 0.46;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.86, r, totalH * 0.88, 6), mat);
      body.position.y = totalH * 0.44;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 1.2, totalH * 0.16, 6), mullionMat);
      spire.position.y = totalH * 0.94;
      g.add(body, spire);
    } else {
      const podium = new THREE.Mesh(new THREE.BoxGeometry(w, totalH * 0.38, d), stoneMat);
      podium.position.y = totalH * 0.19;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, totalH * 0.62, d * 0.76), mat);
      tower.position.set(0, totalH * 0.69, 0);
      const pent = new THREE.Mesh(new THREE.BoxGeometry(w * 0.38, 3.0, d * 0.38), crownGlowMat);
      pent.position.set(0, totalH + 1.5, 0);
      g.add(podium, tower, pent);
    }
    return g;
  };

  // Dense downtown grid packed neatly around streets with zero collisions
  const cols = 48;
  const rows = 36;
  let infillCount = 0;
  for (let gx = 0; gx < cols; gx++) {
    for (let gz = 0; gz < rows; gz++) {
      if (infillCount >= 720) break;
      const seed = gx * 73 + gz * 41 + 19;
      const cx = -960 + (gx / (cols - 1)) * 1920 + (infillRng(seed) - 0.5) * 14;
      const cz = -920 + (gz / (rows - 1)) * 1280 + (infillRng(seed + 1) - 0.5) * 12;
      const distCenter = Math.hypot(cx, cz + 210);
      const w = 14 + infillRng(seed + 2) * 15;
      const d = 14 + infillRng(seed + 3) * 15;
      const coreBoost = Math.max(0, 1 - distCenter / 760);
      const h = 16 + infillRng(seed + 4) * (36 + coreBoost * 125);

      const rect: PlacedRect = {
        minX: cx - w * 0.5,
        maxX: cx + w * 0.5,
        minZ: cz - d * 0.5,
        maxZ: cz + d * 0.5,
        cx,
        cz,
        r: Math.hypot(w, d) * 0.5,
      };
      if (!canPlaceBuildingRect(rect, 2.0)) continue;
      const mat = facadeMats[(infillCount + 1) % facadeMats.length];
      const bldg = makeArticulatedBuilding(seed, w, d, h, mat);
      bldg.position.set(cx, 0.42, cz);
      bldg.rotation.y = Math.floor(infillRng(seed + 5) * 2) === 0 ? -0.31 : -0.31 + Math.PI * 0.5;
      group.add(bldg);
      placedBuildings.push(rect);
      infillCount++;
    }
  }

  // ── 6c. Surface Parking Lots with Stall Lines, Lamps, Idle Cars & 4 Hero Gold-Halo Spots ──
  const lotCanvas = document.createElement('canvas');
  lotCanvas.width = 256;
  lotCanvas.height = 192;
  const pctx = lotCanvas.getContext('2d')!;
  pctx.fillStyle = '#262c35';
  pctx.fillRect(0, 0, 256, 192);
  // Subtle aggregate grain
  for (let i = 0; i < 400; i++) {
    pctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.09)';
    pctx.fillRect((i * 47) % 256, (i * 83) % 192, 3, 3);
  }
  // Crisp outer perimeter border + two opposing rows of parking stalls separated by drive aisle
  pctx.strokeStyle = '#eab308';
  pctx.lineWidth = 5;
  pctx.strokeRect(6, 6, 244, 180);
  pctx.fillStyle = '#f1f5f9';
  for (let sx = 12; sx <= 244; sx += 38) {
    pctx.fillRect(sx, 8, 3, 58);
    pctx.fillRect(sx, 126, 3, 58);
  }
  const lotTex = configureTex(new THREE.CanvasTexture(lotCanvas), maxAniso);
  const lotMat = new THREE.MeshStandardMaterial({ map: lotTex, roughness: 0.9 });
  const parkedCarSpots: ParkedCarSpot[] = [];
  const heroParkingSpots: HeroParkingSpot[] = [];
  const parkingLots: ParkingLotSummary[] = [];

  const lotNames = [
    'Harbourfront Green P Lot',
    'Union Station Plaza Lot',
    'King West Courtyard Lot',
    'Bay Financial Surface Lot',
    'Queens Quay West Lot',
    'St. Lawrence Market Lot',
    'Spadina Commons Lot',
    'Entertainment District Lot',
  ];

  // Road-connected parking lots: every lot sits flush beside a real street with a paved driveway apron!
  const apronMat = new THREE.MeshStandardMaterial({ color: '#2b323d', roughness: 0.9 });
  const entryStripeMat = new THREE.MeshBasicMaterial({ color: '#eab308' });

  for (let i = 0; i < groundCorridors.length && parkingLots.length < 56; i += 2) {
    const c = groundCorridors[i];
    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz);
    if (len < 30) continue;
    const tx = dx / len;
    const tz = dz / len;
    const nx = -tz;
    const nz = tx;
    const lotW = 26;
    const lotD = 18;
    const side: 1 | -1 = i % 4 === 0 ? 1 : -1;
    const offsetFromRoad = c.halfW + 3.4 + lotD * 0.5;
    const mx = (c.ax + c.bx) * 0.5;
    const mz = (c.az + c.bz) * 0.5;
    const cx = mx + nx * side * offsetFromRoad;
    const cz = mz + nz * side * offsetFromRoad;

    const halfExtX = Math.abs(tx) * (lotW * 0.5) + Math.abs(nx) * (lotD * 0.5);
    const halfExtZ = Math.abs(tz) * (lotW * 0.5) + Math.abs(nz) * (lotD * 0.5);
    const rect: PlacedRect = {
      minX: cx - halfExtX,
      maxX: cx + halfExtX,
      minZ: cz - halfExtZ,
      maxZ: cz + halfExtZ,
      cx,
      cz,
      r: Math.hypot(lotW, lotD) * 0.5,
    };
    if (!canPlaceBuildingRect(rect, 1.8)) continue;

    // Orient lot parallel to adjacent street so its central drive aisle opens directly toward the curb!
    const yaw = Math.atan2(tx, tz) - Math.PI * 0.5;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(lotW, 0.14, lotD), lotMat);
    pad.position.set(cx, 0.5, cz);
    pad.rotation.y = yaw;
    group.add(pad);

    // Paved curb-cut driveway apron linking the real street directly into the parking lot
    const apronDist = c.halfW + 1.85;
    const apron = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.16, 4.4), apronMat);
    apron.position.set(mx + nx * side * apronDist, 0.51, mz + nz * side * apronDist);
    apron.rotation.y = yaw;
    group.add(apron);

    // Yellow curb-cut guide bars on either side of the driveway entrance
    for (const sSide of [-1, 1] as const) {
      const curbGuide = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 4.1), entryStripeMat);
      curbGuide.position.set(
        mx + nx * side * apronDist + tx * sSide * 3.45,
        0.52,
        mz + nz * side * apronDist + tz * sSide * 3.45
      );
      curbGuide.rotation.y = yaw;
      group.add(curbGuide);
    }

    // Subtle corner light pole inside lot
    const lampX = cx + tx * (lotW * 0.42);
    const lampZ = cz + tz * (lotW * 0.42);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 5.2, 6), poleMat);
    lamp.position.set(lampX, 3.05, lampZ);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), lampGlow);
    bulb.position.set(lampX, 5.7, lampZ);
    group.add(lamp, bulb);

    const lotIdx = parkingLots.length;
    const lotLabel = `${c.name ? c.name.split(' ')[0] + ' ' : ''}${lotNames[lotIdx % lotNames.length]}`;
    let stallsUsed = 0;

    // Local +Z faces toward -nx/-nz or +nx/+nz depending on side; align stalls cleanly parallel to road
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    for (const rowSide of [-1, 1] as const) {
      const localZ = rowSide * 5.6;
      for (let s = -2; s <= 2; s++) {
        // Leave center stall open on the road-facing row so cars can drive cleanly through the apron!
        if (s === 0) continue;
        const localX = s * 4.5;
        const wx = cx + localX * cosY + localZ * sinY;
        const wz = cz - localX * sinY + localZ * cosY;
        const carYaw = yaw + (rowSide > 0 ? Math.PI : 0);

        if (
          heroParkingSpots.length < 4 &&
          rowSide === 1 &&
          s === -1 &&
          Math.hypot(cx, cz - 140) < 620
        ) {
          heroParkingSpots.push({ lotName: lotLabel, x: wx, y: 0.56, z: wz, yaw: carYaw });
          stallsUsed++;
          continue;
        }
        if (infillRng(i * 19 + s * 13 + rowSide * 7) < 0.2) continue;
        parkedCarSpots.push({ x: wx, y: 0.54, z: wz, yaw: carYaw });
        stallsUsed++;
      }
    }

    parkingLots.push({ name: lotLabel, x: cx, z: cz, stalls: stallsUsed });
    placedBuildings.push(rect);
  }

  // Fallback hero spots near downtown avenues if fewer than 4 lots landed inside inner core
  while (heroParkingSpots.length < 4 && groundCorridors.length > 0) {
    const c = groundCorridors[(heroParkingSpots.length * 9 + 5) % groundCorridors.length];
    const mx = (c.ax + c.bx) * 0.5;
    const mz = (c.az + c.bz) * 0.5;
    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz) || 1;
    heroParkingSpots.push({
      lotName: 'Downtown Curb Spot',
      x: mx + (-dz / len) * (c.halfW * 0.48),
      y: 0.62,
      z: mz + (dx / len) * (c.halfW * 0.48),
      yaw: Math.atan2(dx, dz),
    });
  }

  const parkedCarsRig = buildParkedCarsInstanced(parkedCarSpots);
  group.add(parkedCarsRig.group);

  // ── 6d. Lush Downtown Pocket Parks (paths, benches, fountain plazas, eliminating ALL empty space!) ──
  const pathMat = new THREE.MeshStandardMaterial({ color: '#c8bfb0', roughness: 0.9 });
  const benchMat = new THREE.MeshStandardMaterial({ color: '#6b4423', roughness: 0.85 });
  const parkFountainWater = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.14, metalness: 0.35 });
  const parkTreeExtras: Array<[number, number, number]> = [];
  let parkCount = 0;

  for (let gx = 0; gx < 14 && parkCount < 36; gx++) {
    for (let gz = 0; gz < 12 && parkCount < 36; gz++) {
      const seed = gx * 61 + gz * 89 + 7;
      const cx = -820 + (gx / 13) * 1640 + (infillRng(seed) - 0.5) * 16;
      const cz = -760 + (gz / 11) * 1080 + (infillRng(seed + 1) - 0.5) * 16;
      const rect: PlacedRect = {
        minX: cx - 14,
        maxX: cx + 14,
        minZ: cz - 12,
        maxZ: cz + 12,
        cx,
        cz,
        r: 18,
      };
      if (!canPlaceBuildingRect(rect, 1.5)) continue;

      // Cross paved walkways + central stone plaza / fountain ring
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(24, 0.08, 2.4), pathMat);
      p1.position.set(cx, 0.46, cz);
      const p2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 20), pathMat);
      p2.position.set(cx, 0.46, cz);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.5, 0.38, 16), stoneMat);
      ring.position.set(cx, 0.62, cz);
      const water = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 0.25, 16), parkFountainWater);
      water.position.set(cx, 0.72, cz);
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.48, 0.65), benchMat);
      b1.position.set(cx + 5.2, 0.68, cz + 2.8);
      const b2 = b1.clone();
      b2.position.set(cx - 5.2, 0.68, cz - 2.8);
      group.add(p1, p2, ring, water, b1, b2);

      // Grove of 6 lush park trees per pocket park
      for (let t = 0; t < 6; t++) {
        const ang = (t / 6) * Math.PI * 2 + infillRng(seed + t) * 0.4;
        const rad = 6.8 + infillRng(seed + t + 9) * 3.8;
        parkTreeExtras.push([cx + Math.cos(ang) * rad, cz + Math.sin(ang) * rad, 0.9 + infillRng(seed + t * 3) * 0.45]);
      }

      placedBuildings.push(rect);
      parkCount++;
    }
  }

  // ── 7. Potholes & Sidewalk Construction Zones ──
  const potholeRimMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.95 });
  const potholePitMat = new THREE.MeshStandardMaterial({ color: '#090d16', roughness: 1.0 });
  for (const ph of params.potholes ?? []) {
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(ph.radius * 0.65, ph.radius, 12).rotateX(-Math.PI / 2),
      potholeRimMat
    );
    rim.position.set(ph.x, ph.y + 0.015, ph.z);
    const pit = new THREE.Mesh(
      new THREE.CircleGeometry(ph.radius * 0.68, 12).rotateX(-Math.PI / 2),
      potholePitMat
    );
    pit.position.set(ph.x, ph.y + 0.02, ph.z);
    group.add(rim, pit);
  }

  const barrelMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.45 });
  const whiteBandMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  const heavyYellowMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.4, metalness: 0.35 });
  for (const cz of params.constructionZones ?? []) {
    const zone = new THREE.Group();
    zone.position.set(cz.x, cz.y, cz.z);
    zone.rotation.y = cz.angle;
    const count = Math.max(4, Math.floor(cz.length / 3.4));
    for (let k = 0; k < count; k++) {
      const zOff = -cz.length * 0.5 + k * 3.4;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 1.0, 10), barrelMat);
      barrel.position.set(-1.2, 0.5, zOff);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.29, 0.24, 10), whiteBandMat);
      stripe.position.set(-1.2, 0.6, zOff);
      zone.add(barrel, stripe);
    }
    if (cz.hasExcavator) {
      const tracks = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, 3.0), poleMat);
      tracks.position.set(0.8, 0.3, -1.8);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.5, 2.3), heavyYellowMat);
      cab.position.set(0.8, 1.35, -1.8);
      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 3.6), heavyYellowMat);
      boom.position.set(0.8, 2.4, 0.4);
      boom.rotation.x = -0.45;
      zone.add(tracks, cab, boom);
    }
    if (cz.hasCrane) {
      const mast = new THREE.Mesh(new THREE.BoxGeometry(1.5, 48, 1.5), heavyYellowMat);
      mast.position.set(2.4, 24, 1.8);
      const jib = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 30), heavyYellowMat);
      jib.position.set(2.4, 48.5, 9);
      zone.add(mast, jib);
    }
    group.add(zone);
  }

  // ── 7b. Ground-Floor Storefronts Integrated DIRECTLY INTO Multi-Storey Buildings ──
  // (No floating standalone box stores — each venue occupies the ground floor of a real tower!)
  const storeWinMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    emissive: '#fef3c7',
    emissiveIntensity: 0.62,
    roughness: 0.16,
    metalness: 0.65,
  });
  TORONTO_STOREFRONTS.forEach((st, idx) => {
    const sg = new THREE.Group();
    const bldgW = 18;
    const bldgD = 16;
    const bldgH = 22 + (idx % 4) * 10;

    // Position the full multi-storey building BEHIND the storefront face (zero road overlap!)
    const fX = Math.sin(st.yaw);
    const fZ = Math.cos(st.yaw);
    const bldgCx = st.x - fX * (bldgD * 0.5);
    const bldgCz = st.z - fZ * (bldgD * 0.5);
    const safeToAddTower = !overlapsRoadOrRamp(
      bldgCx - bldgW * 0.48,
      bldgCx + bldgW * 0.48,
      bldgCz - bldgD * 0.48,
      bldgCz + bldgD * 0.48,
      1.2
    );

    sg.position.set(st.x, 0.48, st.z);
    sg.rotation.y = st.yaw;

    if (safeToAddTower) {
      // Full upper residential/office tower sitting cleanly on a stone podium behind the storefront
      const upper = new THREE.Mesh(
        new THREE.BoxGeometry(bldgW, bldgH, bldgD),
        facadeMats[idx % facadeMats.length]
      );
      upper.position.set(0, 5.2 + bldgH * 0.5, -bldgD * 0.5);
      const podium = new THREE.Mesh(
        new THREE.BoxGeometry(bldgW + 0.3, 5.2, bldgD + 0.2),
        stoneMat
      );
      podium.position.set(0, 2.6, -bldgD * 0.5);
      sg.add(upper, podium);
      placedBuildings.push({
        minX: bldgCx - bldgW * 0.5,
        maxX: bldgCx + bldgW * 0.5,
        minZ: bldgCz - bldgD * 0.5,
        maxZ: bldgCz + bldgD * 0.5,
        cx: bldgCx,
        cz: bldgCz,
        r: Math.hypot(bldgW, bldgD) * 0.5,
      });
    }

    // Flush ground-floor storefront windows, awning, door, and brand fascia integrated on building face
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(13.2, 0.85, 1.65),
      new THREE.MeshStandardMaterial({ color: st.color, roughness: 0.42 })
    );
    awning.position.set(0, 3.85, 0.85);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(11.8, 2.85, 0.16), storeWinMat);
    glass.position.set(0, 1.75, 0.16);
    const door = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.55, 0.22), poleMat);
    door.position.set(0, 1.35, 0.18);

    const signCanvas = document.createElement('canvas');
    signCanvas.width = 512;
    signCanvas.height = 96;
    const sctx = signCanvas.getContext('2d')!;
    sctx.fillStyle = st.color;
    sctx.fillRect(0, 0, 512, 96);
    sctx.strokeStyle = st.accent;
    sctx.lineWidth = 6;
    sctx.strokeRect(4, 4, 504, 88);
    sctx.fillStyle = st.accent;
    sctx.font = 'bold 42px "Chakra Petch", system-ui, sans-serif';
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.fillText(st.shortLabel, 256, 50);
    const sTex = configureTex(new THREE.CanvasTexture(signCanvas), maxAniso);
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(11.4, 1.9),
      new THREE.MeshBasicMaterial({ map: sTex })
    );
    board.position.set(0, 5.15, 0.24);

    // Subtle sidewalk entry ring right in front of the ground-floor doorway
    const beacon = new THREE.Mesh(
      new THREE.RingGeometry(1.2, 1.7, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: st.accent, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    beacon.position.set(0, 0.12, 2.8);
    sg.add(awning, glass, door, board, beacon);
    group.add(sg);
  });

  // ── 8. Multi-part Instanced Boulevard & Park Trees (900+ lush trees filling empty spaces!) ──
  const treeSpots: Array<[number, number, number]> = [...parkTreeExtras];
  for (let i = 0; i < groundCorridors.length && treeSpots.length < 950; i += 1) {
    const c = groundCorridors[i];
    const len = Math.hypot(c.bx - c.ax, c.bz - c.az);
    if (len < 16) continue;
    const dx = (c.bx - c.ax) / len;
    const dz = (c.bz - c.az) / len;
    const nx = -dz;
    const nz = dx;
    const side = i % 2 === 0 ? 1 : -1;
    const tx = (c.ax + c.bx) * 0.5 + nx * side * (c.halfW + 3.4);
    const tz = (c.az + c.bz) * 0.5 + nz * side * (c.halfW + 3.4);
    if (tz > lakeOntarioShoreZ(tx) - 10) continue;
    if (!isSafeSidewalkPoint(tx, tz, groundCorridors, params.intersections, 1.5)) continue;
    if (treeSpots.some(([ox, oz]) => Math.hypot(tx - ox, tz - oz) < 11)) continue;
    if (placedBuildings.some((b) => tx > b.minX - 2.0 && tx < b.maxX + 2.0 && tz > b.minZ - 2.0 && tz < b.maxZ + 2.0)) {
      continue;
    }
    treeSpots.push([tx, tz, 0.85 + infillRng(i * 17) * 0.5]);
  }
  if (treeSpots.length > 0) {
    const trunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.18, 0.28, 3.2, 6),
      new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.92 }),
      treeSpots.length
    );
    const canopyInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(2.3, 1),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 }),
      treeSpots.length
    );
    const tDummy = new THREE.Object3D();
    const leafColors = ['#2d6a4f', '#40916c', '#3a7d44', '#52796f', '#6b8e23'];
    const leafCol = new THREE.Color();
    treeSpots.forEach(([tx, tz, sc], i) => {
      tDummy.position.set(tx, 0.42 + 1.6 * sc, tz);
      tDummy.scale.set(sc, sc, sc);
      tDummy.rotation.set(0, i * 0.7, 0);
      tDummy.updateMatrix();
      trunkInst.setMatrixAt(i, tDummy.matrix);

      tDummy.position.set(tx, 0.42 + 4.1 * sc, tz);
      tDummy.scale.set(sc * 1.1, sc * 0.92, sc * 1.05);
      tDummy.updateMatrix();
      canopyInst.setMatrixAt(i, tDummy.matrix);
      leafCol.set(leafColors[i % leafColors.length]);
      canopyInst.setColorAt(i, leafCol);
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceMatrix.needsUpdate = true;
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    canopyInst.computeBoundingSphere();
    group.add(trunkInst, canopyInst);
  }

  // ── 8b. Street Life Props: TTC Transit Shelters, Sidewalk Benches, Planters & Bollards ──
  const shelterRedMat = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.42, metalness: 0.45 });
  const shelterGlassMat = new THREE.MeshStandardMaterial({
    color: '#bae6fd',
    transparent: true,
    opacity: 0.34,
    metalness: 0.6,
    roughness: 0.14,
  });
  const planterShrubMat = new THREE.MeshStandardMaterial({ color: '#38764a', roughness: 0.85 });
  const propPlaced: Array<[number, number]> = [];
  let sheltersPlaced = 0;

  for (let i = 1; i < groundCorridors.length && sheltersPlaced < 34; i += 9) {
    const c = groundCorridors[i];
    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz) || 1;
    if (len < 22) continue;
    const nx = -dz / len;
    const nz = dx / len;
    const side = i % 2 === 0 ? 1 : -1;
    const sx = (c.ax + c.bx) * 0.5 + nx * side * (c.halfW + 2.45);
    const sz = (c.az + c.bz) * 0.5 + nz * side * (c.halfW + 2.45);
    if (sz > lakeOntarioShoreZ(sx) - 12) continue;
    if (!isSafeSidewalkPoint(sx, sz, groundCorridors, params.intersections, 0.9)) continue;
    if (propPlaced.some(([ox, oz]) => Math.hypot(sx - ox, sz - oz) < 38)) continue;
    if (placedBuildings.some((b) => sx > b.minX - 2 && sx < b.maxX + 2 && sz > b.minZ - 2 && sz < b.maxZ + 2)) {
      continue;
    }
    propPlaced.push([sx, sz]);
    const sh = new THREE.Group();
    sh.position.set(sx, 0.56, sz);
    sh.rotation.y = Math.atan2(dx, dz);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.16, 4.4), shelterRedMat);
    roof.position.y = 2.65;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.55, 4.1), shelterGlassMat);
    back.position.set(side * 0.72, 1.32, 0);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.45, 2.9), benchMat);
    bench.position.set(side * 0.35, 0.48, 0);
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.65, 6), poleMat);
    p1.position.set(side * 0.75, 1.32, 2.0);
    const p2 = p1.clone();
    p2.position.z = -2.0;
    sh.add(roof, back, bench, p1, p2);
    group.add(sh);
    sheltersPlaced++;
  }

  // Instanced benches, planters & curb bollards strictly along safe downtown sidewalks
  const benchSpots: Array<{ x: number; z: number; yaw: number }> = [];
  const planterSpots: Array<{ x: number; z: number }> = [];
  const bollardSpots: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < groundCorridors.length && benchSpots.length < 110; i += 3) {
    const c = groundCorridors[i];
    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz) || 1;
    if (len < 18) continue;
    const nx = -dz / len;
    const nz = dx / len;
    const side = i % 2 === 0 ? 1 : -1;
    const sx = (c.ax + c.bx) * 0.5 + nx * side * (c.halfW + 2.25);
    const sz = (c.az + c.bz) * 0.5 + nz * side * (c.halfW + 2.25);
    if (sz > lakeOntarioShoreZ(sx) - 10) continue;
    if (!isSafeSidewalkPoint(sx, sz, groundCorridors, params.intersections, 0.8)) continue;
    if (placedBuildings.some((b) => sx > b.minX - 1.5 && sx < b.maxX + 1.5 && sz > b.minZ - 1.5 && sz < b.maxZ + 1.5)) {
      continue;
    }
    const yaw = Math.atan2(dx, dz);
    if (i % 6 === 0) benchSpots.push({ x: sx, z: sz, yaw });
    else if (planterSpots.length < 120) planterSpots.push({ x: sx, z: sz });

    if (bollardSpots.length < 180) {
      const bx = (c.ax + c.bx) * 0.5 + nx * side * (c.halfW + 0.65);
      const bz = (c.az + c.bz) * 0.5 + nz * side * (c.halfW + 0.65);
      if (isSafeSidewalkPoint(bx, bz, groundCorridors, params.intersections, 0.4)) {
        bollardSpots.push({ x: bx, z: bz });
      }
    }
  }
  const pDummy = new THREE.Object3D();
  if (benchSpots.length > 0) {
    const bInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.52, 1.9), benchMat, benchSpots.length);
    benchSpots.forEach((b, idx) => {
      pDummy.position.set(b.x, 0.8, b.z);
      pDummy.rotation.set(0, b.yaw, 0);
      pDummy.scale.set(1, 1, 1);
      pDummy.updateMatrix();
      bInst.setMatrixAt(idx, pDummy.matrix);
    });
    bInst.instanceMatrix.needsUpdate = true;
    group.add(bInst);
  }
  if (planterSpots.length > 0) {
    const potInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.62, 1.1), stoneMat, planterSpots.length);
    const bushInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.62, 0), planterShrubMat, planterSpots.length);
    planterSpots.forEach((pl, idx) => {
      pDummy.position.set(pl.x, 0.84, pl.z);
      pDummy.rotation.set(0, idx * 0.5, 0);
      pDummy.scale.set(1, 1, 1);
      pDummy.updateMatrix();
      potInst.setMatrixAt(idx, pDummy.matrix);
      pDummy.position.set(pl.x, 1.48, pl.z);
      pDummy.updateMatrix();
      bushInst.setMatrixAt(idx, pDummy.matrix);
    });
    potInst.instanceMatrix.needsUpdate = true;
    bushInst.instanceMatrix.needsUpdate = true;
    group.add(potInst, bushInst);
  }
  if (bollardSpots.length > 0) {
    const bolInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.13, 0.92, 6), poleMat, bollardSpots.length);
    bollardSpots.forEach((bl, idx) => {
      pDummy.position.set(bl.x, 1.0, bl.z);
      pDummy.rotation.set(0, 0, 0);
      pDummy.scale.set(1, 1, 1);
      pDummy.updateMatrix();
      bolInst.setMatrixAt(idx, pDummy.matrix);
    });
    bolInst.instanceMatrix.needsUpdate = true;
    group.add(bolInst);
  }

  // ── 9. Clean Instanced Sidewalk Crowd (Obeys Red Pedestrian Signals!) ──
  const walkableCorridors = groundCorridors.filter((c) => Math.hypot(c.bx - c.ax, c.bz - c.az) > 12);
  const PED_COUNT = Math.min(1400, Math.max(480, walkableCorridors.length * 3));
  const pedTorso = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.52, 0.88, 0.32),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.78 }),
    PED_COUNT
  );
  const pedLegs = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.42, 0.78, 0.24),
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.88 }),
    PED_COUNT
  );
  const pedHead = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.21, 7, 7),
    new THREE.MeshStandardMaterial({ color: '#f3d2b3', roughness: 0.75 }),
    PED_COUNT
  );
  pedTorso.frustumCulled = false;
  pedLegs.frustumCulled = false;
  pedHead.frustumCulled = false;

  const jacketPalette = [
    '#dc2626',
    '#2563eb',
    '#059669',
    '#d97706',
    '#334155',
    '#7c3aed',
    '#0284c7',
    '#e2e8f0',
    '#be123c',
    '#18181b',
  ];
  const pedColor = new THREE.Color();
  const pedSeeds: Array<{
    cIdx: number;
    t: number;
    dir: 1 | -1;
    side: 1 | -1;
    edgeOffset: number;
    speedMps: number;
    phase: number;
  }> = [];

  for (let i = 0; i < walkableCorridors.length * 4 && pedSeeds.length < PED_COUNT; i++) {
    const cIdx = walkableCorridors.length ? i % walkableCorridors.length : 0;
    const c = walkableCorridors[cIdx];
    if (!c) continue;
    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz) || 1;
    const side: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const edgeOffset = c.halfW + 1.9 + infillRng(i * 19 + 3) * 1.15;
    const t = 0.12 + infillRng(i * 19 + 1) * 0.76;
    const px = c.ax + dx * t + (-dz / len) * side * edgeOffset;
    const pz = c.az + dz * t + (dx / len) * side * edgeOffset;
    // Strictly reject any pedestrian spawn inside ANY road lane or intersection box!
    if (!isSafeSidewalkPoint(px, pz, groundCorridors, params.intersections, 0.7)) continue;

    pedColor.set(jacketPalette[pedSeeds.length % jacketPalette.length]);
    pedTorso.setColorAt(pedSeeds.length, pedColor);
    pedSeeds.push({
      cIdx,
      t,
      dir: (i % 3 === 0 ? -1 : 1) as 1 | -1,
      side,
      edgeOffset,
      speedMps: 1.2 + infillRng(i * 19 + 5) * 0.85,
      phase: infillRng(i * 19 + 7) * Math.PI * 2,
    });
  }
  pedTorso.count = pedSeeds.length;
  pedLegs.count = pedSeeds.length;
  pedHead.count = pedSeeds.length;
  if (pedTorso.instanceColor) pedTorso.instanceColor.needsUpdate = true;
  group.add(pedTorso, pedLegs, pedHead);

  // Reusable math scratchpad (zero GC per frame)
  const dummy = new THREE.Object3D();

  const crowdRig: CrowdTrafficRig = {
    update(elapsed: number, dt: number) {
      const stepDt = Math.min(0.05, dt);

      // Update live 4-phase traffic signal housings & pedestrian signals
      for (const s of signalRigs) {
        const st = getDirectionSignal(s.nodeIdx, elapsed, s.axis);
        s.red.color.set(st.through === 'red' ? '#ff2a2a' : '#331010');
        s.yellow.color.set(st.through === 'yellow' ? '#fbbf24' : '#332508');
        s.green.color.set(st.through === 'green' ? '#22c55e' : '#082c16');
        s.leftArrow.color.set(
          st.left === 'green' ? '#4ade80' : st.left === 'yellow' ? '#facc15' : '#2c1010'
        );
        const flashOn = st.pedFlash && Math.floor(elapsed * 3.2) % 2 === 0;
        s.pedWalk.color.set(st.pedWalk ? '#f8fafc' : '#18202c');
        s.pedStop.color.set(!st.pedWalk && (!st.pedFlash || flashOn) ? signalHex('red') : '#2b1010');
      }

      // Update instanced sidewalk pedestrians (stop cleanly at red crosswalk signals & stay off cross-streets!)
      for (let i = 0; i < pedSeeds.length; i++) {
        const p = pedSeeds[i];
        const c = walkableCorridors[p.cIdx];
        if (!c) continue;
        const dx = c.bx - c.ax;
        const dz = c.bz - c.az;
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len;
        const nz = dx / len;
        const axis = Math.abs(dz) >= Math.abs(dx) ? 'NS' : 'EW';

        let walking = true;
        if (p.t > 0.88 && p.dir > 0 && c.endIntersection !== undefined) {
          const st = getDirectionSignal(c.endIntersection, elapsed, axis);
          if (!st.isStopSign && !st.pedWalk) walking = false;
        } else if (p.t < 0.12 && p.dir < 0 && c.startIntersection !== undefined) {
          const st = getDirectionSignal(c.startIntersection, elapsed, axis);
          if (!st.isStopSign && !st.pedWalk) walking = false;
        }

        if (walking) {
          const nextT = p.t + ((p.speedMps * stepDt) / len) * p.dir;
          const nextX = c.ax + dx * nextT + nx * p.side * p.edgeOffset;
          const nextZ = c.az + dz * nextT + nz * p.side * p.edgeOffset;
          if (nextT >= 0.94 || nextT <= 0.06 || !isSafeSidewalkPoint(nextX, nextZ, groundCorridors, params.intersections, 0.55)) {
            p.dir = p.dir > 0 ? -1 : 1;
          } else {
            p.t = nextT;
          }
        }

        const x = c.ax + dx * p.t + nx * p.side * p.edgeOffset;
        const z = c.az + dz * p.t + nz * p.side * p.edgeOffset;
        const yaw = Math.atan2(dx * p.dir, dz * p.dir);
        const bob = walking ? Math.abs(Math.sin(elapsed * 6.0 + p.phase)) * 0.07 : 0;

        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);

        dummy.position.set(x, 0.84 + bob * 0.3, z);
        dummy.updateMatrix();
        pedLegs.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, 1.58 + bob, z);
        dummy.updateMatrix();
        pedTorso.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, 2.24 + bob, z);
        dummy.updateMatrix();
        pedHead.setMatrixAt(i, dummy.matrix);
      }
      pedLegs.instanceMatrix.needsUpdate = true;
      pedTorso.instanceMatrix.needsUpdate = true;
      pedHead.instanceMatrix.needsUpdate = true;
    },
  };

  return {
    group,
    facadeMats,
    crowdRig,
    heroParkingSpots,
    parkingLots,
    dispose() {
      parkedCarsRig.dispose();
    },
  };
}
