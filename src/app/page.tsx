'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GRID, TIME_MODES, TimeOfDay, VEHICLES, VehicleId } from '@/sim/worldConfig';
import { createCarMesh } from '@/scene/carMesh';
import { HudOverlay } from '@/components/HudOverlay';

interface NpcCar {
  mesh: THREE.Group;
  axis: 'x' | 'z';
  fixed: number;
  pos: number;
  dir: 1 | -1;
  speed: number;
  y: number;
}

export default function Home() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [vehicleId, setVehicleId] = useState<VehicleId>('coupe');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('sunset');
  const [hud, setHud] = useState({ speedKmh: 0, zoneLabel: 'Downtown Toronto', altM: 0.4, gear: 'P' });

  const vehicleRef = useRef<VehicleId>(vehicleId);
  const timeRef = useRef<TimeOfDay>(timeOfDay);
  vehicleRef.current = vehicleId;
  timeRef.current = timeOfDay;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    const scene = new THREE.Scene();
    const initMode = TIME_MODES[timeRef.current];
    scene.background = new THREE.Color(initMode.sky);
    scene.fog = new THREE.FogExp2(initMode.fog, initMode.fogDensity);

    const camera = new THREE.PerspectiveCamera(60, container.clientWidth / Math.max(1, container.clientHeight), 0.5, 2400);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight('#cbd5e1', initMode.ambient);
    const sun = new THREE.DirectionalLight(initMode.sun, initMode.sunIntensity);
    sun.position.set(...initMode.sunPos);
    scene.add(ambient, sun);

    // Ground & Lake Ontario
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#1b242c', roughness: 0.95 })
    );
    ground.position.y = -0.05;
    scene.add(ground);

    const lake = new THREE.Mesh(
      new THREE.PlaneGeometry(2600, 900).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#0e3554', metalness: 0.65, roughness: 0.22 })
    );
    lake.position.set(0, -0.02, 820);
    scene.add(lake);

    const roadMat = new THREE.MeshStandardMaterial({ color: '#262d37', roughness: 0.88 });
    const stripeMat = new THREE.MeshBasicMaterial({ color: '#eab308' });
    const curbMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85 });

    // Cleanavenues & streets (no overlapping OSM spaghetti)
    for (const x of GRID.avenuesX) {
      const road = new THREE.Mesh(new THREE.PlaneGeometry(GRID.roadWidth, 820).rotateX(-Math.PI / 2), roadMat);
      road.position.set(x, 0.04, -35);
      scene.add(road);
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 820).rotateX(-Math.PI / 2), stripeMat);
      stripe.position.set(x, 0.06, -35);
      scene.add(stripe);
    }

    for (const z of GRID.streetsZ) {
      const road = new THREE.Mesh(new THREE.PlaneGeometry(920, GRID.roadWidth).rotateX(-Math.PI / 2), roadMat);
      road.position.set(0, 0.04, z);
      scene.add(road);
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(920, 0.35).rotateX(-Math.PI / 2), stripeMat);
      stripe.position.set(0, 0.06, z);
      scene.add(stripe);
    }

    // Corner-only traffic signals (NEVER in the middle of the road)
    const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.6, roughness: 0.4 });
    const redMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    const greenMat = new THREE.MeshBasicMaterial({ color: '#22c55e' });
    const cornerOffset = GRID.roadWidth * 0.5 + 1.4;

    for (const x of GRID.avenuesX) {
      for (const z of GRID.streetsZ) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 5.2, 8), poleMat);
        pole.position.set(x + cornerOffset, 2.6, z + cornerOffset);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.1, 0.45), poleMat);
        lamp.position.set(x + cornerOffset, 5.1, z + cornerOffset);
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.5), (x + z) % 260 === 0 ? greenMat : redMat);
        lens.position.set(x + cornerOffset, 5.3, z + cornerOffset);
        scene.add(pole, lamp, lens);
      }
    }

    // Connected Gardiner Expressway + TWO clean ramps
    const gardiner = new THREE.Mesh(new THREE.BoxGeometry(1080, 1.1, 22), roadMat);
    gardiner.position.set(0, GRID.gardinerY, GRID.gardinerZ);
    const gardinerWallN = new THREE.Mesh(new THREE.BoxGeometry(1080, 1.4, 0.9), curbMat);
    gardinerWallN.position.set(0, GRID.gardinerY + 1.1, GRID.gardinerZ - 11.2);
    const gardinerWallS = gardinerWallN.clone();
    gardinerWallS.position.z = GRID.gardinerZ + 11.2;
    scene.add(gardiner, gardinerWallN, gardinerWallS);

    for (let px = -480; px <= 480; px += 65) {
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, GRID.gardinerY, 8), curbMat);
      pier.position.set(px, GRID.gardinerY * 0.5, GRID.gardinerZ);
      scene.add(pier);
    }

    for (const ramp of GRID.ramps) {
      const len = Math.hypot(0, ramp.zEnd - ramp.zStart);
      const angle = Math.atan2(GRID.gardinerY, len);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(10, 0.8, len), roadMat);
      deck.position.set(ramp.x, GRID.gardinerY * 0.5, (ramp.zStart + ramp.zEnd) * 0.5);
      deck.rotation.x = -angle;
      scene.add(deck);
    }

    // City blocks & CN Tower landmark
    const windowMats: THREE.MeshStandardMaterial[] = [];
    const blockColors = ['#334155', '#475569', '#273549', '#3f3f46'];
    for (let xi = 0; xi < GRID.avenuesX.length - 1; xi++) {
      for (let zi = 0; zi < GRID.streetsZ.length - 1; zi++) {
        const cx = (GRID.avenuesX[xi] + GRID.avenuesX[xi + 1]) * 0.5;
        const cz = (GRID.streetsZ[zi] + GRID.streetsZ[zi + 1]) * 0.5;
        const w = GRID.blockSize - GRID.roadWidth - 8;

        const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.4, w), curbMat);
        base.position.set(cx, 0.2, cz);
        scene.add(base);

        const h = 28 + (((xi * 37 + zi * 53) % 7) * 22);
        const mat = new THREE.MeshStandardMaterial({
          color: blockColors[(xi + zi) % blockColors.length],
          emissive: '#fde68a',
          emissiveIntensity: 0.2,
          roughness: 0.55,
          metalness: 0.35,
        });
        windowMats.push(mat);

        const tower = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, h, w * 0.62), mat);
        tower.position.set(cx, h * 0.5 + 0.4, cz);
        scene.add(tower);
      }
    }

    // CN Tower
    const cn = new THREE.Group();
    const cnMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.7 });
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 8.5, 165, 6), cnMat);
    leg.position.y = 82.5;
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(14, 11, 16, 18), new THREE.MeshStandardMaterial({ color: '#334155' }));
    pod.position.y = 170;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 2.2, 85, 10), cnMat);
    spire.position.y = 220;
    cn.add(leg, pod, spire);
    cn.position.set(-65, 0, 195);
    scene.add(cn);

    // Player car
    const carAnchor = new THREE.Group();
    carAnchor.position.set(0, 0.4, 130);
    scene.add(carAnchor);

    const headL = new THREE.SpotLight('#fef9c3', initMode.headlights, 60, 0.55, 0.5, 1);
    headL.position.set(-0.6, 0.9, 1.8);
    headL.target.position.set(-0.6, 0.2, 20);
    const headR = headL.clone();
    headR.position.x = 0.6;
    headR.target.position.x = 0.6;
    carAnchor.add(headL, headL.target, headR, headR.target);

    let activeVeh: VehicleId = vehicleRef.current;
    let playerRig = createCarMesh(VEHICLES[activeVeh]);
    carAnchor.add(playerRig.root);

    // Realistic NPC cars + TTC streetcars
    const npcs: NpcCar[] = [];
    const npcPalette = ['#e2e8f0', '#1e293b', '#991b1b', '#1d4ed8', '#d97706'];
    for (let i = 0; i < 64; i++) {
      const isStreetcar = i % 16 === 0;
      const isGardiner = i % 5 === 0;
      const axis: 'x' | 'z' = isGardiner ? 'x' : i % 2 === 0 ? 'x' : 'z';
      const fixed = isGardiner
        ? GRID.gardinerZ + (i % 2 === 0 ? -4.5 : 4.5)
        : axis === 'x'
          ? GRID.streetsZ[i % GRID.streetsZ.length] + (i % 2 === 0 ? -3.6 : 3.6)
          : GRID.avenuesX[i % GRID.avenuesX.length] + (i % 2 === 0 ? -3.6 : 3.6);

      const rig = createCarMesh(
        {
          length: 4.5,
          width: 1.86,
          height: 1.44,
          body: isStreetcar ? '#dc2626' : npcPalette[i % npcPalette.length],
          trim: isStreetcar ? '#f8fafc' : '#18181b',
        },
        { isStreetcar, isPolice: !isStreetcar && i % 21 === 0 }
      );
      const y = isGardiner ? GRID.gardinerY + 0.55 : 0.08;
      rig.root.position.y = y;
      scene.add(rig.root);

      npcs.push({
        mesh: rig.root,
        axis,
        fixed,
        pos: -420 + ((i * 67) % 840),
        dir: i % 2 === 0 ? 1 : -1,
        speed: isGardiner ? 32 : isStreetcar ? 11 : 15,
        y,
      });
    }

    const keys = new Set<string>();
    const onDown = (e: KeyboardEvent) => {
      keys.add(e.code);
      if (e.code === 'KeyR') {
        carAnchor.position.set(0, 0.4, 130);
        speed = 0;
        heading = 0;
      }
    };
    const onUp = (e: KeyboardEvent) => keys.delete(e.code);
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    let speed = 0;
    let heading = 0;
    let currentY = 0.4;
    let hudAccum = 0;
    let last = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);

      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (vehicleRef.current !== activeVeh) {
        carAnchor.remove(playerRig.root);
        activeVeh = vehicleRef.current;
        playerRig = createCarMesh(VEHICLES[activeVeh]);
        carAnchor.add(playerRig.root);
      }

      const mode = TIME_MODES[timeRef.current];
      (scene.background as THREE.Color).lerp(new THREE.Color(mode.sky), 0.08);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.lerp(new THREE.Color(mode.fog), 0.08);
        scene.fog.density += (mode.fogDensity - scene.fog.density) * 0.08;
      }
      sun.color.lerp(new THREE.Color(mode.sun), 0.08);
      sun.intensity += (mode.sunIntensity - sun.intensity) * 0.08;
      sun.position.lerp(new THREE.Vector3(...mode.sunPos), 0.06);
      ambient.intensity += (mode.ambient - ambient.intensity) * 0.08;
      headL.intensity = mode.headlights;
      headR.intensity = mode.headlights;
      for (const wm of windowMats) wm.emissiveIntensity += (mode.windows - wm.emissiveIntensity) * 0.08;

      const spec = VEHICLES[activeVeh];
      const throttle = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const steer = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
      const brake = keys.has('Space');

      if (throttle > 0) speed = Math.min(spec.maxSpeed, speed + spec.accel * dt);
      else if (throttle < 0) speed = Math.max(-14, speed - spec.accel * 1.2 * dt);
      else speed *= Math.pow(0.3, dt);
      if (brake) speed *= Math.pow(0.05, dt);

      if (Math.abs(speed) > 0.35) heading += steer * spec.turnRate * (speed >= 0 ? 1 : -1) * dt;

      let nx = carAnchor.position.x - Math.sin(heading) * speed * dt;
      let nz = carAnchor.position.z - Math.cos(heading) * speed * dt;

      // Elevation check: Gardiner deck + 2 ramps
      let targetY = 0.08;
      let zoneLabel = 'Downtown Toronto';
      const onGardiner = Math.abs(nz - GRID.gardinerZ) < 11.5 && Math.abs(nx) < 540;
      if (onGardiner && currentY > 6) {
        targetY = GRID.gardinerY + 0.55;
        zoneLabel = 'Gardiner Expressway';
        nz = Math.max(GRID.gardinerZ - 9.5, Math.min(GRID.gardinerZ + 9.5, nz));
      } else {
        for (const r of GRID.ramps) {
          if (Math.abs(nx - r.x) < 5.5 && nz >= r.zStart && nz <= r.zEnd) {
            const t = (nz - r.zStart) / (r.zEnd - r.zStart);
            targetY = 0.08 + GRID.gardinerY * t;
            zoneLabel = 'Gardiner Ramp';
            break;
          }
        }
      }

      currentY += (targetY - currentY) * Math.min(1, dt * 12);
      carAnchor.position.set(nx, currentY, nz);
      carAnchor.rotation.y = heading;
      for (const w of playerRig.wheels) w.rotation.x -= (speed * dt) / 0.36;

      for (const npc of npcs) {
        npc.pos += npc.dir * npc.speed * dt;
        if (npc.pos > 440) npc.pos = -440;
        if (npc.pos < -440) npc.pos = 440;
        if (npc.axis === 'x') {
          npc.mesh.position.set(npc.pos, npc.y, npc.fixed);
          npc.mesh.rotation.y = npc.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        } else {
          npc.mesh.position.set(npc.fixed, npc.y, npc.pos);
          npc.mesh.rotation.y = npc.dir > 0 ? 0 : Math.PI;
        }
      }

      const camPos = new THREE.Vector3(nx + Math.sin(heading) * 11, currentY + 4.4, nz + Math.cos(heading) * 11);
      camera.position.lerp(camPos, Math.min(1, dt * 8));
      camera.lookAt(nx - Math.sin(heading) * 6, currentY + 1.2, nz - Math.cos(heading) * 6);

      renderer.render(scene, camera);

      hudAccum += dt;
      if (hudAccum >= 0.1) {
        hudAccum = 0;
        const kmh = Math.abs(speed) * 3.6;
        setHud({
          speedKmh: kmh,
          zoneLabel,
          altM: currentY,
          gear: brake ? 'B' : speed < -0.5 ? 'R' : kmh < 1 ? 'P' : `D${Math.min(6, Math.floor(kmh / 32) + 1)}`,
        });
      }
    };

    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-zinc-950 select-none">
      <div ref={mountRef} className="h-full w-full" />
      <HudOverlay
        vehicleId={vehicleId}
        onVehicle={setVehicleId}
        timeOfDay={timeOfDay}
        onTime={setTimeOfDay}
        speedKmh={hud.speedKmh}
        zoneLabel={hud.zoneLabel}
        altM={hud.altM}
        gear={hud.gear}
      />
    </main>
  );
}
