'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { clampToCorridors, loadBakedMap, type RoadCorridor } from '@/sim/mapLoader';
import { sanitizeRoadNetwork } from '@/sim/roadNetwork';
import { buildCityMeshes } from '@/scene/cityBuilder';
import { buildTorontoDistrict } from '@/scene/torontoDistrict';
import { loadAssetPack, type LoadedAssetPack } from '@/scene/realAssets';
import { buildDetailedVehicle } from '@/scene/vehiclesMesh';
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
  mesh: THREE.Group;
  x: number;
  z: number;
  y: number;
  yaw: number;
  profile: TorontoNpcProfile;
  hostile: boolean;
  cooldown: number;
}

function buildCharacterMesh(shirtColor: string, pantsColor: string, isPlayer = false) {
  const g = new THREE.Group();
  const legMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.85 });
  const torsoMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.7 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#c68b59', roughness: 0.65 });

  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.82, 0.26), legMat);
  leftLeg.position.set(-0.16, 0.41, 0);
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.82, 0.26), legMat);
  rightLeg.position.set(0.16, 0.41, 0);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.78, 0.34), torsoMat);
  torso.position.set(0, 1.2, 0);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.36), skinMat);
  head.position.set(0, 1.8, 0);

  g.add(leftLeg, rightLeg, torso, head);
  if (isPlayer) {
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.72, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide })
    );
    halo.position.y = 0.04;
    g.add(halo);
  }
  return g;
}

