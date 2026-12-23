import type { RoadCorridor } from './mapLoader';
import type { HighwaySign } from './roadNetwork';

export interface GtaHubDestination {
  id: 'downtown' | 'sherway' | 'airport' | 'sq1' | 'interchange_404' | 'interchange_401_427' | 'interchange_401_403';
  label: string;
  subtitle: string;
  distanceLabel: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface GtaHighwayDeck {
  name: string;
  points: Array<[number, number, number]>; // [x, y, z]
  halfW: number;
  lanes: number;
  isClosedStub?: boolean;
  isLocal?: boolean;
}

export interface GtaClosedExit {
  name: string;
  highway: string;
  /** Diverge anchor point on outer shoulder */
  startX: number;
  startY: number;
  startZ: number;
  /** Closed barrier end point */
  endX: number;
  endY: number;
  endZ: number;
  yaw: number;
  side: 1 | -1;
}

export interface GtaHighwayNetwork {
  decks: GtaHighwayDeck[];
  corridors: RoadCorridor[];
  closedExits: GtaClosedExit[];
  signs: HighwaySign[];
  pierPositions: Array<{ x: number; z: number; topY: number; yaw: number }>;
  lightPositions: Array<{ x: number; y: number; z: number; yaw: number }>;
  /** Single ordered drivable centerline loop for regional cruising traffic */
  loopSamplePts: Array<[number, number, number]>;
  hubs: GtaHubDestination[];
}

export const GTA_HUB_COORDS = {
  downtown: { x: -17, y: 0.66, z: 158, yaw: Math.PI * 0.35 },
  sherway: { x: -14350, z: 3780 },
  airport: { x: -19660, z: -3670 },
  sq1: { x: -21120, z: 5780 },
  int404: { x: 3380, z: -12780 },
  int401_427: { x: -16840, z: -3780 },
  int401_403: { x: -22570, z: 2000 },
} as const;

export const GTA_HUB_DESTINATIONS: GtaHubDestination[] = [
  {
    id: 'downtown',
    label: 'Downtown Toronto',
    subtitle: 'CN Tower · Bremner Blvd · Gardiner',
    distanceLabel: '0 km',
    x: -17,
    y: 0.66,
    z: 158,
    yaw: Math.PI * 0.35,
  },
  {
    id: 'sherway',
    label: 'Sherway Gardens',
    subtitle: 'QEW & Hwy 427 · The Queensway',
    distanceLabel: '15 km W',
    x: GTA_HUB_COORDS.sherway.x + 110,
    y: 0.66,
    z: GTA_HUB_COORDS.sherway.z + 250,
    yaw: -Math.PI * 0.5,
  },
  {
    id: 'airport',
    label: 'Pearson Airport (YYZ)',
    subtitle: 'Hwy 401/427 · Terminal 1 & Runways',
    distanceLabel: '20 km NW',
    x: GTA_HUB_COORDS.airport.x + 190,
    y: 0.66,
    z: GTA_HUB_COORDS.airport.z - 220,
    yaw: -Math.PI * 0.5,
  },
  {
    id: 'sq1',
    label: 'Square One Mississauga',
    subtitle: 'Hwy 403 & Hurontario · Absolute Towers',
    distanceLabel: '22 km W',
    x: GTA_HUB_COORDS.sq1.x + 80,
    y: 0.66,
    z: GTA_HUB_COORDS.sq1.z + 280,
    yaw: -Math.PI * 0.5,
  },
  {
    id: 'interchange_404',
    label: 'Hwy 404 / DVP / 401',
    subtitle: 'Structural Interchange (404 & 401 E closed)',
    distanceLabel: '13 km N',
    x: GTA_HUB_COORDS.int404.x - 160,
    y: 10.26,
    z: GTA_HUB_COORDS.int404.z + 18,
    yaw: -Math.PI * 0.5,
  },
  {
    id: 'interchange_401_427',
    label: 'Hwy 401 / 427 Interchange',
    subtitle: 'Airport Gateway · Stacked Overpass',
    distanceLabel: '17 km NW',
    x: GTA_HUB_COORDS.int401_427.x + 180,
    y: 10.26,
    z: GTA_HUB_COORDS.int401_427.z - 28,
    yaw: -Math.PI * 0.5,
  },
  {
    id: 'interchange_401_403',
    label: 'Hwy 401 / 403 Interchange',
    subtitle: 'Mississauga West End · Closed 401 W / 410',
    distanceLabel: '23 km W',
    x: GTA_HUB_COORDS.int401_403.x + 160,
    y: 10.26,
    z: GTA_HUB_COORDS.int401_403.z - 90,
    yaw: Math.PI * 0.12,
  },
];

function catmullRom3D(
  ctrl: Array<[number, number, number]>,
  stepDistM = 160,
  closed = false
): Array<[number, number, number]> {
  const n = ctrl.length;
  if (n < 2) return ctrl;
  const out: Array<[number, number, number]> = [];
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const p0 = closed ? ctrl[(i - 1 + n) % n] : ctrl[Math.max(0, i - 1)];
    const p1 = ctrl[i];
    const p2 = ctrl[(i + 1) % n];
    const p3 = closed ? ctrl[(i + 2) % n] : ctrl[Math.min(n - 1, i + 2)];
    const chord = Math.hypot(p2[0] - p1[0], p2[2] - p1[2]);
    const steps = Math.max(2, Math.ceil(chord / stepDistM));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      const z =
        0.5 *
        (2 * p1[2] +
          (-p0[2] + p2[2]) * t +
          (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * t2 +
          (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * t3);
      out.push([x, y, z]);
    }
  }
  out.push(closed ? ctrl[0] : ctrl[n - 1]);
  return out;
}

function offsetPolyline(
  pts: Array<[number, number, number]>,
  lateralOffset: number
): Array<[number, number, number]> {
  return pts.map((p, i) => {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[2] - prev[2];
    const len = Math.hypot(dx, dz) || 1;
    // Right-hand perpendicular in XZ (Three.js +Y up)
    const rx = -dz / len;
    const rz = dx / len;
    return [p[0] + rx * lateralOffset, p[1], p[2] + rz * lateralOffset];
  });
}

function closestIndexOnLine(pts: Array<[number, number, number]>, tx: number, tz: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = (pts[i][0] - tx) ** 2 + (pts[i][2] - tz) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

export function buildGtaHighwayNetwork(opts: {
  westJoinCenter: [number, number];
  eastJoinCenter: [number, number];
  deckY: number;
  startCorridorId: number;
}): GtaHighwayNetwork {
  const { westJoinCenter, eastJoinCenter, deckY } = opts;
  let nextId = opts.startCorridorId;

  const decks: GtaHighwayDeck[] = [];
  const corridors: RoadCorridor[] = [];
  const closedExits: GtaClosedExit[] = [];
  const signs: HighwaySign[] = [];
  const pierPositions: Array<{ x: number; z: number; topY: number; yaw: number }> = [];
  const lightPositions: Array<{ x: number; y: number; z: number; yaw: number }> = [];

  const pushDriveableDeck = (
    name: string,
    pts: Array<[number, number, number]>,
    halfW: number,
    lanes: number,
    isElevated: boolean,
    isRamp: boolean,
    addFurniture = true,
    oneway = true
  ) => {
    decks.push({ name, points: pts, halfW, lanes, isLocal: !isElevated && !isRamp });
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      corridors.push({
        id: nextId++,
        ax: a[0],
        az: a[2],
        bx: b[0],
        bz: b[2],
        yStart: a[1],
        yEnd: b[1],
        halfW,
        name,
        type: isRamp ? 'motorway_link' : isElevated ? 'motorway' : 'secondary',
        lanes,
        oneway,
        isElevated,
        isRamp,
      });

      if (addFurniture && isElevated) {
        const dx = b[0] - a[0];
        const dz = b[2] - a[2];
        const len = Math.hypot(dx, dz) || 1;
        const yaw = Math.atan2(dx, dz);
        const mx = (a[0] + b[0]) * 0.5;
        const mz = (a[2] + b[2]) * 0.5;
        const my = (a[1] + b[1]) * 0.5;
        if (i % 1 === 0 && my > 4) {
          pierPositions.push({ x: mx, z: mz, topY: my - 0.85, yaw });
        }
        if (i % 2 === 0) {
          lightPositions.push({
            x: mx + (-dz / len) * (halfW - 0.4),
            y: my,
            z: mz + (dx / len) * (halfW - 0.4),
            yaw,
          });
        }
      }
    }
  };

  const pushClosedExitAt = (
    line: Array<[number, number, number]>,
    frac: number,
    highway: string,
    exitLabel: string,
    side: 1 | -1 = 1
  ) => {
    const idx = Math.max(2, Math.min(line.length - 3, Math.floor(frac * (line.length - 1))));
    const a = line[idx];
    const b = line[idx + 1];
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const len = Math.hypot(dx, dz) || 1;
    const fx = dx / len;
    const fz = dz / len;
    const rx = -fz;
    const rz = fx;

    const startX = a[0] + rx * side * 7.2;
    const startZ = a[2] + rz * side * 7.2;
    const startY = a[1];

    const rampLen = 115;
    const endX = startX + fx * rampLen + rx * side * 24;
    const endZ = startZ + fz * rampLen + rz * side * 24;
    const endY = Math.max(0.8, startY - 4.8);

    closedExits.push({
      name: exitLabel,
      highway,
      startX,
      startY,
      startZ,
      endX,
      endY,
      endZ,
      yaw: Math.atan2(endX - startX, endZ - startZ),
      side,
    });

    // Overhead green Ontario sign + "EXIT CLOSED" sublabel
    const gantryIdx = Math.max(1, idx - 1);
    const ga = line[gantryIdx];
    const gb = line[gantryIdx + 1];
    const gYaw = Math.atan2(gb[0] - ga[0], gb[2] - ga[2]);
    signs.push({
      x: ga[0],
      y: ga[1] + 6.8,
      z: ga[2],
      yaw: gYaw + Math.PI,
      label: `EXIT · ${exitLabel}`,
      sublabel: 'RAMP CLOSED · NO ACCESS',
      color: '#006B54',
      width: 11.8,
      height: 2.7,
      arrow: side > 0 ? 'right' : 'left',
      isGantry: true,
      roadHalfW: 7.4,
    });
  };

  const pushOverheadSignAt = (
    line: Array<[number, number, number]>,
    frac: number,
    label: string,
    sublabel: string,
    color = '#006B54',
    arrow: 'left' | 'right' | 'up' = 'up'
  ) => {
    const idx = Math.max(1, Math.min(line.length - 2, Math.floor(frac * (line.length - 1))));
    const a = line[idx];
    const b = line[idx + 1];
    signs.push({
      x: a[0],
      y: a[1] + 6.8,
      z: a[2],
      yaw: Math.atan2(b[0] - a[0], b[2] - a[2]) + Math.PI,
      label,
      sublabel,
      color,
      width: 12.2,
      height: 2.7,
      arrow,
      isGantry: true,
      roadHalfW: 7.4,
    });
  };

  const deckSep = 9.0; // Distance from median to each directional carriageway centerline (LHD)
  const hwyHalfW = 7.2;

  // ── 1. MAIN GTA DRIVABLE LOOP SPINE (1:1 Real-World Kilometers!) ──
  // A) Gardiner Expy / QEW West: Downtown W (-820) -> Sherway Gardens -> QEW/403 split
  const qewWestSpine = catmullRom3D(
    [
      [westJoinCenter[0], deckY, westJoinCenter[1]],
      [-2300, deckY, 380],
      [-5100, deckY, 1080], // Humber Bay
      [-8600, deckY, 2150], // Mimico / Park Lawn
      [-11900, deckY, 3150], // Islington / Kipling
      [GTA_HUB_COORDS.sherway.x, deckY, GTA_HUB_COORDS.sherway.z], // Sherway Gardens / 427
      [-16750, deckY, 4880], // Dixie / Cawthra
      [-19050, deckY, 6180], // QEW / Hwy 403 split
    ],
    220
  );

  // Reverse offset sign for EB (+X) vs WB (-X) so Canadian LHD right-hand carriageways match downtown!
  const qewEb = offsetPolyline(qewWestSpine, -deckSep).reverse(); // Heading +X back into Downtown ebPts[0]
  const qewWb = offsetPolyline(qewWestSpine, deckSep); // Heading -X out of Downtown wbPts[0]

  pushDriveableDeck('QEW / Gardiner Expy W', qewWb, hwyHalfW, 3, true, false);
  pushDriveableDeck('QEW / Gardiner Expy E', qewEb, hwyHalfW, 3, true, false);

  // Closed intermediate exits on Gardiner / QEW
  pushClosedExitAt(qewWb, 0.08, 'Gardiner W', 'JAMESON AVE', -1);
  pushClosedExitAt(qewWb, 0.19, 'Gardiner W', 'PARKSIDE DR / HIGH PARK', -1);
  pushClosedExitAt(qewWb, 0.31, 'Gardiner W', 'SOUTH KINGSWAY', -1);
  pushClosedExitAt(qewWb, 0.50, 'QEW W', 'ISLINGTON AVE', -1);
  pushClosedExitAt(qewWb, 0.62, 'QEW W', 'KIPLING AVE', -1);
  pushClosedExitAt(qewWb, 0.82, 'QEW W', 'DIXIE RD', -1);
  pushClosedExitAt(qewEb, 0.20, 'QEW E', 'CAWTHRA RD', -1);
  pushClosedExitAt(qewEb, 0.60, 'Gardiner E', 'ROYAL YORK RD', -1);

  pushOverheadSignAt(qewWb, 0.04, 'GARDINER EXPY W', 'SHERWAY 14 KM · SQUARE ONE 22 KM', '#006B54', 'up');
  pushOverheadSignAt(qewWb, 0.68, 'SHERWAY GARDENS AHEAD', 'QEW / HWY 427 HUB · EXIT OPEN', '#006B54', 'right');
  pushOverheadSignAt(qewEb, 0.88, 'DOWNTOWN TORONTO', 'CN TOWER · GARDINER EXPY E', '#006B54', 'up');

  // B) DVP North: Downtown E (+820) -> Hwy 404 / DVP / 401 Interchange (+3380, -12780)
  const dvpSpine = catmullRom3D(
    [
      [eastJoinCenter[0], deckY, eastJoinCenter[1]],
      [2150, deckY, -120],
      [2950, deckY, -820], // Don River Valley curve
      [3080, deckY, -3400], // Bloor / Bayview
      [3250, deckY, -6800], // Eglinton / Don Mills
      [3380, deckY, -9900], // Lawrence / York Mills
      [GTA_HUB_COORDS.int404.x, deckY, GTA_HUB_COORDS.int404.z], // 401 / 404 / DVP
    ],
    220
  );
  const dvpNb = offsetPolyline(dvpSpine, deckSep); // Heading North (-Z)
  const dvpSb = offsetPolyline(dvpSpine, -deckSep).reverse(); // Heading South (+Z) into Downtown
  pushDriveableDeck('Don Valley Pkwy N', dvpNb, hwyHalfW, 3, true, false);
  pushDriveableDeck('Don Valley Pkwy S', dvpSb, hwyHalfW, 3, true, false);

  pushClosedExitAt(dvpNb, 0.28, 'DVP N', 'DON MILLS RD', 1);
  pushClosedExitAt(dvpNb, 0.48, 'DVP N', 'EGLINTON AVE E', 1);
  pushClosedExitAt(dvpNb, 0.68, 'DVP N', 'LAWRENCE AVE E', 1);
  pushClosedExitAt(dvpNb, 0.82, 'DVP N', 'YORK MILLS RD', 1);
  pushOverheadSignAt(dvpNb, 0.05, 'DON VALLEY PKWY N', 'HWY 401 W · 13 KM · 404 CLOSED', '#006B54', 'up');
  pushOverheadSignAt(dvpNb, 0.90, 'HWY 401 W / 404', 'FOLLOW 401 W · 404 N CLOSED', '#006B54', 'left');
  pushOverheadSignAt(dvpSb, 0.85, 'DOWNTOWN TORONTO', 'GARDINER EXPY W · 1 KM', '#006B54', 'up');

  // C) Hwy 401 West: 404/DVP (+3380, -12780) -> 401/427/Pearson (-16840, -3780) -> 401/403 (-22570, +2000)
  const hwy401Spine = catmullRom3D(
    [
      [GTA_HUB_COORDS.int404.x, deckY, GTA_HUB_COORDS.int404.z],
      [600, deckY, -12450], // Bayview / Leslie
      [-2100, deckY, -11800], // Yonge St
      [-5200, deckY, -10850], // Allen Rd / Dufferin
      [-8600, deckY, -9350], // Hwy 400
      [-12400, deckY, -6950], // Weston / Islington
      [GTA_HUB_COORDS.int401_427.x, deckY, GTA_HUB_COORDS.int401_427.z], // 401/427 & Pearson east edge
      [-19900, deckY, -1850], // Dixie / Renforth
      [GTA_HUB_COORDS.int401_403.x, deckY, GTA_HUB_COORDS.int401_403.z], // 401/403 interchange
    ],
    220
  );
  const hwy401Wb = offsetPolyline(hwy401Spine, deckSep); // Heading West/SW
  const hwy401Eb = offsetPolyline(hwy401Spine, -deckSep).reverse(); // Heading East/NE
  pushDriveableDeck('Hwy 401 Express W', hwy401Wb, hwyHalfW + 0.6, 4, true, false);
  pushDriveableDeck('Hwy 401 Express E', hwy401Eb, hwyHalfW + 0.6, 4, true, false);

  pushClosedExitAt(hwy401Wb, 0.14, 'Hwy 401 W', 'BAYVIEW AVE', -1);
  pushClosedExitAt(hwy401Wb, 0.25, 'Hwy 401 W', 'YONGE ST', -1);
  pushClosedExitAt(hwy401Wb, 0.36, 'Hwy 401 W', 'ALLEN RD / DUFFERIN', -1);
  pushClosedExitAt(hwy401Wb, 0.49, 'Hwy 401 W', 'HWY 400 N / BARRIE', -1);
  pushClosedExitAt(hwy401Wb, 0.61, 'Hwy 401 W', 'WESTON RD / ISLINGTON', -1);
  pushClosedExitAt(hwy401Wb, 0.72, 'Hwy 401 W', 'DIXIE RD / CARLINGVIEW', -1);
  pushClosedExitAt(hwy401Wb, 0.87, 'Hwy 401 W', 'HURONTARIO ST', -1);
  pushClosedExitAt(hwy401Eb, 0.50, 'Hwy 401 E', 'KEELE ST', -1);

  pushOverheadSignAt(hwy401Wb, 0.08, 'HWY 401 EXPRESS W', 'PEARSON YYZ 20 KM · HWY 403', '#006B54', 'up');
  pushOverheadSignAt(hwy401Wb, 0.76, 'PEARSON AIRPORT YYZ', 'HWY 427 S TO SHERWAY · EXIT OPEN', '#006B54', 'right');
  pushOverheadSignAt(hwy401Eb, 0.16, 'HWY 401 EXPRESS E', 'YONGE · DVP / 404 · DOWNTOWN', '#006B54', 'up');

  // D) Hwy 427 (North-South Expressway connecting Sherway Gardens <-> 401/427/Pearson!)
  const hwy427Spine = catmullRom3D(
    [
      [GTA_HUB_COORDS.sherway.x, deckY + 0.15, GTA_HUB_COORDS.sherway.z],
      [-14950, deckY + 0.15, 1950], // Queensway / Dundas
      [-15650, deckY + 0.15, -250], // Burnhamthorpe / Rathburn
      [-16320, deckY + 0.15, -2100], // Eglinton Ave W
      [GTA_HUB_COORDS.int401_427.x, deckY + 0.15, GTA_HUB_COORDS.int401_427.z],
    ],
    200
  );
  const hwy427Nb = offsetPolyline(hwy427Spine, deckSep);
  const hwy427Sb = offsetPolyline(hwy427Spine, -deckSep).reverse();
  pushDriveableDeck('Hwy 427 N', hwy427Nb, hwyHalfW, 3, true, false);
  pushDriveableDeck('Hwy 427 S', hwy427Sb, hwyHalfW, 3, true, false);

  pushClosedExitAt(hwy427Nb, 0.22, 'Hwy 427 N', 'DUNDAS ST W', 1);
  pushClosedExitAt(hwy427Nb, 0.45, 'Hwy 427 N', 'BURNHAMTHORPE RD', 1);
  pushClosedExitAt(hwy427Nb, 0.65, 'Hwy 427 N', 'RATHBURN RD', 1);
  pushClosedExitAt(hwy427Nb, 0.80, 'Hwy 427 N', 'EGLINTON AVE W', 1);
  pushOverheadSignAt(hwy427Nb, 0.10, 'HWY 427 N', 'PEARSON AIRPORT · HWY 401', '#006B54', 'up');
  pushOverheadSignAt(hwy427Sb, 0.14, 'HWY 427 S', 'SHERWAY GARDENS · QEW / DOWNTOWN', '#006B54', 'up');

  // E) Hwy 403 (QEW/403 split -> Square One Mississauga -> Hwy 401/403 Interchange!)
  const hwy403Spine = catmullRom3D(
    [
      [-19050, deckY + 0.2, 6180],
      [GTA_HUB_COORDS.sq1.x, deckY + 0.2, GTA_HUB_COORDS.sq1.z], // Square One / Hurontario
      [-21950, deckY + 0.2, 4350], // Mavis / Eglinton
      [GTA_HUB_COORDS.int401_403.x, deckY + 0.2, GTA_HUB_COORDS.int401_403.z],
    ],
    200
  );
  const hwy403Nb = offsetPolyline(hwy403Spine, deckSep);
  const hwy403Sb = offsetPolyline(hwy403Spine, -deckSep).reverse();
  pushDriveableDeck('Hwy 403 N (Square One)', hwy403Nb, hwyHalfW, 3, true, false);
  pushDriveableDeck('Hwy 403 S (Square One)', hwy403Sb, hwyHalfW, 3, true, false);

  pushClosedExitAt(hwy403Nb, 0.56, 'Hwy 403 N', 'MAVIS RD', 1);
  pushClosedExitAt(hwy403Nb, 0.78, 'Hwy 403 N', 'EGLINTON AVE W', 1);
  pushOverheadSignAt(hwy403Nb, 0.12, 'HWY 403 · SQUARE ONE', 'CITY CENTRE · HWY 401', '#006B54', 'up');
  pushOverheadSignAt(hwy403Sb, 0.22, 'HWY 403 S', 'SQUARE ONE · QEW TORONTO', '#006B54', 'up');

  // ── 2. STRUCTURAL-ONLY INTERCHANGE STUBS (closed/barricaded flyovers & overpasses!) ──
  const addClosedStub = (
    name: string,
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    halfW = 7.4
  ) => {
    decks.push({
      name,
      points: [[ax, ay, az], [(ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5], [bx, by, bz]],
      halfW,
      lanes: 3,
      isClosedStub: true,
    });
    closedExits.push({
      name,
      highway: 'INTERCHANGE',
      startX: ax,
      startY: ay,
      startZ: az,
      endX: ax + (bx - ax) * 0.28,
      endY: ay,
      endZ: az + (bz - az) * 0.28,
      yaw: Math.atan2(bx - ax, bz - az),
      side: 1,
    });
    // Structural overpass piers
    const yaw = Math.atan2(bx - ax, bz - az);
    for (const f of [0.3, 0.65, 0.92]) {
      pierPositions.push({
        x: ax + (bx - ax) * f,
        z: az + (bz - az) * f,
        topY: (ay + (by - ay) * f) - 0.85,
        yaw,
      });
    }
  };

  // Interchange 1: Hwy 404 / DVP / Hwy 401
  const i404 = GTA_HUB_COORDS.int404;
  addClosedStub('HWY 404 N (CLOSED)', i404.x, deckY + 6.5, i404.z + 180, i404.x, deckY + 6.5, i404.z - 920);
  addClosedStub('HWY 401 E (CLOSED)', i404.x - 120, deckY + 0.1, i404.z, i404.x + 1150, deckY + 0.1, i404.z);
  signs.push({
    x: i404.x,
    y: deckY + 13.0,
    z: i404.z - 220,
    yaw: 0,
    label: 'HWY 404 N · SCARBOROUGH 401 E',
    sublabel: 'INTERCHANGE RAMP CLOSED',
    color: '#c2410c',
    width: 13.2,
    height: 2.8,
    arrow: 'up',
    isGantry: true,
    roadHalfW: 9.0,
  });

  // Interchange 2: Hwy 401 / Hwy 427
  const i427 = GTA_HUB_COORDS.int401_427;
  addClosedStub('HWY 427 N (CLOSED)', i427.x, deckY + 6.6, i427.z + 180, i427.x - 240, deckY + 6.6, i427.z - 950);
  addClosedStub('DIXON FLYOVER (CLOSED)', i427.x + 220, deckY + 3.2, i427.z + 210, i427.x - 240, deckY + 3.2, i427.z - 180, 4.8);

  // Interchange 3: Hwy 401 / Hwy 403 / 410
  const i403 = GTA_HUB_COORDS.int401_403;
  addClosedStub('HWY 401 W (CLOSED)', i403.x + 120, deckY + 6.4, i403.z, i403.x - 1080, deckY + 6.4, i403.z + 320);
  addClosedStub('HWY 410 N (CLOSED)', i403.x, deckY + 0.1, i403.z + 150, i403.x - 420, deckY + 0.1, i403.z - 960);

  // ── 3. ACCESSIBLE LIFE-SIZED HUB ROAD LOOPS & HIGHWAY ON/OFF RAMPS ──
  const buildHubLoopWithRamp = (
    hubName: string,
    cx: number,
    cz: number,
    rx: number,
    rz: number,
    hwyLine: Array<[number, number, number]>,
    sideSign: 1 | -1
  ) => {
    const loopPts = catmullRom3D(
      [
        [cx - rx, 0.62, cz - rz * 0.45],
        [cx, 0.62, cz - rz],
        [cx + rx, 0.62, cz - rz * 0.45],
        [cx + rx, 0.62, cz + rz * 0.55],
        [cx, 0.62, cz + rz],
        [cx - rx, 0.62, cz + rz * 0.55],
      ],
      65,
      true
    );
    pushDriveableDeck(`${hubName} Ring Rd`, loopPts, 7.6, 4, false, false, false, false);

    // Cross boulevard inside each hub for authentic drivable block grid
    const crossNS = catmullRom3D(
      [
        [cx, 0.62, cz - rz],
        [cx, 0.62, cz],
        [cx, 0.62, cz + rz],
      ],
      70
    );
    const crossEW = catmullRom3D(
      [
        [cx - rx, 0.62, cz],
        [cx, 0.62, cz],
        [cx + rx, 0.62, cz],
      ],
      70
    );
    pushDriveableDeck(`${hubName} Main Blvd`, crossEW, 7.4, 4, false, false, false, false);
    pushDriveableDeck(`${hubName} Centre Ave`, crossNS, 7.2, 4, false, false, false, false);

    // Smooth highway-to-hub accessible exit/entrance ramp pair
    const joinIdx = closestIndexOnLine(hwyLine, cx, cz);
    const hp = hwyLine[joinIdx];
    const targetX = cx + sideSign * (rx * 0.12);
    const targetZ = cz + (cz > hp[2] ? -rz : rz);
    const rampPts = catmullRom3D(
      [
        [hp[0], hp[1], hp[2]],
        [(hp[0] + targetX) * 0.5, (hp[1] + 0.62) * 0.52, (hp[2] + targetZ) * 0.5],
        [targetX, 0.62, targetZ],
      ],
      45
    );
    pushDriveableDeck(`${hubName} Access Ramp`, rampPts, 5.4, 2, false, true, false, false);
  };

  // Hub 2: Sherway Gardens (right off QEW / 427)
  buildHubLoopWithRamp(
    'Sherway Gardens',
    GTA_HUB_COORDS.sherway.x,
    GTA_HUB_COORDS.sherway.z + 360,
    460,
    290,
    qewWb,
    1
  );

  // Hub 3: Toronto Pearson International Airport YYZ (right off Hwy 401/427!)
  buildHubLoopWithRamp(
    'Pearson Airport',
    GTA_HUB_COORDS.airport.x,
    GTA_HUB_COORDS.airport.z,
    560,
    340,
    hwy401Wb,
    -1
  );

  // Hub 4: Square One / Mississauga City Centre (right off Hwy 403!)
  buildHubLoopWithRamp(
    'Square One',
    GTA_HUB_COORDS.sq1.x,
    GTA_HUB_COORDS.sq1.z + 390,
    580,
    380,
    hwy403Nb,
    1
  );

  // Ordered regional centerline sample points for cruising GTA highway traffic
  const loopSamplePts: Array<[number, number, number]> = [
    ...qewWb,
    ...hwy427Nb,
    ...hwy401Eb,
    ...dvpSb,
  ];

  return {
    decks,
    corridors,
    closedExits,
    signs,
    pierPositions,
    lightPositions,
    loopSamplePts,
    hubs: GTA_HUB_DESTINATIONS,
  };
}
