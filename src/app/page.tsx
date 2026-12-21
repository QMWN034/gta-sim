'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { clampToCorridors, loadBakedMap, type RoadCorridor } from '@/sim/mapLoader';
import { sanitizeRoadNetwork, type TurnFillet } from '@/sim/roadNetwork';
import { PLAYER_VEHICLES, TIME_PRESETS, TimeOfDay, VehicleId } from '@/sim/vehicles';
import { buildDetailedVehicle } from '@/scene/vehiclesMesh';
import { buildTorontoDistrict } from '@/scene/torontoDistrict';
import { SimControlsHud } from '@/components/SimControlsHud';

function makeLaneTexture(isHighway: boolean) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = isHighway ? '#252c37' : '#202630';
  ctx.fillRect(0, 0, 256, 512);
  ctx.fillStyle = isHighway ? '#facc15' : '#94a3b8';
  ctx.fillRect(8, 0, 5, 512);
  ctx.fillRect(243, 0, 5, 512);
  if (!isHighway) {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(124, 0, 3, 512);
    ctx.fillRect(130, 0, 3, 512);
  }
  ctx.fillStyle = '#f8fafc';
  for (const x of [66, 190]) {
    for (let y = 0; y < 512; y += 64) ctx.fillRect(x, y + 10, 4, 34);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export default function Home() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const turnFilletsRef = useRef<TurnFillet[]>([]);

  const [vehicleId, setVehicleId] = useState<VehicleId>('coupe');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('sunset');
  const [hud, setHud] = useState({
    speedKmh: 0,
    speedLimit: 50,
    streetName: 'Downtown Toronto',
    elevationM: 0.6,
    gear: 'P',
  });

  const vehicleRef = useRef<VehicleId>(vehicleId);
  const timeRef = useRef<TimeOfDay>(timeOfDay);
  vehicleRef.current = vehicleId;
  timeRef.current = timeOfDay;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    const scene = new THREE.Scene();
    const initPreset = TIME_PRESETS[timeRef.current];
    scene.background = new THREE.Color(initPreset.sky);
    scene.fog = new THREE.FogExp2(initPreset.fog, initPreset.fogDensity);

    const camera = new THREE.PerspectiveCamera(
      60,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.5,
      2800
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight('#cbd5e1', initPreset.ambientIntensity);
    const sun = new THREE.DirectionalLight(initPreset.sunColor, initPreset.sunIntensity);
    sun.position.set(...initPreset.sunPos);
    scene.add(ambient, sun);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(5200, 5200).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#1f2d27', roughness: 0.95 })
    );
    ground.position.y = -0.2;
    scene.add(ground);

    const district = buildTorontoDistrict();
    scene.add(district.group);

    const carAnchor = new THREE.Group();
    carAnchor.position.set(-22, 0.65, 185);
    scene.add(carAnchor);

    const headL = new THREE.SpotLight('#fef9c3', initPreset.headlightIntensity, 65, 0.55, 0.5, 1);
    headL.position.set(-0.6, 0.85, 2.0);
    headL.target.position.set(-0.6, 0.2, 22);
    const headR = headL.clone();
    headR.position.x = 0.6;
    headR.target.position.x = 0.6;
    carAnchor.add(headL, headL.target, headR, headR.target);

    let activeVeh: VehicleId = vehicleRef.current;
    let playerRig = buildDetailedVehicle(PLAYER_VEHICLES[activeVeh]);
    carAnchor.add(playerRig.root);

    let corridors: RoadCorridor[] = [];
    const npcs: Array<{ mesh: THREE.Group; pts: [number, number][]; seg: number; t: number; speed: number; y: number }> = [];

    const streetMat = new THREE.MeshStandardMaterial({ map: makeLaneTexture(false), roughness: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
    const highwayMat = new THREE.MeshStandardMaterial({ map: makeLaneTexture(true), roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    const roadMat = streetMat;
    const wallMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.78 });
    const curbMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.88 });
    const bldgMats = ['#3b526b', '#5c5346', '#2f4858', '#4a5568', '#6b4f3b'].map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.72, metalness: 0.25 })
    );

    loadBakedMap('/maps/downtown-core.json')
      .then((data) => {
        if (disposed) return;

        const clean = sanitizeRoadNetwork(data.roads);
        corridors = clean.corridors;
        turnFilletsRef.current = clean.turnFillets;

        // Road ribbons
        for (const r of clean.roads) {
          const pts = r.points;
          const halfW = r.elevation > 2 ? 10.5 : r.type.endsWith('_link') ? 5.6 : Math.max(4.8, (r.width || 10) * 0.56);
          const pos: number[] = [];
          const idx: number[] = [];

          for (let i = 0; i < pts.length; i++) {
            const [x, z] = pts[i];
            const prev = pts[Math.max(0, i - 1)];
            const next = pts[Math.min(pts.length - 1, i + 1)];
            const dx = next[0] - prev[0];
            const dz = next[1] - prev[1];
            const len = Math.hypot(dx, dz) || 1;
            const nx = (-dz / len) * halfW;
            const nz = (dx / len) * halfW;
            const y = r.type.endsWith('_link') ? Math.max(0.6, (i / (pts.length - 1)) * 11.5) : r.elevation;
            pos.push(x - nx, y, z - nz, x + nx, y, z + nz);
            if (i < pts.length - 1) {
              const b = i * 2;
              idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
            }
          }

          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          geo.setIndex(idx);
          geo.computeVertexNormals();
          scene.add(new THREE.Mesh(geo, r.elevation > 2 ? highwayMat : streetMat));

          if (pts.length >= 3 && npcs.length < 220) {
            const spec = PLAYER_VEHICLES[npcs.length % 2 === 0 ? 'sedan' : 'suv'];
            const rig = buildDetailedVehicle(spec, npcs.length % 27 === 0);
            scene.add(rig.root);
            npcs.push({
              mesh: rig.root,
              pts,
              seg: 0,
              t: (npcs.length * 0.23) % 1,
              speed: r.elevation > 2 ? 26 : 12,
              y: r.elevation > 2 ? r.elevation + 0.12 : 0.65,
            });
          }
        }

        // Spaced Gardiner barrier walls
        for (const w of clean.walls) {
          const len = Math.hypot(w.bx - w.ax, w.bz - w.az);
          if (len < 2) continue;
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.5, len), wallMat);
          mesh.position.set((w.ax + w.bx) * 0.5, w.y + 0.75, (w.az + w.bz) * 0.5);
          mesh.rotation.y = Math.atan2(w.bx - w.ax, w.bz - w.az);
          scene.add(mesh);
        }

        // Curved right-turn fillet aprons
        for (const f of clean.turnFillets) {
          const pad = new THREE.Mesh(new THREE.CylinderGeometry(f.radius * 0.65, f.radius * 0.72, 0.22, 14), curbMat);
          pad.position.set(f.x, 0.52, f.z);
          scene.add(pad);
        }

        // Buildings
        data.buildings.forEach((bldg, i) => {
          const fp = bldg.footprint || bldg.pts;
          if (!fp || fp.length < 3) return;
          try {
            const shape = new THREE.Shape();
            fp.forEach(([x, z], k) => {
              if (k === 0) shape.moveTo(x, -z);
              else shape.lineTo(x, -z);
            });
            const h = Math.min(200, Math.max(10, bldg.height || 24));
            const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
            geo.rotateX(-Math.PI / 2);
            scene.add(new THREE.Mesh(geo, bldgMats[i % bldgMats.length]));
          } catch {
            // Skip malformed footprint
          }
        });
      })
      .catch(() => {
        // Keep scene live even if map JSON fails to load
      });

    const keys = new Set<string>();
    const onDown = (e: KeyboardEvent) => {
      keys.add(e.code);
      if (e.code === 'KeyR') {
        carAnchor.position.set(-22, 0.65, 185);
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
    let currentY = 0.65;
    let hudTimer = 0;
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
        playerRig = buildDetailedVehicle(PLAYER_VEHICLES[activeVeh]);
        carAnchor.add(playerRig.root);
      }

      const preset = TIME_PRESETS[timeRef.current];
      (scene.background as THREE.Color).lerp(new THREE.Color(preset.sky), 0.08);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.lerp(new THREE.Color(preset.fog), 0.08);
        scene.fog.density += (preset.fogDensity - scene.fog.density) * 0.08;
      }
      sun.color.lerp(new THREE.Color(preset.sunColor), 0.08);
      sun.intensity += (preset.sunIntensity - sun.intensity) * 0.08;
      sun.position.lerp(new THREE.Vector3(...preset.sunPos), 0.06);
      ambient.intensity += (preset.ambientIntensity - ambient.intensity) * 0.08;
      headL.intensity = preset.headlightIntensity;
      headR.intensity = preset.headlightIntensity;
      district.update(timeRef.current, now * 0.001);

      const spec = PLAYER_VEHICLES[activeVeh];
      const throttle = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const steer = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
      const brake = keys.has('Space');

      if (throttle > 0) speed = Math.min(spec.maxSpeed, speed + spec.accel * dt);
      else if (throttle < 0) speed = Math.max(-14, speed - spec.accel * 1.15 * dt);
      else speed *= Math.pow(0.3, dt);
      if (brake) speed *= Math.pow(0.05, dt);

      if (Math.abs(speed) > 0.35) heading += steer * spec.turnRate * (speed >= 0 ? 1 : -1) * dt;

      let nextX = carAnchor.position.x - Math.sin(heading) * speed * dt;
      let nextZ = carAnchor.position.z - Math.cos(heading) * speed * dt;

      let streetName = 'Downtown Toronto';
      let speedLimit = 50;

      if (corridors.length > 0) {
        const nearCorner = turnFilletsRef.current.some(
          (f) => Math.hypot(nextX - f.x, nextZ - f.z) < f.radius
        );
        const snapped = clampToCorridors(nextX, nextZ, currentY, corridors, nearCorner ? 4.5 : 0);
        if (snapped) {
          nextX = snapped.x;
          nextZ = snapped.z;
          currentY += (snapped.y + 0.12 - currentY) * Math.min(1, dt * 14);
          streetName = snapped.seg.name;
          speedLimit = snapped.seg.isElevated ? 100 : snapped.seg.isRamp ? 60 : 50;
          if (snapped.clamped && !nearCorner) speed *= 0.45;
        }
      }

      carAnchor.position.set(nextX, currentY, nextZ);
      carAnchor.rotation.y = heading;
      for (const w of playerRig.wheels) w.rotation.x -= (speed * dt) / 0.36;

      for (const npc of npcs) {
        const a = npc.pts[npc.seg];
        const b = npc.pts[npc.seg + 1];
        if (!a || !b) {
          npc.seg = 0;
          continue;
        }
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        npc.t += (npc.speed * dt) / len;
        if (npc.t >= 1) {
          npc.t = 0;
          npc.seg = (npc.seg + 1) % (npc.pts.length - 1);
        }
        const p1 = npc.pts[npc.seg];
        const p2 = npc.pts[npc.seg + 1];
        npc.mesh.position.set(p1[0] + (p2[0] - p1[0]) * npc.t, npc.y, p1[1] + (p2[1] - p1[1]) * npc.t);
        npc.mesh.rotation.y = Math.atan2(p2[0] - p1[0], p2[1] - p1[1]);
      }

      const camPos = new THREE.Vector3(nextX + Math.sin(heading) * 11, currentY + 4.4, nextZ + Math.cos(heading) * 11);
      camera.position.lerp(camPos, Math.min(1, dt * 8));
      camera.lookAt(nextX - Math.sin(heading) * 6, currentY + 1.2, nextZ - Math.cos(heading) * 6);

      renderer.render(scene, camera);

      hudTimer += dt;
      if (hudTimer >= 0.1) {
        hudTimer = 0;
        const kmh = Math.abs(speed) * 3.6;
        setHud({
          speedKmh: kmh,
          speedLimit,
          streetName,
          elevationM: currentY,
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
      <SimControlsHud
        vehicleId={vehicleId}
        onSelectVehicle={setVehicleId}
        timeOfDay={timeOfDay}
        onSelectTime={setTimeOfDay}
        speedKmh={hud.speedKmh}
        speedLimit={hud.speedLimit}
        streetName={hud.streetName}
        elevationM={hud.elevationM}
        gear={hud.gear}
      />
    </main>
  );
}
