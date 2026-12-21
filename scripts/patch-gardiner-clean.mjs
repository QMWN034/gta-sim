import fs from 'fs';

const file = 'src/app/page.tsx';
let s = fs.readFileSync(file, 'utf8');

if (!s.includes('type WallSegment')) {
  s = s.replace(
    'const colliders: BuildingCollider[] = [];',
    `type WallSegment = { ax: number; az: number; bx: number; bz: number; y: number };
    const colliders: BuildingCollider[] = [];
    const gardinerWalls: WallSegment[] = [];`
  );
}

// Scope concrete walls strictly to elevated Gardiner deck segments (not ramps)
const wallBlockRegex = /if \(\(isElevated \|\| isRamp\) && i % 4 === 0 && scene\.children\.length < 15000\) \{[\s\S]*?\n              \}/;
if (wallBlockRegex.test(s)) {
  s = s.replace(
    wallBlockRegex,
    `if (isElevated && !isRamp && i % 6 === 0 && scene.children.length < 15000) {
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
              }`
  );
}

if (!s.includes('gardinerWalls.length')) {
  s = s.replace(
    'car.position.set(nextX, currentY, nextZ);',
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
          speed *= -0.12;
        }
      }

      car.position.set(nextX, currentY, nextZ);`
  );
}

fs.writeFileSync(file, s);
console.log('Patched src/app/page.tsx cleanly.');
