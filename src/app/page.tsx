'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { clampToCorridors, getIntersectionSignalState, loadBakedMap, type BakedBuilding, type RoadCorridor } from '@/sim/mapLoader';
import type { ConstructionZone, PotholeSpot, RampRibbon } from '@/sim/roadNetwork';
import { sanitizeRoadNetwork } from '@/sim/roadNetwork';
import { buildCityMeshes } from '@/scene/cityBuilder';
import { buildTorontoDistrict } from '@/scene/torontoDistrict';
import { loadAssetPack, type LoadedAssetPack } from '@/scene/realAssets';
import { buildDetailedVehicle, type VehicleRig } from '@/scene/vehiclesMesh';
import { buildArticulatedHuman, type ArticulatedHuman, type CombatMove } from '@/scene/characterMesh';
import { PLAYER_VEHICLES, type VehicleId } from '@/sim/vehicles';
import { SimControlsHud, type TimeOfDay } from '@/components/SimControlsHud';
import voicePack from '@/config/voicePack.json';
import {
  createTorontoNpcProfile,
  playTorontoSfx,
  playTorontoVoice,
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
  spokenRecently: number;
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
    const fp = b.footprint || b.pts;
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
        if (d < seg.halfW + 7.5) return false;
      }
    }
    return true;
  });
}

