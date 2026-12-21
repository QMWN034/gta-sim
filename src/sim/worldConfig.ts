export type VehicleId = 'coupe' | 'ev_perf' | 'sedan' | 'suv';
export type TimeOfDay = 'sunrise' | 'day' | 'sunset' | 'night';

export interface VehicleSpec {
  id: VehicleId;
  label: string;
  accel: number;
  maxSpeed: number;
  turnRate: number;
  length: number;
  width: number;
  height: number;
  body: string;
  trim: string;
}

export const VEHICLES: Record<VehicleId, VehicleSpec> = {
  coupe: {
    id: 'coupe',
    label: 'Sport Coupe',
    accel: 21,
    maxSpeed: 56,
    turnRate: 2.35,
    length: 4.35,
    width: 1.88,
    height: 1.24,
    body: '#e4e4e7',
    trim: '#18181b',
  },
  ev_perf: {
    id: 'ev_perf',
    label: 'EV Perf',
    accel: 24,
    maxSpeed: 50,
    turnRate: 2.15,
    length: 4.72,
    width: 1.96,
    height: 1.56,
    body: '#f8fafc',
    trim: '#0f172a',
  },
  sedan: {
    id: 'sedan',
    label: 'City Sedan',
    accel: 15,
    maxSpeed: 42,
    turnRate: 2.0,
    length: 4.58,
    width: 1.84,
    height: 1.4,
    body: '#64748b',
    trim: '#1e293b',
  },
  suv: {
    id: 'suv',
    label: 'SUV',
    accel: 14,
    maxSpeed: 40,
    turnRate: 1.82,
    length: 4.86,
    width: 2.0,
    height: 1.72,
    body: '#27272a',
    trim: '#52525b',
  },
};

export const TIME_MODES: Record<
  TimeOfDay,
  {
    sky: string;
    fog: string;
    fogDensity: number;
    sun: string;
    sunIntensity: number;
    sunPos: [number, number, number];
    ambient: number;
    headlights: number;
    windows: number;
  }
> = {
  sunrise: {
    sky: '#3c2d4a',
    fog: '#c97a63',
    fogDensity: 0.0012,
    sun: '#ff9e6d',
    sunIntensity: 1.9,
    sunPos: [280, 110, -220],
    ambient: 0.7,
    headlights: 1.4,
    windows: 0.65,
  },
  day: {
    sky: '#7aa7d9',
    fog: '#bfd5ea',
    fogDensity: 0.0008,
    sun: '#fffbeb',
    sunIntensity: 2.7,
    sunPos: [190, 320, 150],
    ambient: 1.1,
    headlights: 0.15,
    windows: 0.12,
  },
  sunset: {
    sky: '#221833',
    fog: '#b65448',
    fogDensity: 0.0014,
    sun: '#fb7185',
    sunIntensity: 1.7,
    sunPos: [-280, 85, -190],
    ambient: 0.6,
    headlights: 2.2,
    windows: 0.75,
  },
  night: {
    sky: '#070b14',
    fog: '#0d1526',
    fogDensity: 0.0017,
    sun: '#93c5fd',
    sunIntensity: 0.6,
    sunPos: [-120, 210, -160],
    ambient: 0.38,
    headlights: 3.6,
    windows: 1.25,
  },
};

// Grid spacing for human-proportioned blocks & corner-only signals
export const GRID = {
  blockSize: 130,
  avenuesX: [-390, -260, -130, 0, 130, 260, 390],
  streetsZ: [-390, -260, -130, 0, 130, 260],
  roadWidth: 18,
  gardinerZ: 315,
  gardinerY: 11.5,
  // Only TWO spaced-out ramps connecting Gardiner to the grid
  ramps: [
    { x: -260, zStart: 130, zEnd: 315, dir: 1 },
    { x: 260, zStart: 130, zEnd: 315, dir: 1 },
  ],
};
