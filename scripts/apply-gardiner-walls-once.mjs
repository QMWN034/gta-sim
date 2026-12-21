import fs from 'fs';

const file = 'src/app/page.tsx';
let s = fs.readFileSync(file, 'utf8');

// 1. Add WallSegment type & gardinerWalls once
if (!s.includes('type WallSegment')) {
  const anchor = 'const colliders: BuildingCollider[] = [];';
  if (!s.includes(anchor)) throw new Error('Missing colliders anchor');
  s = s.replace(
    anchor,
    `type WallSegment = { ax: number; az: number; bx: number; bz: number; y: number };\n    ${anchor}\n    const gardinerWalls: WallSegment[] = [];`
  );
}

// 2. Replace the wall block cleanly by marker, NOT loose regex
const wallMarker = '// Tall left/right concrete barrier walls on Gardiner & ramps (no crossing to opposing lanes)';
const nextMarker = 'if (isElevated && i % 36 === 0)';
const wStart = s.indexOf(wallMarker);
const wEnd = s.indexOf(nextMarker, wStart);
if (wStart !== -1 && wEnd !== -1) {
  const replacement = `${wallMarker}
            if (isElevated && !isRamp && i % 6 === 0 && scene.children.length < 15000) {
              const segL = Math.max(8, Math.hypot(next[0] - prev[0], next[1] - prev[1]) * 6.2);
              for (const side of [-1, 1]) {
                const wx = x + px * side;
                const wz = z + pz * side;
                const wall = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.35, segL), wallMat);
                wall.position.set(wx, yAtPt + 1.15, wz);
                wall.rotation.y = Math.atan2(dx, dz);
                scene.add(wall);
                const hdx = dx * segL * 0.5;
                const hdz = dz * segL * 0.5;
                gardinerWalls.push({ ax: wx - hdx, az: wz - hdz, bx: wx + hdx, bz: wz + hdz, y: yAtPt });
              }
            }

            `;
  s = s.slice(0, wStart) + replacement + s.slice(wEnd);
}

// 3. Add physical wall stop right before car.position.set(nextX, currentY, nextZ)
const posAnchor = 'car.position.set(nextX, currentY, nextZ);';
if (!s.includes('gardinerWalls.length') && s.includes(posAnchor)) {
  s = s.replace(
    posAnchor,
    `const wallRadius = 1.45;
      for (let i = 0; i < gardinerWalls.length; i++) {
        const w = gardinerWalls[i];
        if (Math.abs(currentY - w.y) > 2.2) continue;
        const { cx, cz, distSq } = closestPointOnSegment(nextX, nextZ, w.ax, w.az, w.bx, w.bz);
        if (distSq < wallRadius * wallRadius) {
          const dist = Math.sqrt(distSq) || 0.001;
          const nx = (nextX - cx) / dist;
          const nz = (nextZ - cz) / dist;
          const push = wallRadius - dist + 0.12;
          nextX += nx * push;
          nextZ += nz * push;
          speed = 0;
        }
      }

      ${posAnchor}`
  );
}

fs.writeFileSync(file, s);
console.log('Cleanly applied Gardiner-only walls + physical stop.');
