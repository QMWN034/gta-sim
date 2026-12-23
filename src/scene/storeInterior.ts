import * as THREE from 'three';
import type { TorontoStorefront } from '@/sim/storefronts';
import { buildArticulatedHuman } from '@/scene/characterMesh';

export const INTERIOR_ORIGIN_Y = -180;

export interface StoreInteriorRig {
  group: THREE.Group;
  applyTheme: (store: TorontoStorefront) => void;
  dispose: () => void;
  /** Bounds in local XZ so the walking player stays inside the walls */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Local XZ of the glowing EXIT door */
  exitDoor: { x: number; z: number };
}

function makeMenuBoardTexture(store: TorontoStorefront): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#111622';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = store.accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 240);

  ctx.fillStyle = store.color;
  ctx.fillRect(16, 16, 480, 62);

  ctx.fillStyle = store.accent;
  ctx.font = 'bold 34px "Chakra Petch", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(store.shortLabel, 256, 48);

  ctx.textAlign = 'left';
  store.items.slice(0, 3).forEach((item, idx) => {
    const y = 112 + idx * 44;
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(item.name, 34, y);
    ctx.fillStyle = '#fbbf24';
    ctx.textAlign = 'right';
    ctx.fillText(`$${item.price}`, 478, y);
    ctx.textAlign = 'left';
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloorTileTexture(accentTint: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d6d3cd';
  ctx.fillRect(0, 0, 256, 256);
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      ctx.fillStyle = (gx + gy) % 2 === 0 ? '#e5e2dc' : '#cfc9bf';
      ctx.fillRect(gx * 64 + 2, gy * 64 + 2, 60, 60);
    }
  }
  ctx.fillStyle = accentTint;
  ctx.globalAlpha = 0.08;
  ctx.fillRect(0, 0, 256, 256);
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Single-WebGL-context enterable 3D storefront room tucked cleanly beneath the city (y = -180).
 * Dynamically re-themes brand colors, menu board, shelves vs. cafe seating, and cashier uniform
 * whenever the player walks inside any Toronto storefront!
 */
export function buildStoreInterior(): StoreInteriorRig {
  const group = new THREE.Group();
  group.position.set(0, INTERIOR_ORIGIN_Y, 0);
  group.visible = false;

  const roomW = 16;
  const roomD = 13;
  const roomH = 4.9;

  // Materials updated dynamically per store
  const floorMat = new THREE.MeshStandardMaterial({ color: '#e2e0da', roughness: 0.55, metalness: 0.08 });
  const wallMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.85 });
  const accentWallMat = new THREE.MeshStandardMaterial({ color: '#c8102e', roughness: 0.7 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: '#1e2430', roughness: 0.92 });
  const counterBaseMat = new THREE.MeshStandardMaterial({ color: '#27272a', roughness: 0.65 });
  const counterTopMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.28, metalness: 0.15 });
  const shelfMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6, metalness: 0.35 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#784c2a', roughness: 0.75 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#e0f2fe',
    transparent: true,
    opacity: 0.34,
    metalness: 0.45,
    roughness: 0.12,
  });

  // Shell: floor, ceiling, 4 walls
  const floor = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.3, roomD), floorMat);
  floor.position.set(0, -0.15, 0);
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.3, roomD), ceilingMat);
  ceiling.position.set(0, roomH + 0.15, 0);

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(roomW, roomH, 0.3), accentWallMat);
  backWall.position.set(0, roomH * 0.5, -roomD * 0.5);
  const frontWall = new THREE.Mesh(new THREE.BoxGeometry(roomW, roomH, 0.3), wallMat);
  frontWall.position.set(0, roomH * 0.5, roomD * 0.5);
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, roomH, roomD), wallMat);
  leftWall.position.set(-roomW * 0.5, roomH * 0.5, 0);
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, roomH, roomD), wallMat);
  rightWall.position.set(roomW * 0.5, roomH * 0.5, 0);
  group.add(floor, ceiling, backWall, frontWall, leftWall, rightWall);

  // Subtle decorative storefront stripe along the upper perimeter walls
  const trimFront = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.45, 0.36), accentWallMat);
  trimFront.position.set(0, roomH - 0.55, roomD * 0.5 - 0.08);
  const trimLeft = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.45, roomD), accentWallMat);
  trimLeft.position.set(-roomW * 0.5 + 0.08, roomH - 0.55, 0);
  const trimRight = trimLeft.clone();
  trimRight.position.x = roomW * 0.5 - 0.08;
  group.add(trimFront, trimLeft, trimRight);

  // Bright warm interior ceiling lights + glowing pendant fixtures
  const ambient = new THREE.AmbientLight('#fff5e6', 0.95);
  const pLight1 = new THREE.PointLight('#fff1d6', 28, 22, 1.5);
  pLight1.position.set(-3.2, 4.1, -1.8);
  const pLight2 = new THREE.PointLight('#fff1d6', 28, 22, 1.5);
  pLight2.position.set(3.2, 4.1, -1.8);
  const pLight3 = new THREE.PointLight('#e0f2fe', 16, 18, 1.5);
  pLight3.position.set(0, 3.8, 3.6);
  group.add(ambient, pLight1, pLight2, pLight3);

  const shadeMat = new THREE.MeshBasicMaterial({ color: '#fef3c7' });
  for (const lx of [-3.2, 0, 3.2]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.85, 6), counterBaseMat);
    cord.position.set(lx, roomH - 0.45, -1.8);
    const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.52, 0.28, 12), shadeMat);
    bulb.position.set(lx, roomH - 0.92, -1.8);
    group.add(cord, bulb);
  }

  // Service counter, register & glass pastry/display case
  const counterBase = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.05, 1.45), counterBaseMat);
  counterBase.position.set(0, 0.52, -3.2);
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(7.45, 0.14, 1.65), counterTopMat);
  counterTop.position.set(0, 1.1, -3.2);
  const displayCase = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.72, 0.95), glassMat);
  displayCase.position.set(-2.1, 1.5, -3.15);
  const register = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.44, 0.45), counterBaseMat);
  register.position.set(1.6, 1.38, -3.1);
  group.add(counterBase, counterTop, displayCase, register);

  // Overhead menu board on back wall (dynamically painted per storefront)
  const menuMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const menuBoard = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.75), menuMat);
  menuBoard.position.set(0, 3.15, -roomD * 0.5 + 0.18);
  group.add(menuBoard);

  // Cashier NPC standing right behind the counter
  const cashier = buildArticulatedHuman({
    jacketColor: '#c8102e',
    pantsColor: '#18181b',
    hatColor: '#111827',
  });
  cashier.root.position.set(0.35, 0, -4.5);
  cashier.root.rotation.y = 0;
  group.add(cashier.root);

  // Dining booth / cafe group (shown for food & transit venues)
  const cafeGroup = new THREE.Group();
  for (const [tx, tz] of [
    [-4.8, 1.6],
    [-4.8, -0.4],
    [4.8, 1.6],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.76, 8), counterBaseMat);
    leg.position.set(tx, 0.38, tz);
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.1, 1.05), woodMat);
    top.position.set(tx, 0.8, tz);
    const stoolA = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.46, 0.55), accentWallMat);
    stoolA.position.set(tx - 1.1, 0.23, tz);
    const stoolB = stoolA.clone();
    stoolB.position.x = tx + 1.1;
    cafeGroup.add(leg, top, stoolA, stoolB);
  }
  group.add(cafeGroup);

  // Retail shelving aisles (shown for retail, auto, entertainment venues)
  const retailGroup = new THREE.Group();
  const boxColors = ['#3b82f6', '#f59e0b', '#10b981', '#ef4444', '#e2e8f0'];
  for (const sx of [-5.2, 5.2]) {
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.25, 2.25, 5.4), shelfMat);
    rack.position.set(sx, 1.12, 0.6);
    retailGroup.add(rack);
    for (let r = 0; r < 3; r++) {
      for (let k = -2; k <= 2; k++) {
        const pkg = new THREE.Mesh(
          new THREE.BoxGeometry(0.85, 0.42, 0.72),
          new THREE.MeshStandardMaterial({
            color: boxColors[(r * 3 + k + 6) % boxColors.length],
            roughness: 0.65,
          })
        );
        pkg.position.set(sx + (sx < 0 ? 0.38 : -0.38), 0.55 + r * 0.68, 0.6 + k * 0.96);
        retailGroup.add(pkg);
      }
    }
  }
  group.add(retailGroup);

  // Potted plants near corners for warmth
  const potMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.8 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#2e7d4f', roughness: 0.75 });
  for (const [px, pz] of [
    [-6.6, -5.0],
    [6.6, -5.0],
    [6.4, 4.8],
  ]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.28, 0.55, 8), potMat);
    pot.position.set(px, 0.28, pz);
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), leafMat);
    bush.position.set(px, 0.95, pz);
    group.add(pot, bush);
  }

  // Glowing green EXIT door on the front wall (z = +roomD/2)
  const exitCanvas = document.createElement('canvas');
  exitCanvas.width = 256;
  exitCanvas.height = 96;
  const ectx = exitCanvas.getContext('2d')!;
  ectx.fillStyle = '#065f46';
  ectx.fillRect(0, 0, 256, 96);
  ectx.strokeStyle = '#6ee7b7';
  ectx.lineWidth = 6;
  ectx.strokeRect(4, 4, 248, 88);
  ectx.fillStyle = '#ecfdf5';
  ectx.font = 'bold 52px "Chakra Petch", system-ui, sans-serif';
  ectx.textAlign = 'center';
  ectx.textBaseline = 'middle';
  ectx.fillText('EXIT', 128, 50);
  const exitTex = new THREE.CanvasTexture(exitCanvas);
  exitTex.colorSpace = THREE.SRGBColorSpace;

  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.75, 0.2), counterBaseMat);
  doorFrame.position.set(0, 1.38, roomD * 0.5 - 0.16);
  const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.45, 0.24), glassMat);
  doorGlass.position.set(0, 1.32, roomD * 0.5 - 0.16);
  const exitSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45, 0.52),
    new THREE.MeshBasicMaterial({ map: exitTex, side: THREE.DoubleSide })
  );
  exitSign.position.set(0, 3.15, roomD * 0.5 - 0.19);
  exitSign.rotation.y = Math.PI;
  const exitRing = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1.25, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#34d399', side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
  );
  exitRing.position.set(0, 0.03, roomD * 0.5 - 1.35);
  group.add(doorFrame, doorGlass, exitSign, exitRing);

  let currentMenuTex: THREE.CanvasTexture | null = null;
  let currentFloorTex: THREE.CanvasTexture | null = null;

  const applyTheme = (store: TorontoStorefront) => {
    accentWallMat.color.set(store.color);
    const isCafe = store.category === 'food' || store.category === 'transit';
    cafeGroup.visible = isCafe;
    retailGroup.visible = !isCafe;

    if (currentMenuTex) currentMenuTex.dispose();
    currentMenuTex = makeMenuBoardTexture(store);
    menuMat.map = currentMenuTex;
    menuMat.needsUpdate = true;

    if (currentFloorTex) currentFloorTex.dispose();
    currentFloorTex = makeFloorTileTexture(store.color);
    floorMat.map = currentFloorTex;
    floorMat.needsUpdate = true;
  };

  return {
    group,
    applyTheme,
    bounds: {
      minX: -roomW * 0.5 + 1.0,
      maxX: roomW * 0.5 - 1.0,
      minZ: -2.0, // Keep player in front of the service counter
      maxZ: roomD * 0.5 - 0.9,
    },
    exitDoor: { x: 0, z: roomD * 0.5 - 1.35 },
    dispose() {
      currentMenuTex?.dispose();
      currentFloorTex?.dispose();
      exitTex.dispose();
    },
  };
}