export default function Home() {
  
  const intersectionsRef = useRef<Array<{ x: number; z: number; y: number }>>([]);
  const lastRedPenaltyRef = useRef<number>(0);
const mountRef = useRef<HTMLDivElement | null>(null);
  const [vehicleId, setVehicleId] = useState<VehicleId>('coupe');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('sunset');
  const [camIdx, setCamIdx] = useState(0);
  const [showMinimap, setShowMinimap] = useState(true);

  const [mode, setMode] = useState<'driving' | 'foot' | 'ttc'>('driving');
  const [life, setLife] = useState(100);
  const [respect, setRespect] = useState(50);
  const [demerits, setDemerits] = useState(0);
  const [impoundSec, setImpoundSec] = useState(0);

  const [activeNpc, setActiveNpc] = useState<TorontoNpcProfile | null>(null);
  const [subtitle, setSubtitle] = useState<{ speaker: string; text: string } | null>(null);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(voicePack.selectedVoiceId);
  const [showVoiceDrawer, setShowVoiceDrawer] = useState(false);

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
  const impoundRef = useRef<number>(impoundSec);
  const voiceRef = useRef<string>(selectedVoiceId);
  const actionQueueRef = useRef<
    Array<'jab' | 'hook' | 'kick' | 'choose1' | 'choose2' | 'choose3' | 'toggleFoot' | 'talk'>
  >([]);

  vehicleRef.current = vehicleId;
  timeRef.current = timeOfDay;
  camIdxRef.current = camIdx;
  modeRef.current = mode;
  activeNpcRef.current = activeNpc;
  impoundRef.current = impoundSec;
  voiceRef.current = selectedVoiceId;

  const addDemerits = (delta: number, reason: string) => {
    if (delta === 0) return;
    setDemerits((prev) => {
      const next = Math.max(0, Math.min(15, prev + delta));
      if (next >= 15 && impoundRef.current <= 0) {
        setImpoundSec(60);
        impoundRef.current = 60;
        setSubtitle({
          speaker: 'Toronto Police Dispatch',
          text: '15 Demerit Points reached — vehicle impounded for 60 seconds! Walk or take the TTC.',
        });
        return 0;
      }
      if (delta > 0) {
        setSubtitle({ speaker: 'TPS Traffic Alert', text: `+${delta} Demerit Pts (${reason}) • ${next}/15` });
      }
      return next;
    });
  };

  const applyChoice = (opt: DialogueOption) => {
    setLife((prev) => Math.max(0, Math.min(100, prev + opt.lifeDelta)));
    setRespect((prev) => Math.max(0, Math.min(100, prev + opt.respectDelta)));
    if (opt.demeritDelta !== 0) addDemerits(opt.demeritDelta, 'Street Altercation');
    const speaker = activeNpcRef.current?.name ?? 'Torontoman';
    setSubtitle({ speaker, text: opt.reply });
    void playTorontoVoice(opt.reply, voiceRef.current);
  };

  // Impound countdown timer
  useEffect(() => {
    if (impoundSec <= 0) return;
    const id = window.setInterval(() => {
      setImpoundSec((prev) => {
        const next = Math.max(0, prev - 1);
        impoundRef.current = next;
        if (next === 0) {
          setSubtitle({ speaker: 'Impound Lot', text: 'Your car is released! Press F near your whip to drive.' });
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [impoundSec]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#3b2f4a');
    scene.fog = new THREE.FogExp2('#3b2f4a', 0.00095);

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
    ground.position.y = -0.2;
    scene.add(ground);

    const district = buildTorontoDistrict();
    scene.add(district.group);

    const carAnchor = new THREE.Group();
    carAnchor.position.set(0, 0.66, 0);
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
    let footVy = 0;
    let potholes: PotholeSpot[] = [];
    let constructionZones: ConstructionZone[] = [];
    let playerVy = 0;
    let potholeCooldown = 0;
    let cruiseControl = false;
    let facadeMats: THREE.MeshStandardMaterial[] = [];
    let assetPack: LoadedAssetPack | null = null;
    const peds: PedActor[] = [];
    const traffic: TrafficActor[] = [];
    let boardedTtc: TrafficActor | null = null;

    loadBakedMap('/maps/downtown-core.json')
      .then((data) => {
        if (disposed) return;
        const clean = sanitizeRoadNetwork(data.roads);
        intersectionsRef.current = clean.intersections ?? [];
        corridors = clean.corridors;
        potholes = clean.potholes ?? [];
        constructionZones = clean.constructionZones ?? [];
        const safeBuildings = filterBuildingsClearOfHighways(data.buildings ?? [], clean.corridors);

        const city = buildCityMeshes({
          roads: clean.roads,
          corridors: clean.corridors,
          walls: clean.walls,
          turnFillets: clean.turnFillets,
          intersections: clean.intersections,
          boundaryLocks: clean.boundaryLocks,
          potholes,
          constructionZones,
          piers: clean.piers,
          highwaySigns: clean.highwaySigns,
          gardinerLights: clean.gardinerLights,
          rampRibbons: clean.rampRibbons,
          buildings: safeBuildings,
        });
        facadeMats = city.facadeMats;
        scene.add(city.group);

        // Spawn 160 animated Torontomans across downtown sidewalks
        const jackets = ['#dc2626', '#059669', '#d97706', '#7c3aed', '#0284c7', '#18181b', '#e11d48', '#0f766e'];
        const hats = ['#111827', '#dc2626', '#1d4ed8', '#f59e0b', null, null];
        const groundCorridors = clean.corridors.filter((c) => !c.isElevated && !c.isRamp);

        for (let i = 0; peds.length < 160 && groundCorridors.length > 0; i++) {
          const c = groundCorridors[i % groundCorridors.length];
          const tPos = ((i * 0.29) % 0.8) + 0.1;
          const px = c.ax + (c.bx - c.ax) * tPos + (peds.length % 2 === 0 ? 5.2 : -5.2);
          const pz = c.az + (c.bz - c.az) * tPos;
          const human = buildArticulatedHuman({
            jacketColor: jackets[peds.length % jackets.length],
            pantsColor: peds.length % 3 === 0 ? '#334155' : '#18181b',
            hatColor: hats[peds.length % hats.length],
          });
          human.root.position.set(px, 0.6, pz);
          scene.add(human.root);
          peds.push({
            id: peds.length + 1,
            human,
            x: px,
            z: pz,
            y: 0.6,
            yaw: Math.random() * Math.PI * 2,
            walkSpeed: peds.length % 4 === 0 ? 0 : 1.4,
            profile: createTorontoNpcProfile(peds.length + 1, c.name || 'Downtown Toronto'),
            hostile: false,
            cooldown: 0,
            spokenRecently: 0,
          });
        }

        // Spawn 240 NPC cars + 22 rideable TTC streetcars
        const npcSpecs = [PLAYER_VEHICLES.sedan, PLAYER_VEHICLES.suv, PLAYER_VEHICLES.coupe];
        const npcColors = ['#e2e8f0', '#334155', '#0f172a', '#2563eb', '#dc2626', '#ca8a04', '#475569', '#059669'];
        const driveCorridors = clean.corridors.filter((c) => !c.isRamp && Math.hypot(c.bx - c.ax, c.bz - c.az) > 10);

        for (let i = 0; traffic.length < 262 && driveCorridors.length > 0; i++) {
          const c = driveCorridors[i % driveCorridors.length];
          const isTtc = !c.isElevated && traffic.length % 12 === 0;
          const baseSpec = npcSpecs[traffic.length % npcSpecs.length];
          const rig = buildDetailedVehicle(baseSpec, isTtc, npcColors[traffic.length % npcColors.length]);
          scene.add(rig.root);
          traffic.push({
            rig,
            corridor: c,
            t: (i * 0.41) % 1,
            speed: isTtc ? 11.5 : c.isElevated ? 26 : 15,
            isTtc,
            routeLabel: isTtc ? (traffic.length % 24 === 0 ? '504 King Streetcar' : '510 Spadina Streetcar') : 'Traffic',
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

    let comboStep = 0;
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '7') {
        setDemerits(0);
        impoundRef.current = 0;
        setImpoundSec(0);
        return;
      }
      const k = e.key.toLowerCase();
      keys.add(k);
      if (k === 'c') setCamIdx((prev) => (prev + 1) % CAMERA_MODES.length);
      if (k === 'm') setShowMinimap((prev) => !prev);
      if (k === 'v') setShowVoiceDrawer((prev) => !prev);
      if (k === 'r' && modeRef.current === 'driving') void playTorontoSfx('rev');
      if (k === 'f') actionQueueRef.current.push('toggleFoot');
      if (k === 'e') actionQueueRef.current.push('talk');
      if (k === 'k') actionQueueRef.current.push('kick');
      if (k === 'j' || k === ' ') {
        if (k === ' ') e.preventDefault();
        comboStep = (comboStep + 1) % 3;
        actionQueueRef.current.push(comboStep === 1 ? 'jab' : comboStep === 2 ? 'hook' : 'kick');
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
    let carY = 0.66;
    let carYaw = 0;
    let carPitch = 0;
    let speed = 0;
    let steerAngle = 0;

    let footX = 0;
    let footZ = 0;
    let footY = 0.6;
    let footYaw = 0;

    let activeMove: CombatMove = 'none';
    let moveTimer = 0;
    let moveDuration = 0.34;
    let speedTicketCooldown = 0;
    let ambientVoiceCooldown = 0;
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

      if (speedTicketCooldown > 0) speedTicketCooldown -= dt;
      if (ambientVoiceCooldown > 0) ambientVoiceCooldown -= dt;

      // Force player out of car if impounded
      if (impoundRef.current > 0 && modeRef.current === 'driving') {
        footX = carX + 2.6;
        footZ = carZ;
        footY = carY;
        playerHuman.root.visible = true;
        setMode('foot');
        modeRef.current = 'foot';
      }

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

      for (const tr of traffic) {
        const segLen = Math.hypot(tr.corridor.bx - tr.corridor.ax, tr.corridor.bz - tr.corridor.az) || 1;
        tr.t += (tr.speed * dt) / segLen;
        if (tr.t > 1) tr.t -= 1;
        const tx = tr.corridor.ax + (tr.corridor.bx - tr.corridor.ax) * tr.t;
        const tz = tr.corridor.az + (tr.corridor.bz - tr.corridor.az) * tr.t;
        const ty = tr.corridor.yStart + (tr.corridor.yEnd - tr.corridor.yStart) * tr.t + 0.04;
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
          } else if (modeRef.current === 'driving') {
            footX = carX + Math.cos(carYaw) * 2.8;
            footZ = carZ - Math.sin(carYaw) * 2.8;
            footY = carY;
            footYaw = carYaw;
            playerHuman.root.visible = true;
            setMode('foot');
            modeRef.current = 'foot';
          } else {
            const nearTtc = findNearestTtc(footX, footZ, 13);
            if (nearTtc) {
              boardedTtc = nearTtc;
              playerHuman.root.visible = false;
              setActiveNpc(null);
              setMode('ttc');
              modeRef.current = 'ttc';
              void playTorontoSfx('ttc_bell');
              setSubtitle({ speaker: 'TTC Automated Stop', text: `Next stop: ${nearTtc.routeLabel} • Presto accepted.` });
            } else if (Math.hypot(footX - carX, footZ - carZ) < 10) {
              if (impoundRef.current > 0) {
                setSubtitle({
                  speaker: 'Impound Boot',
                  text: `Car locked for ${impoundRef.current}s more! Ride the TTC or walk.`,
                });
              } else {
                playerHuman.root.visible = false;
                setActiveNpc(null);
                setMode('driving');
                modeRef.current = 'driving';
              }
            }
          }
        } else if (act === 'talk') {
          const px = modeRef.current === 'foot' ? footX : carX;
          const pz = modeRef.current === 'foot' ? footZ : carZ;
          const near = findNearestPed(px, pz, 12);
          if (near) {
            setActiveNpc(near.profile);
            setSubtitle({ speaker: near.profile.name, text: near.profile.greeting });
            void playTorontoVoice(near.profile.greeting, voiceRef.current);
          }
        } else if (act === 'jab' || act === 'hook' || act === 'kick') {
          activeMove = act;
          void playTorontoSfx('hit');
          moveDuration = act === 'kick' ? 0.42 : 0.3;
          moveTimer = moveDuration;
          const near = findNearestPed(footX, footZ, 4.8);
          if (modeRef.current === 'foot' && near) {
            near.hostile = true;
            near.cooldown = 1.2;
            // Knockback push
            near.x += Math.sin(footYaw) * (act === 'kick' ? 2.4 : 1.3);
            near.z += Math.cos(footYaw) * (act === 'kick' ? 2.4 : 1.3);
            near.human.root.position.set(near.x, near.y, near.z);
            setActiveNpc(near.profile);
            setSubtitle({ speaker: near.profile.name, text: 'Ayo!! Watch the hands, mandem—square up!' });
            setRespect((r) => Math.max(0, r - 6));
            addDemerits(2, 'Street Fight');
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
      } else if (modeRef.current === 'driving') {
        const accel = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 0.75 : 0);
        const steer = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0);
        steerAngle += (steer * 0.42 - steerAngle) * Math.min(1, dt * 10);

        const slopeAccel = -9.81 * Math.sin(carPitch) * 1.55;
        speed += (accel * 35 + slopeAccel) * dt;
        speed *= Math.pow(0.45, dt);

        if (Math.abs(speed) > 0.35) {
          carYaw += steer * 2.15 * dt * Math.sign(speed);
        }

        const stepDist = speed * dt;
        let nextX = carX + Math.sin(carYaw) * stepDist;
        let nextZ = carZ + Math.cos(carYaw) * stepDist;

        if (corridors.length > 0) {
          const snapped = clampToCorridors(nextX, nextZ, carY, corridors);
          if (Math.abs(speed) > 10 && intersectionsRef.current.length > 0) {
            const nowSec = performance.now() * 0.001;
            intersectionsRef.current.forEach((n, i) => {
              if (Math.hypot(nextX - n.x, nextZ - n.z) < 9.5 && nowSec - lastRedPenaltyRef.current > 4.0) {
                const st = getIntersectionSignalState(i, nowSec);
                if (!st.isStopSign && st.main === 'red') {
                  lastRedPenaltyRef.current = nowSec;
                  addDemerits(2, 'Red Light');
                }
              }
            });
          }
          if (snapped) {
const targetY = snapped.seg.isRamp || snapped.seg.isElevated ? snapped.y + 0.04 : Math.min(snapped.y + 0.02, carY > 4.5 && snapped.y < 2 ? snapped.y + 0.02 : snapped.y + 0.02);
            carY += (targetY - carY) * Math.min(1, dt * 18);

            const segDx = snapped.seg.bx - snapped.seg.ax;
            const segDz = snapped.seg.bz - snapped.seg.az;
            const segLen = Math.hypot(segDx, segDz) || 1;
            const segSlope = (snapped.seg.yEnd - snapped.seg.yStart) / segLen;
            const align = (segDx / segLen) * Math.sin(carYaw) + (segDz / segLen) * Math.cos(carYaw);
            const targetPitch = -Math.atan(segSlope * align);
            carPitch += (targetPitch - carPitch) * Math.min(1, dt * 10);

            if (snapped.clamped) {
              if (Math.abs(speed) > 9) void playTorontoSfx('crash');
              speed *= 0.65;
            }
            streetName = snapped.seg.isElevated
              ? 'Gardiner Expressway'
              : snapped.seg.isRamp
                ? 'Gardiner Ramp'
                : snapped.seg.name || 'Downtown Toronto';
            speedLimit = snapped.seg.isElevated ? 100 : snapped.seg.isRamp ? 60 : 50;
          }
        }

        const kmhNow = Math.abs(speed) * 3.6;
        if (kmhNow > speedLimit + 22 && speedTicketCooldown <= 0) {
          speedTicketCooldown = 7.5;
          addDemerits(3, `Stunt Speeding ${Math.round(kmhNow)} km/h`);
        }

        carX = nextX;
        carZ = nextZ;
        if (cruiseControl && modeRef.current === 'driving') {
          const limitSpeed = 13.8; // ~50 km/h limit-safe
          speed += (limitSpeed - speed) * Math.min(1, dt * 4);
        }
        carAnchor.position.set(carX, carY, carZ);
        carAnchor.rotation.set(carPitch, carYaw, 0, 'YXZ');
        carRig.setSteer(steerAngle);
        carRig.spinWheels(stepDist);
      } else {
        const moveF = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
        const turn = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0);
        footYaw += turn * 2.85 * dt;
        const walkVel = moveF * 7.0;
        footX += Math.sin(footYaw) * walkVel * dt;
        footZ += Math.cos(footYaw) * walkVel * dt;

        let targetGroundY = 0.6;
        if (corridors.length > 0) {
          const snapped = clampToCorridors(footX, footZ, footY, corridors);
          if (snapped && !snapped.clamped) {
            targetGroundY = snapped.y;
            streetName = snapped.seg.name || 'Downtown Toronto';
          } else {
            streetName = 'Downtown Toronto';
          }
        }
        if (footY > targetGroundY + 0.18) {
          footVy -= 26 * dt;
          footY = Math.max(targetGroundY, footY + footVy * dt);
          if (footY <= targetGroundY + 0.02) {
            footY = targetGroundY;
            footVy = 0;
          }
        } else {
          footVy = 0;
          footY += (targetGroundY - footY) * Math.min(1, dt * 16);
        }

        playerHuman.root.position.set(footX, footY, footZ);
        playerHuman.root.rotation.y = footYaw;
        if (moveTimer > 0) {
          moveTimer = Math.max(0, moveTimer - dt);
        } else {
          activeMove = 'none';
        }
        const progress = moveDuration > 0 ? 1 - moveTimer / moveDuration : 0;
        playerHuman.animate(dt, Math.abs(walkVel), activeMove, progress);
      }

      // Auto-proximity Toronto street chatter + hostile AI
      const refX = modeRef.current === 'foot' ? footX : carX;
      const refZ = modeRef.current === 'foot' ? footZ : carZ;

      for (const p of peds) {
        if (p.cooldown > 0) p.cooldown -= dt;
        if (p.spokenRecently > 0) p.spokenRecently -= dt;

        const dx = refX - p.x;
        const dz = refZ - p.z;
        const dist = Math.hypot(dx, dz);

        // Automatic ambient conversation when walking close to Torontomans
        if (
          modeRef.current === 'foot' &&
          dist < 6.5 &&
          ambientVoiceCooldown <= 0 &&
          p.spokenRecently <= 0 &&
          !activeNpcRef.current
        ) {
          ambientVoiceCooldown = 7.5;
          p.spokenRecently = 25;
          setSubtitle({ speaker: p.profile.name, text: p.profile.ambientLine });
          void playTorontoVoice(p.profile.ambientLine, voiceRef.current);
        }

        if (p.hostile && modeRef.current === 'foot') {
          if (dist > 1.5) {
            p.x += (dx / dist) * 4.5 * dt;
            p.z += (dz / dist) * 4.5 * dt;
            p.yaw = Math.atan2(dx, dz);
            p.human.root.position.set(p.x, p.y, p.z);
            p.human.root.rotation.y = p.yaw;
            p.human.animate(dt, 4.5, 'none', 0);
          } else {
            const npcSwing = p.cooldown > 1.05;
            p.human.animate(dt, 0, npcSwing ? 'hook' : 'none', npcSwing ? (1.4 - p.cooldown) / 0.35 : 0);
            if (p.cooldown <= 0) {
              p.cooldown = 1.45;
              setLife((prev) => {
                const next = Math.max(0, prev - 14);
                if (next <= 0) {
                  setSubtitle({
                    speaker: 'St. Michael’s Hospital',
                    text: 'You got knocked out downtown — discharged with full 100 HP!',
                  });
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
          p.human.animate(dt, p.walkSpeed, 'none', 0);
        } else {
          p.human.animate(dt, 0, 'none', 0);
        }
      }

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

      {/* Life, Respect & Demerit Points HUD */}
      <div className="fixed bottom-4 left-4 z-20 flex flex-col gap-1.5 rounded-xl border border-white/15 bg-zinc-950/85 px-3.5 py-2.5 text-xs text-white backdrop-blur">
        <div className="flex items-center justify-between gap-4">
          <span className="font-semibold text-emerald-300">LIFE</span>
          <span>{life}/100</span>
        </div>
        <div className="h-2 w-48 overflow-hidden rounded-full bg-white/15">
          <div className="h-full bg-emerald-400 transition-all" style={{ width: `${life}%` }} />
        </div>

        <div className="mt-0.5 flex items-center justify-between gap-4">
          <span className="font-semibold text-amber-300">RESPECT</span>
          <span>{respect}/100</span>
        </div>
        <div className="h-2 w-48 overflow-hidden rounded-full bg-white/15">
          <div className="h-full bg-amber-400 transition-all" style={{ width: `${respect}%` }} />
        </div>

        <div className="mt-0.5 flex items-center justify-between gap-4">
          <span className="font-semibold text-rose-400">DEMERITS • 200K METRO</span>
          <span>{impoundSec > 0 ? `IMPOUNDED (${impoundSec}s)` : `${demerits}/15 PTS`}</span>
        </div>
        <div className="h-2 w-48 overflow-hidden rounded-full bg-white/15">
          <div
            className="h-full bg-rose-500 transition-all"
            style={{ width: `${impoundSec > 0 ? (impoundSec / 60) * 100 : (demerits / 15) * 100}%` }}
          />
        </div>

        <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-zinc-300">
          <span>F: Foot/TTC • E: Talk • J/K: Combo • V: Voices</span>
          <button
            onClick={() => setShowVoiceDrawer((v) => !v)}
            className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300 hover:bg-white/20"
          >
            VOICE
          </button>
        </div>
      </div>

      {/* Saved Repo Voice Pack & ElevenLabs Picker */}
      {showVoiceDrawer && (
        <div className="fixed top-20 left-4 z-30 w-80 rounded-2xl border border-white/20 bg-zinc-950/95 p-4 text-xs text-white shadow-xl backdrop-blur">
          <div className="flex items-center justify-between">
            <span className="font-bold text-sky-300">TORONTO VOICE PACK (REPO SAVED)</span>
            <button onClick={() => setShowVoiceDrawer(false)} className="text-zinc-400 hover:text-white">
              ✕
            </button>
          </div>
          <p className="mt-1 text-[11px] text-zinc-400">
            Drop custom MP3s into <code className="text-zinc-200">public/voices/</code> or set{' '}
            <code className="text-zinc-200">ELEVENLABS_API_KEY</code> in <code className="text-zinc-200">.env.local</code>.
          </p>
          <div className="mt-2.5 flex flex-col gap-1.5">
            {voicePack.voices.map((v) => (
              <button
                key={v.id}
                onClick={() => {
                  setSelectedVoiceId(v.id);
                  voiceRef.current = v.id;
                  void playTorontoVoice('Nyeah eh crodie, voice pack locked in!', v.id);
                }}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left ${
                  selectedVoiceId === v.id
                    ? 'border-sky-400 bg-sky-500/20 text-white'
                    : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                }`}
              >
                <span>{v.label}</span>
                <span className="text-[10px] text-sky-300">{selectedVoiceId === v.id ? 'ACTIVE' : 'TEST'}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Bottom Movie-Style Subtitle Bar */}
      {subtitle && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-30 max-w-xl -translate-x-1/2 rounded-xl border border-white/15 bg-black/80 px-5 py-2.5 text-center text-sm text-white shadow-lg backdrop-blur">
          <span className="mr-2 font-bold text-amber-300">{subtitle.speaker}:</span>
          <span className="text-zinc-100">“{subtitle.text}”</span>
        </div>
      )}

      {/* Interactive Toronto Convo Box */}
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
              onClick={() => setActiveNpc(null)}
              className="rounded px-2 py-0.5 text-xs text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              ESC
            </button>
          </div>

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
