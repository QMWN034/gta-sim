import fs from 'fs';

const p = `${process.env.HOME}/gta-sim/src/app/page.tsx`;
let s = fs.readFileSync(p, 'utf8');

// 1. Filter out noisy link ramps from road mesh generation (keeps Gardiner silhouette clean)
s = s.replace(
  /const isElevated = !isRunway && road\.elevation > 1;/g,
  `const isLinkRamp = road.type === 'motorway_link' || road.type === 'trunk_link';
          const isElevated = !isRunway && !isLinkRamp && road.elevation > 1;`
);
s = s.replace(
  /if \(pts\.length < 2\) continue;/g,
  `if (pts.length < 2 || road.type === 'motorway_link' || road.type === 'trunk_link') continue;`
);

// 2. Replace road texture generator with 3-lane layout: yellow left, white right, shoulders + median
const laneTexReplacement = `function createRoadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Asphalt base
  ctx.fillStyle = '#1b212b';
  ctx.fillRect(0, 0, 512, 512);

  // Shoulders
  ctx.fillStyle = '#2d3542';
  ctx.fillRect(0, 0, 36, 512);
  ctx.fillRect(476, 0, 36, 512);

  // Optional center median strip
  ctx.fillStyle = '#232a35';
  ctx.fillRect(244, 0, 24, 512);

  // Left solid yellow edge line
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(38, 0, 6, 512);

  // Right solid white edge line
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(468, 0, 6, 512);

  // 3 lanes => 2 dashed white dividers
  ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
  for (let y = 0; y < 512; y += 96) {
    ctx.fillRect(178, y + 12, 5, 56);
    ctx.fillRect(329, y + 12, 5, 56);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}`;

s = s.replace(
  /function createRoadTexture\(\): THREE\.CanvasTexture \{[\s\S]*?return tex;\s*\}/,
  laneTexReplacement
);

// 3. Boost NPC traffic count so streets & Gardiner feel populated
s = s.replace(/for \(let i = 0; i < 220; i\+\+\)/g, 'for (let i = 0; i < 420; i++)');
s = s.replace(/Math\.min\(90,[\s\S]*?\)/g, '420');

fs.writeFileSync(p, s);
console.log('Patched src/app/page.tsx: 3-lane markings, ramp filter, 420 NPCs');
