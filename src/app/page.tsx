'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { clampToCorridors, loadBakedMap, type RoadCorridor } from '@/sim/mapLoader';
import { SimControlsHud, type TimeOfDay, type VehicleId } from '@/components/SimControlsHud';

const CAMERA_MODES = ['CHASE', 'HOOD', 'ORBIT'] as const;

export default function Home() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [vehicleId, setVehicleId] = useState<VehicleId>('coupe');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('sunset');
  const [camIdx, setCamIdx] = useState(0);
  const [showMinimap, setShowMinimap] = useState(true);
  const [hud, setHud] = useState({
    speedKmh: 0,
    speedLimit: 50,
    streetName: 'Downtown Toronto',
    elevationM: 0.6,
    gear: 'P',
  });

  const vehicleRef = useRef<VehicleId>(vehicleId);
  const timeRef = useRef<TimeOfDay>(timeOfDay);
  const camIdxRef = useRef<number>(camIdx);
  vehicleRef.current = vehicleId;
  timeRef.current = timeOfDay;
  camIdxRef.current = camIdx;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0f172a');
    scene.fog = new THREE.FogExp2('#0f172a', 0.0014);

    const camera = new THREE.PerspectiveCamera(
      60,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.2,
      2500
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight('#cbd5e1', '#1e293b', 0.9);
    const sun = new THREE.DirectionalLight('#fff7ed', 1.6);
    sun.position.set(180, 240, 120);
    scene.add(hemi, sun);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#1b2622', roughness: 0.95 })
    );
    scene.add(ground);

    const carGroup = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#f97316', metalness: 0.45, roughness: 0.35 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.05, 4.5), bodyMat);
    body.position.y = 0.65;
    carGroup.add(body);
    carGroup.position.set(0, 0.7, 0);
    scene.add(carGroup);

    let corridors: RoadCorridor[] = [];
    const roadGroup = new THREE.Group();
    scene.add(roadGroup);

    loadBakedMap('/maps/downtown-core.json')
      .then((data) => {
        if (disposed) return;
        const roadMat = new THREE.MeshStandardMaterial({ color: '#27303f', roughness: 0.88 });
        const elevMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.75 });

        for (const r of data.roads || []) {
          if (!r.points || r.points.length < 2) continue;
          const elev = r.elevation ?? 0;
          const isElevated = elev > 2;
          const halfW = Math.max(3.5, (r.width ?? (r.lanes ?? 2) * 3.6) * 0.5);

          for (let i = 0; i < r.points.length - 1; i++) {
            const [ax, az] = r.points[i];
            const [bx, bz] = r.points[i + 1];
            const dx = bx - ax;
            const dz = bz - az;
            const len = Math.hypot(dx, dz);
            if (len < 0.5) continue;
            const y = isElevated ? elev : 0.12;

            corridors.push({
              ax,
              az,
              bx,
              bz,
              yStart: y,
              yEnd: y,
              halfW,
              name: r.name || (isElevated ? 'Gardiner Expressway' : 'Downtown Toronto'),
              type: r.type || 'secondary',
              lanes: r.lanes ?? 2,
              isElevated,
              isRamp: r.type === 'motorway_link',
              oneway: Boolean(r.oneway),
            });

            const seg = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2, 0.2, len), isElevated ? elevMat : roadMat);
            seg.position.set((ax + bx) * 0.5, y, (az + bz) * 0.5);
            seg.rotation.y = Math.atan2(dx, dz);
            roadGroup.add(seg);
          }
        }
      })
      .catch(() => {});

    const keys = new Set<string>();
    const onDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keys.add(k);
      if (k === 'c') setCamIdx((prev) => (prev + 1) % CAMERA_MODES.length);
      if (k === 'm') setShowMinimap((prev) => !prev);
    };
    const onUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };

    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('resize', onResize);

    let speed = 0;
    let yaw = 0;
    let currentY = 0.7;
    let vy = 0;
    let hudTimer = 0;
    let prev = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;

      const tod = timeRef.current;
      if (tod === 'day') {
        sun.color.set('#fffbeb');
        sun.intensity = 2.0;
        scene.background = new THREE.Color('#38bdf8');
      } else if (tod === 'sunset') {
        sun.color.set('#fb923c');
        sun.intensity = 1.5;
        scene.background = new THREE.Color('#312e81');
      } else {
        sun.color.set('#93c5fd');
        sun.intensity = 0.55;
        scene.background = new THREE.Color('#090d16');
      }

      const veh = vehicleRef.current;
      const accelRate = veh === 'coupe' ? 28 : veh === 'suv' ? 21 : 24;
      const maxSpeed = veh === 'coupe' ? 56 : veh === 'suv' ? 44 : 48;

      const throttle = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
      const steer = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0);
      const brake = keys.has(' ');

      if (brake) {
        speed *= Math.pow(0.04, dt);
      } else if (throttle !== 0) {
        speed = THREE.MathUtils.clamp(speed + throttle * accelRate * dt, -14, maxSpeed);
      } else {
        speed *= Math.pow(0.45, dt);
      }

      if (Math.abs(speed) > 0.25) {
        const dir = speed >= 0 ? 1 : -1;
        yaw += steer * 1.9 * dir * dt;
      }

      let nextX = carGroup.position.x + Math.sin(yaw) * speed * dt;
      let nextZ = carGroup.position.z + Math.cos(yaw) * speed * dt;

      let streetName = 'Downtown Toronto';
      let speedLimit = 50;

      if (corridors.length > 0) {
        const snapped = clampToCorridors(nextX, nextZ, currentY, corridors);
        if (snapped) {
          nextX = snapped.x;
          nextZ = snapped.z;
          const targetY = snapped.y + 0.65;
          const slopeDelta = targetY - currentY;
          vy += (slopeDelta * 12 - 9.81 * dt) * dt;
          currentY += vy * dt;
          if (currentY <= targetY) {
            currentY = targetY;
            vy = 0;
          }
          if (snapped.clamped) speed *= 0.55;
          streetName = snapped.seg.name;
          speedLimit = snapped.seg.isElevated ? 100 : 50;
        }
      }

      carGroup.position.set(nextX, currentY, nextZ);
      carGroup.rotation.y = yaw;

      const mode = CAMERA_MODES[camIdxRef.current];
      if (mode === 'HOOD') {
        camera.position.set(nextX + Math.sin(yaw) * 1.2, currentY + 1.45, nextZ + Math.cos(yaw) * 1.2);
        camera.lookAt(nextX + Math.sin(yaw) * 28, currentY + 1.1, nextZ + Math.cos(yaw) * 28);
      } else if (mode === 'ORBIT') {
        camera.position.set(nextX, currentY + 58, nextZ + 38);
        camera.lookAt(nextX, currentY, nextZ);
      } else {
        const dist = 12;
        camera.position.lerp(
          new THREE.Vector3(nextX - Math.sin(yaw) * dist, currentY + 5.2, nextZ - Math.cos(yaw) * dist),
          Math.min(1, dt * 8)
        );
        camera.lookAt(nextX + Math.sin(yaw) * 10, currentY + 1.3, nextZ + Math.cos(yaw) * 10);
      }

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
        cameraMode={CAMERA_MODES[camIdx]}
        showMinimap={showMinimap}
      />
    </main>
  );
}
