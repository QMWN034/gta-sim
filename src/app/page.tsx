'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  PLAYER_VEHICLES,
  TIME_PRESETS,
  TimeOfDay,
  VehicleId,
} from '@/sim/vehicles';
import { buildDetailedVehicle } from '@/scene/vehiclesMesh';
import { buildTorontoDistrict } from '@/scene/torontoDistrict';
import { SimControlsHud } from '@/components/SimControlsHud';

interface MapRoad {
  id: number;
  name?: string;
  type: string;
  lanes?: number;
  oneway?: boolean;
  elevated?: boolean;
  elevation?: number;
  pts: [number, number][];
}

interface MapBuilding {
  height: number;
  pts: [number, number][];
}

interface MapData {
  roads: MapRoad[];
  buildings: MapBuilding[];
}

interface SurfaceSeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  yA: number;
  yB: number;
  halfW: number;
  name: string;
  isElevated: boolean;
  isRamp: boolean;
}

interface WallSeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  y: number;
}

interface BuildingCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface NpcUnit {
  mesh: THREE.Group;
  pts: [number, number][];
  seg: number;
  t: number;
  speed: number;
  y: number;
  laneOffset: number;
}

function closestPointOnSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz || 1e-6;
  const u = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + vx * u;
  const cz = az + vz * u;
  const dx = px - cx;
  const dz = pz - cz;
  return { cx, cz, u, distSq: dx * dx + dz * dz };
}

