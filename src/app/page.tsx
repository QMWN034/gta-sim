'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { clampToCorridors, loadBakedMap, type BakedBuilding, type RoadCorridor } from '@/sim/mapLoader';
import { sanitizeRoadNetwork } from '@/sim/roadNetwork';
import { buildCityMeshes } from '@/scene/cityBuilder';
import { buildTorontoDistrict } from '@/scene/torontoDistrict';
import { loadAssetPack, type LoadedAssetPack } from '@/scene/realAssets';
import { buildDetailedVehicle, type VehicleRig } from '@/scene/vehiclesMesh';
import { buildArticulatedHuman, type ArticulatedHuman } from '@/scene/characterMesh';
import { PLAYER_VEHICLES, type VehicleId } from '@/sim/vehicles';
import { SimControlsHud, type TimeOfDay } from '@/components/SimControlsHud';
import {
  createTorontoNpcProfile,
  speakTorontoLine,
  type DialogueOption,
  type TorontoNpcProfile,
} from '@/sim/torontoSocial';

const CAMERA_MODES = ['CHASE', 'HOOD', 'ORBIT'] as const;

interface PedActor {
  id: number;
  human: ArticulatedHuman;
  x: number;
  z: number;
  y: number;
  yaw: number;
  walkSpeed: number;
  profile: TorontoNpcProfile;
  hostile: boolean;
  cooldown: number;
}

interface TrafficActor {
  rig: VehicleRig;
  corridor: RoadCorridor;
  t: number;
  speed: number;
  isTtc: boolean;
  routeLabel: string;
}

function filterBuildingsClearOfHighways(buildings: BakedBuilding[], corridors: RoadCorridor[]) {
  const hw = corridors.filter((c) => c.isElevated || c.isRamp);
  return buildings.filter((b) => {
    const fp = b.footprint;
    if (!fp || fp.length < 3) return false;
    let cx = 0;
    let cz = 0;
    for (const [x, z] of fp) {
      cx += x;
      cz += z;
    }
    cx /= fp.length;
    cz /= fp.length;

    const samples: [number, number][] = [[cx, cz], ...fp];
    for (const [sx, sz] of samples) {
      for (let i = 0; i < hw.length; i++) {
        const seg = hw[i];
        const vx = seg.bx - seg.ax;
        const vz = seg.bz - seg.az;
        const lenSq = vx * vx + vz * vz || 1e-6;
        const u = Math.max(0, Math.min(1, ((sx - seg.ax) * vx + (sz - seg.az) * vz) / lenSq));
        const d = Math.hypot(sx - (seg.ax + vx * u), sz - (seg.az + vz * u));
        if (d < seg.halfW + 6.5) return false;
      }
    }
    return true;
  });
}

