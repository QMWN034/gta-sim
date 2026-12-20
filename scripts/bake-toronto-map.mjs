import fs from 'node:fs';
import path from 'node:path';

// Centered on CN Tower (43.6426, -79.3871)
// Covers Billy Bishop Airport & Bathurst (West) to DVP (East), Queen St (North) to Toronto Islands (South)
const ORIGIN_LAT = 43.6426;
const ORIGIN_LON = -79.3871;
const BBOX = '43.6220,-79.4120,43.6560,-79.3550';

const METERS_PER_DEG_LAT = 111320;
const METERS_PER_DEG_LON = 111320 * Math.cos((ORIGIN_LAT * Math.PI) / 180);

function project(lat, lon) {
  return [
    Number(((lon - ORIGIN_LON) * METERS_PER_DEG_LON).toFixed(2)),
    Number((-(lat - ORIGIN_LAT) * METERS_PER_DEG_LAT).toFixed(2)), // -Z is North in Three.js
  ];
}

async function fetchOverpass(query, label) {
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];
  for (const url of endpoints) {
    console.log(`Fetching ${label} via ${url}...`);
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'Accept': 'application/json, text/javascript, */*; q=0.01',
        'User-Agent': 'gta-sim-map-baker/1.0 (uwaterloo-student-project)',
      },
      body: `data=${encodeURIComponent(query)}`,
    });
    if (res.ok) return res.json();
    console.warn(`Mirror returned ${res.status}, trying next...`);
  }
  throw new Error(`All Overpass mirrors failed for ${label}`);
}

function parseHeight(tags = {}) {
  if (tags.height) {
    const h = parseFloat(tags.height);
    if (!Number.isNaN(h)) return Math.min(h, 320);
  }
  if (tags['building:levels']) {
    const levels = parseFloat(tags['building:levels']);
    if (!Number.isNaN(levels)) return Math.min(levels * 3.5, 320);
  }
  return 14; // default low-rise height in meters
}

function roadWidth(highway) {
  if (highway === 'motorway') return 18;
  if (highway === 'motorway_link' || highway === 'trunk') return 12;
  if (highway === 'primary') return 13;
  if (highway === 'secondary') return 10;
  return 7;
}

async function main() {
  // 1. Fetch drivable roads & elevated Gardiner decks
  const roadQuery = `
    [out:json][timeout:45];
    (
      way["highway"~"^(motorway|motorway_link|trunk|trunk_link|primary|secondary|tertiary|residential|unclassified)$"](${BBOX});
      way["aeroway"~"^(runway|taxiway)$"](${BBOX});
    );
    out body;
    >;
    out skel qt;
  `;
  const roadData = await fetchOverpass(roadQuery, 'roads, Gardiner Expressway & Billy Bishop runways');

  const nodes = new Map();
  for (const el of roadData.elements) {
    if (el.type === 'node') nodes.set(el.id, [el.lat, el.lon]);
  }

  const roads = [];
  for (const el of roadData.elements) {
    if (el.type !== 'way' || !el.nodes || el.nodes.length < 2) continue;
    const pts = el.nodes.map((id) => nodes.get(id)).filter(Boolean).map(([lat, lon]) => project(lat, lon));
    if (pts.length < 2) continue;

    const tags = el.tags || {};
    const layer = parseInt(tags.layer || '0', 10) || 0;
    const isElevated = layer > 0 || tags.bridge === 'yes';
    const elevation = isElevated ? Math.max(layer, 1) * 9.5 : 0.05; // Gardiner elevated deck ~9.5m

    roads.push({
      id: el.id,
      name: tags.name || tags.ref || tags.highway || tags.aeroway || 'Road',
      type: tags.aeroway || tags.highway,
      width: tags.aeroway === 'runway' ? 45 : roadWidth(tags.highway),
      elevation,
      oneway: tags.oneway === 'yes',
      points: pts,
    });
  }

  // 2. Fetch buildings (sequentially so Overpass isn't overloaded)
  const bldgQuery = `
    [out:json][timeout:45];
    way["building"](${BBOX});
    out body;
    >;
    out skel qt;
  `;
  const bldgData = await fetchOverpass(bldgQuery, 'downtown buildings');

  const bNodes = new Map();
  for (const el of bldgData.elements) {
    if (el.type === 'node') bNodes.set(el.id, [el.lat, el.lon]);
  }

  const buildings = [];
  for (const el of bldgData.elements) {
    if (el.type !== 'way' || !el.nodes || el.nodes.length < 4) continue;
    const pts = el.nodes.map((id) => bNodes.get(id)).filter(Boolean).map(([lat, lon]) => project(lat, lon));
    if (pts.length < 4) continue;

    buildings.push({
      id: el.id,
      name: el.tags?.name || null,
      height: parseHeight(el.tags),
      footprint: pts,
    });
  }

  const output = {
    meta: { region: 'Downtown Toronto + Gardiner + Billy Bishop', origin: [ORIGIN_LAT, ORIGIN_LON] },
    roads,
    buildings,
  };

  const outPath = path.join('public', 'maps', 'downtown-core.json');
  fs.writeFileSync(outPath, JSON.stringify(output));
  console.log(`Saved ${roads.length} road segments and ${buildings.length} buildings to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