export default function Home() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [vehicleId, setVehicleId] = useState<VehicleId>('coupe');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('sunset');
  const [camIdx, setCamIdx] = useState(0);
  const [showMinimap, setShowMinimap] = useState(true);

  const [mode, setMode] = useState<'driving' | 'foot'>('driving');
  const [life, setLife] = useState(100);
  const [respect, setRespect] = useState(50);
  const [activeNpc, setActiveNpc] = useState<TorontoNpcProfile | null>(null);
  const [npcReply, setNpcReply] = useState<string | null>(null);
  const [toast, setToast] = useState('WASD drive • F hop out • E talk • Space throw hands');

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
  const modeRef = useRef<'driving' | 'foot'>(mode);
  const lifeRef = useRef<number>(life);
  const activeNpcRef = useRef<TorontoNpcProfile | null>(activeNpc);
  const actionQueueRef = useRef<Array<'punch' | 'choose1' | 'choose2' | 'choose3' | 'toggleFoot' | 'talk'>>([]);

  vehicleRef.current = vehicleId;
  timeRef.current = timeOfDay;
  camIdxRef.current = camIdx;
  modeRef.current = mode;
  lifeRef.current = life;
  activeNpcRef.current = activeNpc;

  const applyChoice = (opt: DialogueOption) => {
    setLife((prev) => {
      const next = Math.max(0, Math.min(100, prev + opt.lifeDelta));
      lifeRef.current = next;
      return next;
    });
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
    scene.fog = new THREE.FogExp2('#3b2f4a', 0.0011);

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
    renderer.toneMappingExposure = 1.1;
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

    const playerFootMesh = buildCharacterMesh('#2563eb', '#1e293b', true);
    playerFootMesh.visible = false;
    scene.add(playerFootMesh);

    let corridors: RoadCorridor[] = [];
    let facadeMats: THREE.MeshStandardMaterial[] = [];
    let assetPack: LoadedAssetPack | null = null;
    const peds: PedActor[] = [];

    loadBakedMap('/maps/downtown-core.json')
      .then((data) => {
        if (disposed) return;
        const clean = sanitizeRoadNetwork(data.roads);
        corridors = clean.corridors;

        const city = buildCityMeshes({
          roads: clean.roads,
          corridors: clean.corridors,
          walls: clean.walls,
          turnFillets: clean.turnFillets,
          intersections: clean.intersections,
          boundaryLocks: clean.boundaryLocks,
          buildings: data.buildings ?? [],
        });
        facadeMats = city.facadeMats;
        scene.add(city.group);

        // Spawn interactive Torontomans on ground corridors
        const shirts = ['#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#f43f5e'];
        const groundCorridors = clean.corridors.filter((c) => !c.isElevated && !c.isRamp);
        for (let i = 0; i < Math.min(42, groundCorridors.length); i += 3) {
          const c = groundCorridors[i];
          const px = (c.ax + c.bx) * 0.5 + (i % 2 === 0 ? 5.5 : -5.5);
          const pz = (c.az + c.bz) * 0.5;
          const pedMesh = buildCharacterMesh(shirts[peds.length % shirts.length], '#27272a', false);
          pedMesh.position.set(px, 0.55, pz);
          scene.add(pedMesh);
          peds.push({
            id: peds.length + 1,
            mesh: pedMesh,
            x: px,
            z: pz,
            y: 0.55,
            yaw: Math.random() * Math.PI * 2,
            profile: createTorontoNpcProfile(peds.length + 1, c.name || 'Downtown Toronto'),
            hostile: false,
            cooldown: 0,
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
    let speed = 0;

    let footX = 0;
    let footZ = 0;
    let footY = 0.55;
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

    const tick = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      // Swap sculpted vehicle when HUD selector changes
      if (vehicleRef.current !== currentVehicleId) {
        currentVehicleId = vehicleRef.current;
        carAnchor.remove(carRig.root);
        carRig = buildDetailedVehicle(PLAYER_VEHICLES[currentVehicleId]);
        carAnchor.add(carRig.root);
      }

      // Time-of-day lighting
      const tod = timeRef.current as string;
      const skyHex = tod === 'night' ? '#0b1020' : tod === 'sunset' || tod === 'sunrise' ? '#7c4d6b' : '#4a6fa5';
      scene.background = new THREE.Color(skyHex);
      if (scene.fog instanceof THREE.FogExp2) scene.fog.color.set(skyHex);
      sun.intensity = tod === 'night' ? 0.35 : tod === 'sunset' || tod === 'sunrise' ? 1.5 : 2.2;
      hemi.intensity = tod === 'night' ? 0.45 : 1.15;
      for (const m of facadeMats) {
        m.emissiveIntensity = tod === 'night' ? 0.75 : tod === 'sunset' || tod === 'sunrise' ? 0.35 : 0.08;
      }
      district.update(timeRef.current, now * 0.001);

      // Process queued actions
      while (actionQueueRef.current.length > 0) {
        const act = actionQueueRef.current.shift()!;
        if (act === 'toggleFoot') {
          if (modeRef.current === 'driving') {
            footX = carX + Math.cos(carYaw) * 2.8;
            footZ = carZ - Math.sin(carYaw) * 2.8;
            footY = carY - 0.15;
            footYaw = carYaw;
            playerFootMesh.visible = true;
            setMode('foot');
            modeRef.current = 'foot';
            setToast('On foot — walk up to a Torontoman & press E');
          } else {
            const distToCar = Math.hypot(footX - carX, footZ - carZ);
            if (distToCar < 9) {
              playerFootMesh.visible = false;
              setActiveNpc(null);
              setNpcReply(null);
              setMode('driving');
              modeRef.current = 'driving';
              setToast('Back in the whip');
            } else {
              setToast('Walk closer to your car to hop back in');
            }
          }
        } else if (act === 'talk') {
          const near = findNearestPed(
            modeRef.current === 'foot' ? footX : carX,
            modeRef.current === 'foot' ? footZ : carZ,
            10
          );
          if (near) {
            setActiveNpc(near.profile);
            setNpcReply(null);
            speakTorontoLine(near.profile.greeting);
          } else {
            setToast('No Torontoman in talking range (press F to walk)');
          }
        } else if (act === 'punch') {
          punchTimer = 0.28;
          const near = findNearestPed(
            modeRef.current === 'foot' ? footX : carX,
            modeRef.current === 'foot' ? footZ : carZ,
            4.5
          );
          if (near) {
            near.hostile = true;
            near.cooldown = 1.4;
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

      // Driving vs On-foot physics
      let streetName = 'Bremner Boulevard';
      let speedLimit = 50;

      if (modeRef.current === 'driving') {
        const accel = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 0.75 : 0);
        const steer = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0);
        speed += accel * 34 * dt;
        speed *= Math.pow(0.42, dt);
        if (Math.abs(speed) > 0.4) {
          carYaw += steer * 2.1 * dt * Math.sign(speed);
        }
        let nextX = carX + Math.sin(carYaw) * speed * dt;
        let nextZ = carZ + Math.cos(carYaw) * speed * dt;

        if (corridors.length > 0) {
          const snapped = clampToCorridors(nextX, nextZ, carY, corridors);
          if (snapped) {
            nextX = snapped.x;
            nextZ = snapped.z;
            carY += (snapped.y + 0.14 - carY) * Math.min(1, dt * 14);
            if (snapped.clamped) speed *= 0.5;
            streetName = snapped.seg.isElevated ? 'Gardiner Expressway' : snapped.seg.name || 'Downtown Toronto';
            speedLimit = snapped.seg.isElevated ? 100 : 50;
          }
        }
        carX = nextX;
        carZ = nextZ;
        carAnchor.position.set(carX, carY, carZ);
        carAnchor.rotation.y = carYaw;
      } else {
        const moveF = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
        const turn = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0);
        footYaw += turn * 2.8 * dt;
        footX += Math.sin(footYaw) * moveF * 6.5 * dt;
        footZ += Math.cos(footYaw) * moveF * 6.5 * dt;
        playerFootMesh.position.set(footX, footY, footZ);
        playerFootMesh.rotation.y = footYaw;
        if (punchTimer > 0) {
          punchTimer -= dt;
          playerFootMesh.rotation.x = -0.55;
        } else {
          playerFootMesh.rotation.x = 0;
        }
      }

      // Hostile NPCs swing back when you fight
      for (const p of peds) {
        if (p.cooldown > 0) p.cooldown -= dt;
        if (p.hostile && modeRef.current === 'foot') {
          const dx = footX - p.x;
          const dz = footZ - p.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 1.6) {
            p.x += (dx / dist) * 4.4 * dt;
            p.z += (dz / dist) * 4.4 * dt;
            p.mesh.position.set(p.x, p.y, p.z);
          } else if (p.cooldown <= 0) {
            p.cooldown = 1.6;
            setLife((prev) => {
              const next = Math.max(0, prev - 14);
              lifeRef.current = next;
              if (next <= 0) {
                setToast('KO’d! Respawned at St. Mike’s / Downtown • Life restored');
                footX = carX;
                footZ = carZ;
                p.hostile = false;
                return 100;
              }
              return next;
            });
          }
        }
      }

      // Camera follow
      const targetX = modeRef.current === 'foot' ? footX : carX;
      const targetY = modeRef.current === 'foot' ? footY + 1.5 : carY + 1.4;
      const targetZ = modeRef.current === 'foot' ? footZ : carZ;
      const targetYaw = modeRef.current === 'foot' ? footYaw : carYaw;
      const camMode = CAMERA_MODES[camIdxRef.current];

      if (camMode === 'HOOD') {
        camera.position.set(targetX, targetY + 0.6, targetZ);
        camera.lookAt(targetX + Math.sin(targetYaw) * 28, targetY + 0.2, targetZ + Math.cos(targetYaw) * 28);
      } else if (camMode === 'ORBIT') {
        camera.position.lerp(new THREE.Vector3(targetX, targetY + 26, targetZ + 26), 0.08);
        camera.lookAt(targetX, targetY, targetZ);
      } else {
        const dist = modeRef.current === 'foot' ? 7.5 : 13;
        const desired = new THREE.Vector3(
          targetX - Math.sin(targetYaw) * dist,
          targetY + (modeRef.current === 'foot' ? 3.4 : 5.2),
          targetZ - Math.cos(targetYaw) * dist
        );
        camera.position.lerp(desired, 0.12);
        camera.lookAt(targetX + Math.sin(targetYaw) * 6, targetY + 0.6, targetZ + Math.cos(targetYaw) * 6);
      }

      renderer.render(scene, camera);

      hudTimer += dt;
      if (hudTimer >= 0.1) {
        hudTimer = 0;
        const kmh = modeRef.current === 'driving' ? Math.abs(speed) * 3.6 : 0;
        setHud({
          speedKmh: kmh,
          speedLimit,
          streetName,
          elevationM: targetY,
          gear: modeRef.current === 'foot' ? 'FT' : kmh < 1 ? 'P' : `D${Math.min(6, Math.floor(kmh / 32) + 1)}`,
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
        vehicleId={(vehicleId === 'sedan' || vehicleId === 'suv' ? vehicleId : 'coupe')}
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
          {mode === 'foot' ? 'ON FOOT' : 'DRIVING'} • {toast}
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