export default function Home() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [vehicleId, setVehicleId] = useState<VehicleId>('coupe');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('sunset');
  const [camIdx, setCamIdx] = useState(0);
  const [showMinimap, setShowMinimap] = useState(true);

  const [mode, setMode] = useState<'driving' | 'foot' | 'ttc'>('driving');
  const [life, setLife] = useState(100);
  const [respect, setRespect] = useState(50);
  const [activeNpc, setActiveNpc] = useState<TorontoNpcProfile | null>(null);
  const [npcReply, setNpcReply] = useState<string | null>(null);
  const [toast, setToast] = useState('WASD drive • F hop out / board TTC • E talk • Space punch');

  const [hud, setHud] = useState({
    speedKmh: 0,
    speedLimit: 50,
    streetName: 'Bremner Boulevard',
    elevationM: 0.6,
    gear: 'P',
  });

  const vehicleRef = useRef<VehicleId>(vehicleId);
  const timeRef = useRef<TimeOfDay>(timeOfDay);
  const camIdxRef = useRef<number>(camIdx);
  const modeRef = useRef<'driving' | 'foot' | 'ttc'>(mode);
  const activeNpcRef = useRef<TorontoNpcProfile | null>(activeNpc);
  const actionQueueRef = useRef<Array<'punch' | 'choose1' | 'choose2' | 'choose3' | 'toggleFoot' | 'talk'>>([]);

  vehicleRef.current = vehicleId;
  timeRef.current = timeOfDay;
  camIdxRef.current = camIdx;
  modeRef.current = mode;
  activeNpcRef.current = activeNpc;

  const applyChoice = (opt: DialogueOption) => {
    setLife((prev) => Math.max(0, Math.min(100, prev + opt.lifeDelta)));
    setRespect((prev) => Math.max(0, Math.min(100, prev + opt.respectDelta)));
    setNpcReply(opt.reply);
    speakTorontoLine(opt.reply);
    setToast(
      opt.startsFight
        ? `Brawl started! Life ${opt.lifeDelta} • Respect ${opt.respectDelta}`
        : `Good vibes: Life ${opt.lifeDelta >= 0 ? '+' : ''}${opt.lifeDelta} • Respect ${opt.respectDelta >= 0 ? '+' : ''}${opt.respectDelta}`
    );
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#3b2f4a');
    scene.fog = new THREE.FogExp2('#3b2f4a', 0.00105);

    const camera = new THREE.PerspectiveCamera(
      60,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.2,
      2600
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    container.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight('#e2e8f0', '#334155', 1.15);
    const sun = new THREE.DirectionalLight('#ffedd5', 2.0);
    sun.position.set(180, 240, 120);
    scene.add(hemi, sun);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#1f3329', roughness: 0.94 })
    );
    ground.position.y = -0.15;
    scene.add(ground);

    const district = buildTorontoDistrict();
    scene.add(district.group);

    const carAnchor = new THREE.Group();
    carAnchor.position.set(0, 0.72, 0);
    scene.add(carAnchor);

    let currentVehicleId: VehicleId = vehicleRef.current;
    let carRig = buildDetailedVehicle(PLAYER_VEHICLES[currentVehicleId]);
    carAnchor.add(carRig.root);

    const playerHuman = buildArticulatedHuman({
      jacketColor: '#1d4ed8',
      pantsColor: '#18181b',
      hatColor: '#0f172a',
      isPlayer: true,
    });
    playerHuman.root.visible = false;
    scene.add(playerHuman.root);

    let corridors: RoadCorridor[] = [];
    let facadeMats: THREE.MeshStandardMaterial[] = [];
    let assetPack: LoadedAssetPack | null = null;
    const peds: PedActor[] = [];
    const traffic: TrafficActor[] = [];
    let boardedTtc: TrafficActor | null = null;

    loadBakedMap('/maps/downtown-core.json')
      .then((data) => {
        if (disposed) return;
        const clean = sanitizeRoadNetwork(data.roads);
        corridors = clean.corridors;
        const safeBuildings = filterBuildingsClearOfHighways(data.buildings ?? [], clean.corridors);

        const city = buildCityMeshes({
          roads: clean.roads,
          corridors: clean.corridors,
          walls: clean.walls,
          turnFillets: clean.turnFillets,
          intersections: clean.intersections,
          boundaryLocks: clean.boundaryLocks,
          buildings: safeBuildings,
        });
        facadeMats = city.facadeMats;
        scene.add(city.group);

        // Spawn 75 animated Torontomans near downtown streets
        const jackets = ['#dc2626', '#059669', '#d97706', '#7c3aed', '#0284c7', '#18181b', '#e11d48'];
        const hats = ['#111827', '#dc2626', '#1d4ed8', null, null];
        const groundCorridors = clean.corridors.filter((c) => !c.isElevated && !c.isRamp);

        for (let i = 0; i < groundCorridors.length && peds.length < 75; i += 2) {
          const c = groundCorridors[i];
          const px = (c.ax + c.bx) * 0.5 + (peds.length % 2 === 0 ? 5.2 : -5.2);
          const pz = (c.az + c.bz) * 0.5;
          const human = buildArticulatedHuman({
            jacketColor: jackets[peds.length % jackets.length],
            pantsColor: peds.length % 3 === 0 ? '#334155' : '#18181b',
            hatColor: hats[peds.length % hats.length],
          });
          human.root.position.set(px, 0.58, pz);
          scene.add(human.root);
          peds.push({
            id: peds.length + 1,
            human,
            x: px,
            z: pz,
            y: 0.58,
            yaw: Math.random() * Math.PI * 2,
            walkSpeed: peds.length % 3 === 0 ? 0 : 1.35,
            profile: createTorontoNpcProfile(peds.length + 1, c.name || 'Downtown Toronto'),
            hostile: false,
            cooldown: 0,
          });
        }

        // Spawn 130 NPC cars + 14 rideable TTC Streetcars across ground & Gardiner corridors
        const npcSpecs = [PLAYER_VEHICLES.sedan, PLAYER_VEHICLES.suv, PLAYER_VEHICLES.coupe];
        const npcColors = ['#e2e8f0', '#334155', '#0f172a', '#2563eb', '#dc2626', '#ca8a04', '#475569'];
        const driveCorridors = clean.corridors.filter((c) => !c.isRamp && Math.hypot(c.bx - c.ax, c.bz - c.az) > 12);

        for (let i = 0; i < driveCorridors.length && traffic.length < 144; i++) {
          const c = driveCorridors[i];
          const isTtc = !c.isElevated && traffic.length % 10 === 0;
          const baseSpec = npcSpecs[traffic.length % npcSpecs.length];
          const rig = buildDetailedVehicle(baseSpec, isTtc, npcColors[traffic.length % npcColors.length]);
          scene.add(rig.root);
          traffic.push({
            rig,
            corridor: c,
            t: (i * 0.37) % 1,
            speed: isTtc ? 11.5 : c.isElevated ? 25 : 14.5,
            isTtc,
            routeLabel: isTtc ? (traffic.length % 20 === 0 ? '504 King Streetcar' : '510 Spadina Streetcar') : 'Traffic',
          });
        }

        loadAssetPack('/models/manifest.json')
          .then((pack) => {
            if (disposed) {
              pack.dispose();
              return;
            }
            assetPack = pack;
            scene.add(pack.group);
          })
          .catch(() => {});
      })
      .catch(() => {});

    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keys.add(k);
      if (k === 'c') setCamIdx((prev) => (prev + 1) % CAMERA_MODES.length);
      if (k === 'm') setShowMinimap((prev) => !prev);
      if (k === 'f') actionQueueRef.current.push('toggleFoot');
      if (k === 'e') actionQueueRef.current.push('talk');
      if (k === ' ') {
        e.preventDefault();
        actionQueueRef.current.push('punch');
      }
      if (k === '1') actionQueueRef.current.push('choose1');
      if (k === '2') actionQueueRef.current.push('choose2');
      if (k === '3') actionQueueRef.current.push('choose3');
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    let carX = 0;
    let carZ = 0;
    let carY = 0.72;
    let carYaw = 0;
    let carPitch = 0;
    let speed = 0;
    let steerAngle = 0;

    let footX = 0;
    let footZ = 0;
    let footY = 0.58;
    let footYaw = 0;

    let punchTimer = 0;
    let hudTimer = 0;
    let lastTime = performance.now();
    let rafId = 0;

    const findNearestPed = (x: number, z: number, maxDist: number) => {
      let best: PedActor | null = null;
      let bestD = maxDist;
      for (const p of peds) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      return best;
    };

    const findNearestTtc = (x: number, z: number, maxDist: number) => {
      let best: TrafficActor | null = null;
      let bestD = maxDist;
      for (const tr of traffic) {
        if (!tr.isTtc) continue;
        const d = Math.hypot(tr.rig.root.position.x - x, tr.rig.root.position.z - z);
        if (d < bestD) {
          bestD = d;
          best = tr;
        }
      }
      return best;
    };

    const tick = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (vehicleRef.current !== currentVehicleId) {
        currentVehicleId = vehicleRef.current;
        carAnchor.remove(carRig.root);
        carRig = buildDetailedVehicle(PLAYER_VEHICLES[currentVehicleId]);
        carAnchor.add(carRig.root);
      }

      const tod = timeRef.current as string;
      const skyHex = tod === 'night' ? '#0b1020' : tod === 'sunset' ? '#7c4d6b' : '#4a6fa5';
      scene.background = new THREE.Color(skyHex);
      if (scene.fog instanceof THREE.FogExp2) scene.fog.color.set(skyHex);
      sun.intensity = tod === 'night' ? 0.35 : tod === 'sunset' ? 1.5 : 2.2;
      hemi.intensity = tod === 'night' ? 0.45 : 1.15;
      for (const m of facadeMats) {
        m.emissiveIntensity = tod === 'night' ? 0.75 : tod === 'sunset' ? 0.35 : 0.08;
      }
      district.update(timeRef.current, now * 0.001);

      // Update moving traffic & rideable TTC streetcars
      for (const tr of traffic) {
        const segLen = Math.hypot(tr.corridor.bx - tr.corridor.ax, tr.corridor.bz - tr.corridor.az) || 1;
        tr.t += (tr.speed * dt) / segLen;
        if (tr.t > 1) tr.t -= 1;
        const tx = tr.corridor.ax + (tr.corridor.bx - tr.corridor.ax) * tr.t;
        const tz = tr.corridor.az + (tr.corridor.bz - tr.corridor.az) * tr.t;
        const ty = tr.corridor.yStart + (tr.corridor.yEnd - tr.corridor.yStart) * tr.t + 0.05;
        const yaw = Math.atan2(tr.corridor.bx - tr.corridor.ax, tr.corridor.bz - tr.corridor.az);
        tr.rig.root.position.set(tx, ty, tz);
        tr.rig.root.rotation.y = yaw;
        tr.rig.spinWheels(tr.speed * dt);
      }

      // Process queued actions
      while (actionQueueRef.current.length > 0) {
        const act = actionQueueRef.current.shift()!;
        if (act === 'toggleFoot') {
          if (modeRef.current === 'ttc') {
            if (boardedTtc) {
              footX = boardedTtc.rig.root.position.x + 2.8;
              footZ = boardedTtc.rig.root.position.z;
              footY = boardedTtc.rig.root.position.y;
            }
            boardedTtc = null;
            playerHuman.root.visible = true;
            setMode('foot');
            modeRef.current = 'foot';
            setToast('Hopped off the TTC streetcar');
          } else if (modeRef.current === 'driving') {
            footX = carX + Math.cos(carYaw) * 2.8;
            footZ = carZ - Math.sin(carYaw) * 2.8;
            footY = carY - 0.14;
            footYaw = carYaw;
            playerHuman.root.visible = true;
            setMode('foot');
            modeRef.current = 'foot';
            setToast('On foot — E to talk to Torontomans • F near TTC to ride');
          } else {
            const nearTtc = findNearestTtc(footX, footZ, 12);
            if (nearTtc) {
              boardedTtc = nearTtc;
              playerHuman.root.visible = false;
              setActiveNpc(null);
              setMode('ttc');
              modeRef.current = 'ttc';
              setToast(`Riding ${nearTtc.routeLabel} (Presto tapped • Press F to exit)`);
            } else if (Math.hypot(footX - carX, footZ - carZ) < 10) {
              playerHuman.root.visible = false;
              setActiveNpc(null);
              setNpcReply(null);
              setMode('driving');
              modeRef.current = 'driving';
              setToast('Back in the whip');
            } else {
              setToast('Walk closer to your car or a red TTC streetcar to board');
            }
          }
        } else if (act === 'talk') {
          const px = modeRef.current === 'foot' ? footX : modeRef.current === 'ttc' && boardedTtc ? boardedTtc.rig.root.position.x : carX;
          const pz = modeRef.current === 'foot' ? footZ : modeRef.current === 'ttc' && boardedTtc ? boardedTtc.rig.root.position.z : carZ;
          const near = findNearestPed(px, pz, 11);
          if (near) {
            setActiveNpc(near.profile);
            setNpcReply(null);
            speakTorontoLine(near.profile.greeting);
          } else {
            setToast('No Torontoman nearby — press F to walk over');
          }
        } else if (act === 'punch') {
          punchTimer = 0.3;
          const near = findNearestPed(footX, footZ, 4.5);
          if (modeRef.current === 'foot' && near) {
            near.hostile = true;
            near.cooldown = 1.3;
            setActiveNpc(near.profile);
            setNpcReply('Yo! Watch the hands, fam!');
            setRespect((r) => Math.max(0, r - 8));
            setToast('You threw hands! Respect -8');
          }
        } else if (act === 'choose1' || act === 'choose2' || act === 'choose3') {
          const npc = activeNpcRef.current;
          if (npc) {
            const idx = act === 'choose1' ? 0 : act === 'choose2' ? 1 : 2;
            const opt = npc.options[idx];
            if (opt) {
              applyChoice(opt);
              if (opt.startsFight) {
                const target = peds.find((p) => p.id === npc.id);
                if (target) target.hostile = true;
              }
            }
          }
        }
      }

      let streetName = 'Bremner Boulevard';
      let speedLimit = 50;

      if (modeRef.current === 'ttc' && boardedTtc) {
        footX = boardedTtc.rig.root.position.x;
        footZ = boardedTtc.rig.root.position.z;
        footY = boardedTtc.rig.root.position.y + 1.2;
        footYaw = boardedTtc.rig.root.rotation.y;
        streetName = boardedTtc.routeLabel;
        speedLimit = 50;
      } else if (modeRef.current === 'driving') {
        const accel = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 0.75 : 0);
        const steer = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0);
        steerAngle += (steer * 0.42 - steerAngle) * Math.min(1, dt * 10);

        // Real slope gravity along ramp pitch (-g * sin(pitch))
        const slopeAccel = -9.81 * Math.sin(carPitch) * 1.45;
        speed += (accel * 34 + slopeAccel) * dt;
        speed *= Math.pow(0.45, dt);

        if (Math.abs(speed) > 0.35) {
          carYaw += steer * 2.15 * dt * Math.sign(speed);
        }

        const stepDist = speed * dt;
        let nextX = carX + Math.sin(carYaw) * stepDist;
        let nextZ = carZ + Math.cos(carYaw) * stepDist;

        if (corridors.length > 0) {
          const snapped = clampToCorridors(nextX, nextZ, carY, corridors);
          if (snapped) {
            nextX = snapped.x;
            nextZ = snapped.z;
            const targetY = snapped.y + 0.06;
            const dy = targetY - carY;
            carY += dy * Math.min(1, dt * 16);

            // Compute signed road slope along vehicle heading for gravity & pitch tilt
            const segDx = snapped.seg.bx - snapped.seg.ax;
            const segDz = snapped.seg.bz - snapped.seg.az;
            const segLen = Math.hypot(segDx, segDz) || 1;
            const segSlope = (snapped.seg.yEnd - snapped.seg.yStart) / segLen;
            const align = (segDx / segLen) * Math.sin(carYaw) + (segDz / segLen) * Math.cos(carYaw);
            const targetPitch = -Math.atan(segSlope * align);
            carPitch += (targetPitch - carPitch) * Math.min(1, dt * 10);

            if (snapped.clamped) speed *= 0.55;
            streetName = snapped.seg.isElevated
              ? 'Gardiner Expressway'
              : snapped.seg.isRamp
                ? 'Gardiner Ramp'
                : snapped.seg.name || 'Downtown Toronto';
            speedLimit = snapped.seg.isElevated ? 100 : snapped.seg.isRamp ? 60 : 50;
          }
        }

        carX = nextX;
        carZ = nextZ;
        carAnchor.position.set(carX, carY, carZ);
        carAnchor.rotation.set(carPitch, carYaw, 0, 'YXZ');
        carRig.setSteer(steerAngle);
        carRig.spinWheels(stepDist);
      } else {
        const moveF = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
        const turn = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0);
        footYaw += turn * 2.8 * dt;
        const walkVel = moveF * 6.8;
        footX += Math.sin(footYaw) * walkVel * dt;
        footZ += Math.cos(footYaw) * walkVel * dt;

        if (corridors.length > 0) {
          const snapped = clampToCorridors(footX, footZ, footY, corridors);
          if (snapped) {
            footY += (snapped.y + 0.02 - footY) * Math.min(1, dt * 14);
            streetName = snapped.seg.name || 'Downtown Toronto';
          }
        }

        playerHuman.root.position.set(footX, footY, footZ);
        playerHuman.root.rotation.y = footYaw;
        if (punchTimer > 0) punchTimer -= dt;
        playerHuman.animate(dt, Math.abs(walkVel), punchTimer > 0);
      }

      // Animate Torontomans wandering & fighting
      for (const p of peds) {
        if (p.cooldown > 0) p.cooldown -= dt;
        if (p.hostile && modeRef.current === 'foot') {
          const dx = footX - p.x;
          const dz = footZ - p.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 1.5) {
            p.x += (dx / dist) * 4.5 * dt;
            p.z += (dz / dist) * 4.5 * dt;
            p.yaw = Math.atan2(dx, dz);
            p.human.root.position.set(p.x, p.y, p.z);
            p.human.root.rotation.y = p.yaw;
            p.human.animate(dt, 4.5, false);
          } else {
            p.human.animate(dt, 0, p.cooldown > 1.1);
            if (p.cooldown <= 0) {
              p.cooldown = 1.5;
              setLife((prev) => {
                const next = Math.max(0, prev - 14);
                if (next <= 0) {
                  setToast('KO’d! Respawned at St. Mike’s • Life restored');
                  footX = carX;
                  footZ = carZ;
                  p.hostile = false;
                  return 100;
                }
                return next;
              });
            }
          }
        } else if (p.walkSpeed > 0) {
          p.yaw += Math.sin(now * 0.0007 + p.id) * 0.35 * dt;
          p.x += Math.sin(p.yaw) * p.walkSpeed * dt;
          p.z += Math.cos(p.yaw) * p.walkSpeed * dt;
          p.human.root.position.set(p.x, p.y, p.z);
          p.human.root.rotation.y = p.yaw;
          p.human.animate(dt, p.walkSpeed, false);
        } else {
          p.human.animate(dt, 0, false);
        }
      }

      // Camera follow
      const targetX = modeRef.current === 'driving' ? carX : footX;
      const targetY = modeRef.current === 'driving' ? carY + 1.4 : footY + 1.55;
      const targetZ = modeRef.current === 'driving' ? carZ : footZ;
      const targetYaw = modeRef.current === 'driving' ? carYaw : footYaw;
      const camMode = CAMERA_MODES[camIdxRef.current];

      if (camMode === 'HOOD') {
        camera.position.set(targetX, targetY + 0.55, targetZ);
        camera.lookAt(targetX + Math.sin(targetYaw) * 28, targetY + 0.2, targetZ + Math.cos(targetYaw) * 28);
      } else if (camMode === 'ORBIT') {
        camera.position.lerp(new THREE.Vector3(targetX, targetY + 26, targetZ + 26), 0.08);
        camera.lookAt(targetX, targetY, targetZ);
      } else {
        const dist = modeRef.current === 'foot' ? 6.8 : modeRef.current === 'ttc' ? 18 : 12.5;
        const desired = new THREE.Vector3(
          targetX - Math.sin(targetYaw) * dist,
          targetY + (modeRef.current === 'foot' ? 2.8 : modeRef.current === 'ttc' ? 6.5 : 4.8),
          targetZ - Math.cos(targetYaw) * dist
        );
        camera.position.lerp(desired, 0.13);
        camera.lookAt(targetX + Math.sin(targetYaw) * 6, targetY + 0.5, targetZ + Math.cos(targetYaw) * 6);
      }

      renderer.render(scene, camera);

      hudTimer += dt;
      if (hudTimer >= 0.1) {
        hudTimer = 0;
        const kmh =
          modeRef.current === 'driving'
            ? Math.abs(speed) * 3.6
            : modeRef.current === 'ttc' && boardedTtc
              ? boardedTtc.speed * 3.6
              : 0;
        setHud({
          speedKmh: kmh,
          speedLimit,
          streetName,
          elevationM: targetY,
          gear:
            modeRef.current === 'ttc'
              ? 'TTC'
              : modeRef.current === 'foot'
                ? 'FT'
                : kmh < 1
                  ? 'P'
                  : `D${Math.min(6, Math.floor(kmh / 32) + 1)}`,
        });
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      assetPack?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-zinc-950 select-none">
      <div ref={mountRef} className="h-full w-full" />

      <SimControlsHud
        vehicleId={vehicleId === 'sedan' || vehicleId === 'suv' ? vehicleId : 'coupe'}
        onSelectVehicle={(v) => setVehicleId(v)}
        timeOfDay={timeOfDay}
        onSelectTime={setTimeOfDay}
        speedKmh={hud.speedKmh}
        speedLimit={hud.speedLimit}
        streetName={hud.streetName}
        elevationM={hud.elevationM}
        gear={hud.gear}
        cameraMode={CAMERA_MODES[camIdx]}
        showMinimap={showMinimap}
      />

      {/* Life & Respect bars */}
      <div className="pointer-events-none fixed bottom-4 left-4 z-20 flex flex-col gap-1.5 rounded-xl border border-white/15 bg-zinc-950/80 px-3.5 py-2.5 text-xs text-white backdrop-blur">
        <div className="flex items-center justify-between gap-4">
          <span className="font-semibold text-emerald-300">LIFE</span>
          <span>{life}/100</span>
        </div>
        <div className="h-2 w-44 overflow-hidden rounded-full bg-white/15">
          <div className="h-full bg-emerald-400 transition-all" style={{ width: `${life}%` }} />
        </div>
        <div className="mt-1 flex items-center justify-between gap-4">
          <span className="font-semibold text-amber-300">RESPECT</span>
          <span>{respect}/100</span>
        </div>
        <div className="h-2 w-44 overflow-hidden rounded-full bg-white/15">
          <div className="h-full bg-amber-400 transition-all" style={{ width: `${respect}%` }} />
        </div>
        <div className="mt-1 text-[11px] text-zinc-300">
          {mode === 'ttc' ? 'RIDING TTC' : mode === 'foot' ? 'ON FOOT' : 'DRIVING'} • {toast}
        </div>
      </div>

      {/* Toronto NPC Dialogue Box */}
      {activeNpc && (
        <div className="fixed bottom-4 right-4 z-30 w-80 rounded-2xl border border-white/20 bg-zinc-950/90 p-4 text-sm text-white shadow-xl backdrop-blur">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-bold text-sky-300">{activeNpc.name}</div>
              <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                {activeNpc.archetype.replace('_', ' ')} • {activeNpc.spot}
              </div>
            </div>
            <button
              onClick={() => {
                setActiveNpc(null);
                setNpcReply(null);
              }}
              className="rounded px-2 py-0.5 text-xs text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              ESC
            </button>
          </div>

          <p className="mt-2.5 text-zinc-100">“{activeNpc.greeting}”</p>
          {npcReply && (
            <p className="mt-2 rounded-lg bg-white/10 px-3 py-2 text-xs text-amber-200">
              {npcReply}
            </p>
          )}

          <div className="mt-3 flex flex-col gap-1.5">
            {activeNpc.options.map((opt) => (
              <button
                key={opt.key}
                onClick={() => applyChoice(opt)}
                className="flex items-center justify-between rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-left text-xs hover:bg-white/15"
              >
                <span>
                  <strong className="mr-1.5 text-sky-300">[{opt.key}]</strong>
                  {opt.label}
                </span>
                <span className={opt.lifeDelta >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                  {opt.lifeDelta >= 0 ? `+${opt.lifeDelta}` : opt.lifeDelta} HP
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