function createAsphaltTexture(lanes: number, isHighway: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isHighway ? '#1e242d' : '#191f28';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle shoulder lines
  ctx.fillStyle = isHighway ? '#eab308' : '#64748b';
  ctx.fillRect(10, 0, 4, 512);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(242, 0, 4, 512);

  // Centerline
  if (!isHighway) {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(125, 0, 3, 512);
    ctx.fillRect(130, 0, 3, 512);
  }

  // Lane dashes
  ctx.fillStyle = '#e2e8f0';
  const divisions = Math.max(2, lanes);
  for (let d = 1; d < divisions; d++) {
    const x = Math.round((256 / divisions) * d) - 2;
    if (!isHighway && Math.abs(x - 128) < 10) continue;
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(x, y + 8, 4, 32);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export default function Home() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [vehicleId, setVehicleId] = useState<VehicleId>('coupe');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('sunset');
  const [hud, setHud] = useState({
    speedKmh: 0,
    speedLimit: 50,
    streetName: 'Bremner Blvd',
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
    const initialPreset = TIME_PRESETS[timeRef.current];
    scene.background = new THREE.Color(initialPreset.sky);
    scene.fog = new THREE.FogExp2(initialPreset.fog, initialPreset.fogDensity);

    const camera = new THREE.PerspectiveCamera(
      60,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.5,
      2600
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const ambientLight = new THREE.AmbientLight('#cbd5e1', initialPreset.ambientIntensity);
    const sunLight = new THREE.DirectionalLight(initialPreset.sunColor, initialPreset.sunIntensity);
    sunLight.position.set(...initialPreset.sunPos);
    scene.add(ambientLight, sunLight);

    // Unified dark city ground plane
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#111820', roughness: 0.95 })
    );
    ground.position.y = -0.15;
    scene.add(ground);

    // Toronto landmarks, CN Tower, waterfront & street trees
    const district = buildTorontoDistrict();
    scene.add(district.group);

    // Player car container (allows hot-swapping vehicle models cleanly)
    const carAnchor = new THREE.Group();
    carAnchor.position.set(-22, 0.55, 185);
    scene.add(carAnchor);

    const headSpotL = new THREE.SpotLight('#fef9c3', initialPreset.headlightIntensity, 65, 0.55, 0.5, 1);
    headSpotL.position.set(-0.6, 0.85, 2.0);
    headSpotL.target.position.set(-0.6, 0.2, 22);
    const headSpotR = headSpotL.clone();
    headSpotR.position.x = 0.6;
    headSpotR.target.position.x = 0.6;
    carAnchor.add(headSpotL, headSpotL.target, headSpotR, headSpotR.target);

    let activeVehicleId: VehicleId = vehicleRef.current;
    let playerRig = buildDetailedVehicle(PLAYER_VEHICLES[activeVehicleId]);
    carAnchor.add(playerRig.root);

    const swapPlayerVehicle = (nextId: VehicleId) => {
      carAnchor.remove(playerRig.root);
      playerRig = buildDetailedVehicle(PLAYER_VEHICLES[nextId]);
      carAnchor.add(playerRig.root);
      activeVehicleId = nextId;
    };

    const surfaces: SurfaceSeg[] = [];
    const gardinerWalls: WallSeg[] = [];
    const colliders: BuildingCollider[] = [];
    const npcs: NpcUnit[] = [];

    const roadMatCache = new Map<string, THREE.MeshStandardMaterial>();
    const getRoadMat = (lanes: number, isHighway: boolean) => {
      const key = `${lanes}-${isHighway}`;
      let mat = roadMatCache.get(key);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({
          map: createAsphaltTexture(lanes, isHighway),
          roughness: 0.85,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: isHighway ? -2 : -1,
        });
        roadMatCache.set(key, mat);
      }
      return mat;
    };

    const wallMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.8 });
    const pierMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 });

    fetch('/maps/downtown-core.json')
      .then((r) => r.json() as Promise<MapData>)
      .then((data) => {
        if (disposed) return;

        const drivableRoads: { pts: [number, number][]; y: number; lanes: number; isHighway: boolean }[] = [];

        for (const road of data.roads) {
          const pts = road.pts;
          if (!pts || pts.length < 2) continue;

          const isHighway = road.type === 'motorway' || Boolean(road.elevated);
          const isRamp = road.type === 'motorway_link' || road.type === 'trunk_link';
          const lanes = road.lanes || (isHighway ? 3 : isRamp ? 1 : 2);
          const halfW = isHighway ? 6.8 : isRamp ? 3.4 : lanes >= 4 ? 6.4 : 4.2;

          // Build clean, monotonic elevation profile (eliminates spaghetti spikes)
          const elevations: number[] = new Array(pts.length).fill(0.45);
          if (isHighway) {
            elevations.fill(11.5);
          } else if (isRamp) {
            // Connect ramp smoothly from ground (0.45m) up to Gardiner deck (11.5m)
            for (let i = 0; i < pts.length; i++) {
              const t = i / (pts.length - 1);
              elevations[i] = 0.45 + (11.5 - 0.45) * t;
            }
          }

          const positions: number[] = [];
          const uvs: number[] = [];
          const indices: number[] = [];
          let vDist = 0;

          for (let i = 0; i < pts.length; i++) {
            const [x, z] = pts[i];
            const prev = pts[Math.max(0, i - 1)];
            const next = pts[Math.min(pts.length - 1, i + 1)];
            let dx = next[0] - prev[0];
            let dz = next[1] - prev[1];
            const len = Math.hypot(dx, dz) || 1;
            dx /= len;
            dz /= len;

            const nx = -dz * halfW;
            const nz = dx * halfW;
            const y = elevations[i];

            if (i > 0) {
              vDist += Math.hypot(x - prev[0], z - prev[1]) * 0.06;
            }

            positions.push(x - nx, y, z - nz, x + nx, y, z + nz);
            uvs.push(0, vDist, 1, vDist);

            if (i < pts.length - 1) {
              const b = i * 2;
              indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);

              surfaces.push({
                ax: x,
                az: z,
                bx: pts[i + 1][0],
                bz: pts[i + 1][1],
                yA: y,
                yB: elevations[i + 1],
                halfW: halfW + 1.2,
                name: road.name || (isHighway ? 'Gardiner Expressway' : isRamp ? 'Gardiner Ramp' : 'Toronto St'),
                isElevated: isHighway,
                isRamp,
              });

              // Concrete barriers & support piers ONLY on main elevated Gardiner deck
              if (isHighway && i % 4 === 0) {
                const segL = Math.max(8, Math.hypot(pts[i + 1][0] - x, pts[i + 1][1] - z) * 1.15);
                const yaw = Math.atan2(dx, dz);

                for (const side of [-1, 1]) {
                  const wx = x + nx * side;
                  const wz = z + nz * side;
                  const wall = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.35, segL), wallMat);
                  wall.position.set(wx, y + 0.65, wz);
                  wall.rotation.y = yaw;
                  scene.add(wall);

                  const hdx = dx * segL * 0.5;
                  const hdz = dz * segL * 0.5;
                  gardinerWalls.push({ ax: wx - hdx, az: wz - hdz, bx: wx + hdx, bz: wz + hdz, y });
                }

                if (i % 12 === 0) {
                  const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.0, y, 8), pierMat);
                  pier.position.set(x, y * 0.5, z);
                  scene.add(pier);
                }
              }
            }
          }

          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
          geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          geo.setIndex(indices);
          geo.computeVertexNormals();
          scene.add(new THREE.Mesh(geo, getRoadMat(lanes, isHighway || isRamp)));

          if (!isRamp && pts.length >= 3) {
            drivableRoads.push({ pts, y: isHighway ? 11.5 : 0.45, lanes, isHighway });
          }
        }

        // City buildings with subtle window glow
        const bldgColors = ['#1e293b', '#27272a', '#334155', '#1f2937'];
        const bldgMats = bldgColors.map(
          (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.72, metalness: 0.25 })
        );

        data.buildings.forEach((bldg, idx) => {
          if (!bldg.pts || bldg.pts.length < 3) return;
          try {
            let minX = Infinity,
              maxX = -Infinity,
              minZ = Infinity,
              maxZ = -Infinity;
            const shape = new THREE.Shape();
            bldg.pts.forEach(([px, pz], i) => {
              if (px < minX) minX = px;
              if (px > maxX) maxX = px;
              if (pz < minZ) minZ = pz;
              if (pz > maxZ) maxZ = pz;
              if (i === 0) shape.moveTo(px, -pz);
              else shape.lineTo(px, -pz);
            });
            const h = Math.min(180, Math.max(8, bldg.height || 18));
            const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
            geo.rotateX(-Math.PI / 2);
            scene.add(new THREE.Mesh(geo, bldgMats[idx % bldgMats.length]));
            colliders.push({ minX, maxX, minZ, maxZ });
          } catch {
            // Skip malformed footprint
          }
        });

        // Spawn realistic-proportioned NPC cars & TTC streetcars
        const npcSpecs = [
          { bodyColor: '#e2e8f0', accentColor: '#1e293b', length: 4.5, width: 1.85, height: 1.42 },
          { bodyColor: '#1e293b', accentColor: '#0f172a', length: 4.7, width: 1.92, height: 1.55 },
          { bodyColor: '#991b1b', accentColor: '#18181b', length: 4.4, width: 1.84, height: 1.38 },
          { bodyColor: '#1d4ed8', accentColor: '#0f172a', length: 4.6, width: 1.88, height: 1.45 },
          { bodyColor: '#ca8a04', accentColor: '#18181b', length: 4.5, width: 1.85, height: 1.44 },
          // TTC Red/White Streetcar
          { bodyColor: '#dc2626', accentColor: '#f8fafc', length: 11.5, width: 2.35, height: 2.85 },
        ];

        const count = Math.min(260, drivableRoads.length * 2);
        for (let i = 0; i < count; i++) {
          const road = drivableRoads[(i * 7) % drivableRoads.length];
          const isStreetcar = !road.isHighway && i % 18 === 0;
          const spec = isStreetcar ? npcSpecs[5] : npcSpecs[i % 5];
          const rig = buildDetailedVehicle(spec, !isStreetcar && i % 29 === 0);
          scene.add(rig.root);

          const laneOffset = isStreetcar ? 0 : (i % 2 === 0 ? 1 : -1) * (road.isHighway ? 3.2 : 1.9);
          npcs.push({
            mesh: rig.root,
            pts: road.pts,
            seg: i % (road.pts.length - 1),
            t: (i * 0.19) % 1,
            speed: road.isHighway ? 22 + (i % 6) * 2 : isStreetcar ? 9 : 11 + (i % 5),
            y: road.y,
            laneOffset,
          });
        }
      });

    // Keyboard controls
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      keys.add(e.code);
      if (e.code === 'KeyR') {
        carAnchor.position.set(-22, 0.55, 185);
        speed = 0;
        heading = 0;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    let speed = 0;
    let heading = 0;
    let currentY = 0.55;
    let hudTimer = 0;
    let lastTime = performance.now();
    let rafId = 0;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const elapsed = now * 0.001;

      // Sync vehicle swap
      if (vehicleRef.current !== activeVehicleId) {
        swapPlayerVehicle(vehicleRef.current);
      }

      // Sync time-of-day lighting
      const preset = TIME_PRESETS[timeRef.current];
      (scene.background as THREE.Color).lerp(new THREE.Color(preset.sky), 0.08);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.lerp(new THREE.Color(preset.fog), 0.08);
        scene.fog.density += (preset.fogDensity - scene.fog.density) * 0.08;
      }
      sunLight.color.lerp(new THREE.Color(preset.sunColor), 0.08);
      sunLight.intensity += (preset.sunIntensity - sunLight.intensity) * 0.08;
      sunLight.position.lerp(new THREE.Vector3(...preset.sunPos), 0.05);
      ambientLight.intensity += (preset.ambientIntensity - ambientLight.intensity) * 0.08;
      headSpotL.intensity = preset.headlightIntensity;
      headSpotR.intensity = preset.headlightIntensity;

      district.update(timeRef.current, elapsed);

      // Driving physics
      const spec = PLAYER_VEHICLES[activeVehicleId];
      const throttle = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
        (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const steer = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) -
        (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
      const brake = keys.has('Space');

      if (throttle > 0) {
        speed = Math.min(spec.maxSpeed, speed + spec.accel * dt);
      } else if (throttle < 0) {
        speed = Math.max(-14, speed - spec.accel * 1.15 * dt);
      } else {
        speed *= Math.pow(0.28, dt);
      }

      if (brake) {
        speed *= Math.pow(0.05, dt);
      }

      if (Math.abs(speed) > 0.4) {
        const dir = speed >= 0 ? 1 : -1;
        heading += steer * spec.turnRate * dir * dt;
      }

      let nextX = carAnchor.position.x - Math.sin(heading) * speed * dt;
      let nextZ = carAnchor.position.z - Math.cos(heading) * speed * dt;

      // Sample road/ramp/Gardiner elevation cleanly
      let bestY = 0.55;
      let bestDistSq = Infinity;
      let streetName = 'Downtown Toronto';
      let speedLimit = 50;

      for (let i = 0; i < surfaces.length; i++) {
        const s = surfaces[i];
        const { u, distSq } = closestPointOnSegment(nextX, nextZ, s.ax, s.az, s.bx, s.bz);
        if (distSq > s.halfW * s.halfW) continue;
        const surfY = s.yA + (s.yB - s.yA) * u + 0.1;
        // Prefer surface closest to current elevation so ground roads under Gardiner don't pull you down
        const layerPenalty = Math.abs(surfY - currentY) > 4.5 && !s.isRamp ? 400 : 0;
        const score = distSq + layerPenalty;
        if (score < bestDistSq) {
          bestDistSq = score;
          bestY = surfY;
          streetName = s.name;
          speedLimit = s.isElevated ? 100 : s.isRamp ? 60 : 50;
        }
      }

      currentY += (bestY - currentY) * Math.min(1, dt * 14);

      // Gardiner concrete barrier collisions (when elevated)
      if (currentY > 7) {
        const r = 1.3;
        for (let i = 0; i < gardinerWalls.length; i++) {
          const w = gardinerWalls[i];
          const { cx, cz, distSq } = closestPointOnSegment(nextX, nextZ, w.ax, w.az, w.bx, w.bz);
          if (distSq < r * r) {
            const d = Math.sqrt(distSq) || 0.001;
            nextX += ((nextX - cx) / d) * (r - d + 0.1);
            nextZ += ((nextZ - cz) / d) * (r - d + 0.1);
            speed *= 0.35;
          }
        }
      } else {
        // Street-level building colliders
        for (let i = 0; i < colliders.length; i++) {
          const c = colliders[i];
          if (nextX > c.minX - 1.2 && nextX < c.maxX + 1.2 && nextZ > c.minZ - 1.2 && nextZ < c.maxZ + 1.2) {
            nextX = carAnchor.position.x;
            nextZ = carAnchor.position.z;
            speed = -speed * 0.2;
            break;
          }
        }
      }

      carAnchor.position.set(nextX, currentY, nextZ);
      carAnchor.rotation.y = heading;
      for (const w of playerRig.wheels) {
        w.rotation.x -= (speed * dt) / 0.36;
      }

      // Update NPC traffic
      for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i];
        const a = npc.pts[npc.seg];
        const b = npc.pts[npc.seg + 1];
        if (!a || !b) {
          npc.seg = 0;
          continue;
        }
        const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        npc.t += (npc.speed * dt) / segLen;
        if (npc.t >= 1) {
          npc.t = 0;
          npc.seg = (npc.seg + 1) % (npc.pts.length - 1);
        }
        const p1 = npc.pts[npc.seg];
        const p2 = npc.pts[npc.seg + 1];
        const dx = p2[0] - p1[0];
        const dz = p2[1] - p1[1];
        const len = Math.hypot(dx, dz) || 1;
        const nx = (-dz / len) * npc.laneOffset;
        const nz = (dx / len) * npc.laneOffset;
        npc.mesh.position.set(
          p1[0] + dx * npc.t + nx,
          npc.y + 0.08,
          p1[1] + dz * npc.t + nz
        );
        npc.mesh.rotation.y = Math.atan2(dx, dz);
      }

      // Smooth third-person chase camera
      const camDist = 11.5;
      const camHeight = 4.6;
      const desiredCam = new THREE.Vector3(
        nextX + Math.sin(heading) * camDist,
        currentY + camHeight,
        nextZ + Math.cos(heading) * camDist
      );
      camera.position.lerp(desiredCam, Math.min(1, dt * 8));
      camera.lookAt(nextX - Math.sin(heading) * 6, currentY + 1.3, nextZ - Math.cos(heading) * 6);

      renderer.render(scene, camera);

      hudTimer += dt;
      if (hudTimer >= 0.1) {
        hudTimer = 0;
        const kmh = Math.abs(speed) * 3.6;
        const gear = brake ? 'B' : speed < -0.5 ? 'R' : kmh < 1 ? 'P' : `D${Math.min(6, Math.floor(kmh / 32) + 1)}`;
        setHud({
          speedKmh: kmh,
          speedLimit,
          streetName,
          elevationM: currentY,
          gear,
        });
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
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
